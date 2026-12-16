import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Chromium leaves "~" in a Windows short name. Node may serialize it as "%7E".
// Compare the local file names while continuing to reject all other documents.
export function isReaderDocument(frameUrl: string, documentPath: string): boolean {
  try {
    const url = new URL(frameUrl)
    if (url.protocol !== 'file:' || url.host || url.search || url.hash) return false
    return path.normalize(fileURLToPath(url)) === path.normalize(documentPath)
  } catch {
    return false
  }
}
