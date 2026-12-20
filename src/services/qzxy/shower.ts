import { delay } from '../shared/delay'
import { toNumber } from '../shared/money'
import { qzxyLookupCandidates } from '../shared/qr'
import { recentMonths } from '../shared/time'
import { qzxyApi, QzxyAuthError, qzxyMessage } from './client'
import type {
  QzxyBillItem,
  QzxyBillView,
  QzxyDeviceInfo,
  QzxyEnvelope,
  QzxyOrderStatus
} from './types'

// ---------------------------------------------------------------------------
// 订单归属判定（移植自 linyu 的 OrderUsageStatus.kt / ShowerOrderTarget.kt）
// ---------------------------------------------------------------------------

/** 设备是否被占用：true=有进行中订单；false=明确空闲；null=查询失败无法确认 */
export function deviceInUse(env: QzxyEnvelope<QzxyOrderStatus>): boolean | null {
  if (env.errorCode === 307 || (env.success === true && env.data?.orderNo != null)) return true
  if (env.success === true) return false
  return null
}

/** 只有明确属于当前账户、且设备与订单号都能对上的订单才可恢复 */
export function ownedOrderNo(env: QzxyEnvelope<QzxyOrderStatus>, expectedSnCode: string): string | null {
  const order = env.data
  if (!order) return null
  if (deviceInUse(env) !== true || order.isOwner !== true) return null
  if (order.snCode && order.snCode.toLowerCase() !== expectedSnCode.toLowerCase()) return null
  const no = order.orderNo
  return no && no.trim() ? no : null
}

export interface OrderPresence {
  kind: 'original' | 'ended' | 'unknown'
  orderNo?: string
  replacingOrderOwner?: boolean | null
}

/** 根据 queryUsing 响应判断“原订单是否仍在设备上” */
export function orderPresence(env: QzxyEnvelope<QzxyOrderStatus>, snCode: string, orderNo: string): OrderPresence {
  const data = env.data
  if (data?.snCode && data.snCode.toLowerCase() !== snCode.toLowerCase()) {
    return { kind: 'unknown' }
  }
  const inUse = deviceInUse(env)
  if (inUse === false) return { kind: 'ended' }
  if (inUse === null) return { kind: 'unknown' }
  if (data?.isOwner === false) return { kind: 'ended', replacingOrderOwner: false }
  const active = ownedOrderNo(env, snCode)
  if (!active) return { kind: 'unknown' }
  if (orderNo && orderNo !== active) return { kind: 'ended', replacingOrderOwner: true }
  return { kind: 'original', orderNo: active }
}

export function isAlreadyClosedMessage(message?: string | null): boolean {
  const text = (message ?? '').trim()
  if (!text) return false
  return ['已结束', '已关闭', '不存在', '已完成', '未在使用', '无订单', '已结算'].some(k => text.includes(k))
}

// ---------------------------------------------------------------------------
// 设备名格式化（移植自 linyu DeviceModels.formatDeviceName）
// ---------------------------------------------------------------------------

export function formatQzxyDeviceName(raw: string): string {
  const name = raw ?? ''
  const formatted = name
    .replace(/^热水[器表变][- ]*/, '')
    .replace(/^直饮[- ]*(开水|冷水|热水|温水)[- ]*/, '')
    .replace(/^(开水|冷水|温水)[- ]*/, '')
    .replace(/^(平衡|直饮水?机?)[- ]*/, '')
    .replace(/^洗手台\d*[- ]*/, '')
    .replace(/[- ](直饮)?(开水|冷水|热水|温水)$/, '')
    .replace(/-\d+层-/, '-')
    .replace(/洗手台$/, '房')
    .replace(/-/g, ' ')
    .trim()
  return formatted || name
}

export function formatBillDescription(description: string): string {
  const text = description ?? ''
  const idx = text.indexOf(':')
  const after = idx >= 0 ? text.slice(idx + 1) : text
  return formatQzxyDeviceName(after)
}

// ---------------------------------------------------------------------------
// 设备查询
// ---------------------------------------------------------------------------

/** 按 12 位序列号（或带冒号 MAC）查设备信息；查不到返回 null */
export async function lookupQzxyDevice(serial: string): Promise<QzxyDeviceInfo | null> {
  const candidates = qzxyLookupCandidates(serial)
  for (const mac of candidates) {
    const env = await qzxyApi.deviceInfoByMac(mac)
    if (env.success && env.data) return env.data
  }
  return null
}

// ---------------------------------------------------------------------------
// 从官方使用记录获取常用设备
// ---------------------------------------------------------------------------

const SHOWER_BIG_TYPE_ID = 4

/** 是否洗澡热水器（优先按 bigTypeId=4 判断，字段缺失时用名称兜底） */
export function isQzxyShowerDevice(info: QzxyDeviceInfo): boolean {
  const rawType = info.bigTypeId
  if (rawType !== null && rawType !== undefined && rawType !== '') {
    return Number(rawType) === SHOWER_BIG_TYPE_ID
  }
  const label = `${info.bigTypeName ?? ''} ${info.smallTypeName ?? ''} ${info.deviceName ?? ''} ${info.deviceDesc ?? ''}`
  return label.includes('热水') || label.includes('淋浴')
}

/** 从账单（按时间倒序）里提取近期用过的热水器 deviceId，去重并保持最近使用顺序 */
export function recentQzxyDeviceIdsFromBills(items: QzxyBillItem[], limit = 8): Array<string | number> {
  const out: Array<string | number> = []
  const seen = new Set<string>()
  for (const item of items) {
    const bill = item?.consumeBillDTO
    const id = bill?.deviceId
    if (id === null || id === undefined || id === '') continue
    const consumeType = String(bill?.consumeType ?? '').trim()
    const desc = String(bill?.description ?? bill?.deviceDescription ?? '').trim()
    if (consumeType && !consumeType.includes('热水')) continue
    if (!consumeType && desc && !desc.includes('热水')) continue
    const key = String(id)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(id)
    if (out.length >= limit) break
  }
  return out
}

/**
 * 官方接口自动获取“常用热水器”：
 * 1. 最近 3 个月账单 → 账单里的 deviceId（只取热水表）
 * 2. /device/info/id → 补齐 snCode、macAddress、预扣金额等
 * 任一月份失败不影响其他月份；全部失败时抛出，便于上层下次重试。
 */
export async function fetchQzxyRecentDevices(
  monthCount = 3,
  limit = 8,
  now = new Date()
): Promise<QzxyDeviceInfo[]> {
  const months = recentMonths(monthCount, now)
  let billOk = 0
  const monthResults = await Promise.all(months.map(async month => {
    try {
      const env = await qzxyApi.billList(month)
      if (env.success) {
        billOk += 1
        return Array.isArray(env.data) ? env.data : ([] as QzxyBillItem[])
      }
      return [] as QzxyBillItem[]
    } catch (e) {
      if (e instanceof QzxyAuthError) throw e
      return [] as QzxyBillItem[]
    }
  }))
  if (billOk === 0) throw new Error('账单查询失败，无法获取常用热水器')

  const ids = recentQzxyDeviceIdsFromBills(monthResults.flat(), limit)
  if (ids.length === 0) return []

  let infoOk = 0
  const infos = await Promise.all(ids.map(async deviceId => {
    try {
      const env = await qzxyApi.deviceInfoById(deviceId)
      if (env.success && env.data) {
        infoOk += 1
        return env.data
      }
    } catch (e) {
      if (e instanceof QzxyAuthError) throw e
    }
    return null
  }))
  if (infoOk === 0) throw new Error('设备信息查询失败，无法获取常用热水器')

  const out: QzxyDeviceInfo[] = []
  const seenSn = new Set<string>()
  for (const info of infos) {
    if (!info || !info.snCode || !isQzxyShowerDevice(info)) continue
    const sn = String(info.snCode).toUpperCase()
    if (seenSn.has(sn)) continue
    seenSn.add(sn)
    out.push(info)
  }
  return out
}

// ---------------------------------------------------------------------------
// 开始洗澡
// ---------------------------------------------------------------------------

export type OpenOutcome =
  | { kind: 'opened'; orderNo: string; autoDisconSeconds: number; preDeductMoney: number | null }
  | { kind: 'resumed'; orderNo: string }
  | { kind: 'occupied' }
  | { kind: 'failed'; message: string; errorCode?: number }
  | { kind: 'unknown'; message: string }

function errText(e: unknown, fallback: string): string {
  if (e instanceof Error && e.message) return e.message
  return fallback
}

/**
 * 开始洗澡（照搬 linyu ShowerController.openValve 的云端流程）：
 *  1. queryUsing 检查是否已有订单 → 属于自己则恢复，他人占用则拒绝
 *  2. downRate 下发开阀
 *  3. 轮询 downRateResult 确认（最多 9 次 × 700ms），拿 orderNo / 自动关停秒数
 */
export async function startQzxyShower(snCode: string): Promise<OpenOutcome> {
  if (!snCode) return { kind: 'failed', message: '设备信息不完整' }

  // 1. 检查设备是否已有进行中订单
  let statusEnv: QzxyEnvelope<QzxyOrderStatus>
  try {
    statusEnv = await qzxyApi.queryUsing(snCode)
  } catch (e) {
    if (e instanceof QzxyAuthError) throw e
    return { kind: 'failed', message: errText(e, '设备状态查询失败，请重试') }
  }
  const inUse = deviceInUse(statusEnv)
  if (inUse === true) {
    const owned = ownedOrderNo(statusEnv, snCode)
    if (owned) return { kind: 'resumed', orderNo: owned }
    return { kind: 'occupied' }
  }
  if (inUse === null) {
    return { kind: 'failed', message: qzxyMessage(statusEnv, '设备状态查询失败，请重试'), errorCode: statusEnv.errorCode }
  }

  // 2. 下发开阀
  let startEnv: QzxyEnvelope<{ autoDisConTime?: number | null; preDeductMoney?: number | null }>
  try {
    startEnv = await qzxyApi.downRate(snCode)
  } catch (e) {
    if (e instanceof QzxyAuthError) throw e
    return { kind: 'unknown', message: '开阀结果未确认，请稍后刷新设备状态' }
  }
  if (!startEnv.success) {
    return { kind: 'failed', message: qzxyMessage(startEnv, '开始失败'), errorCode: startEnv.errorCode }
  }

  // 3. 轮询确认开阀
  let opened = false
  let orderNo = ''
  let autoDiscon = Number(startEnv.data?.autoDisConTime ?? 0) || 0
  let preDeduct: number | null = toNumber(startEnv.data?.preDeductMoney)

  for (let i = 0; i < 9; i++) {
    await delay(700)
    try {
      const r = await qzxyApi.downRateResult(snCode)
      const d = r.data
      if (r.success && (d?.state === 0 || d?.result === 0 || (d?.orderNo != null && d.orderNo !== ''))) {
        opened = true
        orderNo = String(d?.orderNo ?? '')
        const t = Number(d?.autoDisConTime ?? 0)
        if (Number.isFinite(t) && t > 0) autoDiscon = t
        const pd = toNumber(d?.preDeductMoney)
        if (pd !== null) preDeduct = pd
        break
      }
      const t = Number(r.data?.autoDisConTime ?? 0)
      if (Number.isFinite(t) && t > 0) autoDiscon = t
    } catch (e) {
      if (e instanceof QzxyAuthError) throw e
      // 单次轮询失败不算失败，继续下一轮
    }
  }
  if (!opened) {
    return { kind: 'unknown', message: '设备已受理，但尚未确认开启，请稍后刷新设备状态' }
  }

  // 开阀结果里没有 orderNo 时，再查一次进行中订单补上
  if (!orderNo) {
    try {
      const u = await qzxyApi.queryUsing(snCode)
      const owned = ownedOrderNo(u, snCode)
      if (owned) orderNo = owned
    } catch (e) {
      if (e instanceof QzxyAuthError) throw e
    }
  }

  return { kind: 'opened', orderNo, autoDisconSeconds: autoDiscon, preDeductMoney: preDeduct }
}

// ---------------------------------------------------------------------------
// 关阀 + 复核
// ---------------------------------------------------------------------------

export type CloseOutcome =
  | { kind: 'closed'; replacingOrderOwner?: boolean | null; message?: string }
  | { kind: 'failed'; message: string }
  | { kind: 'unconfirmed'; message: string }

export async function checkPresence(snCode: string, orderNo: string): Promise<OrderPresence> {
  try {
    const env = await qzxyApi.queryUsing(snCode)
    return orderPresence(env, snCode, orderNo)
  } catch (e) {
    if (e instanceof QzxyAuthError) throw e
    return { kind: 'unknown' }
  }
}

/** 每 1s 查一次设备是否已空闲，最多 9 次且总预算 9 秒；只查询，不重发 closeOrder */
async function confirmClosed(snCode: string, orderNo: string): Promise<{ ok: boolean; replaced?: boolean | null }> {
  const deadline = Date.now() + 9000
  for (let i = 0; i < 9; i++) {
    if (i > 0) {
      if (Date.now() >= deadline) break
      await delay(1000)
    }
    const p = await checkPresence(snCode, orderNo)
    if (p.kind === 'ended') return { ok: true, replaced: p.replacingOrderOwner ?? null }
  }
  return { ok: false }
}

/**
 * 停止洗澡（移植自 linyu ShowerController.closeValveOnce）：
 *  - 先核对原订单状态
 *  - 提交一次 closeOrder（success / 307 / "已在" 都进入复核）
 *  - 只靠 queryUsing 复核原订单是否已结束；网络失败不当作已结束
 */
export async function closeQzxyShower(snCode: string, orderNo: string): Promise<CloseOutcome> {
  if (!snCode) return { kind: 'failed', message: '设备信息不完整' }

  const initial = await checkPresence(snCode, orderNo)
  if (initial.kind === 'ended' && (initial.replacingOrderOwner != null || !orderNo)) {
    return { kind: 'closed', replacingOrderOwner: initial.replacingOrderOwner ?? null }
  }
  const preCheckIdle = initial.kind === 'ended'
  let resolvedOrderNo: string
  if (initial.kind === 'original') resolvedOrderNo = initial.orderNo || orderNo
  else if (initial.kind === 'ended') resolvedOrderNo = orderNo
  else return { kind: 'unconfirmed', message: '当前订单状态未确认，请稍后重试' }

  let closeEnv: QzxyEnvelope<null>
  try {
    closeEnv = await qzxyApi.closeOrder(snCode, resolvedOrderNo)
  } catch (e) {
    if (e instanceof QzxyAuthError) throw e
    if (preCheckIdle) {
      return { kind: 'unconfirmed', message: '关闭结果未确认，设备可能仍在出水' }
    }
    // 请求结果未知，仅复核原订单状态
    const status = await checkPresence(snCode, resolvedOrderNo)
    if (status.kind === 'ended') {
      return { kind: 'closed', replacingOrderOwner: status.replacingOrderOwner ?? null }
    }
    return { kind: 'unconfirmed', message: '关闭结果未确认，设备可能仍在出水' }
  }

  if (!closeEnv.success && closeEnv.errorCode !== 307 && !(closeEnv.errorMessage ?? '').includes('已在')) {
    if (preCheckIdle && isAlreadyClosedMessage(closeEnv.errorMessage)) {
      return { kind: 'closed' }
    }
    return { kind: 'failed', message: qzxyMessage(closeEnv, '关闭失败，请重试') }
  }

  // 复核原订单，不必等待后来使用设备的其他订单也结束
  const confirm = await confirmClosed(snCode, resolvedOrderNo)
  if (!confirm.ok) {
    return { kind: 'unconfirmed', message: '关闭结果未确认，设备可能仍在出水' }
  }
  return { kind: 'closed', replacingOrderOwner: confirm.replaced ?? null }
}

// ---------------------------------------------------------------------------
// 结算
// ---------------------------------------------------------------------------

export type SettlementOutcome =
  | { kind: 'settled'; li: number; yuan: number }
  | { kind: 'pending'; message: string }

/**
 * 查询消费结果：consumeMoney 单位是厘。
 * 轮询 3 次优先等待正数金额（兼容短暂延迟出账）；
 * 若轮询结束仍明确返回 consumeMoney === 0，按 ¥0.00 已结算处理（覆盖开启后直接关闭未消费场景）；
 * 请求失败、data 为空或字段缺失仍返回待对账。
 */
export async function queryQzxySettlement(snCode: string, orderNo: string): Promise<SettlementOutcome> {
  let lastMessage = ''
  let lastZeroSettled = false
  for (let i = 0; i < 3; i++) {
    if (i > 0) await delay(1000)
    try {
      const env = await qzxyApi.consumeResult(snCode, orderNo)
      if (env.success && env.data) {
        const li = toNumber(env.data.consumeMoney)
        if (li !== null && li > 0) {
          return { kind: 'settled', li, yuan: li / 1000 }
        }
        lastZeroSettled = li === 0
        lastMessage = li === 0 ? '未产生消费' : '金额尚未生成'
      } else {
        lastZeroSettled = false
        lastMessage = qzxyMessage(env, '金额尚未生成')
      }
    } catch (e) {
      if (e instanceof QzxyAuthError) throw e
      lastZeroSettled = false
      lastMessage = errText(e, '金额查询失败')
    }
  }
  if (lastZeroSettled) {
    return { kind: 'settled', li: 0, yuan: 0 }
  }
  return { kind: 'pending', message: lastMessage || '金额尚未确认' }
}

// ---------------------------------------------------------------------------
// 账单
// ---------------------------------------------------------------------------

/** 合并多个月份的账单：按订单去重并按消费时间从新到旧排序 */
export function mergeQzxyBills(
  months: string[],
  billsByMonth: Record<string, QzxyBillView[] | undefined>
): QzxyBillView[] {
  const seen = new Set<string>()
  const merged: QzxyBillView[] = []
  for (const month of months) {
    for (const bill of billsByMonth[month] ?? []) {
      const key = bill.orderId || bill.orderNo || `${bill.consumeDate}|${bill.consumeMoney}|${bill.description}`
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(bill)
    }
  }
  return merged.sort((a, b) => (b.consumeDate || '').localeCompare(a.consumeDate || ''))
}

export async function fetchQzxyBills(month: string): Promise<QzxyBillView[]> {
  const env = await qzxyApi.billList(month)
  if (!env.success) throw new Error(qzxyMessage(env, '账单查询失败'))
  const list = Array.isArray(env.data) ? env.data : []
  return list
    .filter(item => item && item.consumeBillDTO)
    .map(item => ({
      ...item.consumeBillDTO!,
      displayName: formatBillDescription(item.consumeBillDTO!.description || '')
    }))
}