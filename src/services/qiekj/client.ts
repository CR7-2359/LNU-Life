import { ApiError, requestJson, type QueryValue } from '../shared/request'
import { sha256 } from '../shared/crypto'
import type {
  QkAstrictBalance,
  QkDeviceDetail,
  QkEnvelope,
  QkPayOption,
  QkRecentDevice,
  QkScanData,
  QkUserInfo
} from './types'

export const QK_BASE = 'https://userapi.qiekj.com'
/** 客户端签名密钥（来自公开客户端 pangguai-ios；所有开源实现都内置此值） */
export const QK_APP_SECRET = 'nFU9pbG8YQoAe1kFh+E7eyrdlSLglwEJeA0wwHB1j5o='
export const QK_VERSION = '1.143.0'
export const QK_VERSION_CODE = '290'
export const QK_PKG = 'com.qiekj.user'
export const QK_CHANNEL = 'android_app'

/** 洗衣机分类码：/goods/latestUsed 只认这个值 */
export const QK_CATEGORY_WASH = 'wash'
/** 余额支付渠道 */
export const QK_PAY_TYPE_WALLET = 2
/** 支付宝支付渠道（prePay 返回 orderStr，可用 alipays:// 拉起支付宝收银台） */
export const QK_PAY_TYPE_ALIPAY = 13

/** 登录态失效（token 过期 / 被登出） */
export class QiekjAuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'QiekjAuthError'
  }
}

/** 上一笔未支付订单挡住了新单（服务端 code 2128） */
export class QiekjUnpaidOrderError extends Error {
  orderNo?: string
  orderId?: string

  constructor(message: string, orderNo?: string, orderId?: string) {
    super(message)
    this.name = 'QiekjUnpaidOrderError'
    this.orderNo = orderNo
    this.orderId = orderId
  }
}

let currentToken = ''

export function setQiekjClientToken(token: string | null): void {
  currentToken = token ?? ''
}

export function getQiekjClientToken(): string {
  return currentToken
}

/**
 * 请求签名：lower_hex(SHA256("appSecret=..&channel=..&timestamp=..&token=..&version=..&<path>"))
 */
export function qiekjSign(path: string, token: string, timestamp: string, version = QK_VERSION): string {
  const raw = 'appSecret=' + QK_APP_SECRET +
    '&channel=' + QK_CHANNEL +
    '&timestamp=' + timestamp +
    '&token=' + token +
    '&version=' + version +
    '&' + path
  return sha256(raw)
}

export function qiekjMessage(env: QkEnvelope<any> | null | undefined, fallback = '请求失败'): string {
  return (env && (env.msg || env.message)) || fallback
}

/**
 * 下单 / 结算预览的 items 字段。
 * 注意 soldType / amount / num 必须是数字（字符串形式会被后台拒绝）；
 * 与 Cleanwash v1.3.2 洗衣下单请求一致。
 */
export function buildTradeItems(goodsId: string, skuId: string) {
  return [{ goodsId: String(goodsId), skuId: String(skuId), soldType: 1, amount: 1, num: 1 }]
}

export function qiekjIsOk(env: QkEnvelope<any> | null | undefined): boolean {
  return !!env && (env.code === 0 || env.code === 200)
}

function isUnauthorizedText(text?: string | null): boolean {
  if (!text) return false
  return ['未登录', '登录已过期', '登录过期', '请重新登录', 'token失效', '授权失效', 'token无效'].some(k => text.includes(k))
}

function isUnauthorized(env: QkEnvelope<any>): boolean {
  if (env.code === 2 || env.code === 401) return true
  if (!qiekjIsOk(env) && (isUnauthorizedText(env.msg) || isUnauthorizedText(env.message))) return true
  return false
}

async function post<T>(
  path: string,
  fields: Record<string, QueryValue> = {},
  opts: { withToken?: boolean } = {}
): Promise<QkEnvelope<T>> {
  const withToken = opts.withToken !== false
  const token = withToken ? currentToken : ''
  const ts = String(Date.now())
  const sign = qiekjSign(path, token, ts)
  const form: Record<string, QueryValue> = { ...fields }
  if (token) form.token = token

  const headers: Record<string, string> = {
    'Authorization': token,
    'Version': QK_VERSION,
    'channel': QK_CHANNEL,
    'phoneBrand': 'iPhone',
    'deviceId': 'ios',
    'timestamp': ts,
    'sign': sign,
    'User-Agent': `QEUser/${QK_VERSION} (${QK_PKG}; build:${QK_VERSION_CODE}; iOS 17.0; userChannel:${QK_CHANNEL}; version:${QK_VERSION})`
  }

  let env: QkEnvelope<T>
  try {
    env = await requestJson<QkEnvelope<T>>(QK_BASE + path, { method: 'POST', form, headers })
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      throw new QiekjAuthError('登录已过期，请重新登录')
    }
    throw e
  }
  if (!env || typeof env !== 'object') {
    throw new ApiError('胖乖生活返回数据异常')
  }
  if (isUnauthorized(env)) {
    throw new QiekjAuthError(env.msg || env.message || '登录已过期，请重新登录')
  }
  return env
}

export const qiekjApi = {
  /** 发送短信验证码（template=1 为登录场景） */
  sendCode(phone: string) {
    return post<null>('/common/sms/sendCode', { phone, template: '1' }, { withToken: false })
  },

  /** 短信验证码登录（/user/reg 同时承担注册与登录） */
  login(phone: string, verify: string) {
    return post<{ token?: string; balance?: string; hasVip?: boolean }>(
      '/user/reg', { channel: QK_CHANNEL, phone, verify }, { withToken: false }
    )
  },

  userInfo() {
    return post<QkUserInfo>('/user/info')
  },

  balance() {
    return post<{ tokenCoin?: string; integral?: string; integralAmount?: string }>('/user/balance')
  },

  astrictList() {
    return post<QkAstrictBalance[]>('/user/astrict/list')
  },

  /** 最近用过的洗衣机（categoryCode=wash） */
  latestDevices() {
    return post<QkRecentDevice[]>('/goods/latestUsed', { categoryCode: QK_CATEGORY_WASH })
  },

  /** 扫描二维码得到的机器码字段原样透传（NQT 等） */
  scan(fields: Record<string, string>) {
    return post<QkScanData>('/goods/scan/v2', fields)
  },

  deviceDetail(goodsId: string) {
    return post<any>('/goods/normal/details', { goodsId })
  },

  skus(goodsId: string) {
    return post<any>('/goods/normal/skus', { goodsId })
  },

  /**
   * 下单：items 为 JSON 字符串（数字字段），promotions 传空串。
   * 2026-12-16 实测：带 oldPromotionId=3482 的促销 JSON 会被服务端拒绝（code=-1「下单异常，请稍后再试」），
   * 传空串即可正常返回 { tradeType, tradeNo, orderId }。
   */
  createTrade(goodsId: string, skuId: string) {
    return post<any>('/trade/create', {
      items: JSON.stringify(buildTradeItems(goodsId, skuId)),
      promotions: ''
    })
  },

  /** 结算预览：返回 realPrice（后台实付价）与 items，用于下单前核对价格 */
  tradePreview(goodsId: string, skuId: string) {
    return post<any>('/trade/preview/v2', {
      items: JSON.stringify(buildTradeItems(goodsId, skuId)),
      promotions: '',
      isAutoSelectPromotion: 0
    })
  },

  /** 下单前设备状态检查：data = { health, msgId, faultDesc } */
  checkDeviceStatus(goodsId: string) {
    return post<{ health?: boolean; msgId?: string | null; faultDesc?: string | null }>(
      '/trade/check_device_status', { goodsId }
    )
  },

  /** 设备握手（msgId 来自 checkDeviceStatus）：data 为 true 表示设备已响应 */
  machineSync(msgId: string) {
    return post<boolean>('/machine/sync', { msgId })
  },

  /** 预支付：零元订单（桶自洁等）在余额支付前也要先调用一次 payType=2, againFlag=1 */
  prePay(orderNo: string, payType: number, againFlag = '') {
    const fields: Record<string, QueryValue> = { orderNo, payType: String(payType) }
    if (againFlag) fields.againFlag = againFlag
    return post<any>('/pay/unify/prePay', fields)
  },


  /** 余额支付（payType=2） */
  payWithBalance(orderNo: string) {
    return post<any>('/pay/unify/pay', { orderNo, payType: String(QK_PAY_TYPE_WALLET) })
  },

  /** 查询订单是否已支付：data 为布尔。payType 默认余额（2）；微信支付回查传 32 */
  payStatus(orderNo: string, payType: number = QK_PAY_TYPE_WALLET) {
    return post<boolean>('/order/pay_status', { orderNo, payType: String(payType) })
  },

  /** 订单详情（回查微信支付结果、判断订单是否已支付/已失效） */
  orderDetail(orderNo: string, orderId?: string) {
    return post<any>('/order/detail', orderId ? { orderNo, orderId } : { orderNo })
  },

  /** 设备当前开通的支付渠道（返回 [{ payType, payTypeName, defaultFlag }]） */
  availablePayTypes(fields: { goodsId: string; shopId: string; orgId: string; imei: string; categoryCode: string }) {
    return post<QkPayOption[]>('/pay/ticket/getAvailablePayTypeList', {
      goodsId: fields.goodsId,
      shopId: fields.shopId,
      orgId: fields.orgId,
      imei: fields.imei,
      categoryCode: fields.categoryCode
    })
  },

  orders(page = 1, pageSize = 30) {
    return post<any>('/order/list', { page: String(page), pageSize: String(pageSize), orderStatus: '' })
  },

  cancelOrder(orderId: string) {
    return post<any>('/order/cancel', { orderId })
  }
}

export type { QkDeviceDetail }