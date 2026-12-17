function ipFamily(host: string) {
  if (host.includes(':')) return 6
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && host.split('.').every((n) => Number(n) <= 255)) return 4
  return 0
}
export function publicUrl(value: string, base?: string): URL {
  if (typeof value !== 'string' || !value || value.length > 4096 || /[\u0000-\u001f\\]/.test(value))
    throw Error('链接无效')
  let url: URL
  try {
    url = new URL(value, base)
  } catch {
    throw Error('请输入完整的 HTTPS 地址')
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password)
    throw Error('仅支持标准 HTTPS 地址')
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (
    !host.includes('.') ||
    host.includes(':') ||
    ipFamily(host) ||
    /(?:^|\.)(?:localhost|local|internal|test|home|lan|invalid|onion|localdomain)$/.test(host)
  )
    throw Error('仅支持公开网站域名')
  return url
}
export function httpLink(value: string, base?: string): string {
  try {
    if (!value?.trim()) return ''
    let s = value.trim()
    if (/^http:\/\//i.test(s)) s = 'https:' + s.slice(5)
    return publicUrl(s, base).href
  } catch {
    return ''
  }
}
export function isPublicIP(ip: string): boolean {
  if (ipFamily(ip) === 6)
    return /^[23][0-9a-f]{3}:/i.test(ip) && !/^2001:(?:0:|db8:|10:)/i.test(ip) && !/^2002:/i.test(ip)
  if (ipFamily(ip) !== 4) return false
  const [a, b, c] = ip.split('.').map(Number)
  // Some Windows networks route public hostnames through a transparent DNS proxy.
  // Hostname verification and TLS certificate checks are always on.
  return !(
    a === 10 ||
    a === 0 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
    (a === 203 && b === 0 && c === 113) ||
    (a === 198 && b === 51 && c === 100)
  )
}
