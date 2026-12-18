import { formatYuan, toNumber } from '../shared/money'
import { delay } from '../shared/delay'
import { parseQiekjQr, qiekjScanCandidates } from '../shared/qr'
import {
  QK_PAY_TYPE_ALIPAY,
  QK_PAY_TYPE_WALLET,
  QiekjAuthError,
  QiekjUnpaidOrderError,
  qiekjApi,
  qiekjIsOk,
  qiekjMessage
} from './client'
import { parseAlipayOrderStr } from './alipay'
import type {
  QkAstrictBalance,
  QkDeviceDetail,
  QkOrder,
  QkPayOption,
  QkRecentDevice,
  QkScanData,
  QkSku
} from './types'

// ---------------------------------------------------------------------------
// 归一化
// ---------------------------------------------------------------------------

function str(v: unknown): string {
  if (v === null || v === undefined) return ''
  return String(v)
}

function boolInt(v: unknown): number {
  if (typeof v === 'boolean') return v ? 1 : 0
  return toNumber(v) ?? 0
}

export function normalizeDeviceDetail(goodsId: string, data: any): QkDeviceDetail {
  const rawPayTypes = data?.payTypes
  const payTypes: number[] = Array.isArray(rawPayTypes)
    ? rawPayTypes.map((v: unknown) => toNumber(v)).filter((n): n is number => n !== null)
    : []
  return {
    goodsId: str(data?.goodsId) || goodsId,
    name: str(data?.name),
    orgName: str(data?.orgName),
    orgId: str(data?.orgId),
    shopId: str(data?.shopId),
    categoryCode: str(data?.categoryCode),
    brandName: str(data?.brandName),
    soldState: boolInt(data?.soldState),
    serviceTelephone: str(data?.serviceTelephone),
    deviceErrorCode: str(data?.deviceErrorCode),
    deviceErrorMsg: str(data?.deviceErrorMsg),
    announcementContent: str(data?.announcementContent),
    imei: str(data?.imei),
    machineId: str(data?.machineId),
    payment: str(data?.payment),
    remainTime: boolInt(data?.remainTime),
    payTypes
  }
}

export function normalizeSku(row: any): QkSku | null {
  const skuId = str(row?.skuId)
  if (!skuId) return null
  return {
    skuId,
    name: str(row?.name),
    feature: str(row?.feature),
    price: str(row?.price),
    unit: str(row?.unit),
    stockState: toNumber(row?.stockState) ?? 1
  }
}

/** 解析 "2026-11-17 13:56:08"（也兼容 ISO 串） */
export function parseQkTime(text: string): number | null {
  const m = (text ?? '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/)
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0))
    const t = d.getTime()
    return Number.isFinite(t) ? t : null
  }
  const t = Date.parse(text)
  return Number.isFinite(t) ? t : null
}

export function normalizeOrder(row: any): QkOrder {
  return {
    id: str(row?.id),
    orderNo: str(row?.orderNo),
    status: toNumber(row?.orderStatus) ?? 0,
    createTime: str(row?.createTime),
    payPrice: str(row?.payPrice),
    markPrice: str(row?.markPrice),
    machineName: str(row?.machineName),
    shopName: str(row?.shopName),
    functionName: str(row?.machineFunctionName ?? row?.functionName),
    minutes: toNumber(row?.markMinutes) ?? 0
  }
}

export function orderStatusText(status: number): string {
  switch (status) {
    case 0: return '待支付'
    case 1: return '已超时'
    case 2: return '已支付'
    case 3: return '已完成'
    case 4: return '已取消'
    case 5: return '退款中'
    case 6: return '已退款'
    default: return `状态 ${status}`
  }
}

export function orderTitle(order: QkOrder): string {
  return order.machineName || order.functionName || '洗衣机订单'
}

/** 预计结束时间 = 下单时间 + 套餐时长（分钟） */
export function orderEndAt(order: QkOrder): number | null {
  const start = parseQkTime(order.createTime)
  if (start === null || order.minutes <= 0) return null
  return start + order.minutes * 60 * 1000
}

/** 只有「已支付」(2) 且未到预计结束时间才算正在洗 */
export function isOrderRunning(order: QkOrder, now = Date.now()): boolean {
  if (order.status !== 2) return false
  const end = orderEndAt(order)
  return end !== null && end > now
}

// ---------------------------------------------------------------------------
// 扫码 / 设备 / 套餐
// ---------------------------------------------------------------------------

export async function scanQiekjCode(raw: string): Promise<{ goodsId: string; scanData: QkScanData }> {
  const candidates = qiekjScanCandidates(raw)
  if (candidates.length === 0) throw new Error('请扫码或输入机器码')
  let lastMessage = ''
  for (const fields of candidates) {
    const env = await qiekjApi.scan(fields)
    if (env.code === 2128) {
      throw new QiekjUnpaidOrderError(
        '有未支付的订单，请先在订单页处理',
        str(env.data?.incompleteOrderNo),
        str(env.data?.incompleteOrderId)
      )
    }
    if (qiekjIsOk(env) && env.data) {
      const goodsId = str(env.data.id) || str(env.data.goodsId)
      if (goodsId) return { goodsId, scanData: env.data }
      lastMessage = '机器码没有对应到设备'
    } else {
      lastMessage = qiekjMessage(env, '设备号无法识别')
    }
  }
  throw new Error(lastMessage || '设备号无法识别')
}

export interface QkLoadedDevice {
  detail: QkDeviceDetail
  skus: QkSku[]
}

export async function loadQiekjDevice(goodsId: string): Promise<QkLoadedDevice> {
  const detailEnv = await qiekjApi.deviceDetail(goodsId)
  if (!qiekjIsOk(detailEnv) || !detailEnv.data) {
    throw new Error(qiekjMessage(detailEnv, '设备详情加载失败'))
  }
  const detail = normalizeDeviceDetail(goodsId, detailEnv.data)

  const skuEnv = await qiekjApi.skus(goodsId)
  if (skuEnv.code === 2128) {
    throw new QiekjUnpaidOrderError(
      '有未支付的订单，请先在订单页处理',
      str(skuEnv.data?.incompleteOrderNo),
      str(skuEnv.data?.incompleteOrderId)
    )
  }
  const rows = Array.isArray(skuEnv.data)
    ? skuEnv.data
    : (skuEnv.data && Array.isArray(skuEnv.data.skus) ? skuEnv.data.skus : [])
  const skus = qiekjIsOk(skuEnv)
    ? rows.map(normalizeSku).filter((s: QkSku | null): s is QkSku => s !== null)
    : []

  return { detail, skus }
}

// ---------------------------------------------------------------------------
// 下单 / 支付 / 撤销
// ---------------------------------------------------------------------------

export interface CreateTradeResult {
  orderId: string
  /** 后台结算的实付金额（元，字符串），来自 /trade/preview/v2 的 realPrice */
  realPrice: string | null
}

/**
 * 结算预览：向后台核对所选套餐的实际价格。
 * 返回的 realPrice 必须有效，且 items 中包含本次选择的 goodsId / skuId。
 */
export async function previewQiekjTrade(goodsId: string, skuId: string): Promise<{ realPrice: string; items: any[] }> {
  const env = await qiekjApi.tradePreview(goodsId, skuId)
  if (!qiekjIsOk(env) || !env.data) throw new Error(qiekjMessage(env, '结算信息查询失败'))
  const data = env.data
  const realPrice = str(data.realPrice)
  const items = Array.isArray(data.items) ? data.items : []
  const matched = items.some((it: any) =>
    str(it.goodsId) === goodsId && str(it.skuId) === skuId && (toNumber(it.num) ?? 1) === 1
  )
  if (!realPrice || toNumber(realPrice) === null || !matched) {
    throw new Error('结算信息不完整，请返回重新选择套餐')
  }
  return { realPrice, items }
}

/**
 * 下单前确认设备在线并完成握手（与 Cleanwash 流程一致）：
 *   /trade/check_device_status → health 必须为 true；
 *   若返回 msgId，则调用 /machine/sync 轮询，直到设备响应（data === true），最多 10 次。
 */
export async function prepareQiekjDevice(goodsId: string, intervalMs = 1000): Promise<void> {
  const env = await qiekjApi.checkDeviceStatus(goodsId)
  if (!qiekjIsOk(env) || !env.data) throw new Error(qiekjMessage(env, '设备状态查询失败'))
  const { health, msgId, faultDesc } = env.data
  if (health === false) throw new Error(str(faultDesc) || '设备当前不可用，请稍后再试')
  if (!msgId) return
  for (let i = 0; i < 10; i++) {
    const sync = await qiekjApi.machineSync(msgId)
    if (qiekjIsOk(sync) && sync.data === true) return
    if (i < 9) await delay(intervalMs)
  }
  throw new Error('设备响应超时，尚未创建订单，请稍后重试')
}

/**
 * 创建洗衣订单（创建成功即真实占用订单；未支付前可撤销）。
 * 流程：结算预览（核对价格）→ 设备状态检查 + 握手 → /trade/create（items 数字字段，promotions 空串）。
 */
export async function createLaundryOrder(detail: QkDeviceDetail, sku: QkSku): Promise<CreateTradeResult> {
  if (!detail.goodsId) throw new Error('设备信息不完整')
  if (!sku.skuId) throw new Error('请选择洗衣套餐')

  const preview = await previewQiekjTrade(detail.goodsId, sku.skuId)
  const quoted = toNumber(sku.price)
  const actual = toNumber(preview.realPrice)
  if (quoted !== null && actual !== null && Math.round(quoted * 100) !== Math.round(actual * 100)) {
    throw new Error(`所选套餐标价 ${formatYuan(sku.price)}，后台结算 ${formatYuan(preview.realPrice)}，金额不一致，尚未创建订单`)
  }

  await prepareQiekjDevice(detail.goodsId)

  const env = await qiekjApi.createTrade(detail.goodsId, sku.skuId)
  if (env.code === 2128) {
    throw new QiekjUnpaidOrderError(
      '有未支付的订单，请先在订单页处理',
      str(env.data?.incompleteOrderNo),
      str(env.data?.incompleteOrderId)
    )
  }
  if (!qiekjIsOk(env) || !env.data) {
    throw new Error(qiekjMessage(env, '下单失败'))
  }
  const orderId = str(env.data.orderId) || str(env.data.tradeNo) || str(env.data.orderNo)
  if (!orderId) throw new Error('下单未返回订单号')
  return { orderId, realPrice: preview.realPrice }
}

/** 零元订单（桶自洁等）余额支付前的预支付：payType=2、againFlag=1 */
export async function prepayQiekjWallet(orderNo: string): Promise<void> {
  const env = await qiekjApi.prePay(orderNo, QK_PAY_TYPE_WALLET, '1')
  if (!qiekjIsOk(env)) throw new Error(qiekjMessage(env, '预支付失败'))
}

export interface PayResult {
  paid: boolean
  message?: string
}

/** 余额支付（payType=2）；失败时订单保留为待支付，可重试或撤销 */
export async function payLaundryWithBalance(orderId: string): Promise<PayResult> {
  const env = await qiekjApi.payWithBalance(orderId)
  if (qiekjIsOk(env)) {
    // 后台拒绝时仍可能返回 code=0，但 data.orderId === '-1'（Cleanwash 实测）
    if (env.data && String(env.data.orderId) === '-1') {
      return { paid: false, message: qiekjMessage(env, '余额支付被拒绝，请稍后查询订单状态') }
    }
    return { paid: true }
  }
  return { paid: false, message: qiekjMessage(env, '余额支付失败') }
}

/** 查询订单是否已支付（data 为布尔） */
export async function confirmQiekjPayStatus(orderId: string, payType: number = QK_PAY_TYPE_WALLET): Promise<boolean> {
  const env = await qiekjApi.payStatus(orderId, payType)
  return qiekjIsOk(env) && env.data === true
}

/** 查询设备当前开通的支付渠道（用于判断能否走微信支付） */
export async function fetchQiekjAvailablePayTypes(detail: QkDeviceDetail): Promise<QkPayOption[]> {
  if (!detail.goodsId) throw new Error('设备信息不完整')
  const env = await qiekjApi.availablePayTypes({
    goodsId: detail.goodsId,
    shopId: detail.shopId || '',
    orgId: detail.orgId || '',
    imei: detail.imei || '',
    categoryCode: detail.categoryCode || 'wash'
  })
  if (!qiekjIsOk(env)) throw new Error(qiekjMessage(env, '支付渠道查询失败'))
  const rows = Array.isArray(env.data) ? env.data : []
  return rows
    .map((row: any) => ({
      payType: toNumber(row?.payType) ?? 0,
      payTypeName: str(row?.payTypeName),
      defaultFlag: toNumber(row?.defaultFlag) ?? 0
    }))
    .filter(p => p.payType > 0)
}

export type QkPayMethod = 'wallet' | 'alipay' | 'none'

/**
 * 决定洗衣支付方式（按设备真实开通的支付渠道 + 余额）：
 *  - 零元单（如桶自洁）：始终走余额结算流程（payType=2 结算 0 元），与 Cleanwash 一致
 *  - 付费单：设备开通余额（payType=2）且余额充足 → wallet；否则设备开通了支付宝（payType=13）→ alipay；
 *    都没有 → none（提示去官方 App）
 *  - payOptions === null（渠道列表尚未拿到）时按旧逻辑兜底：视为余额/支付宝都开通
 */
export function decideQiekjPayMethod(opts: {
  price: number | null
  balance: number | null
  payOptions: QkPayOption[] | null
}): QkPayMethod {
  const { price, balance, payOptions } = opts
  if (price === 0) return 'wallet'
  const walletEnabled = payOptions === null ? true : payOptions.some(p => p.payType === QK_PAY_TYPE_WALLET)
  const alipayEnabled = payOptions === null ? true : payOptions.some(p => p.payType === QK_PAY_TYPE_ALIPAY)
  const lowBalance = balance !== null && price !== null && price > balance
  if (walletEnabled && !lowBalance) return 'wallet'
  if (alipayEnabled) return 'alipay'
  return 'none'
}
export interface QkPayCheckResult {
  /** 已支付（订单状态 2 使用中 / 3 已完成，或 pay_status 为 true） */
  paid: boolean
  /** 订单已失效 / 被撤销，不能再支付 */
  expired: boolean
  /** /order/detail 返回的 orderStatus：0 待支付 / 1 已失效 / 2 使用中 / 3 已完成 */
  status: number | null
}

/**
 * 回查支付结果（支付宝 / 微信 / 余额通用）：
 * 先看 /order/detail 的 orderStatus（2 使用中 / 3 已完成 = 已支付，1 = 已失效），
 * 否则再回查 /order/pay_status(orderNo, payType) 是否为 true。
 */
export async function checkQiekjPayment(orderId: string, payType: number): Promise<QkPayCheckResult> {
  let status: number | null = null
  const detailEnv = await qiekjApi.orderDetail(orderId, orderId)
  if (qiekjIsOk(detailEnv) && detailEnv.data) {
    status = toNumber(detailEnv.data.orderStatus)
  }
  if (status === 2 || status === 3) return { paid: true, expired: false, status }
  if (status === 1) return { paid: false, expired: true, status }
  const ps = await qiekjApi.payStatus(orderId, payType)
  if (qiekjIsOk(ps) && ps.data === true) return { paid: true, expired: false, status }
  return { paid: false, expired: false, status }
}

/**
 * 获取支付宝 App 支付 orderStr：POST /pay/unify/prePay（payType=13, againFlag=1）。
 * 会校验返回的 orderStr（method=alipay.trade.app.pay、字段齐全、金额与 expectedPrice 一致）。
 * 常见失败：code=2011 请求过于频繁；payTypeList 非空表示渠道未开通。
 */
export async function fetchQiekjAlipayOrderStr(orderId: string, expectedPrice?: unknown): Promise<string> {
  const env = await qiekjApi.prePay(orderId, QK_PAY_TYPE_ALIPAY, '1')
  if (env.code === 2011) throw new Error('支付宝下单请求过于频繁，请稍候再试')
  if (!qiekjIsOk(env)) throw new Error(qiekjMessage(env, '获取支付宝支付参数失败'))
  const data: any = env.data
  if (data && Array.isArray(data.payTypeList) && data.payTypeList.length > 0) {
    throw new Error('这台设备当前未开通支付宝支付，请到胖乖生活官方 App 支付')
  }
  const prepayParam = data && typeof data === 'object'
    ? (data.prepayParam ?? data.orderStr ?? data.payParam ?? data)
    : data
  const payment = parseAlipayOrderStr(prepayParam, expectedPrice)
  return payment.orderStr
}

export async function cancelQiekjOrder(orderId: string): Promise<void> {
  const env = await qiekjApi.cancelOrder(orderId)
  if (!qiekjIsOk(env)) throw new Error(qiekjMessage(env, '撤销失败'))
}

// ---------------------------------------------------------------------------
// 列表
// ---------------------------------------------------------------------------

export async function fetchQiekjRecentDevices(): Promise<QkRecentDevice[]> {
  const env = await qiekjApi.latestDevices()
  if (!qiekjIsOk(env)) throw new Error(qiekjMessage(env, '最近设备查询失败'))
  const rows = Array.isArray(env.data) ? env.data : []
  return rows.map((row: any) => ({
    goodsId: str(row?.goodsId),
    name: str(row?.goodsName) || str(row?.name),
    orgName: str(row?.orgName),
    workStatus: toNumber(row?.workStatus) ?? -1
  })).filter(d => d.goodsId)
}

export async function fetchQiekjOrders(): Promise<QkOrder[]> {
  const env = await qiekjApi.orders(1, 30)
  if (!qiekjIsOk(env)) throw new Error(qiekjMessage(env, '订单查询失败'))
  const data = env.data
  const rows = Array.isArray(data) ? data : (data && Array.isArray(data.items) ? data.items : [])
  return rows.map(normalizeOrder)
}

export interface QiekjWalletSummary {
  phone: string
  balance: string | null
  hasVip: boolean
  astrict: QkAstrictBalance[]
}

export async function fetchQiekjWallet(): Promise<QiekjWalletSummary> {
  const summary: QiekjWalletSummary = { phone: '', balance: null, hasVip: false, astrict: [] }
  try {
    const info = await qiekjApi.userInfo()
    if (qiekjIsOk(info) && info.data) {
      summary.phone = str(info.data.phone)
      const bal = info.data.balance
      if (bal !== null && bal !== undefined && str(bal).trim() !== '') summary.balance = str(bal)
      summary.hasVip = info.data.hasVip === true
    }
  } catch (e) {
    if (e instanceof QiekjAuthError) throw e
  }
  try {
    const list = await qiekjApi.astrictList()
    if (qiekjIsOk(list) && Array.isArray(list.data)) {
      summary.astrict = list.data
    }
  } catch (e) {
    if (e instanceof QiekjAuthError) throw e
  }
  return summary
}

/** 仅用于判断扫码内容像不像胖乖二维码（供 UI 提示） */
export function looksLikeQiekjQr(raw: string): boolean {
  return parseQiekjQr(raw) !== null
}