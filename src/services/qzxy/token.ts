import type { QzxySession } from './types'

/**
 * 趣智校园没有单一的 token 字段：会话由 loginCode / userId / accountId / projectId / telephone 共同组成。
 * 「查看 Token」把这 5 个字段打包成一段 JSON 文本；「Token 登录」再把它解析回会话，方便在设备间迁移登录态。
 */
export type QzxyTokenFields = Pick<QzxySession, 'loginCode' | 'userId' | 'accountId' | 'projectId' | 'telephone'>

export function encodeQzxyToken(session: QzxyTokenFields): string {
  return JSON.stringify({
    loginCode: session.loginCode,
    userId: session.userId,
    accountId: session.accountId,
    projectId: session.projectId,
    telephone: session.telephone
  })
}

function pick(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const v = obj[key]
    if (typeof v === 'string' || typeof v === 'number') {
      const s = String(v).trim()
      if (s) return s
    }
  }
  return ''
}

function parseObject(text: string): Record<string, unknown> | null {
  if (text.startsWith('{')) {
    try {
      let v: unknown = JSON.parse(text)
      if (typeof v === 'string') v = JSON.parse(v)
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
    } catch {
      return null
    }
    return null
  }
  if (text.includes('=')) {
    // 兼容 URL 查询串：loginCode=...&userId=...&accountId=...&projectId=...&telephone=...
    const q: Record<string, string> = {}
    for (const part of text.split('&')) {
      const i = part.indexOf('=')
      if (i <= 0) continue
      const key = part.slice(0, i).trim()
      const rawVal = part.slice(i + 1).trim()
      let val = rawVal
      try {
        val = decodeURIComponent(rawVal)
      } catch {
        // 保留原值
      }
      if (key) q[key] = val
    }
    return q
  }
  return null
}

/** 解析「查看 Token」复制出的文本；格式不对或字段缺失时抛出可直接展示给用户的错误 */
export function parseQzxyToken(raw: string): QzxyTokenFields {
  const text = (raw ?? '').trim()
  if (!text) throw new Error('请粘贴趣智校园 Token')
  const obj = parseObject(text)
  if (!obj) {
    throw new Error('Token 格式不正确：趣智校园 Token 是从「我的 → 查看 Token」复制的整段文本（包含 loginCode 等字段）')
  }
  const loginCode = pick(obj, ['loginCode', 'login_code'])
  const userId = pick(obj, ['userId', 'user_id'])
  const accountId = pick(obj, ['accountId', 'account_id'])
  const projectId = pick(obj, ['projectId', 'project_id'])
  const telephone = pick(obj, ['telephone', 'telPhone', 'tel_phone', 'phone'])
  const missing: string[] = []
  if (!loginCode) missing.push('loginCode')
  if (!userId) missing.push('userId')
  if (!accountId) missing.push('accountId')
  if (!projectId) missing.push('projectId')
  if (!telephone) missing.push('telephone')
  if (missing.length > 0) {
    throw new Error('Token 缺少字段：' + missing.join('、') + '。请从「我的 → 查看 Token」复制完整内容')
  }
  if (!/^1\d{10}$/.test(telephone)) throw new Error('Token 中的手机号格式不正确，请重新复制')
  if (projectId === '0') throw new Error('Token 中的 projectId 无效，请重新复制')
  return { loginCode, userId, accountId, projectId, telephone }
}