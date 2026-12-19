import { createStore } from './createStore'
import { loadJson, removeKey, saveJson } from '../services/shared/storage'
import { EquAuthError, setEquClientSession } from '../services/equ/client'
import { fetchEquUserDetail, loginEquByMobile, loginEquByToken } from '../services/equ/auth'
import {
  fetchEquConsumerOrders,
  fetchEquNoPaymentOrders,
  fetchEquRecentDevices,
  lookupEquDevice,
  startEquShower,
  stopEquShower
} from '../services/equ/shower'
import type {
  EquActiveOrder,
  EquOrderInfo,
  EquSavedDevice,
  EquSession,
  EquUserDetail
} from '../services/equ/types'

const K_SESSION = 'lnu.equ.session'
const K_ACCOUNT = 'lnu.equ.account'
const K_DEVICES = 'lnu.equ.devices'
const K_DEVICES_SYNCED = 'lnu.equ.devicesSynced'
const K_ACTIVE = 'lnu.equ.activeOrders'
const K_ORDERS = 'lnu.equ.orders'

export interface EquAccountView {
  name: string
  telephone: string
  studentId: string
  projectName: string
  balance: string | null
}

export interface EquState {
  session: EquSession | null
  account: EquAccountView | null
  devices: EquSavedDevice[]
  devicesSynced: boolean
  deviceSyncing: boolean
  activeOrders: EquActiveOrder[]
  orders: EquOrderInfo[]
  polling: boolean
}

function toAccountView(detail: EquUserDetail | null, session: EquSession | null): EquAccountView | null {
  if (!detail && !session) return null
  const rawBalance = detail?.balance ?? detail?.money
  return {
    name: String(detail?.real_name ?? detail?.nickname ?? detail?.name ?? session?.name ?? '已登录').trim() || '已登录',
    telephone: String(detail?.telephone ?? detail?.mobile ?? session?.telephone ?? '').trim(),
    studentId: String(detail?.student_id ?? '').trim(),
    projectName: String(detail?.project_name ?? '').trim(),
    balance: rawBalance !== undefined && rawBalance !== null && rawBalance !== '' ? String(rawBalance) : null
  }
}

function initialState(): EquState {
  const session = loadJson<EquSession | null>(K_SESSION, null)
  setEquClientSession(session)
  return {
    session,
    account: session ? loadJson<EquAccountView | null>(K_ACCOUNT, null) : null,
    devices: session ? loadJson<EquSavedDevice[]>(K_DEVICES, []) : [],
    devicesSynced: session ? loadJson<boolean>(K_DEVICES_SYNCED, false) : false,
    deviceSyncing: false,
    activeOrders: session ? loadJson<EquActiveOrder[]>(K_ACTIVE, []) : [],
    orders: session ? loadJson<EquOrderInfo[]>(K_ORDERS, []) : [],
    polling: false
  }
}

export const equStore = createStore<EquState>(initialState())

function persist() {
  const s = equStore.getState()
  if (s.session) {
    saveJson(K_SESSION, s.session)
    saveJson(K_ACCOUNT, s.account)
    saveJson(K_DEVICES, s.devices)
    saveJson(K_DEVICES_SYNCED, s.devicesSynced)
    saveJson(K_ACTIVE, s.activeOrders)
    saveJson(K_ORDERS, s.orders)
  } else {
    removeKey(K_SESSION)
    removeKey(K_ACCOUNT)
    removeKey(K_DEVICES)
    removeKey(K_DEVICES_SYNCED)
    removeKey(K_ACTIVE)
    removeKey(K_ORDERS)
  }
}

function update(patch: Partial<EquState>) {
  equStore.setState(patch)
  persist()
}

function expireSession() {
  setEquClientSession(null)
  update({
    session: null,
    account: null,
    devices: [],
    devicesSynced: false,
    deviceSyncing: false,
    activeOrders: [],
    orders: []
  })
}

function rethrowAuth(e: unknown): never {
  if (e instanceof EquAuthError) expireSession()
  throw e
}

export async function equLoginByMobile(telephone: string, password: string): Promise<void> {
  const session = await loginEquByMobile(telephone, password)
  update({
    session,
    account: toAccountView(null, session),
    devices: [],
    devicesSynced: false,
    deviceSyncing: false,
    activeOrders: [],
    orders: []
  })
  await refreshEquAccount().catch(() => undefined)
}

export async function equLoginByToken(token: string): Promise<void> {
  const { session, detail } = await loginEquByToken(token)
  update({
    session,
    account: toAccountView(detail, session),
    devices: [],
    devicesSynced: false,
    deviceSyncing: false,
    activeOrders: [],
    orders: []
  })
}

export function equLogout(): void {
  expireSession()
}

export async function refreshEquAccount(): Promise<EquAccountView | null> {
  const s = equStore.getState().session
  if (!s) return null
  try {
    const detail = await fetchEquUserDetail()
    const account = toAccountView(detail, s)
    update({ account })
    return account
  } catch (e) {
    if (e instanceof EquAuthError) expireSession()
    return null
  }
}

export async function equEnsureInitialDevices(): Promise<void> {
  const st = equStore.getState()
  if (!st.session || st.devicesSynced || st.deviceSyncing) return
  if (st.devices.length > 0) {
    update({ devicesSynced: true })
    return
  }
  equStore.setState({ deviceSyncing: true })
  try {
    const recent = await fetchEquRecentDevices(1)
    const current = equStore.getState().devices
    const existing = new Set(current.map(d => d.snCode || d.deviceId))
    const merged = [...current, ...recent.filter(d => !existing.has(d.snCode || d.deviceId))]
    update({ devices: merged, devicesSynced: true })
  } catch (e) {
    if (e instanceof EquAuthError) expireSession()
  } finally {
    equStore.setState({ deviceSyncing: false })
  }
}

export async function equAddDeviceByInput(input: string): Promise<EquSavedDevice> {
  try {
    const device = await lookupEquDevice(input)
    const current = equStore.getState().devices
    const next = [
      device,
      ...current.filter(d => d.deviceId !== device.deviceId && d.snCode !== device.snCode)
    ]
    update({ devices: next })
    return device
  } catch (e) {
    return rethrowAuth(e)
  }
}

export function equRemoveDevice(deviceId: string): void {
  const next = equStore.getState().devices.filter(d => d.deviceId !== deviceId)
  update({ devices: next })
}

export async function equStartShower(device: EquSavedDevice): Promise<EquActiveOrder> {
  try {
    const active = await startEquShower(device)
    const next = [
      active,
      ...equStore.getState().activeOrders.filter(o => o.orderId !== active.orderId)
    ]
    update({ activeOrders: next })
    return active
  } catch (e) {
    return rethrowAuth(e)
  }
}

export async function equStopShower(orderId: string): Promise<void> {
  const order = equStore.getState().activeOrders.find(o => o.orderId === orderId)
  if (order && Number(order.supplierId) !== 2 && Date.now() - order.startedAt < 15000) {
    throw new Error('请等 15 秒后重试')
  }
  try {
    await stopEquShower(orderId, order?.snCode, order?.supplierId)
    const next = equStore.getState().activeOrders.filter(o => o.orderId !== orderId)
    update({ activeOrders: next })
  } catch (e) {
    return rethrowAuth(e)
  }
}

export async function equPollActiveOrders(): Promise<void> {
  const st = equStore.getState()
  if (!st.session || st.activeOrders.length === 0 || st.polling) return
  update({ polling: true })
  try {
    const unpaid = await fetchEquNoPaymentOrders()
    if (unpaid.length === 0) return
    const endedIds = new Set(
      unpaid
        .map(o => String(o.order_sn ?? o.orderId ?? o.order_id ?? o.orderNo ?? o.order_no ?? '').trim())
        .filter(Boolean)
    )
    if (endedIds.size > 0) {
      const next = equStore.getState().activeOrders.filter(o => !endedIds.has(o.orderId))
      if (next.length !== equStore.getState().activeOrders.length) {
        update({ activeOrders: next })
      }
    }
  } catch (e) {
    if (e instanceof EquAuthError) expireSession()
  } finally {
    update({ polling: false })
  }
}

export async function equLoadOrders(page = 1): Promise<EquOrderInfo[]> {
  try {
    const list = await fetchEquConsumerOrders(page)
    update({ orders: list })
    return list
  } catch (e) {
    return rethrowAuth(e)
  }
}
