import { QiekjAuthError, qiekjApi, qiekjIsOk, qiekjMessage, setQiekjClientToken } from './client'

export function isValidPhone(phone: string): boolean {
  return /^1\d{10}$/.test(phone.trim())
}

export async function sendQiekjSmsCode(phone: string): Promise<void> {
  const p = phone.trim()
  if (!isValidPhone(p)) throw new Error('请输入 11 位手机号')
  const env = await qiekjApi.sendCode(p)
  if (!qiekjIsOk(env)) throw new Error(qiekjMessage(env, '验证码发送失败'))
}

export interface QiekjLoginResult {
  token: string
  balance: string | null
  hasVip: boolean
  /** 账号绑定的手机号（/user/info 返回；短信登录时由输入框提供） */
  phone?: string
}

export async function loginQiekjBySms(phone: string, verify: string): Promise<QiekjLoginResult> {
  const p = phone.trim()
  const code = verify.trim()
  if (!isValidPhone(p)) throw new Error('请输入 11 位手机号')
  if (!code) throw new Error('请输入短信验证码')
  const env = await qiekjApi.login(p, code)
  if (!qiekjIsOk(env) || !env.data || !env.data.token) {
    throw new Error(qiekjMessage(env, '登录失败'))
  }
  const token = String(env.data.token).trim()
  setQiekjClientToken(token)
  const balance = env.data.balance !== undefined && env.data.balance !== null ? String(env.data.balance) : null
  return { token, balance, hasVip: env.data.hasVip === true }
}

/**
 * Token 登录：粘贴「查看 Token」得到的 token，先调用 /user/info 向服务端确认 token 仍然有效。
 * 校验失败时清空客户端内存中的 token（调用方负责恢复原状态）。
 */
export async function loginQiekjByToken(token: string): Promise<QiekjLoginResult> {
  const t = (token ?? '').replace(/\s+/g, '')
  if (!t) throw new Error('请粘贴胖乖生活 Token')
  setQiekjClientToken(t)
  try {
    const info = await qiekjApi.userInfo()
    if (!qiekjIsOk(info)) throw new Error(qiekjMessage(info, 'Token 无效或已过期，请重新获取'))
    const data = info.data || {}
    const rawBalance = data.balance
    const balance = rawBalance !== undefined && rawBalance !== null && String(rawBalance).trim() !== ''
      ? String(rawBalance)
      : null
    const phone = data.phone !== undefined && data.phone !== null ? String(data.phone) : ''
    return { token: t, balance, hasVip: data.hasVip === true, phone }
  } catch (e) {
    setQiekjClientToken('')
    if (e instanceof QiekjAuthError) throw new Error('Token 无效或已过期，请重新获取')
    throw e
  }
}

/** 退出登录时清空客户端内存中的 token */
export function clearQiekjClientToken(): void {
  setQiekjClientToken('')
}