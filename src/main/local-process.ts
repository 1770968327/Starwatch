import { utilityProcess, type UtilityProcess } from 'electron'
import path from 'node:path'

type Task = {
  id: number
  sentences: string[]
  resolve: (result: string[]) => void
  reject: (e: Error) => void
}

const failure = '本地翻译未能完成，请重试。仍有问题时请检查应用文件是否完整。'

// Limit the queue, reuse the model for consecutive stories, and give its
// memory back to the OS once the reader has been idle for a minute.
export class LocalProcess {
  private serial = 0
  private worker?: UtilityProcess
  private active?: Task
  private queue: Task[] = []
  private timer?: NodeJS.Timeout
  private stopped = false

  translate(sentences: string[]): Promise<string[]> {
    if (this.stopped) return Promise.reject(Error('应用正在退出'))
    if (this.queue.length >= 5) return Promise.reject(Error('本地翻译排队中，请稍后再试'))
    return new Promise((resolve, reject) => {
      this.queue.push({ id: ++this.serial, sentences, resolve, reject })
      this.pump()
    })
  }
  private disconnect() {
    clearTimeout(this.timer)
    const child = this.worker
    this.worker = undefined
    child?.kill()
  }
  private finish(output?: unknown) {
    clearTimeout(this.timer)
    const job = this.active
    if (!job) return
    this.active = undefined
    if (
      Array.isArray(output) &&
      output.length === job.sentences.length &&
      output.every((s) => typeof s === 'string' && s.trim())
    ) {
      job.resolve(output)
    } else {
      this.disconnect()
      job.reject(Error(failure))
    }
    this.pump()
  }
  private spawn() {
    const child = utilityProcess.fork(path.join(__dirname, 'local-worker.cjs'), [], {
      serviceName: '巡星本地翻译',
      stdio: 'ignore'
    })
    this.worker = child
    child.on('message', (data) => {
      if (child === this.worker && data?.id === this.active?.id) this.finish(data.translations)
    })
    child.once('exit', () => {
      if (child !== this.worker) return
      this.worker = undefined
      this.finish()
    })
    child.once('error', () => {
      if (child === this.worker) this.finish()
    })
    return child
  }
  private pump() {
    if (this.stopped || this.active) return
    clearTimeout(this.timer)
    const next = this.queue.shift()
    if (!next) {
      if (this.worker) this.timer = setTimeout(() => this.disconnect(), 60000)
      return
    }
    this.active = next
    try {
      const worker = this.worker || this.spawn()
      this.timer = setTimeout(() => this.finish(), 45000)
      worker.postMessage({ id: next.id, sentences: next.sentences })
    } catch {
      this.finish()
    }
  }
  stop() {
    this.stopped = true
    this.disconnect()
    if (this.active) this.active.reject(Error('应用正在退出'))
    this.active = undefined
    for (const task of this.queue.splice(0)) task.reject(Error('应用正在退出'))
  }
}
