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
  fetchQiekjOrders,
  fetchQiekjRecentDevices,
  fetchQiekjWallet,
  loadQiekjDevice,
  payLaundryWithBalance,
  prepayQiekjWallet,
  scanQiekjCode
} from '../services/qiekj/laundry'
import type { QkPayCheckResult } from '../services/qiekj/laundry'
import type { QkAstrictBalance, QkDeviceDetail, QkOrder, QkPendingOrder, QkRecentDevice, QkSku } from '../services/qiekj/types'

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

export async function refreshQiekjAll(): Promise<void> {
  if (!qiekjStore.getState().token) return
  try {
    const [devices, orders, wallet] = await Promise.all([
      fetchQiekjRecentDevices().catch((e: unknown) => {
        if (e instanceof QiekjAuthError) throw e
        return qiekjStore.getState().recentDevices
      }),
      fetchQiekjOrders().catch((e: unknown) => {
        if (e instanceof QiekjAuthError) throw e
        return qiekjStore.getState().orders
      }),
      fetchQiekjWallet().catch((e: unknown) => {
        if (e instanceof QiekjAuthError) throw e
        return null
      })
    ])
    const patch: Partial<QiekjState> = { recentDevices: devices, orders }
    if (wallet) {
      patch.balance = wallet.balance ?? qiekjStore.getState().balance
      patch.hasVip = wallet.hasVip
      patch.astrict = wallet.astrict
      if (wallet.phone && !qiekjStore.getState().phone) patch.phone = wallet.phone
    }
    // 待支付订单若在服务端状态已变化，清掉本地挂单
    const pending = qiekjStore.getState().pendingOrder
    if (pending) {
      const match = orders.find(o => o.id === pending.orderId || o.orderNo === pending.orderId)
      if (match && match.status !== 0) patch.pendingOrder = null
    }
    update(patch)
  } catch (e) {
    if (e instanceof QiekjAuthError) expireSession()
  }
}

export async function qiekjRefreshOrders(): Promise<QkOrder[]> {
  try {
    const orders = await fetchQiekjOrders()
    const patch: Partial<QiekjState> = { orders }
    const pending = qiekjStore.getState().pendingOrder
    if (pending) {
      const match = orders.find(o => o.id === pending.orderId || o.orderNo === pending.orderId)
      if (match && match.status !== 0) patch.pendingOrder = null
    }
    update(patch)
    return orders
  } catch (e) {
    rethrowAuth(e)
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