// View preferences are best-effort. A read-only or restricted WebView profile
// must still be able to display the news database and change layout in memory.
export function readChoice(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
export function rememberChoice(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

// The initial palette is available before the native bridge or the database.
export const appearanceKey = 'blink.appearance'
export function startupAppearance() {
  const saved = readChoice(appearanceKey)
  return { dark: saved?.startsWith('dark') ?? false, motion: saved?.endsWith('yes') ?? false }
}
