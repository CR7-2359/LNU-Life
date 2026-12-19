import { equApi, equMessage, isEquSuccess } from './client'
import { normalizeHex12 } from '../shared/qr'
import type { EquActiveOrder, EquDeviceInfo, EquOrderInfo, EquSavedDevice, EquScanInfo } from './types'

export function formatEquDeviceName(info: EquDeviceInfo, fallbackId: string): string {
  const location = String(info.room_location ?? '').trim()
  if (location) return location
  const raw = String(info.deviceName ?? info.device_name ?? info.name ?? '').trim()
  return raw || `设备 ${fallbackId}`
}

export function extractEquDeviceId(info: EquDeviceInfo, fallback = ''): string {
  const id = info.deviceId ?? info.id ?? info.device_no ?? fallback
  return String(id ?? '').trim()
}

export function extractEquSnCode(info: EquDeviceInfo, fallback = ''): string {
  const sn = info.snCode ?? info.sn_code ?? info.device_no ?? fallback
  return String(sn ?? '').trim()
}

/** 通过扫码原文或手动输入的设备号查询 e趣联设备详情 */
export async function lookupEquDevice(input: string): Promise<EquSavedDevice> {
  const text = input.trim()
  if (!text) throw new Error('请输入设备号或扫描设备二维码')

  let deviceId = text
  if (/^https?:\/\//i.test(text) || text.includes('=') || text.includes('?')) {
    const scanEnv = await equApi.getScanInfo(text)
    if (!isEquSuccess(scanEnv)) {
      throw new Error(equMessage(scanEnv, '无法识别该设备二维码'))
    }
    const scanData = (scanEnv.data ?? {}) as EquScanInfo
    const resolved = String(scanData.deviceId ?? scanData.device_id ?? scanData.device_no ?? '').trim()
    if (!resolved) {
      throw new Error('二维码解析结果缺少设备 ID')
    }
    deviceId = resolved
  } else {
    const hex = normalizeHex12(text)
    if (hex) deviceId = hex
  }

  const infoEnv = await equApi.getDeviceInfo(deviceId)
  if (!isEquSuccess(infoEnv) || !infoEnv.data) {
    throw new Error(equMessage(infoEnv, '未找到该设备，请确认设备号是否正确'))
  }
  const info = infoEnv.data as EquDeviceInfo
  const resolvedId = extractEquDeviceId(info, deviceId)
  const snCode = extractEquSnCode(info, resolvedId)
  return {
    deviceId: resolvedId,
    snCode,
    displayName: formatEquDeviceName(info, resolvedId),
    supplierId: info.supplier_id,
    selTypeId: info.selTypeId,
    categoryId: info.category_id,
    addedAt: Date.now()
  }
}

function extractStartedOrderId(envData: unknown, topOrderSn?: string): string {
  if (typeof envData === 'string' || typeof envData === 'number') {
    const s = String(envData).trim()
    if (s) return s
  }
  if (envData && typeof envData === 'object') {
    const d = envData as EquOrderInfo
    const id = String(d.orderId ?? d.order_id ?? d.orderNo ?? d.order_no ?? d.order_sn ?? '').trim()
    if (id) return id
  }
  return String(topOrderSn ?? '').trim()
}

/** 启动 e趣联洗浴设备（按 supplier_id 分派：2 走 MlHelper，其余如 1 走 KlHelper HTTP） */
export async function startEquShower(device: EquSavedDevice): Promise<EquActiveOrder> {
  const sn = device.snCode || device.deviceId
  const useMl = Number(device.supplierId) === 2
  const env = useMl
    ? await equApi.startShower(sn, device.selTypeId)
    : await equApi.klWaterMeterStart(sn)
  if (!isEquSuccess(env)) {
    throw new Error(equMessage(env, '开启设备失败'))
  }
  const orderId = extractStartedOrderId(env.data, env.orderSn)
  if (!orderId) {
    throw new Error('设备已响应但未返回订单号')
  }
  return {
    orderId,
    snCode: sn,
    deviceName: device.displayName,
    supplierId: device.supplierId,
    startedAt: Date.now()
  }
}

/** 停止 e趣联洗浴设备（按 supplier_id 分派：2 走 MlHelper，其余如 1 走 KlHelper HTTP） */
export async function stopEquShower(orderId: string, snCode?: string, supplierId?: number | string): Promise<void> {
  const useMl = Number(supplierId) === 2
  const env = useMl
    ? await equApi.stopShower(orderId)
    : await equApi.klWaterMeterStop(snCode || '', orderId)
  if (!isEquSuccess(env)) {
    throw new Error(equMessage(env, '关闭设备失败'))
  }
}

/** 从官方最近使用记录获取常用设备（GetLatestOrder category_id=1） */
export async function fetchEquRecentDevices(categoryId = 1): Promise<EquSavedDevice[]> {
  const env = await equApi.getLatestOrder(categoryId)
  if (!isEquSuccess(env) || !Array.isArray(env.data)) return []
  const out: EquSavedDevice[] = []
  const seen = new Set<string>()
  for (const raw of env.data as EquDeviceInfo[]) {
    const deviceId = extractEquDeviceId(raw)
    const snCode = extractEquSnCode(raw, deviceId)
    const key = snCode || deviceId
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push({
      deviceId: deviceId || snCode,
      snCode: snCode || deviceId,
      displayName: formatEquDeviceName(raw, key),
      supplierId: raw.supplier_id,
      selTypeId: raw.selTypeId,
      categoryId: raw.category_id,
      addedAt: Date.now()
    })
  }
  return out
}

/** 查询未支付/待确认订单 */
export async function fetchEquNoPaymentOrders(): Promise<EquOrderInfo[]> {
  const env = await equApi.getNoPaymentOrder()
  if (!isEquSuccess(env)) return []
  return Array.isArray(env.data) ? (env.data as EquOrderInfo[]) : []
}

/** 查询历史消费订单列表 */
export async function fetchEquConsumerOrders(page = 1, limit = 20): Promise<EquOrderInfo[]> {
  const env = await equApi.getMyConsumerOrder(page, limit)
  if (!isEquSuccess(env)) {
    throw new Error(equMessage(env, '消费记录加载失败'))
  }
  const data = env.data
  if (Array.isArray(data)) return data as EquOrderInfo[]
  if (data && typeof data === 'object') {
    const obj = data as { items?: unknown[]; list?: unknown[] }
    if (Array.isArray(obj.items)) return obj.items as EquOrderInfo[]
    if (Array.isArray(obj.list)) return obj.list as EquOrderInfo[]
  }
  return []
}
