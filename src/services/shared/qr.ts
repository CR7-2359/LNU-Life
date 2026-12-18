/**
 * 二维码 / 设备码解析。
 *
 * 趣智校园热水器贴纸：`KLCXKJ-Water,W,<12位十六进制MAC>`（也可能直接是 12 位 MAC / 带冒号）
 * 胖乖生活洗衣机二维码：`https://h5.qiekj.com/skip?Company=qiekj&CommunicateType=1&Ver=4&NQT=<uuid>`
 */

export interface QzxyScan {
  /** 12 位大写十六进制（无分隔，用于 /device/info/mac 查询） */
  serial: string
  /** 带冒号的 MAC 展示形式：AA:BB:CC:DD:EE:FF */
  macColon: string
}

export function normalizeHex12(raw: string): string | null {
  const cleaned = raw.replace(/[^0-9a-zA-Z]/g, '').toUpperCase()
  return /^[0-9A-F]{12}$/.test(cleaned) ? cleaned : null
}

export function parseQzxyQr(raw: string): QzxyScan | null {
  const text = (raw ?? '').trim()
  if (!text) return null
  const last = text.substring(text.lastIndexOf(',') + 1).trim()
  let serial = normalizeHex12(last)
  if (!serial) serial = normalizeHex12(text)
  if (!serial) return null
  return { serial, macColon: serial.match(/../g)!.join(':') }
}

/** /device/info/mac 查询时依次尝试的候选（原样优先，然后小写 / 带冒号） */
export function qzxyLookupCandidates(serial: string): string[] {
  const s = normalizeHex12(serial)
  if (!s) return [serial]
  const colon = s.match(/../g)!.join(':')
  const list = [s, s.toLowerCase(), colon, colon.toLowerCase()]
  return Array.from(new Set(list))
}

const QIEKJ_ALLOWED_KEYS: Record<string, string> = {
  NQT: 'NQT',
  COMPANY: 'Company',
  COMMUNICATETYPE: 'CommunicateType',
  VER: 'Ver',
  KEEPUSING: 'keepUsing'
}

function parseQueryPairs(query: string, out: Record<string, string>) {
  for (const pair of query.split('&')) {
    if (!pair) continue
    const idx = pair.indexOf('=')
    if (idx <= 0) continue
    const key = pair.slice(0, idx)
    const value = pair.slice(idx + 1)
    const mapped = QIEKJ_ALLOWED_KEYS[key.toUpperCase()]
    if (mapped && value) out[mapped] = decodeURIComponent(value)
  }
}

/**
 * 解析胖乖洗衣机二维码 → `/goods/scan/v2` 的表单字段。
 * 与 pangguai-ios 的 scanFields 一致：保留 NQT / Company / CommunicateType / Ver / keepUsing。
 * 无法解析出上述字段时返回 null（由调用方决定是否按裸码处理）。
 */
export function parseQiekjQr(raw: string): Record<string, string> | null {
  const text = (raw ?? '').trim()
  if (!text) return null
  const out: Record<string, string> = {}
  const q = text.indexOf('?')
  if (/^https?:\/\//i.test(text) && q >= 0) {
    parseQueryPairs(text.slice(q + 1).split('#')[0], out)
  } else if (text.includes('=')) {
    parseQueryPairs(text.replace(/^\?/, ''), out)
  }
  if (Object.keys(out).length > 0) return out
  return null
}

/** 手输/扫码得到的模型：优先按 URL 解析，解析不出则把原文当作 NQT 尝试 */
export function qiekjScanCandidates(raw: string): Record<string, string>[] {
  const text = (raw ?? '').trim()
  if (!text) return []
  const parsed = parseQiekjQr(text)
  if (parsed && parsed.NQT) return [parsed]
  // 未识别的二维码/手输：先当 NQT（二维码里的机器码），再当 SN 尝试
  return [{ NQT: text }, { SN: text }]
}