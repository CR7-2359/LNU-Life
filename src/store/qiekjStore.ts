import { createStore } from './createStore'
import { loadJson, removeKey, saveJson } from '../services/shared/storage'
import { toNumber } from '../services/shared/money'
import { QK_PAY_TYPE_ALIPAY, QiekjAuthError, setQiekjClientToken } from '../services/qiekj/client'
import { clearQiekjClientToken, loginQiekjBySms, loginQiekjByToken, sendQiekjSmsCode } from '../services/qiekj/auth'
import {
  cancelQiekjOrder,
  checkQiekjPayment,
  confirmQiekjPayStatus,
  createLaundryOrder,
  fetchQiekjAlipayOrderStr,
  fetchQiekjAvailablePayTypes,
  fetchQiekjLiveDevice,
  fetchQiekjOrders,
  fetchQiekjRecentDevices,
  fetchQiekjWallet,
  loadQiekjDevice,
  payLaundryWithBalance,
  prepayQiekjWallet,
  scanQiekjCode
} from '../services/qiekj/laundry'
import type { QkPayCheckResult } from '../services/qiekj/laundry'
import { isOrderActive, orderSessionKey } from '../services/qiekj/washSession'
import type { QkAstrictBalance, QkDeviceDetail, QkLiveDevice, QkOrder, QkPendingOrder, QkRecentDevice, QkSku } from '../services/qiekj/types'

const K_STATE = 'lnu.qiekj.state'

export interface QiekjLastPay {
  orderId: string
  paid: boolean
  message?: string
  at: number
}

export interface QiekjState {
  token: string | null
  phone: string
  balance: string | null
  hasVip: boolean
  astrict: QkAstrictBalance[]
  recentDevices: QkRecentDevice[]
  orders: QkOrder[]
  /** 最近一次成功取得订单快照的时间；失败时保留旧订单，只标记它们尚未刷新 */
  ordersUpdatedAt: number | null
  ordersError: string | null
  ordersLoading: boolean
  /** 设备实时观察按订单号绑定，旧订单的观察不能给新订单计时 */
  liveByOrder: Record<string, QkLiveDevice>
  liveDevicesError: string | null
  /** 已下单但余额支付未确认的订单 */
  pendingOrder: QkPendingOrder | null
  lastPay: QiekjLastPay | null
}

interface PersistedQiekj {
  token: string | null
  phone: string
  pendingOrder: QkPendingOrder | null
}

function migratePendingOrder(p: QkPendingOrder | null): QkPendingOrder | null {
  if (!p) return null
  // 旧版本把「微信半自动」记为 payChannel='wechat'，已改为支付宝，这里做一次兼容迁移
  const raw = (p as { payChannel?: string }).payChannel
  if (raw === 'wechat') return { ...p, payChannel: 'alipay' }
  return p
}

function initialState(): QiekjState {
  const saved = loadJson<PersistedQiekj>(K_STATE, { token: null, phone: '', pendingOrder: null })
  setQiekjClientToken(saved.token)
  return {
    token: saved.token,
    phone: saved.phone || '',
    balance: null,
    hasVip: false,
    astrict: [],
    recentDevices: [],
    orders: [],
    ordersUpdatedAt: null,
    ordersError: null,
    ordersLoading: false,
    liveByOrder: {},
    liveDevicesError: null,
    pendingOrder: migratePendingOrder(saved.pendingOrder ?? null),
    lastPay: null
  }
}

export const qiekjStore = createStore<QiekjState>(initialState())

function persist() {
  const s = qiekjStore.getState()
  if (s.token) {
    saveJson(K_STATE, { token: s.token, phone: s.phone, pendingOrder: s.pendingOrder })
  } else {
    removeKey(K_STATE)
  }
}

function update(patch: Partial<QiekjState>) {
  qiekjStore.setState(patch)
  persist()
}

function expireSession() {
  clearQiekjClientToken()
  update({
    token: null,
    phone: '',
    balance: null,
    hasVip: false,
    astrict: [],
    recentDevices: [],
    orders: [],
    ordersUpdatedAt: null,
    ordersError: null,
    ordersLoading: false,
    liveByOrder: {},
    liveDevicesError: null,
    pendingOrder: null,
    lastPay: null
  })
}

function rethrowAuth(e: unknown): never {
  if (e instanceof QiekjAuthError) expireSession()
  throw e
}

// ---------------------------------------------------------------------------
// 登录 / 登出
// ---------------------------------------------------------------------------

export async function qiekjSendCode(phone: string): Promise<void> {
  await sendQiekjSmsCode(phone)
}

export async function qiekjLogin(phone: string, verify: string): Promise<void> {
  const res = await loginQiekjBySms(phone, verify)
  update({
    token: res.token,
    phone: phone.trim(),
    balance: res.balance,
    hasVip: res.hasVip,
    astrict: [],
    recentDevices: [],
    orders: [],
    ordersUpdatedAt: null,
    ordersError: null,
    ordersLoading: false,
    liveByOrder: {},
    liveDevicesError: null,
    pendingOrder: null,
    lastPay: null
  })
  await refreshQiekjAll()
}

/** Token 登录：粘贴「查看 Token」复制的 token；校验失败时恢复登录前的客户端 token */
export async function qiekjLoginByToken(token: string): Promise<void> {
  const prevToken = qiekjStore.getState().token
  const res = await loginQiekjByToken(token).catch((e: unknown) => {
    setQiekjClientToken(prevToken)
    throw e
  })
  update({
    token: res.token,
    phone: res.phone || '',
    balance: res.balance,
    hasVip: res.hasVip,
    astrict: [],
    recentDevices: [],
    orders: [],
    ordersUpdatedAt: null,
    ordersError: null,
    ordersLoading: false,
    liveByOrder: {},
    liveDevicesError: null,
    pendingOrder: null,
    lastPay: null
  })
  await refreshQiekjAll()
}

export function qiekjLogout(): void {
  expireSession()
}

// ---------------------------------------------------------------------------
// 刷新
// ---------------------------------------------------------------------------

let ordersRequestSeq = 0
let ordersAppliedSeq = 0
let liveRequestSeq = 0
let liveAppliedSeq = 0

function errorMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown }

async function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await promise }
  } catch (e) {
    if (e instanceof QiekjAuthError) throw e
    return { ok: false, error: e }
  }
}

function mergePendingOrder(patch: Partial<QiekjState>, orders: QkOrder[]): void {
  const pending = qiekjStore.getState().pendingOrder
  if (!pending) return
  const match = orders.find(o => o.id === pending.orderId || o.orderNo === pending.orderId)
  if (match && match.status !== 0) patch.pendingOrder = null
}

/**
 * 订单是洗衣会话归属的来源；设备详情只为仍在进行中的订单提供实时剩余时间。
 * 每次结果带着发起请求的订单号，设备查询失败只丢失实时值，不动订单。
 */
async function loadQiekjLiveDevices(orders: QkOrder[]): Promise<void> {
  const targets = orders
    .filter(isOrderActive)
    .filter(o => !!o.goodsId)
    .map(o => ({ key: orderSessionKey(o), goodsId: o.goodsId }))
  const requestSeq = ++liveRequestSeq
  if (targets.length === 0) {
    if (requestSeq >= liveAppliedSeq) {
      liveAppliedSeq = requestSeq
      update({ liveByOrder: {}, liveDevicesError: null })
    }
    return
  }

  const results = await Promise.all(targets.map(async target => {
    try {
      const live = await fetchQiekjLiveDevice(target.goodsId, target.key)
      return { target, live, error: null as string | null }
    } catch (e) {
      if (e instanceof QiekjAuthError) throw e
      return { target, live: null, error: errorMessage(e, '设备状态查询失败') }
    }
  }))
  if (requestSeq < liveAppliedSeq) return
  liveAppliedSeq = requestSeq

  const state = qiekjStore.getState()
  const active = new Map(
    state.orders.filter(isOrderActive).map(order => [orderSessionKey(order), order])
  )
  const next: Record<string, QkLiveDevice> = {}
  let firstError: string | null = null
  for (const result of results) {
    const current = active.get(result.target.key)
    if (!current || current.goodsId !== result.target.goodsId) continue
    if (result.live) next[result.target.key] = result.live
    else {
      if (!firstError) firstError = result.error
      const previous = state.liveByOrder[result.target.key]
      if (previous && previous.goodsId === result.target.goodsId) next[result.target.key] = previous
    }
  }
  update({ liveByOrder: next, liveDevicesError: firstError })
}

export async function refreshQiekjAll(): Promise<void> {
  if (!qiekjStore.getState().token) return
  const ordersRequest = ++ordersRequestSeq
  update({ ordersLoading: true })
  try {
    const [devicesResult, ordersResult, walletResult] = await Promise.all([
      settle(fetchQiekjRecentDevices()),
      settle(fetchQiekjOrders()),
      settle(fetchQiekjWallet())
    ])
    const patch: Partial<QiekjState> = {}
    if (devicesResult.ok) patch.recentDevices = devicesResult.value
    if (walletResult.ok) {
      const wallet = walletResult.value
      patch.balance = wallet.balance ?? qiekjStore.getState().balance
      patch.hasVip = wallet.hasVip
      patch.astrict = wallet.astrict
      if (wallet.phone && !qiekjStore.getState().phone) patch.phone = wallet.phone
    }

    let acceptedOrders: QkOrder[] | null = null
    if (ordersRequest >= ordersAppliedSeq) {
      ordersAppliedSeq = ordersRequest
      if (ordersResult.ok) {
        patch.orders = ordersResult.value
        patch.ordersUpdatedAt = Date.now()
        patch.ordersError = null
        mergePendingOrder(patch, ordersResult.value)
        acceptedOrders = ordersResult.value
      } else {
        patch.ordersError = errorMessage(ordersResult.error, '订单查询失败')
      }
    }
    if (ordersRequest === ordersRequestSeq) patch.ordersLoading = false
    update(patch)
    if (acceptedOrders) await loadQiekjLiveDevices(acceptedOrders)
  } catch (e) {
    if (e instanceof QiekjAuthError) {
      expireSession()
      return
    }
    if (ordersRequest === ordersRequestSeq) {
      update({ ordersLoading: false, ordersError: errorMessage(e, '订单查询失败') })
    }
  }
}

export async function qiekjRefreshOrders(): Promise<QkOrder[]> {
  const ordersRequest = ++ordersRequestSeq
  update({ ordersLoading: true })
  try {
    const orders = await fetchQiekjOrders()
    const patch: Partial<QiekjState> = {}
    let accepted = false
    if (ordersRequest >= ordersAppliedSeq) {
      ordersAppliedSeq = ordersRequest
      patch.orders = orders
      patch.ordersUpdatedAt = Date.now()
      patch.ordersError = null
      mergePendingOrder(patch, orders)
      accepted = true
    }
    if (ordersRequest === ordersRequestSeq) patch.ordersLoading = false
    update(patch)
    if (accepted) await loadQiekjLiveDevices(orders)
    return orders
  } catch (e) {
    if (!(e instanceof QiekjAuthError) && ordersRequest >= ordersAppliedSeq) {
      ordersAppliedSeq = ordersRequest
      update({ ordersLoading: false, ordersError: errorMessage(e, '订单查询失败') })
    }
    rethrowAuth(e)
  }
}

/**
 * 页面可见且存在进行中订单时使用：只查询订单和其设备的实时状态，
 * 不重复请求余额或其它设备。错误保留最后一次成功快照，交给 UI 标注“尚未刷新”。
 */
export async function qiekjRefreshWashLive(): Promise<void> {
  const state = qiekjStore.getState()
  if (!state.token || !state.orders.some(isOrderActive)) return
  const ordersRequest = ++ordersRequestSeq
  try {
    const orders = await fetchQiekjOrders()
    if (ordersRequest < ordersAppliedSeq) return
    ordersAppliedSeq = ordersRequest
    const patch: Partial<QiekjState> = {
      orders,
      ordersUpdatedAt: Date.now(),
      ordersError: null,
      ordersLoading: false
    }
    mergePendingOrder(patch, orders)
    update(patch)
    await loadQiekjLiveDevices(orders)
  } catch (e) {
    if (e instanceof QiekjAuthError) {
      expireSession()
      return
    }
    if (ordersRequest >= ordersAppliedSeq) {
      ordersAppliedSeq = ordersRequest
      update({ ordersLoading: false, ordersError: errorMessage(e, '订单查询失败') })
    }
  }
}

// ---------------------------------------------------------------------------
// 扫码 / 加载设备
// ---------------------------------------------------------------------------

/** 扫码 / 输入机器码 → goodsId */
export async function qiekjScanToGoodsId(raw: string): Promise<string> {
  try {
    const res = await scanQiekjCode(raw)
    return res.goodsId
  } catch (e) {
    rethrowAuth(e)
  }
}

export interface QiekjLoadedDevice {
  detail: QkDeviceDetail
  skus: QkSku[]
}

export async function qiekjLoadDevice(goodsId: string): Promise<QiekjLoadedDevice> {
  try {
    return await loadQiekjDevice(goodsId)
  } catch (e) {
    rethrowAuth(e)
  }
}

// ---------------------------------------------------------------------------
// 下单 + 余额支付
// ---------------------------------------------------------------------------

export interface QiekjPayFlowResult {
  paid: boolean
  orderId?: string
  message?: string
}

/**
 * 洗衣核心流程：创建订单 → 余额支付（payType=2）。
 * 支付失败时保留本地待支付订单，用户可重试支付或撤销。
 */
/**
 * 用余额支付已创建的订单（payType=2）。
 * 零元订单（如桶自洁）按官方流程先调用一次 prePay(payType=2, againFlag=1) 再提交支付。
 * 支付成功后清除本地待支付订单；失败时保留，用户可重试或撤销。
 */
async function submitWalletPay(orderId: string, priceHint: unknown): Promise<QiekjPayFlowResult> {
  if (toNumber(priceHint) === 0) {
    await prepayQiekjWallet(orderId)
  }
  const pay = await payLaundryWithBalance(orderId)
  if (pay.paid) {
    update({
      pendingOrder: qiekjStore.getState().pendingOrder?.orderId === orderId ? null : qiekjStore.getState().pendingOrder,
      lastPay: { orderId, paid: true, at: Date.now() }
    })
    void refreshQiekjAll()
    return { paid: true, orderId }
  }
  const message = pay.message || '余额支付失败'
  update({ lastPay: { orderId, paid: false, message, at: Date.now() } })
  return { paid: false, orderId, message }
}

/**
 * 洗衣核心流程：结算预览（核对价格）→ 设备状态检查/握手 → 创建订单 → 余额支付。
 * 支付失败时保留本地待支付订单，用户可重试支付或撤销。
 */
export async function qiekjPlaceAndPay(detail: QkDeviceDetail, sku: QkSku): Promise<QiekjPayFlowResult> {
  const st = qiekjStore.getState()
  if (!st.token) throw new Error('请先登录胖乖生活账号')
  if (st.pendingOrder) {
    return { paid: false, orderId: st.pendingOrder.orderId, message: '上一笔订单尚未支付，请先在洗衣页处理' }
  }
  try {
    const { orderId, realPrice } = await createLaundryOrder(detail, sku)
    const price = realPrice ?? sku.price
    update({
      pendingOrder: {
        orderId,
        goodsName: detail.name || '洗衣机',
        skuName: sku.name,
        price,
        createdAt: Date.now()
      }
    })
    return await submitWalletPay(orderId, price)
  } catch (e) {
    rethrowAuth(e)
  }
}

export interface QkAlipayPlaceResult {
  orderId: string
  /** 支付宝 App 支付 orderStr；获取失败时为空字符串，message 给出原因（挂单保留，可稍后重试） */
  orderStr: string
  message?: string
}

/**
 * 支付宝支付：先在后台创建待支付订单（不扣款），再调 prePay(payType=13, againFlag=1) 取 orderStr。
 * 创建订单失败会抛出；订单已创建但取 orderStr 失败时返回 orderStr:'' + message（挂单保留，可重试）。
 */
export async function qiekjPlaceAlipayOrder(detail: QkDeviceDetail, sku: QkSku): Promise<QkAlipayPlaceResult> {
  const st = qiekjStore.getState()
  if (!st.token) throw new Error('请先登录胖乖生活账号')
  if (st.pendingOrder) throw new Error('上一笔订单尚未支付，请先处理')
  let orderId = ''
  let price = sku.price
  try {
    const payTypes = await fetchQiekjAvailablePayTypes(detail)
    if (!payTypes.some(p => p.payType === QK_PAY_TYPE_ALIPAY)) {
      throw new Error('这台设备当前不支持支付宝支付，请到胖乖生活官方 App 查看，或换一台设备')
    }
    const created = await createLaundryOrder(detail, sku)
    orderId = created.orderId
    price = created.realPrice ?? sku.price
    update({
      pendingOrder: {
        orderId,
        goodsName: detail.name || '洗衣机',
        skuName: sku.name,
        price,
        createdAt: Date.now(),
        payChannel: 'alipay'
      },
      lastPay: null
    })
  } catch (e) {
    rethrowAuth(e)
  }
  try {
    const orderStr = await fetchQiekjAlipayOrderStr(orderId, price)
    return { orderId, orderStr }
  } catch (e) {
    if (e instanceof QiekjAuthError) {
      expireSession()
      throw e
    }
    return { orderId, orderStr: '', message: e instanceof Error ? e.message : '获取支付宝支付参数失败' }
  }
}

/** 把已创建的待支付订单切换为「支付宝支付」模式（余额支付失败后的备用入口） */
export function qiekjSwitchPendingToAlipay(orderId: string): boolean {
  const p = qiekjStore.getState().pendingOrder
  if (!p || p.orderId !== orderId) return false
  update({ pendingOrder: { ...p, payChannel: 'alipay' }, lastPay: null })
  return true
}

/** 重新获取支付宝 orderStr（用于指引页「打开支付宝付款」重试 / 切换支付方式后拉起） */
export async function qiekjRefreshAlipayOrderStr(orderId: string): Promise<string> {
  const p = qiekjStore.getState().pendingOrder
  try {
    return await fetchQiekjAlipayOrderStr(orderId, p && p.orderId === orderId ? p.price : undefined)
  } catch (e) {
    rethrowAuth(e)
  }
}

/**
 * 回查支付宝支付结果：已支付 → 清除本地待支付订单并刷新；订单已失效 → 同样清除挂单。
 * 未支付时保持 pendingOrder 不变。
 */
export async function qiekjCheckAlipayPaid(orderId: string): Promise<QkPayCheckResult> {
  try {
    const res = await checkQiekjPayment(orderId, QK_PAY_TYPE_ALIPAY)
    const cur = qiekjStore.getState().pendingOrder
    const isCurrent = !!cur && cur.orderId === orderId
    if (res.paid) {
      update({
        pendingOrder: isCurrent ? null : cur,
        lastPay: { orderId, paid: true, at: Date.now() }
      })
      void refreshQiekjAll()
    } else if (res.expired && isCurrent) {
      update({
        pendingOrder: null,
        lastPay: { orderId, paid: false, message: '订单已失效或被撤销，请重新下单', at: Date.now() }
      })
      void refreshQiekjAll()
    }
    return res
  } catch (e) {
    rethrowAuth(e)
  }
}
/** 对待支付订单重试余额支付（先查一次支付状态，防止重复扣款） */
export async function qiekjRetryPay(orderId: string): Promise<QiekjPayFlowResult> {
  try {
    const already = await confirmQiekjPayStatus(orderId).catch((e: unknown) => {
      if (e instanceof QiekjAuthError) throw e
      return false
    })
    if (already) {
      update({
        pendingOrder: qiekjStore.getState().pendingOrder?.orderId === orderId ? null : qiekjStore.getState().pendingOrder,
        lastPay: { orderId, paid: true, at: Date.now() }
      })
      void refreshQiekjAll()
      return { paid: true, orderId }
    }
    const cur = qiekjStore.getState()
    const pending = cur.pendingOrder && cur.pendingOrder.orderId === orderId ? cur.pendingOrder : null
    const order = cur.orders.find(o => o.id === orderId || o.orderNo === orderId)
    const priceHint = pending ? pending.price : order ? (order.payPrice || order.markPrice) : undefined
    return await submitWalletPay(orderId, priceHint)
  } catch (e) {
    rethrowAuth(e)
  }
}
/** 撤销未支付订单（未启动不扣费） */
export async function qiekjCancelOrder(orderId: string): Promise<void> {
  try {
    await cancelQiekjOrder(orderId)
    update({
      pendingOrder: qiekjStore.getState().pendingOrder?.orderId === orderId ? null : qiekjStore.getState().pendingOrder,
      lastPay: null
    })
    void refreshQiekjAll()
  } catch (e) {
    rethrowAuth(e)
  }
}

/** 主动查询某笔订单是否已支付（支付结果双查） */
export async function qiekjCheckPaid(orderId: string): Promise<boolean> {
  try {
    const paid = await confirmQiekjPayStatus(orderId)
    if (paid) {
      update({
        pendingOrder: qiekjStore.getState().pendingOrder?.orderId === orderId ? null : qiekjStore.getState().pendingOrder
      })
      void refreshQiekjAll()
    }
    return paid
  } catch (e) {
    rethrowAuth(e)
  }
}
