import { createStore } from './createStore'
import { loadJson, removeKey, saveJson } from '../services/shared/storage'
import { QzxyAuthError, setQzxyClientSession } from '../services/qzxy/client'
import { loginQzxyByPassword, loginQzxyBySms, loginQzxyByToken } from '../services/qzxy/auth'
import { fetchQzxyAccountSummary } from '../services/qzxy/account'
import {
  checkPresence,
  closeQzxyShower,
  fetchQzxyBills,
  fetchQzxyRecentDevices,
  formatQzxyDeviceName,
  lookupQzxyDevice,
  queryQzxySettlement,
  startQzxyShower
} from '../services/qzxy/shower'
import type {
  QzxyActiveOrder,
  QzxyBillView,
  QzxyDeviceInfo,
  QzxyPendingSettlement,
  QzxySavedDevice,
  QzxySession
} from '../services/qzxy/types'

const K_SESSION = 'lnu.qzxy.session'
const K_ACCOUNT = 'lnu.qzxy.account'
const K_DEVICES = 'lnu.qzxy.devices'
const K_DEVICES_SYNCED = 'lnu.qzxy.devicesSynced'
const K_ACTIVE = 'lnu.qzxy.activeOrders'
const K_PENDING = 'lnu.qzxy.pendingSettlements'
const K_BILLS = 'lnu.qzxy.bills'

export interface QzxyAccountView {
  name: string
  studentId: string
  schoolName: string
  campusBalance: string | null
  walletMoney: string | null
}

/** 关阀后展示给用户的结算结果（pending=true 表示金额待确认） */
export interface QzxySettlementNotice {
  snCode: string
  orderNo: string
  deviceName: string
  amountYuan: number | null
  pending: boolean
  message?: string
  at: number
}

export interface QzxyState {
  session: QzxySession | null
  account: QzxyAccountView | null
  devices: QzxySavedDevice[]
  /** 是否已尝试从官方使用记录同步过常用热水器（成功后不再自动重复导入，手动删除也不会再冒出来） */
  devicesSynced: boolean
  deviceSyncing: boolean
  activeOrders: QzxyActiveOrder[]
  pendingSettlements: QzxyPendingSettlement[]
  bills: Record<string, QzxyBillView[]>
  settlementNotice: QzxySettlementNotice | null
  polling: boolean
}

function initialState(): QzxyState {
  const session = loadJson<QzxySession | null>(K_SESSION, null)
  setQzxyClientSession(session)
  return {
    session,
    account: session ? loadJson<QzxyAccountView | null>(K_ACCOUNT, null) : null,
    devices: session ? loadJson<QzxySavedDevice[]>(K_DEVICES, []) : [],
    devicesSynced: session ? loadJson<boolean>(K_DEVICES_SYNCED, false) : false,
    deviceSyncing: false,
    activeOrders: session ? loadJson<QzxyActiveOrder[]>(K_ACTIVE, []) : [],
    pendingSettlements: session ? loadJson<QzxyPendingSettlement[]>(K_PENDING, []) : [],
    bills: session ? loadJson<Record<string, QzxyBillView[]>>(K_BILLS, {}) : {},
    settlementNotice: null,
    polling: false
  }
}

export const qzxyStore = createStore<QzxyState>(initialState())

function persist() {
  const s = qzxyStore.getState()
  if (s.session) {
    saveJson(K_SESSION, s.session)
    saveJson(K_ACCOUNT, s.account)
    saveJson(K_DEVICES, s.devices)
    saveJson(K_DEVICES_SYNCED, s.devicesSynced)
    saveJson(K_ACTIVE, s.activeOrders)
    saveJson(K_PENDING, s.pendingSettlements)
    saveJson(K_BILLS, s.bills)
  } else {
    removeKey(K_SESSION)
    removeKey(K_ACCOUNT)
    removeKey(K_DEVICES)
    removeKey(K_DEVICES_SYNCED)
    removeKey(K_ACTIVE)
    removeKey(K_PENDING)
    removeKey(K_BILLS)
  }
}

function update(patch: Partial<QzxyState>) {
  qzxyStore.setState(patch)
  persist()
}

function expireSession() {
  setQzxyClientSession(null)
  update({
    session: null,
    account: null,
    devices: [],
    devicesSynced: false,
    deviceSyncing: false,
    activeOrders: [],
    pendingSettlements: [],
    bills: {},
    settlementNotice: null
  })
}

/** 若是登录态失效：清空本地会话后继续抛出，让调用方提示重新登录 */
function rethrowAuth(e: unknown): never {
  if (e instanceof QzxyAuthError) expireSession()
  throw e
}

// ---------------------------------------------------------------------------
// 登录 / 登出 / 账号
// ---------------------------------------------------------------------------

function completeLogin(session: QzxySession) {
  setQzxyClientSession(session)
  update({
    session,
    account: null,
    devices: [],
    devicesSynced: false,
    deviceSyncing: false,
    activeOrders: [],
    pendingSettlements: [],
    bills: {},
    settlementNotice: null
  })
}

export async function qzxyLoginBySms(phone: string, smsCode: string): Promise<void> {
  const session = await loginQzxyBySms(phone, smsCode)
  completeLogin(session)
  await refreshQzxyAccount().catch(() => {})
  void qzxyEnsureInitialDevices()
}

export async function qzxyLoginByPassword(phone: string, password: string): Promise<void> {
  const session = await loginQzxyByPassword(phone, password)
  completeLogin(session)
  await refreshQzxyAccount().catch(() => {})
  void qzxyEnsureInitialDevices()
}

/** Token 登录：粘贴「查看 Token」复制的整段文本；校验失败时恢复登录前的客户端会话 */
export async function qzxyLoginByToken(token: string): Promise<void> {
  const prev = qzxyStore.getState().session
  const session = await loginQzxyByToken(token).catch((e: unknown) => {
    setQzxyClientSession(prev)
    throw e
  })
  completeLogin(session)
  await refreshQzxyAccount().catch(() => {})
  void qzxyEnsureInitialDevices()
}

export function qzxyLogout(): void {
  expireSession()
}

/** 刷新姓名 / 学号 / 学校名 / 一卡通余额 / 钱包余额（各接口失败互不影响，后台调用） */
export async function refreshQzxyAccount(): Promise<void> {
  const st = qzxyStore.getState()
  if (!st.session) return
  try {
    const summary = await fetchQzxyAccountSummary()
    const prev = qzxyStore.getState().account
    update({
      account: {
        name: summary.name || prev?.name || st.session.name || '',
        studentId: summary.studentId || prev?.studentId || '',
        schoolName: summary.schoolName || prev?.schoolName || '',
        campusBalance: summary.campusBalance ?? prev?.campusBalance ?? null,
        walletMoney: summary.walletMoney ?? prev?.walletMoney ?? null
      }
    })
  } catch (e) {
    if (e instanceof QzxyAuthError) expireSession()
    // 网络失败保持原有信息
  }
}

// ---------------------------------------------------------------------------
// 设备
// ---------------------------------------------------------------------------

function toSavedDevice(info: QzxyDeviceInfo): QzxySavedDevice {
  const deviceName = String(info.deviceName ?? '')
  return {
    snCode: String(info.snCode ?? ''),
    macAddress: String(info.macAddress ?? ''),
    deviceName,
    displayName: formatQzxyDeviceName(deviceName) || deviceName || '热水器',
    withholdMoney: Number(info.withholdMoney ?? 0) || 0,
    lastUsedAt: Date.now(),
    projectId: info.projectId ?? null
  }
}

/** 扫码/输入序列号 → 查询设备 → 加入「常用设备」 */
export async function qzxyAddDeviceBySerial(serial: string): Promise<QzxySavedDevice> {
  try {
    const info = await lookupQzxyDevice(serial)
    if (!info || !info.snCode) throw new Error('未找到该设备，请确认二维码是否正确')
    const saved = toSavedDevice(info)
    const list = qzxyStore.getState().devices.filter(d => d.snCode !== saved.snCode)
    update({ devices: [saved, ...list].slice(0, 30) })
    return saved
  } catch (e) {
    rethrowAuth(e)
  }
}

export function qzxyRemoveDevice(snCode: string): void {
  update({ devices: qzxyStore.getState().devices.filter(d => d.snCode !== snCode) })
}

/**
 * 首次进入洗澡页（或刚登录）时，从官方账单 + 设备详情接口同步一次常用热水器。
 * 成功（即使结果为空）后置 devicesSynced=true，之后不再重复自动导入；失败则静默，留给用户手动添加。
 */
export async function qzxyEnsureInitialDevices(): Promise<void> {
  const st = qzxyStore.getState()
  if (!st.session || st.devicesSynced || st.deviceSyncing) return
  qzxyStore.setState({ deviceSyncing: true })
  try {
    const infos = await fetchQzxyRecentDevices()
    const current = qzxyStore.getState()
    if (!current.session) return
    const existing = current.devices
    const seen = new Set(existing.map(d => d.snCode.toUpperCase()))
    const now = Date.now()
    const imported: QzxySavedDevice[] = []
    for (const info of infos) {
      const saved = toSavedDevice(info)
      if (!saved.snCode) continue
      const key = saved.snCode.toUpperCase()
      if (seen.has(key)) continue
      seen.add(key)
      imported.push({ ...saved, lastUsedAt: now - imported.length })
    }
    update({
      devices: [...existing, ...imported].slice(0, 30),
      devicesSynced: true,
      deviceSyncing: false
    })
  } catch (e) {
    if (e instanceof QzxyAuthError) {
      expireSession()
      return
    }
    qzxyStore.setState({ deviceSyncing: false })
  }
}

function touchDevice(snCode: string) {
  const devices = qzxyStore.getState().devices
    .map(d => (d.snCode === snCode ? { ...d, lastUsedAt: Date.now() } : d))
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
  update({ devices })
}

// ---------------------------------------------------------------------------
// 洗澡：开始 / 结束 / 结算
// ---------------------------------------------------------------------------

export interface QzxyStartResult {
  ok: boolean
  resumed?: boolean
  message?: string
}

function addActiveOrder(order: QzxyActiveOrder) {
  const list = qzxyStore.getState().activeOrders.filter(o => o.snCode !== order.snCode)
  update({ activeOrders: [...list, order] })
}

function removeActiveOrder(snCode: string) {
  update({ activeOrders: qzxyStore.getState().activeOrders.filter(o => o.snCode !== snCode) })
}

export async function qzxyStartShower(snCode: string): Promise<QzxyStartResult> {
  const st = qzxyStore.getState()
  if (!st.session) return { ok: false, message: '请先登录趣智校园账号' }
  if (st.activeOrders.some(o => o.snCode === snCode)) return { ok: true, resumed: true }
  try {
    const outcome = await startQzxyShower(snCode)
    if (outcome.kind === 'occupied') return { ok: false, message: '设备正在被他人使用' }
    if (outcome.kind === 'failed') return { ok: false, message: outcome.message }
    if (outcome.kind === 'unknown') return { ok: false, message: outcome.message }

    const device = st.devices.find(d => d.snCode === snCode)
    const deviceName = device?.displayName || '热水器'
    const now = Date.now()
    if (outcome.kind === 'resumed') {
      addActiveOrder({ snCode, orderNo: outcome.orderNo, deviceName, startedAt: now, autoDisconSeconds: 0 })
      touchDevice(snCode)
      return { ok: true, resumed: true }
    }
    addActiveOrder({
      snCode,
      orderNo: outcome.orderNo,
      deviceName,
      startedAt: now,
      autoDisconSeconds: outcome.autoDisconSeconds,
      preDeductMoney: outcome.preDeductMoney ?? undefined
    })
    touchDevice(snCode)
    return { ok: true, resumed: false }
  } catch (e) {
    rethrowAuth(e)
  }
}

export async function qzxyStopShower(snCode: string): Promise<{ ok: boolean; message?: string }> {
  const st = qzxyStore.getState()
  if (!st.session) return { ok: false, message: '请先登录趣智校园账号' }
  const order = st.activeOrders.find(o => o.snCode === snCode)
  if (!order) return { ok: true }
  try {
    let orderNo = order.orderNo
    if (!orderNo) {
      const p = await checkPresence(snCode, '')
      if (p.kind === 'original' && p.orderNo) {
        orderNo = p.orderNo
        update({
          activeOrders: qzxyStore.getState().activeOrders.map(o => (o.snCode === snCode ? { ...o, orderNo: p.orderNo! } : o))
        })
      } else if (p.kind === 'ended') {
        removeActiveOrder(snCode)
        return { ok: true }
      } else {
        return { ok: false, message: '当前订单状态未确认，请稍后重试' }
      }
    }

    const outcome = await closeQzxyShower(snCode, orderNo)
    if (outcome.kind === 'closed') {
      removeActiveOrder(snCode)
      if (orderNo) void settleOrder(snCode, orderNo, order.deviceName)
      return { ok: true }
    }
    return { ok: false, message: outcome.message }
  } catch (e) {
    rethrowAuth(e)
  }
}

/** 查消费结果并更新提示（失败也记为待对账） */
async function settleOrder(snCode: string, orderNo: string, deviceName: string): Promise<void> {
  if (!orderNo) return
  let settled = false
  let message = ''
  try {
    const res = await queryQzxySettlement(snCode, orderNo)
    if (res.kind === 'settled') {
      settled = true
      const notice: QzxySettlementNotice = {
        snCode, orderNo, deviceName, amountYuan: res.yuan, pending: false, at: Date.now()
      }
      update({
        pendingSettlements: qzxyStore.getState().pendingSettlements.filter(p => p.orderNo !== orderNo),
        settlementNotice: notice
      })
      return
    }
    message = res.message
  } catch (e) {
    if (e instanceof QzxyAuthError) {
      expireSession()
      return
    }
    message = e instanceof Error ? e.message : '金额查询失败'
  }
  if (settled) return
  const list = qzxyStore.getState().pendingSettlements
  const pending = list.some(p => p.orderNo === orderNo)
    ? list
    : [...list, { snCode, orderNo, deviceName, endedAt: Date.now() }]
  update({
    pendingSettlements: pending,
    settlementNotice: { snCode, orderNo, deviceName, amountYuan: null, pending: true, message, at: Date.now() }
  })
}

/** 对「待对账」记录重新查询金额 */
export async function qzxyRetryPendingSettlement(orderNo: string): Promise<QzxySettlementNotice | null> {
  const st = qzxyStore.getState()
  const item = st.pendingSettlements.find(p => p.orderNo === orderNo)
  const fromNotice = st.settlementNotice && st.settlementNotice.orderNo === orderNo
    ? { snCode: st.settlementNotice.snCode, deviceName: st.settlementNotice.deviceName }
    : null
  const target = item ? { snCode: item.snCode, deviceName: item.deviceName } : fromNotice
  if (!target) return null
  try {
    const res = await queryQzxySettlement(target.snCode, orderNo)
    if (res.kind === 'settled') {
      const notice: QzxySettlementNotice = {
        snCode: target.snCode, orderNo, deviceName: target.deviceName, amountYuan: res.yuan, pending: false, at: Date.now()
      }
      update({
        pendingSettlements: qzxyStore.getState().pendingSettlements.filter(p => p.orderNo !== orderNo),
        settlementNotice: notice
      })
      return notice
    }
    return null
  } catch (e) {
    if (e instanceof QzxyAuthError) expireSession()
    return null
  }
}

export function qzxyClearSettlementNotice(): void {
  qzxyStore.setState({ settlementNotice: null })
}

/** 手动忽略「待对账」记录（如已确认未产生消费） */
export function qzxyDismissPendingSettlement(orderNo: string): void {
  const st = qzxyStore.getState()
  update({
    pendingSettlements: st.pendingSettlements.filter(p => p.orderNo !== orderNo),
    settlementNotice: st.settlementNotice?.orderNo === orderNo ? null : st.settlementNotice
  })
}

/**
 * 巡检活跃订单（页面可见时每 15s 调一次）：
 *  - 订单消失（自动关停 / 别处关掉）→ 清理本地状态并结算
 *  - 网络失败（unknown）→ 什么都不做，下一轮再查
 */
export async function qzxyPollActiveOrders(): Promise<void> {
  const st = qzxyStore.getState()
  if (!st.session || st.polling || st.activeOrders.length === 0) return
  qzxyStore.setState({ polling: true })
  try {
    for (const order of [...st.activeOrders]) {
      let presence
      try {
        presence = await checkPresence(order.snCode, order.orderNo)
      } catch (e) {
        if (e instanceof QzxyAuthError) {
          expireSession()
          return
        }
        continue
      }
      if (presence.kind === 'ended') {
        removeActiveOrder(order.snCode)
        if (order.orderNo) await settleOrder(order.snCode, order.orderNo, order.deviceName)
      } else if (presence.kind === 'original' && !order.orderNo && presence.orderNo) {
        update({
          activeOrders: qzxyStore.getState().activeOrders.map(o =>
            o.snCode === order.snCode ? { ...o, orderNo: presence!.orderNo! } : o
          )
        })
      }
    }
  } finally {
    qzxyStore.setState({ polling: false })
  }
}

// ---------------------------------------------------------------------------
// 账单
// ---------------------------------------------------------------------------

export async function qzxyLoadBills(month: string, force = false): Promise<QzxyBillView[]> {
  const cached = qzxyStore.getState().bills[month]
  if (cached && !force) return cached
  try {
    const list = await fetchQzxyBills(month)
    update({ bills: { ...qzxyStore.getState().bills, [month]: list } })
    return list
  } catch (e) {
    rethrowAuth(e)
  }
}