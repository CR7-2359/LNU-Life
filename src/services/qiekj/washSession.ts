import { formatDuration, parseQkTime } from '../shared/time'
import type { QkLiveDevice, QkOrder } from './types'

/**
 * 洗衣会话的展示状态。
 *
 * 是否仍有一笔自己的订单，只由服务端订单状态决定；套餐时长只用于没有设备
 * 实时数据时的“预计”展示。预计时间到零不结束会话，设备占用也不能创建会话。
 */
export interface QkWashSession {
  order: QkOrder
  status: string
  badge: string
  timer: string
  caption: string
  progress?: number
  source: 'device' | 'estimated' | 'unknown'
  overdue: boolean
  estimatedEndAt: number | null
}

const MINUTE_MS = 60 * 1000

export function orderSessionKey(order: Pick<QkOrder, 'id' | 'orderNo'>): string {
  return order.orderNo || order.id
}

/** 服务端「已支付/使用中」的订单才拥有洗衣会话。不按本地时间使它失效。 */
export function isOrderActive(order: Pick<QkOrder, 'status'>): boolean {
  return order.status === 2
}

/** 仅用于没有设备实时数据时展示“预计”，不用于判定结束。 */
export function estimatedOrderEndAt(order: Pick<QkOrder, 'createTime' | 'minutes'>): number | null {
  const start = parseQkTime(order.createTime)
  if (start === null || order.minutes <= 0) return null
  return start + order.minutes * MINUTE_MS
}

function clampProgress(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function getWashSession(
  order: QkOrder,
  live: QkLiveDevice | undefined,
  now = Date.now()
): QkWashSession | null {
  if (!isOrderActive(order)) return null

  const key = orderSessionKey(order)
  const endAt = estimatedOrderEndAt(order)
  const overdue = endAt !== null && endAt <= now

  const validLive = live && live.forOrderKey === key && live.goodsId === order.goodsId
    ? live
    : undefined
  if (validLive && validLive.remainingMinutes > 0) {
    const elapsedMs = Math.max(0, now - validLive.observedAt)
    const remaining = validLive.remainingMinutes - elapsedMs / MINUTE_MS
    if (remaining > 0) {
      return {
        order,
        status: overdue ? '仍在洗涤' : '正在洗涤',
        badge: overdue ? '超时运行' : '运行中',
        timer: `约 ${Math.ceil(remaining)} 分钟`,
        caption: '设备报告剩余时间',
        source: 'device',
        overdue,
        estimatedEndAt: endAt
      }
    }
  }

  if (endAt === null) {
    return {
      order,
      status: '订单进行中',
      badge: '已支付',
      timer: '--:--',
      caption: '等待设备确认剩余时间',
      source: 'unknown',
      overdue: false,
      estimatedEndAt: null
    }
  }

  const remainingSeconds = Math.floor((endAt - now) / 1000)
  if (remainingSeconds > 0) {
    const total = order.minutes * MINUTE_MS
    const elapsed = Math.max(0, now - (endAt - total))
    return {
      order,
      status: '订单进行中',
      badge: '已支付',
      timer: formatDuration(remainingSeconds),
      caption: '预计剩余时间',
      progress: clampProgress(elapsed / total * 100),
      source: 'estimated',
      overdue: false,
      estimatedEndAt: endAt
    }
  }

  return {
    order,
    status: '等待结束确认',
    badge: '已到预计时间',
    timer: '即将结束',
    caption: '已超过预计时间，等待设备确认',
    progress: 100,
    source: 'estimated',
    overdue: true,
    estimatedEndAt: endAt
  }
}

export function buildWashSessions(
  orders: QkOrder[],
  liveByOrder: Record<string, QkLiveDevice>,
  now = Date.now()
): QkWashSession[] {
  return orders
    .filter(isOrderActive)
    .map(order => getWashSession(order, liveByOrder[orderSessionKey(order)], now))
    .filter((session): session is QkWashSession => session !== null)
}
