import { QzxyAuthError, qzxyApi, qzxyMessage, setQzxyClientSession } from './client'
import { parseQzxyToken } from './token'
import type { QzxyLoginData, QzxySession } from './types'

export function isValidPhone(phone: string): boolean {
  return /^1\d{10}$/.test(phone.trim())
}

export function buildQzxySession(data: QzxyLoginData | null | undefined, phone: string): QzxySession {
  const loginCode = String(data?.loginCode ?? '').trim()
  const userId = String(data?.userId ?? '').trim()
  const account = data?.userAccount
  const accountId = String(account?.accountId ?? '').trim()
  const projectId = String(account?.projectId ?? '').trim()
  if (!loginCode || !userId || !accountId || !projectId || projectId === '0') {
    throw new Error('登录响应缺少必要字段，请稍后重试')
  }
  return {
    loginCode,
    userId,
    accountId,
    projectId,
    telephone: phone,
    name: account?.name ?? undefined
  }
}

export async function sendQzxySmsCode(phone: string): Promise<void> {
  const p = phone.trim()
  if (!isValidPhone(p)) throw new Error('请输入 11 位手机号')
  const env = await qzxyApi.sendSmsCode(p)
  if (!env.success) throw new Error(qzxyMessage(env, '验证码发送失败'))
}

export async function loginQzxyBySms(phone: string, smsCode: string): Promise<QzxySession> {
  const p = phone.trim()
  const code = smsCode.trim()
  if (!isValidPhone(p)) throw new Error('请输入 11 位手机号')
  if (!code) throw new Error('请输入短信验证码')
  const env = await qzxyApi.smsLogin(p, code)
  if (!env.success || !env.data) throw new Error(qzxyMessage(env, '登录失败'))
  const session = buildQzxySession(env.data, p)
  setQzxyClientSession(session)
  return session
}

export async function loginQzxyByPassword(phone: string, password: string): Promise<QzxySession> {
  const p = phone.trim()
  if (!isValidPhone(p)) throw new Error('请输入 11 位手机号')
  if (!password) throw new Error('请输入密码')
  const env = await qzxyApi.passwordLogin(p, password)
  if (!env.success || !env.data) throw new Error(qzxyMessage(env, '登录失败'))
  const session = buildQzxySession(env.data, p)
  setQzxyClientSession(session)
  return session
}

/**
 * Token 登录：粘贴「查看 Token」得到的整段文本（loginCode 等 5 个字段），
 * 先调用 /account/info 向服务端确认 loginCode 仍然有效，失败时不保留会话。
 */
export async function loginQzxyByToken(token: string): Promise<QzxySession> {
  const fields = parseQzxyToken(token)
  const session: QzxySession = { ...fields }
  setQzxyClientSession(session)
  try {
    const env = await qzxyApi.accountInfo()
    if (!env.success) throw new Error(qzxyMessage(env, 'Token 无效或已过期，请重新获取'))
  } catch (e) {
    setQzxyClientSession(null)
    if (e instanceof QzxyAuthError) throw new Error('Token 无效或已过期，请重新获取')
    throw e
  }
  return session
}