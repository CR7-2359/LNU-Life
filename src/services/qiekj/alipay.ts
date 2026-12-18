import { toNumber } from '../shared/money'

/**
 * 支付宝收银台中转页地址的可选覆盖值（公网 HTTPS）。
 * 留空时，H5 在 HTTPS 环境会自动使用当前页面同目录下 alipay-cashier.html 的绝对地址，
 * 无需把部署域名写死在代码里；HTTP 或小程序环境仍回退旧 scheme（需真机验证）。
 */
export const ALIPAY_CASHIER_URL = ''

export interface AlipayPayment {
  /** alipay.trade.app.pay 的 orderStr（原样传给支付宝收银台） */
  orderStr: string
  /** biz_content 解码后的业务参数 */
  biz: Record<string, any>
  /** 支付宝订单金额（元，字符串），来自 biz_content.total_amount */
  totalAmount: string
}

/** 解析 biz_content：可能是对象、JSON 字符串或 URL 编码的 JSON（最多剥 4 层） */
function parsePaymentBusiness(fields: URLSearchParams): Record<string, any> | null {
  let value: unknown = fields.get('biz_content')
  for (let i = 0; i < 4; i++) {
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, any>
    if (typeof value !== 'string') return null
    const text = value
    try {
      value = JSON.parse(text)
      continue
    } catch {
      // 继续尝试 URL 解码
    }
    try {
      const decoded = decodeURIComponent(text)
      if (decoded === text) return null
      value = decoded
    } catch {
      return null
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : null
}

/**
 * 校验并解析 prePay(payType=13) 返回的支付宝支付参数。
 * 兼容直接传 orderStr 字符串，或 { prepayParam / orderStr / payParam } 这类 JSON 包装。
 * 会校验：method 必须是 alipay.trade.app.pay、sign / app_id / biz_content 齐全、
 * biz_content.total_amount 与 expectedPrice（后台结算价 realPrice）一致。
 */
export function parseAlipayOrderStr(prepayParam: unknown, expectedPrice?: unknown): AlipayPayment {
  let value: unknown = prepayParam
  for (let i = 0; i < 3; i++) {
    if (typeof value === 'string') {
      const text = value.trim()
      if (!text) break
      if (text.startsWith('{')) {
        let obj: any = null
        try {
          obj = JSON.parse(text)
        } catch {
          break
        }
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          value = obj.orderStr ?? obj.prepayParam ?? obj.payParam ?? obj.orderString ?? null
          if (value === null) throw new Error('支付宝支付参数格式不支持')
          continue
        }
      }
      break
    }
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>
      value = obj.orderStr ?? obj.prepayParam ?? obj.payParam ?? obj.orderString ?? null
      continue
    }
    break
  }
  const orderStr = typeof value === 'string' ? value.trim() : ''
  if (!orderStr) throw new Error('支付宝支付参数为空')
  const fields = new URLSearchParams(orderStr)
  const method = fields.get('method')
  if (method !== 'alipay.trade.app.pay') throw new Error('支付宝返回的支付参数不是 App 支付')
  if (!fields.get('sign') || !fields.get('app_id') || !fields.get('biz_content')) {
    throw new Error('支付宝支付参数不完整')
  }
  const biz = parsePaymentBusiness(fields)
  if (!biz) throw new Error('支付宝支付参数无法解析')
  const totalAmount = String(biz.total_amount ?? '').trim()
  if (!totalAmount) throw new Error('支付宝支付参数缺少金额')
  if (expectedPrice !== undefined && expectedPrice !== null && String(expectedPrice).trim() !== '') {
    const exp = toNumber(expectedPrice)
    const act = toNumber(totalAmount)
    if (exp === null || act === null || Math.round(exp * 100) !== Math.round(act * 100)) {
      throw new Error(`支付宝订单金额 ${totalAmount} 与应付金额 ${String(expectedPrice)} 不一致，已取消拉起支付宝`)
    }
  }
  return { orderStr, biz, totalAmount }
}

/** 根据当前页面地址解析同目录收银页；仅 H5 + HTTPS 启用。 */
export function resolveAlipayCashierUrl(locationHref: string | undefined, isH5: boolean): string {
  if (!isH5 || !locationHref) return ''
  try {
    const pageUrl = new URL(locationHref)
    if (pageUrl.protocol !== 'https:') return ''
    return new URL('./alipay-cashier.html', pageUrl.href).href
  } catch {
    return ''
  }
}

function getRuntimeAlipayCashierUrl(): string {
  if (process.env.TARO_ENV !== 'h5' || typeof window === 'undefined') return ''
  return resolveAlipayCashierUrl(window.location.href, true)
}

/**
 * 生成拉起支付宝的 deep link。
 *  - 配置了 HTTPS 收银页（显式 cashierUrl、ALIPAY_CASHIER_URL，或 H5 HTTPS 自动解析）：
 *    alipays://platformapi/startapp?appId=20000067&startMultApp=YES&url=<收银页>#orderStr=...&amount=...
 *  - 未配置或显式传空字符串：旧 scheme alipays://platformapi/startapp?appId=20000125&orderSuffix=<orderStr>
 */
export function buildAlipayDeepLink(orderStr: string, amount?: unknown, cashierUrl?: string): string {
  const cashier = cashierUrl !== undefined
    ? cashierUrl.trim()
    : (ALIPAY_CASHIER_URL.trim() || getRuntimeAlipayCashierUrl())
  if (/^https:\/\//i.test(cashier)) {
    const params = new URLSearchParams()
    params.set('orderStr', orderStr)
    if (amount !== undefined && amount !== null && String(amount).trim() !== '') params.set('amount', String(amount))
    const target = cashier.split('#')[0] + '#' + params.toString()
    return 'alipays://platformapi/startapp?appId=20000067&startMultApp=YES&url=' + encodeURIComponent(target)
  }
  return 'alipays://platformapi/startapp?appId=20000125&orderSuffix=' + encodeURIComponent(orderStr)
}