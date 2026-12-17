import https from 'node:https'
import dns from 'node:dns'
import net from 'node:net'
import { gunzipSync, inflateSync, brotliDecompressSync } from 'node:zlib'

import { publicUrl, isPublicIP } from '../../src/domain/address'
import type { Result, ReqOptions } from '../../src/domain/transport'
export * from '../../src/domain/transport'
export * from '../../src/domain/address'
const lookup: net.LookupFunction = (hostname, options, done) => {
  dns.lookup(hostname, { all: true, verbatim: false }, (err, list) => {
    if (err) {
      done(err, '', 4)
      return
    }
    const filtered = list.filter((x) => isPublicIP(x.address))
    if (!filtered.length) {
      done(Object.assign(Error('未找到公开地址'), { code: 'LOCAL_ADDR' }), '', 4)
      return
    }
    if ((options as any).all) {
      done(null, filtered)
      return
    }
    done(null, filtered[0].address, filtered[0].family)
  })
}
export async function request(address: string, opts: ReqOptions = {}): Promise<Result> {
  const url = publicUrl(address)
  const start = Date.now()
  const cap = opts.cap ?? 4000000,
    timeout = opts.timeout ?? 15500,
    post = typeof opts.body === 'string'
  const remaining = opts.redirects ?? 3
  return new Promise((resolve, reject) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeout)
    const end = () => clearTimeout(timer)
    const req = https.request(
      url,
      {
        method: post ? 'POST' : 'GET',
        lookup,
        signal: opts.signal ? AbortSignal.any([controller.signal, opts.signal]) : controller.signal,
        headers: {
          'User-Agent': 'TideAI/1.0 (RSS Reader; Windows)',
          'Accept-Encoding': 'gzip, br, deflate',
          Accept: '*/*',
          ...(post ? { 'Content-Length': Buffer.byteLength(opts.body!) } : {}),
          ...opts.headers
        }
      },
      (res) => {
        const code = res.statusCode || 0
        if (code >= 300 && code < 400 && code !== 304) {
          res.destroy()
          end()
          if (post || !res.headers.location || remaining <= 0) return reject(Error('重定向被拒绝'))
          try {
            const next = publicUrl(res.headers.location, address)
            const left = timeout - (Date.now() - start)
            if (left < 100) return reject(Error('请求超时'))
            resolve(
              request(next.href, {
                ...opts,
                headers: next.origin === url.origin ? opts.headers : undefined,
                timeout: left,
                redirects: remaining - 1
              })
            )
          } catch (error) {
            reject(error)
          }
          return
        }
        if (code !== 304 && (code < 200 || code >= 300)) {
          res.destroy()
          end()
          const reason =
            code === 429
              ? '请求过于频繁'
              : code === 401 || code === 403
                ? '访问被拒绝'
                : code === 404
                  ? '地址不存在'
                  : '服务暂时不可用'
          reject(Error('HTTP ' + code + ' · ' + reason))
          return
        }
        let total = 0
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => {
          total += c.length
          if (total > cap) {
            res.destroy()
            end()
            reject(Error('内容超过大小限制'))
            return
          }
          chunks.push(c)
        })
        res.on('error', () => {
          end()
          reject(Error('数据接收中断'))
        })
        res.on('end', () => {
          end()
          try {
            let data: Buffer = Buffer.concat(chunks)
            const opt = { maxOutputLength: cap }
            if (data.length)
              switch (res.headers['content-encoding']) {
                case 'gzip':
                  data = gunzipSync(data, opt)
                  break
                case 'br':
                  data = brotliDecompressSync(data, opt)
                  break
                case 'deflate':
                  data = inflateSync(data, opt)
                  break
              }
            resolve({
              code,
              data,
              url: url.href,
              mime: res.headers['content-type'] || '',
              etag: res.headers.etag?.slice(0, 256) || '',
              modified: res.headers['last-modified']?.slice(0, 100) || ''
            })
          } catch {
            reject(Error('响应解压失败或过大'))
          }
        })
      }
    )
    req.on('error', (e: NodeJS.ErrnoException) => {
      end()
      const code = e.code || ''
      const message =
        code === 'ABORT_ERR'
          ? '请求超时'
          : code === 'ENOTFOUND' || code === 'EAI_AGAIN'
            ? '无法解析域名'
            : code === 'LOCAL_ADDR'
              ? '仅允许公开网站'
              : /TLS|CERT|SSL/.test(code)
                ? '证书验证失败'
                : '网络连接失败'
      reject(new Error(message))
    })
    req.end(opts.body)
  })
}
