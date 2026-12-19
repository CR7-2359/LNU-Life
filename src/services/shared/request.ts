import Taro from '@tarojs/taro'

/** 统一的 HTTP 错误对象：网络错误 code='NETWORK'，HTTP 错误 code='HTTP_<status>' */
export class ApiError extends Error {
  code?: number | string
  status?: number
  raw?: unknown

  constructor(message: string, opts: { code?: number | string; status?: number; raw?: unknown } = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = opts.code
    this.status = opts.status
    this.raw = opts.raw
  }
}

export type QueryValue = string | number | boolean | null | undefined

export function encodeForm(fields: Record<string, QueryValue>): string {
  const parts: string[] = []
  for (const key of Object.keys(fields)) {
    const value = fields[key]
    if (value === null || value === undefined) continue
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  }
  return parts.join('&')
}

export interface RequestOptions {
  method?: 'GET' | 'POST'
  query?: Record<string, QueryValue>
  form?: Record<string, QueryValue>
  json?: Record<string, unknown>
  headers?: Record<string, string>
  timeout?: number
}

/**
 * 发送请求并解析 JSON。使用 Taro.request，H5 与小程序共用。
 *  - 网络失败 / 超时 → 抛出 ApiError(code: 'NETWORK')
 *  - 非 2xx → 抛出 ApiError(code: 'HTTP_<status>')，尽量携带解析后的 body
 */
export async function requestJson<T = any>(url: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? 'POST'
  let fullUrl = url
  const header: Record<string, string> = { ...(opts.headers ?? {}) }
  let body: string | undefined

  if (method === 'GET') {
    if (opts.query) {
      const qs = encodeForm(opts.query)
      if (qs) fullUrl += (fullUrl.includes('?') ? '&' : '?') + qs
    }
  } else {
    if (opts.query) {
      const qs = encodeForm(opts.query)
      if (qs) fullUrl += (fullUrl.includes('?') ? '&' : '?') + qs
    }
    if (opts.json !== undefined) {
      body = JSON.stringify(opts.json)
      if (!header['content-type'] && !header['Content-Type']) {
        header['content-type'] = 'application/json;charset=UTF-8'
      }
    } else {
      body = encodeForm(opts.form ?? {})
      if (!header['content-type'] && !header['Content-Type']) {
        header['content-type'] = 'application/x-www-form-urlencoded;charset=UTF-8'
      }
    }
  }

  let res: Taro.request.SuccessCallbackResult<any>
  try {
    res = await Taro.request({
      url: fullUrl,
      method,
      header,
      data: body,
      timeout: opts.timeout ?? 20000,
      // H5 端 Taro.request 在 dataType='other' 时会把 res.data 置为 null；统一用 'text' 取原始文本，再由下面 JSON.parse（H5 / 小程序一致）
      dataType: 'text'
    })
  } catch (e: any) {
    throw new ApiError('网络异常，请检查网络后重试', { code: 'NETWORK', raw: e })
  }

  let data: any = res.data
  if (typeof data === 'string') {
    const text = data.trim()
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        // 非 JSON 响应保留原文
      }
    }
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    const msg = (data && (data.errorMessage || data.message || data.msg)) || `请求失败（HTTP ${res.statusCode}）`
    throw new ApiError(String(msg), { code: `HTTP_${res.statusCode}`, status: res.statusCode, raw: data })
  }

  return data as T
}