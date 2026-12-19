import { ApiError, requestJson } from '../shared/request'
import { md5 } from '../shared/crypto'
import type { EquEnvelope, EquSession } from './types'

export const EQU_BASE = 'https://gateway.lwtec.net'

/**
 * e趣联 MD5 签名固定盐（客户端请求签名常量）。
 */
export let EQU_SIGN_SALT = '1qaz*IK<@'

export function setEquSignSalt(salt: string): void {
  EQU_SIGN_SALT = salt
}

/** 登录会话失效（code === 1 或 HTTP 401/403） */
export class EquAuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EquAuthError'
  }
}

let currentSession: EquSession | null = null

export function setEquClientSession(session: EquSession | null): void {
  currentSession = session
}

export function getEquClientSession(): EquSession | null {
  return currentSession
}

export function equMessage(env: EquEnvelope<unknown> | null | undefined, fallback = '请求失败'): string {
  return (env && (env.msg || env.message)) || fallback
}

export function isEquSuccess(env: EquEnvelope<unknown> | null | undefined): boolean {
  if (!env || typeof env !== 'object') return false
  return env.code === 200 || env.ret === 200
}

/**
 * 按 e趣联网关规则计算签名并构造实际发送参数：
 * 1. 过滤空值（保留数字 0，剔除 '' / null / undefined）；对象或数组值 JSON.stringify
 * 2. timestamp（秒级）与非 /notoken 请求的 token 只放请求头，不放进 body/query；
 *    但二者都参与签名。
 * 3. 按 key 字典序拼接为 k=v&k=v...&<salt>，取 MD5 大写。
 *
 * 返回的 payload 是真正发送的 body/query，authHeader 是要合并进请求头的
 * timestamp / token。
 */
export interface EquSignedPayload {
  payload: Record<string, unknown>
  sign: string
  authHeader: Record<string, string>
}

export function buildEquSignedPayload(
  rawParams: Record<string, unknown>,
  options: { token?: string | null; noToken?: boolean; timestamp?: number; salt?: string } = {}
): EquSignedPayload {
  const payload: Record<string, unknown> = {}
  for (const key of Object.keys(rawParams)) {
    const val = rawParams[key]
    if (!val && val !== 0) continue
    payload[key] = typeof val === 'object' && val !== null ? JSON.stringify(val) : val
  }

  // token 只走请求头：/notoken 请求不注入 token，其它请求也避免把 token 再放进 body。
  delete payload.token

  const ts = options.timestamp ?? Math.ceil(Date.now() / 1000)
  const signed: Record<string, unknown> = { ...payload, timestamp: ts }
  const authHeader: Record<string, string> = { timestamp: String(ts) }
  if (!options.noToken && options.token) {
    signed.token = options.token
    authHeader.token = options.token
  }

  const keys = Object.keys(signed).sort()
  const base = keys.map((k) => `${k}=${String(signed[k])}`).join('&')
  const salt = options.salt ?? EQU_SIGN_SALT
  const sign = md5(base ? `${base}&${salt}` : salt).toUpperCase()
  return { payload, sign, authHeader }
}

function defaultDeviceHeaders(): Record<string, string> {
  const isH5 = process.env.TARO_ENV === 'h5'
  return {
    'x-platform': isH5 ? 'h5' : 'devtools',
    'x-channel': isH5 ? 'h5' : 'mp-weixin'
  }
}

async function call<T>(
  method: 'GET' | 'POST',
  rawPath: string,
  params: Record<string, unknown> = {},
  auth = true
): Promise<EquEnvelope<T>> {
  const isNoTokenPath = rawPath.endsWith('/notoken')
  const path = isNoTokenPath ? rawPath.slice(0, -'/notoken'.length) : rawPath
  const noToken = isNoTokenPath || !auth

  let token: string | undefined
  if (!noToken) {
    if (!currentSession?.token) {
      throw new EquAuthError('请先登录 e趣联账号')
    }
    token = currentSession.token
  }

  const { payload, sign, authHeader } = buildEquSignedPayload(params, { token, noToken })
  const headers: Record<string, string> = {
    ...defaultDeviceHeaders(),
    ...authHeader,
    sign
  }

  let env: EquEnvelope<T>
  try {
    env = await requestJson<EquEnvelope<T>>(EQU_BASE + path, {
      method,
      query: method === 'GET' ? (payload as Record<string, string | number | boolean>) : undefined,
      json: method === 'POST' ? payload : undefined,
      headers
    })
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      throw new EquAuthError('登录状态已失效，请重新登录')
    }
    throw e
  }

  if (!env || typeof env !== 'object') {
    throw new ApiError('e趣联返回数据异常')
  }
  if (!noToken && env.code === 1) {
    throw new EquAuthError(equMessage(env, '登录状态已失效，请重新登录'))
  }
  return env
}

export const equApi = {
  /** 手机号 + 密码登录 */
  loginMobile(telephone: string, password: string) {
    return call<any>('POST', '/App/User/LoginMobile/notoken', { telephone, password }, false)
  },

  /** 获取当前用户详细资料 */
  getUserDetailInfo() {
    return call<any>('POST', '/App/User/GetUserDetailInfo', {})
  },

  /** 解析二维码扫描结果 */
  getScanInfo(scanResult: string) {
    return call<any>('POST', '/App/DeviceHelper/GetScanInfo', { scan_result: scanResult })
  },

  /** 获取设备详情 */
  getDeviceInfo(deviceId: string) {
    return call<any>('POST', '/App/DeviceHelper/GetDeviceInfo', { deviceId })
  },

  /** 启动洗浴设备（KlHelper，supplier_id = 1） */
  klWaterMeterStart(snCode: string) {
    return call<any>('POST', '/App/KlHelper/WaterMeterStart', { snCode })
  },

  /** 停止洗浴设备（KlHelper，supplier_id = 1） */
  klWaterMeterStop(snCode: string, orderNo: string | number) {
    return call<any>('POST', '/App/KlHelper/WaterMeterStop', { snCode, orderNo })
  },

  /** 启动洗浴设备（MlHelper，supplier_id = 2） */
  startShower(snCode: string, selTypeId?: string | number) {
    const params: Record<string, unknown> = { snCode }
    if (selTypeId !== undefined && selTypeId !== '') params.selTypeId = selTypeId
    return call<any>('POST', '/App/MlHelper/OrderStart', params)
  },

  /** 停止洗浴设备（MlHelper，supplier_id = 2） */
  stopShower(orderId: string | number) {
    return call<any>('POST', '/App/MlHelper/OrderStop', { orderId })
  },

  /** 查询未支付/进行中订单 */
  getNoPaymentOrder() {
    return call<any>('POST', '/App/Order/GetNoPaymentOrder', {})
  },

  /** 查询最近设备（必须带 category_id，洗澡为 1） */
  getLatestOrder(categoryId = 1) {
    return call<any>('POST', '/App/User/GetLatestOrder', { category_id: categoryId })
  },

  /** 查询我的消费订单（分页参数为 page + limit） */
  getMyConsumerOrder(page = 1, limit = 20) {
    return call<any>('POST', '/App/Order/GetMyConsumerOrder', { page, limit })
  }
}
