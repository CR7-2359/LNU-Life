import { ApiError, requestJson, type QueryValue } from '../shared/request'
import { qzxyEncryptPassword, qzxySmsSecret } from '../shared/crypto'
import type {
  QzxyAccountInfo,
  QzxyBillItem,
  QzxyCampusInfo,
  QzxyConsumeResult,
  QzxyDeviceInfo,
  QzxyDownRateResult,
  QzxyEnvelope,
  QzxyLoginData,
  QzxyOrderStatus,
  QzxyProjectInfo,
  QzxySession,
  QzxyWallet
} from './types'

export const QZXY_BASE = 'https://v3-api.china-qzxy.cn'

const CONFIG_KEYS = [
  'module_list', 'advertise_type', 'question_list', 'service_phone_list',
  'banner_list_app', 'activity_list_app', 'aliCard_popup_config'
].join(',')

/** 登录会话失效（被挤下线 / token 过期） */
export class QzxyAuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'QzxyAuthError'
  }
}

let currentSession: QzxySession | null = null

export function setQzxyClientSession(session: QzxySession | null): void {
  currentSession = session
}

export function getQzxyClientSession(): QzxySession | null {
  return currentSession
}

/** 每个趣智校园请求都要附带的认证参数（GET 放 query，POST 放 form） */
export function qzxyAuthFields(session: QzxySession): Record<string, string> {
  return {
    loginCode: session.loginCode,
    userId: session.userId,
    accountId: session.accountId,
    projectId: session.projectId,
    telephone: session.telephone,
    telPhone: session.telephone,
    phoneSystem: 'android',
    version: '6.5.28'
  }
}

/** 服务端“被挤下线”的文案特征 */
export function isKickMessage(message?: string | null): boolean {
  if (!message) return false
  return ['登录', 'token', '失效', '过期', '认证', '未登录', '请重新'].some(k => message.includes(k))
}

export function qzxyMessage(env: QzxyEnvelope<any> | null | undefined, fallback = '请求失败'): string {
  return (env && (env.errorMessage || env.msg || env.message)) || fallback
}

async function call<T>(
  method: 'GET' | 'POST',
  path: string,
  params: Record<string, QueryValue> = {},
  auth = true
): Promise<QzxyEnvelope<T>> {
  const query: Record<string, QueryValue> = {}
  const form: Record<string, QueryValue> = {}
  const headers: Record<string, string> = {}

  if (auth) {
    if (!currentSession) throw new QzxyAuthError('请先登录趣智校园账号')
    const session = currentSession
    params = { ...params, ...qzxyAuthFields(session) }
    headers['Config-Project'] = session.projectId
    headers['Config-Keys'] = CONFIG_KEYS
  }

  if (method === 'GET') Object.assign(query, params)
  else Object.assign(form, params)

  let env: QzxyEnvelope<T>
  try {
    env = await requestJson<QzxyEnvelope<T>>(QZXY_BASE + path, { method, query, form, headers })
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      throw new QzxyAuthError('登录状态已失效，请重新登录')
    }
    throw e
  }
  if (!env || typeof env !== 'object') {
    throw new ApiError('趣智校园返回数据异常')
  }
  if (auth && env.success === false && isKickMessage(env.errorMessage || env.msg)) {
    throw new QzxyAuthError(env.errorMessage || env.msg || '登录状态已失效，请重新登录')
  }
  return env
}

export const qzxyApi = {
  /** 发送短信验证码（无需登录） */
  sendSmsCode(phone: string) {
    return call<null>('GET', '/user/verification/code/get', {
      telephone: phone,
      typeId: 3,
      platform: 1,
      secret: qzxySmsSecret(phone)
    }, false)
  },

  /** 短信验证码登录（未注册手机号自动注册） */
  smsLogin(phone: string, smsCode: string) {
    return call<QzxyLoginData>('POST', '/user/registerAndLogin', {
      telephone: phone,
      smsCode,
      type: 5,
      phoneSystem: 'android',
      version: '6.5.28'
    }, false)
  },

  /** 密码登录（密码 MD5 取后 10 位大写） */
  passwordLogin(phone: string, passwordPlain: string) {
    return call<QzxyLoginData>('POST', '/user/login', {
      telephone: phone,
      password: qzxyEncryptPassword(passwordPlain),
      phoneSystem: 'android',
      type: 0,
      version: '6.5.28'
    }, false)
  },

  deviceInfoByMac(mac: string) {
    return call<QzxyDeviceInfo>('GET', '/device/info/mac', { macAddress: mac })
  },

  /** 按设备 ID 查询设备详情（账单里的 deviceId 可直接查，返回 snCode / macAddress 等） */
  deviceInfoById(deviceId: string | number) {
    return call<QzxyDeviceInfo>('GET', '/device/info/id', { deviceId })
  },

  /** 查询设备上进行中的订单 */
  queryUsing(snCode: string) {
    return call<QzxyOrderStatus>('POST', '/order/tcpDevice/query/rateOrder/using', { xfModel: 0, snCode })
  },

  /** 开始洗澡（下发开阀） */
  downRate(snCode: string) {
    return call<QzxyDownRateResult>('POST', '/order/tcpDevice/downRate/rateOrder', { xfModel: 0, snCode })
  },

  /** 开阀结果确认（拿到 orderNo） */
  downRateResult(snCode: string) {
    return call<QzxyDownRateResult>('POST', '/order/tcpDevice/query/downRateResult', { snCode })
  },

  /** 停止洗澡 */
  closeOrder(snCode: string, orderNo: string) {
    return call<null>('POST', '/order/tcpDevice/closeOrder', { snCode, orderNo })
  },

  /** 消费结果查询（consumeMoney 单位：厘） */
  consumeResult(snCode: string, orderNo: string) {
    return call<QzxyConsumeResult>('POST', '/order/consumeOrder/result/query', { snCode, orderNo })
  },

  /** 账单列表（consumeMoney 单位：元，字符串） */
  billList(month: string) {
    return call<QzxyBillItem[]>('GET', '/order/query/account/bill/list', { month, billRequestType: 2 })
  },

  accountInfo() {
    return call<QzxyAccountInfo>('GET', '/account/info')
  },

  wallet() {
    return call<QzxyWallet>('GET', '/account/wallet')
  },

  /** 一卡通真实余额（必须带 telPhone） */
  campusInfo() {
    return call<QzxyCampusInfo>('GET', '/settlement/campus/userInfo')
  },

  projectInfo() {
    return call<QzxyProjectInfo>('GET', '/project/info/triple')
  }
}