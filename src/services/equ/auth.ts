import { equApi, equMessage, isEquSuccess, setEquClientSession } from './client'
import type { EquEnvelope, EquLoginData, EquSession, EquUserDetail } from './types'

function extractToken(env: EquEnvelope<EquLoginData> | null | undefined): string {
  if (!env || typeof env !== 'object') return ''
  const data = env.data
  const dataToken = data && typeof data === 'object' ? data.token : ''
  // 线上 LoginMobile 把 token 放在响应顶层；兼容旧结构 data.token。
  return String(env.token ?? dataToken ?? '').trim()
}

/** 手机号 + 密码登录 e趣联 */
export async function loginEquByMobile(telephone: string, password: string): Promise<EquSession> {
  const env = await equApi.loginMobile(telephone.trim(), password)
  if (!isEquSuccess(env)) {
    throw new Error(equMessage(env, '登录失败，请检查手机号或密码'))
  }
  const data = (env.data ?? {}) as EquLoginData
  const token = extractToken(env)
  if (!token) {
    throw new Error('登录响应缺少 token')
  }
  const session: EquSession = {
    token,
    telephone: String(data.telephone ?? telephone.trim()),
    userId: data.user_id ?? data.id,
    projectId: data.project_id,
    name: String(data.real_name ?? data.name ?? '').trim() || undefined
  }
  setEquClientSession(session)
  return session
}

/** 使用已有 Token 登录 e趣联，并拉取用户资料校验有效性 */
export async function loginEquByToken(rawToken: string): Promise<{ session: EquSession; detail: EquUserDetail | null }> {
  const token = rawToken.trim()
  if (!token) throw new Error('请粘贴 Token')

  const tempSession: EquSession = { token }
  setEquClientSession(tempSession)
  try {
    const detail = await fetchEquUserDetail()
    const session: EquSession = {
      token,
      telephone: String(detail?.telephone ?? detail?.mobile ?? '').trim() || undefined,
      userId: detail?.user_id ?? detail?.id,
      projectId: detail?.project_id,
      name: String(detail?.real_name ?? detail?.nickname ?? detail?.name ?? '').trim() || undefined
    }
    setEquClientSession(session)
    return { session, detail }
  } catch (e) {
    setEquClientSession(null)
    throw e
  }
}

/** 获取当前登录用户的详细资料 */
export async function fetchEquUserDetail(): Promise<EquUserDetail | null> {
  const env = await equApi.getUserDetailInfo()
  if (!isEquSuccess(env)) {
    throw new Error(equMessage(env, '获取用户信息失败'))
  }
  return (env.data ?? null) as EquUserDetail | null
}
