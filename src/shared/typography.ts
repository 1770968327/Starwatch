export const fontDefaults = {
  chineseFont: 'LXGW 975 Yuan SC',
  latinFont: 'Nunito',
  uiSize: 14,
  newsSize: 16,
  readerSize: 17
}
export type Typography = typeof fontDefaults
export const fontSizes = {
  uiSize: { label: '界面字号', min: 12, max: 17 },
  newsSize: { label: '新闻标题', min: 14, max: 22 },
  readerSize: { label: '文章正文', min: 14, max: 28 }
} as const
export type SizeKey = keyof typeof fontSizes
// Store a single family name per script. CSS rules, paths and URLs are not font names.
export function validFamily(s: unknown): s is string {
  return (
    typeof s === 'string' &&
    s.length <= 96 &&
    s === s.trim() &&
    /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()&+-]*$/u.test(s)
  )
}

export function typography(raw: Partial<Typography> & { font?: unknown; typeface?: unknown }): Typography {
  const system = raw.typeface === 'system',
    large = raw.font === 'large'
  function size(key: SizeKey, initial = fontDefaults[key]) {
    const v = raw[key],
      { min, max } = fontSizes[key]
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : initial
  }
  return {
    chineseFont: validFamily(raw.chineseFont)
      ? raw.chineseFont
      : system
        ? 'system'
        : fontDefaults.chineseFont,
    latinFont: validFamily(raw.latinFont) ? raw.latinFont : system ? 'system' : fontDefaults.latinFont,
    uiSize: size('uiSize'),
    newsSize: size('newsSize', large ? 18 : fontDefaults.newsSize),
    readerSize: size('readerSize', large ? 20 : fontDefaults.readerSize)
  }
}
