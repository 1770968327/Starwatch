//! Desktop-independent Starwatch engine. SQLite and the compiled rule set
//! share one owner thread. Network, model and platform work dispatch off it.
mod cli;
mod net;
mod storage;
mod translation;

use anyhow::{anyhow, bail, ensure, Result};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use rquickjs::{function::Func, CatchResultExt, Context, Ctx, Function, Runtime};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    cell::RefCell,
    collections::HashMap,
    path::PathBuf,
    rc::Rc,
    sync::{mpsc, Arc, Mutex},
    thread,
    time::{Duration, Instant, SystemTime},
};
use tokio::sync::oneshot;
use unicode_segmentation::UnicodeSegmentation;

pub type Host = Arc<dyn Fn(&str, Value) -> Result<Value> + Send + Sync>;
pub struct Config {
    pub dir: PathBuf,
    pub legacy: Option<PathBuf>,
    pub offline: bool,
    pub host: Host,
}
type Answer = oneshot::Sender<Result<Value, String>>;
enum Action {
    Start,
    Snapshot(oneshot::Sender<Result<String, String>>),
    Call(String, Value, Answer),
    Done(u32, String),
    Stop(Value),
}
pub struct Engine {
    tx: mpsc::Sender<Action>,
    worker: Mutex<Option<thread::JoinHandle<()>>>,
    pub bounds: Value,
}
impl Engine {
    pub fn open(config: Config) -> Result<Self> {
        let (tx, rx) = mpsc::channel();
        let (ready, wait) = mpsc::sync_channel(1);
        let send = tx.clone();
        let worker = thread::Builder::new()
            .name("starwatch".into())
            .stack_size(16 * 1024 * 1024)
            .spawn(move || {
                if let Err(err) = run(config, send, rx, &ready) {
                    let _ = ready.send(Err(err.to_string()));
                }
            })?;
        let bounds = wait.recv()?.map_err(|e| anyhow!(e))?;
        Ok(Self {
            tx,
            worker: Mutex::new(Some(worker)),
            bounds,
        })
    }
    pub fn start(&self) {
        let _ = self.tx.send(Action::Start);
    }
    pub async fn snapshot_json(&self) -> Result<String, String> {
        let (tx, rx) = oneshot::channel();
        self.tx
            .send(Action::Snapshot(tx))
            .map_err(|_| "引擎已关闭")?;
        rx.await.map_err(|_| "请求已结束")?
    }
    pub async fn request(&self, op: String, args: Value) -> Result<Value, String> {
        if !args.is_array()
            || args.as_array().unwrap().len() > 8
            || op.len() > 40
            || args.to_string().len() > 4 * 1024 * 1024
        {
            return Err("无效请求".into());
        }
        if op == "snapshot" {
            return serde_json::from_str(&self.snapshot_json().await?)
                .map_err(|_| "无法读取新闻列表".to_owned());
        }
        let (tx, rx) = oneshot::channel();
        self.tx
            .send(Action::Call(op, args, tx))
            .map_err(|_| "引擎已关闭")?;
        rx.await.map_err(|_| "请求已结束")?
    }
    pub fn stop(&self, bounds: Value) {
        if let Some(worker) = self.worker.lock().unwrap().take() {
            let _ = self.tx.send(Action::Stop(bounds));
            let _ = worker.join();
        }
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        self.stop(Value::Null)
    }
}

fn hash(data: &[u8]) -> String {
    format!("{:x}", Sha256::digest(data))
}
fn string(v: &Value) -> Result<&str> {
    v.as_str().ok_or_else(|| anyhow!("无效参数"))
}
fn encode(result: Result<Value>) -> String {
    match result {
        Ok(v) => json!({"ok":true,"data":v}),
        Err(e) => json!({"ok":false,"error":e.to_string()}),
    }
    .to_string()
}
fn sync(db: &rusqlite::Connection, epoch: Instant, key: &str, v: Value) -> Result<Value> {
    Ok(match key {
        "encrypt" => storage::encrypt(string(&v)?)?.into(),
        "decrypt" => storage::decrypt(string(&v)?)?.into(),
        "findCodex" => json!(cli::find()),
        "seed" => serde_json::from_str(include_str!("../../assets/seed.json"))?,
        "hash" => hash(string(&v)?.as_bytes()).into(),
        "uuid" => uuid::Uuid::new_v4().to_string().into(),
        "length" => string(&v)?.len().into(),
        "now" => json!(epoch.elapsed().as_secs_f64() * 1000.0),
        "date" => json!(httpdate::parse_http_date(string(&v)?)
            .ok()
            .and_then(|d| d.duration_since(SystemTime::UNIX_EPOCH).ok())
            .map(|v| v.as_millis() as u64)),
        "sentences" => json!(string(&v)?.split_sentence_bounds().collect::<Vec<_>>()),
        "url" => {
            let text = string(&v[0])?;
            let u = if let Some(base) = v[1].as_str() {
                url::Url::parse(base)?.join(text)?
            } else {
                url::Url::parse(text)?
            };
            let host = u.host_str().unwrap_or_default();
            let port = u.port().map(|e| e.to_string()).unwrap_or_default();
            json!({"protocol":format!("{}:",u.scheme()),"host":if port.is_empty(){host.to_string()}else{format!("{}:{}",host,port)},"hostname":host,"port":port,"origin":u.origin().ascii_serialization(),"username":u.username(),"password":u.password().unwrap_or_default(),"pathname":u.path(),"search":u.query().map(|s|format!("?{}",s)).unwrap_or_default(),"hash":u.fragment().map(|s|format!("#{}",s)).unwrap_or_default()})
        }
        "pairs" => json!(url::form_urlencoded::parse(string(&v)?.as_bytes()).collect::<Vec<_>>()),
        "query" => {
            let mut q = url::form_urlencoded::Serializer::new(String::new());
            for pair in v.as_array().ok_or_else(|| anyhow!("无效参数"))? {
                q.append_pair(string(&pair[0])?, string(&pair[1])?);
            }
            q.finish().into()
        }
        "binary" => B64
            .decode(string(&v)?)?
            .into_iter()
            .map(char::from)
            .collect::<String>()
            .into(),
        "decode" => {
            let data = B64.decode(string(&v[0])?)?;
            let enc = if v[1] == "gb18030" {
                encoding_rs::GB18030
            } else {
                encoding_rs::UTF_8
            };
            enc.decode(&data).0.into_owned().into()
        }
        _ => return storage::query(db, key, &v),
    })
}

#[derive(Clone)]
struct Services {
    client: reqwest::Client,
    offline: bool,
    host: Host,
    translator: translation::Translator,
}
impl Services {
    async fn task(
        self,
        key: String,
        input: String,
        mut cancel: oneshot::Receiver<()>,
    ) -> Result<Value> {
        let v: Value = serde_json::from_str(&input)?;
        if key == "codex" {
            ensure!(!self.offline, "离线自检不调用 Codex");
            return cli::run(v, cancel).await;
        }
        let job = async move {
            match key.as_str() {
                "request" => {
                    ensure!(!self.offline, "离线自检不请求网络");
                    net::request(self.client, v).await
                }
                "catalog" => Ok(cli::catalog()),
                "convert" => tokio::task::spawn_blocking(move || net::picture(v)).await?,
                "translate" => self.translator.translate(v).await,
                "host" => {
                    tokio::task::spawn_blocking(move || {
                        (self.host)(string(&v["name"])?, v["data"].clone())
                    })
                    .await?
                }
                _ => bail!("未知操作"),
            }
        };
        tokio::select! {r=job=>r,_=&mut cancel=>bail!("已取消")}
    }
}
type Replies = Rc<RefCell<HashMap<u32, Answer>>>;
type Jobs = Rc<RefCell<HashMap<u32, oneshot::Sender<()>>>>;
fn api(
    ctx: Ctx<'_>,
    db: Rc<rusqlite::Connection>,
    rt: tokio::runtime::Handle,
    services: Services,
    tx: mpsc::Sender<Action>,
    replies: Replies,
    jobs: Jobs,
) -> rquickjs::Result<()> {
    let g = ctx.globals();
    let epoch = Instant::now();
    g.set(
        "__sync",
        Func::from(move |key: String, raw: String| {
            encode(
                serde_json::from_str(&raw)
                    .map_err(anyhow::Error::from)
                    .and_then(|v| sync(&db, epoch, &key, v)),
            )
        }),
    )?;
    let host = services.host.clone();
    g.set(
        "__event",
        Func::from(move |raw: String| {
            if let Ok(v) = serde_json::from_str(&raw) {
                let _ = host("event", v);
            }
        }),
    )?;
    g.set(
        "__reply",
        Func::from(move |id: u32, raw: String| {
            if let Some(answer) = replies.borrow_mut().remove(&id) {
                let mut envelope: Value = serde_json::from_str(&raw).unwrap_or_default();
                let _ = answer.send(if envelope["ok"] == true {
                    Ok(envelope["data"].take())
                } else {
                    Err(envelope["error"].as_str().unwrap_or("操作未完成").into())
                });
            }
        }),
    )?;
    let aborts = jobs.clone();
    g.set(
        "__cancel",
        Func::from(move |id: u32| {
            if let Some(cancel) = aborts.borrow_mut().remove(&id) {
                let _ = cancel.send(());
            }
        }),
    )?;
    g.set(
        "__task",
        Func::from(move |id: u32, key: String, raw: String| {
            let (cancel, abort) = oneshot::channel();
            jobs.borrow_mut().insert(id, cancel);
            let tx = tx.clone();
            let services = services.clone();
            rt.spawn(async move {
                let result = services.task(key, raw, abort).await;
                let _ = tx.send(Action::Done(id, encode(result)));
            });
        }),
    )?;
    Ok(())
}

fn run(
    config: Config,
    tx: mpsc::Sender<Action>,
    rx: mpsc::Receiver<Action>,
    ready: &mpsc::SyncSender<Result<Value, String>>,
) -> Result<()> {
    let db = Rc::new(storage::open(&config.dir, config.legacy.as_deref())?);
    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(3)
        .enable_all()
        .build()?;
    let services = Services {
        offline: config.offline,
        host: config.host,
        client: net::client()?,
        translator: translation::Translator::new(config.dir.join("runtime")),
    };
    let js = Runtime::new()?;
    js.set_max_stack_size(6 * 1024 * 1024);
    js.set_memory_limit(512 * 1024 * 1024);
    let ctx = Context::full(&js)?;
    let replies = Replies::default();
    let jobs = Jobs::default();
    let bounds = ctx.with(|c| -> Result<String> {
        api(
            c.clone(),
            db.clone(),
            rt.handle().clone(),
            services,
            tx,
            replies.clone(),
            jobs.clone(),
        )?;
        c.eval::<(), _>(include_str!("../../.cache/native/rules.js"))
            .catch(&c)
            .map_err(|e| anyhow!("载入规则失败 {e:?}"))?;
        c.globals()
            .get::<_, Function>("boot")?
            .call::<_, String>((env!("CARGO_PKG_VERSION"), config.offline))
            .catch(&c)
            .map_err(|e| anyhow!("初始化数据失败 {e:?}"))
    })?;
    ready
        .send(Ok(serde_json::from_str(&bounds)?))
        .map_err(|_| anyhow!("引擎未启动"))?;
    let mut entries = storage::EntryCache::default();
    let mut active = false;
    let mut next = Instant::now() + Duration::from_secs(30);
    let mut id = 0u32;
    loop {
        while let Ok(true) = js.execute_pending_job() {}
        if Instant::now() >= next {
            next = Instant::now() + Duration::from_secs(30);
            if active {
                ctx.with(|c| c.globals().get::<_, Function>("tick")?.call::<_, ()>(()))?;
                continue;
            }
        }
        let action = match rx.recv_timeout(next.saturating_duration_since(Instant::now())) {
            Ok(a) => a,
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(_) => break,
        };
        let quit = matches!(action, Action::Stop(_));
        let result = ctx.with(|c| -> rquickjs::Result<()> {
            let g = c.globals();
            match action {
                Action::Start => {
                    if !active && !config.offline {
                        active = true;
                        g.get::<_, Function>("start")?.call::<_, ()>(())?
                    }
                }
                Action::Snapshot(answer) => {
                    // Only the packaged rules supply this query. Never accept SQL from a window.
                    let query: String = g.get("entryQuery")?;
                    let meta = g
                        .get::<_, Function>("snapshotMeta")?
                        .call::<_, String>(())
                        .catch(&c)
                        .map_err(|_| "无法读取新闻设置".to_owned());
                    let _ = answer.send(meta.and_then(|raw| {
                        entries
                            .snapshot(&db, &query, &raw)
                            .map_err(|_| "无法读取新闻列表".to_owned())
                    }));
                }
                Action::Call(op, args, answer) => {
                    id = id.wrapping_add(1);
                    replies.borrow_mut().insert(id, answer);
                    g.get::<_, Function>("dispatch")?
                        .call::<_, ()>((id, op, args.to_string()))?;
                }
                Action::Done(job, raw) => {
                    jobs.borrow_mut().remove(&job);
                    g.get::<_, Function>("settle")?.call::<_, ()>((job, raw))?;
                }
                Action::Stop(bounds) => {
                    if !bounds.is_null() {
                        g.get::<_, Function>("bounds")?
                            .call::<_, ()>((bounds.to_string(),))?
                    }
                    g.get::<_, Function>("stop")?.call::<_, ()>(())?;
                }
            }
            Ok(())
        });
        if result.is_err() {
            ctx.with(|c| {
                c.catch();
            });
            for (_, reply) in replies.borrow_mut().drain() {
                let _ = reply.send(Err("引擎操作异常".into()));
            }
        }
        if quit {
            break;
        }
    }
    jobs.borrow_mut().clear();
    drop(ctx);
    drop(js);
    rt.shutdown_timeout(Duration::from_millis(1200));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vault() {
        let enc = storage::encrypt("test-value").unwrap();
        assert!(!enc.contains("test-value"));
        assert_eq!(storage::decrypt(&enc).unwrap(), "test-value");
        assert!(storage::decrypt("dpapi:invalid").is_err())
    }
    #[test]
    fn smoke() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let cfg = Config {
            dir: tmp.path().join("database"),
            legacy: None,
            offline: true,
            host: Arc::new(|_, _| Ok(Value::Null)),
        };
        let engine = Engine::open(cfg)?;
        let rt = tokio::runtime::Runtime::new()?;
        let invoke = |cmd: &str, args: Value| {
            rt.block_on(engine.request(cmd.into(), args))
                .map_err(|e| anyhow!(e))
        };
        let s = invoke("snapshot", json!([]))?;
        assert_eq!(s["version"], env!("CARGO_PKG_VERSION"));
        assert!(s["sources"].as_array().unwrap().len() >= 20);
        assert!(invoke("exec", json!(["DROP TABLE items"])).is_err());
        let _ = invoke("projects", json!([false]))?;
        let _ = invoke("usageToday", json!([]))?;
        let _ = invoke("usageReport", json!([{"range":"today","page":1}]))?;
        assert_eq!(s["prefs"]["interval"], 0);
        assert!(invoke("exportUsage", json!([{"range":"today","page":1}]))
            .unwrap_err()
            .to_string()
            .contains("没有可导出"));
        let db = rusqlite::Connection::open(tmp.path().join("database/news.sqlite"))?;
        let record=storage::query(&db,"run",&json!(["INSERT INTO codex_usage(day,start,purpose,model,login,outcome,approved) VALUES(date('now','localtime'),1,'summary','model','other','interrupted',0)",[]]))?;
        assert_eq!(record["lastInsertRowid"], 1);
        invoke("exportUsage", json!([{"range":"today","page":1}]))?;
        assert!(invoke("source", json!(["add",{"url":"http://127.0.0.1/"}])).is_err());
        engine.stop(Value::Null);
        Ok(())
    }
}
