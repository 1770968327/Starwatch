//! Offline OPUS-MT en → zh. Model weights stay in the executable. Keep the
//! sessions warm for a minute after use, with a single inference owner.
use super::hash;
use anyhow::{anyhow, ensure, Result};
use ort::{
    memory::Allocator,
    session::Session,
    value::{DynValue, Tensor},
};
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    rc::Rc,
    sync::mpsc,
    thread,
    time::Duration,
};
use tokenizers::Tokenizer;
use tokio::sync::oneshot;

type Job = (Vec<String>, oneshot::Sender<Result<Value>>);
#[derive(Clone)]
pub struct Translator(mpsc::SyncSender<Job>);
impl Translator {
    pub fn new(dir: PathBuf) -> Self {
        let (tx, rx) = mpsc::sync_channel::<Job>(12);
        thread::Builder::new()
            .name("opus-mt".into())
            .stack_size(8 * 1024 * 1024)
            .spawn(move || {
                let mut model = None;
                loop {
                    let result = if model.is_some() {
                        rx.recv_timeout(Duration::from_secs(60))
                    } else {
                        rx.recv().map_err(|_| mpsc::RecvTimeoutError::Disconnected)
                    };
                    match result {
                        Ok((lines, answer)) => {
                            if answer.is_closed() {
                                continue;
                            }
                            let translate = || -> Result<Value> {
                                if model.is_none() {
                                    model = Some(Model::load(&dir)?)
                                }
                                let mut out = Vec::new();
                                for line in lines {
                                    ensure!(!answer.is_closed(), "翻译已取消");
                                    out.push(model.as_mut().unwrap().translate(&line)?)
                                }
                                Ok(json!(out))
                            };
                            let result =
                                std::panic::catch_unwind(std::panic::AssertUnwindSafe(translate))
                                    .unwrap_or_else(|_| Err(anyhow!("离线翻译初始化失败")));
                            let _ = answer.send(result);
                        }
                        Err(mpsc::RecvTimeoutError::Timeout) => model = None,
                        Err(_) => break,
                    }
                }
            })
            .expect("inference worker");
        Self(tx)
    }
    pub async fn translate(&self, lines: Value) -> Result<Value> {
        let input: Vec<String> = serde_json::from_value(lines)?;
        ensure!(
            input.len() <= 12 && input.iter().all(|s| s.chars().count() <= 440),
            "翻译内容过长"
        );
        let (tx, rx) = oneshot::channel();
        self.0
            .try_send((input, tx))
            .map_err(|_| anyhow!("本地翻译繁忙"))?;
        rx.await?
    }
}

fn unpack(src: &[u8]) -> Result<Vec<u8>> {
    Ok(zstd::stream::decode_all(src)?)
}
type Graph = (&'static [u8], &'static [u8]);
const ENCODER: Graph = (
    include_bytes!("../../.cache/native/encoder-head.zst"),
    include_bytes!("../../.cache/native/encoder-tail.zst"),
);
const DECODER: Graph = (
    include_bytes!("../../.cache/native/decoder-head.zst"),
    include_bytes!("../../.cache/native/decoder-tail.zst"),
);
fn unpack_graph((head, tail): Graph, buffer: &mut Vec<u8>) -> Result<()> {
    let shared = include_bytes!("../../.cache/native/shared.zst");
    buffer.clear();
    for part in [head, shared.as_slice(), tail] {
        zstd::stream::copy_decode(part, &mut *buffer)?;
    }
    Ok(())
}

#[test]
fn embedded_graphs_match_pinned_model() -> Result<()> {
    let proof: Value =
        serde_json::from_str(include_str!("../../assets/translation-model/hashes.json"))?;
    let mut bytes = Vec::new();
    for (graph, file) in [
        (ENCODER, "onnx/encoder_model_quantized.onnx"),
        (DECODER, "onnx/decoder_model_merged_quantized.onnx"),
    ] {
        unpack_graph(graph, &mut bytes)?;
        assert_eq!(hash(&bytes), proof["hashes"][file]);
    }
    Ok(())
}

fn runtime(dir: &Path) -> Result<()> {
    const SHA: &str = "7788f3f38e9a339003f7d7e1bf47f928287cf409bb5273273149e1282fbf503f";
    fs::create_dir_all(dir)?;
    let file = dir.join("onnxruntime-1.22.1.dll");
    if !file.is_file() || hash(&fs::read(&file)?) != SHA {
        let mut tmp = tempfile::NamedTempFile::new_in(dir)?;
        let data = unpack(include_bytes!("../../.cache/native/dll.zst"))?;
        ensure!(hash(&data) == SHA, "翻译组件校验失败");
        tmp.write_all(&data)?;
        tmp.persist(&file)?;
    }
    let path = file.canonicalize()?;
    ort::init_from(path.to_string_lossy())
        .with_name("starwatch")
        .commit()?;
    Ok(())
}
struct Model {
    tokenizer: Tokenizer,
    encoder: Session,
    decoder: Session,
}
type Cache = Rc<Vec<(String, Rc<DynValue>)>>;
struct Beam {
    tokens: Vec<u32>,
    score: f32,
    cache: Cache,
}
impl Beam {
    fn average(&self) -> f32 {
        self.score / (self.tokens.len() - 1).max(1) as f32
    }
}
impl Model {
    fn load(dir: &Path) -> Result<Self> {
        runtime(dir)?;
        // The exported Marian config carries a null SentencePiece character map.
        let mut data: Value = serde_json::from_slice(&unpack(include_bytes!(
            "../../.cache/native/tokenizer.zst"
        ))?)?;
        if data["normalizer"]["type"] == "Precompiled"
            && data["normalizer"]["precompiled_charsmap"].is_null()
        {
            data["normalizer"] = json!({"type":"NFKC"});
        }
        let tokenizer = Tokenizer::from_bytes(serde_json::to_vec(&data)?)
            .map_err(|e| anyhow!("词表加载失败 {e}"))?;
        // ORT owns the graph after creation so the next graph can reuse the buffer.
        let mut bytes = Vec::with_capacity(60 * 1024 * 1024);
        let mut load = |graph: Graph| -> Result<Session> {
            unpack_graph(graph, &mut bytes)?;
            Ok(Session::builder()?
                .with_intra_threads(3)?
                .with_inter_threads(1)?
                .commit_from_memory(&bytes)?)
        };
        Ok(Self {
            tokenizer,
            encoder: load(ENCODER)?,
            decoder: load(DECODER)?,
        })
    }
    fn translate(&mut self, text: &str) -> Result<String> {
        let encoding = self
            .tokenizer
            .encode(text, true)
            .map_err(|_| anyhow!("分词失败"))?;
        let ids: Vec<i64> = encoding.get_ids().iter().map(|n| *n as i64).collect();
        let n = ids.len();
        ensure!(n > 0 && n <= 512, "句子过长");
        let input = Tensor::from_array(([1, n], ids))?;
        let mask = Tensor::from_array(([1, n], vec![1i64; n]))?.into_dyn();
        let hidden = self
            .encoder
            .run(ort::inputs!["input_ids"=>&input,"attention_mask"=>&mask])?
            .remove("last_hidden_state")
            .ok_or_else(|| anyhow!("编码器输出异常"))?;
        let empty =
            Rc::new(Tensor::<f32>::new(&Allocator::default(), [1i64, 8, 0, 64])?.into_dyn());
        let cache = self
            .decoder
            .inputs
            .iter()
            .filter(|t| t.name.starts_with("past_key_values."))
            .map(|t| (t.name.clone(), empty.clone()))
            .collect::<Vec<_>>();
        let mut active = vec![Beam {
            tokens: vec![65000],
            cache: Rc::new(cache),
            score: 0.,
        }];
        let mut done = vec![];
        for step in 0..(text.chars().count() + 8).clamp(36, 180) {
            let mut next = Vec::new();
            for beam in active.drain(..) {
                let last =
                    Tensor::from_array(([1usize, 1], vec![*beam.tokens.last().unwrap() as i64]))?
                        .into_dyn();
                let branch = Tensor::from_array(([1usize], vec![step > 0]))?.into_dyn();
                let mut values = vec![
                    ("encoder_attention_mask", &mask),
                    ("encoder_hidden_states", &hidden),
                    ("input_ids", &last),
                    ("use_cache_branch", &branch),
                ];
                for (name, t) in beam.cache.iter() {
                    values.push((name.as_str(), t.as_ref()))
                }
                let mut output = self.decoder.run(values)?;
                let logits = output
                    .remove("logits")
                    .ok_or_else(|| anyhow!("解码器输出异常"))?;
                let (_, scores) = logits.try_extract_tensor::<f32>()?;
                let mut cache = Vec::new();
                for (name, old) in beam.cache.iter() {
                    let value = if step > 0 && name.contains(".encoder.") {
                        old.clone()
                    } else {
                        Rc::new(
                            output
                                .remove(name.replace("past_key_values.", "present."))
                                .ok_or_else(|| anyhow!("缺少翻译缓存"))?,
                        )
                    };
                    cache.push((name.clone(), value));
                }
                let cache = Rc::new(cache);
                let mut best = [(0, f32::NEG_INFINITY); 3];
                // Suppress repeated five-token phrases, padding, and empty results.
                let blocked = beam
                    .tokens
                    .windows(5)
                    .filter(|w| w[..4] == beam.tokens[beam.tokens.len() - 4..])
                    .map(|w| w[4])
                    .collect::<Vec<_>>();
                for (i, &score) in scores.iter().take(65000).enumerate() {
                    if score <= best[2].1 || step == 0 && i == 0 || blocked.contains(&(i as u32)) {
                        continue;
                    }
                    best[2] = (i as u32, score);
                    if best[2].1 > best[1].1 {
                        best.swap(1, 2)
                    }
                    if best[1].1 > best[0].1 {
                        best.swap(0, 1)
                    }
                }
                let top = best[0].1;
                let norm = top + scores.iter().map(|s| (*s - top).exp()).sum::<f32>().ln();
                for (token, logit) in best {
                    let mut tokens = beam.tokens.clone();
                    tokens.push(token);
                    next.push(Beam {
                        tokens,
                        score: beam.score + logit - norm,
                        cache: cache.clone(),
                    });
                }
            }
            next.sort_by(|a, b| b.score.total_cmp(&a.score));
            for (rank, mut candidate) in next.into_iter().enumerate() {
                if candidate.tokens.last() == Some(&0) {
                    if rank < 2 {
                        candidate.cache = Rc::new(vec![]);
                        done.push(candidate)
                    }
                } else {
                    active.push(candidate);
                    if active.len() >= 2 {
                        break;
                    }
                }
            }
            done.sort_by(|a, b| b.average().total_cmp(&a.average()));
            done.truncate(2);
            if active.is_empty() || done.len() == 2 && done[1].average() >= active[0].average() {
                break;
            }
        }
        let best = done
            .into_iter()
            .chain(active)
            .max_by(|a, b| a.average().total_cmp(&b.average()))
            .ok_or_else(|| anyhow!("没有译文"))?;
        let text = self
            .tokenizer
            .decode(&best.tokens[1..], true)
            .map_err(|_| anyhow!("解码失败"))?;
        ensure!(!text.trim().is_empty(), "未能生成译文");
        Ok(text)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_translation() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let mut m = Model::load(tmp.path())?;
        let t = m.translate("Artificial intelligence is changing how people write software.")?;
        println!("OPUS-MT {t}");
        assert!(t.chars().any(|c| ('\u{4e00}'..='\u{9fff}').contains(&c)));
        Ok(())
    }
}
