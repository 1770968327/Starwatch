import path from 'node:path'

// The CPU backend runs in a disposable utility process. The model travels with
// the app and no text, telemetry or model request needs to leave the machine.
const { pipeline, env } = require('@huggingface/transformers') as typeof import('@huggingface/transformers')
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = __dirname + path.sep
env.useFSCache = false
env.useBrowserCache = false
const load = () =>
  pipeline('translation', 'translation-model', {
    device: 'cpu',
    dtype: 'q8',
    session_options: { intraOpNumThreads: 3, interOpNumThreads: 1 }
  })
let model: ReturnType<typeof load> | undefined

async function infer(sentences: string[]) {
  const translator = await (model ??= load())
  const translations: string[] = []
  for (const line of sentences) {
    // The library merges partial overrides into the model's GenerationConfig.
    type Config = NonNullable<Parameters<typeof translator>[1]>
    const settings: Partial<Config> = {
      max_new_tokens: Math.min(180, Math.max(36, line.length + 8)),
      num_beams: 2,
      do_sample: false,
      no_repeat_ngram_size: 5
    }
    const result = await translator(line, settings as Config)
    const first = result[0]
    if (!first || Array.isArray(first) || !first.translation_text) throw Error('empty result')
    translations.push(first.translation_text)
  }
  return translations
}
process.parentPort.on('message', async ({ data }) => {
  const { id, sentences } = data
  try {
    if (
      !Array.isArray(sentences) ||
      sentences.length > 12 ||
      !sentences.every((s) => typeof s === 'string' && s.length <= 440)
    )
      throw Error('invalid input')
    process.parentPort.postMessage({ id, translations: await infer(sentences) })
  } catch {
    process.parentPort.postMessage({ id, error: true })
  }
})
