import { sync } from './bridge'
export function createHash(_type: 'sha256') {
  let data = ''
  return {
    update(text: string) {
      data += text
      return this
    },
    digest(_mode: 'hex') {
      return sync('hash', data)
    }
  }
}
export function randomUUID() {
  return sync('uuid')
}
