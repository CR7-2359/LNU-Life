import { describe, expect, it } from 'vitest'
import {
  buildWashSessions,
  estimatedOrderEndAt,
  getWashSession,
  isOrderActive,
  orderSessionKey
} from '../src/services/qiekj/washSession'
import type { QkLiveDevice, QkOrder } from '../src/services/qiekj/types'

const CREATE_TIME = '2026-12-21 10:00:00'
const START = new Date(2026, 11, 21, 10, 0, 0).getTime()
const MINUTE = 60 * 1000

function order(overrides: Partial<QkOrder> = {}): QkOrder {
  return {
    id: 'N1',
    orderNo: 'N1',
    status: 2,
    createTime: CREATE_TIME,
    payPrice: '2.00',
    markPrice: '2.00',
    machineName: '测试洗衣机',
    shopName: '测试洗衣房',
    functionName: '标准洗',
    minutes: 35,
    goodsId: 'G1',
    payTime: '',
    finishTime: '',
    ...overrides
  }
}

function live(overrides: Partial<QkLiveDevice> = {}): QkLiveDevice {
  return {
    goodsId: 'G1',
    forOrderKey: 'N1',
    remainingMinutes: 8,
    deviceErrorCode: '2',
    observedAt: START + 20 * MINUTE,
    ...overrides
  }
}

describe('胖乖洗衣会话：订单归属与预计时间', () => {
  it('超过套餐标称时间但服务端仍为进行中时，卡片继续存在并提示等待确认', () => {
    const now = START + 40 * MINUTE
    const session = getWashSession(order(), undefined, now)
    expect(session).not.toBeNull()
    expect(session?.overdue).toBe(true)
    expect(session?.progress).toBe(100)
    expect(session?.timer).toBe('即将结束')
    expect(session?.caption).toContain('等待设备确认')
    expect(session?.status).toBe('等待结束确认')
  })

  it('未到标称时间时只显示带“预计”的倒计时', () => {
    const session = getWashSession(order(), undefined, START + 34 * MINUTE)
    expect(session?.source).toBe('estimated')
    expect(session?.overdue).toBe(false)
    expect(session?.timer).toBe('01:00')
    expect(session?.caption).toBe('预计剩余时间')
  })

  it('套餐时间到零不会把订单改成已完成', () => {
    expect(estimatedOrderEndAt(order())).toBe(START + 35 * MINUTE)
    expect(isOrderActive(order())).toBe(true)
    expect(isOrderActive(order({ status: 3 }))).toBe(false)
    expect(getWashSession(order({ status: 3 }), live(), START + 20 * MINUTE)).toBeNull()
  })

  it('订单列表没有可用的设备 ID 时仍保留会话，不把设备占用当成本人的订单', () => {
    const session = getWashSession(order({ goodsId: '' }), live(), START + 20 * MINUTE)
    expect(session?.source).toBe('estimated')
    expect(buildWashSessions([], { N1: live() }, START + 20 * MINUTE)).toEqual([])
    expect(buildWashSessions([order()], { other: live({ forOrderKey: 'other' }) }, START + 20 * MINUTE)[0].source)
      .toBe('estimated')
  })
})

describe('胖乖洗衣会话：设备剩余时间的绑定与粒度', () => {
  it('用设备报告的整数分钟作为约数，并在两次查询之间推进', () => {
    const atObservation = getWashSession(order(), live(), START + 20 * MINUTE)
    expect(atObservation?.source).toBe('device')
    expect(atObservation?.timer).toBe('约 8 分钟')
    expect(atObservation?.caption).toBe('设备报告剩余时间')
    expect(atObservation?.progress).toBeUndefined()

    const oneMinuteLater = getWashSession(order(), live(), START + 21 * MINUTE + 1000)
    expect(oneMinuteLater?.timer).toBe('约 7 分钟')
  })

  it('设备报告的时间到期但订单仍进行中时，退回等待确认而不是结束会话', () => {
    const session = getWashSession(order(), live(), START + 40 * MINUTE)
    expect(session).not.toBeNull()
    expect(session?.source).toBe('estimated')
    expect(session?.overdue).toBe(true)
    expect(session?.status).toBe('等待结束确认')
  })

  it('上一笔订单的设备观察不能给同一台机器上的新订单计时', () => {
    const newOrder = order({ id: 'N2', orderNo: 'N2', goodsId: 'G1' })
    const session = getWashSession(newOrder, live({ forOrderKey: 'N1' }), START + 20 * MINUTE)
    expect(session?.source).toBe('estimated')
    expect(session?.timer).toBe('15:00')
  })

  it('订单已结束而设备仍在运行时，不恢复自己的洗涤倒计时', () => {
    const completed = order({ status: 3, finishTime: '2026-12-21 10:44:00' })
    const sessions = buildWashSessions(
      [completed],
      { [orderSessionKey(completed)]: live({ remainingMinutes: 20, observedAt: START + 44 * MINUTE }) },
      START + 44 * MINUTE
    )
    expect(sessions).toEqual([])
  })
})
