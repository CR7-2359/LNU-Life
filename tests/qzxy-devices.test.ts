import { beforeEach, describe, expect, it, vi } from 'vitest'

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }))
vi.mock('@tarojs/taro', () => ({
  default: {
    request: requestMock
  }
}))

import {
  fetchQzxyRecentDevices,
  isQzxyShowerDevice,
  recentQzxyDeviceIdsFromBills
} from '../src/services/qzxy/shower'
import { QzxyAuthError, setQzxyClientSession } from '../src/services/qzxy/client'
import type { QzxyBillItem, QzxyDeviceInfo } from '../src/services/qzxy/types'

function reply(data: unknown, extra: Record<string, unknown> = {}) {
  return { statusCode: 200, data: JSON.stringify({ success: true, errorCode: 0, data, ...extra }) }
}

beforeEach(() => {
  requestMock.mockReset()
  setQzxyClientSession({
    loginCode: 'lc',
    userId: 'u1',
    accountId: 'a1',
    projectId: 'p1',
    telephone: '13800000000'
  })
})

describe('趣智校园官方记录获取常用热水器', () => {
  it('isQzxyShowerDevice 按 bigTypeId=4 判断，缺失时按名称兜底', () => {
    expect(isQzxyShowerDevice({ bigTypeId: 4, deviceName: '任意' })).toBe(true)
    expect(isQzxyShowerDevice({ bigTypeId: 6, deviceName: '热水表' })).toBe(false)
    expect(isQzxyShowerDevice({ deviceName: '热水表-1栋-101' })).toBe(true)
    expect(isQzxyShowerDevice({ bigTypeName: '直饮水机', deviceName: '直饮水机' })).toBe(false)
  })

  it('从账单中提取热水器 deviceId，去重且保持最近顺序', () => {
    const bills: QzxyBillItem[] = [
      { consumeBillDTO: { orderId: '1', consumeDate: 'd', consumeMoney: '1', description: '热水表:1栋-101', consumeType: '热水表', deviceId: 489 } },
      { consumeBillDTO: { orderId: '2', consumeDate: 'd', consumeMoney: '1', description: '热水表:1栋-101', consumeType: '热水表', deviceId: '489' } },
      { consumeBillDTO: { orderId: '3', consumeDate: 'd', consumeMoney: '1', description: '洗衣机:洗衣房', consumeType: '洗衣机', deviceId: 500 } },
      { consumeBillDTO: { orderId: '4', consumeDate: 'd', consumeMoney: '1', description: '', consumeType: undefined, deviceId: null } },
      { consumeBillDTO: { orderId: '5', consumeDate: 'd', consumeMoney: '1', description: '热水表:1栋-102', deviceId: 490 } }
    ]
    expect(recentQzxyDeviceIdsFromBills(bills)).toEqual([489, 490])
  })

  it('按账单 deviceId 调设备详情补齐 snCode，过滤非热水器并按最近顺序返回', async () => {
    const info = (id: number, bigTypeId: number, snCode: string, deviceName: string): QzxyDeviceInfo => ({
      deviceId: id,
      bigTypeId,
      snCode,
      macAddress: '00:00:00:00:00:01',
      deviceName,
      withholdMoney: 3
    })
    const routes: Record<string, unknown> = {
      'month=2026-12': [
        { consumeBillDTO: { orderId: '1', consumeDate: 'd', consumeMoney: '1', description: '热水表:测试房', consumeType: '热水表', deviceId: 489 } },
        { consumeBillDTO: { orderId: '2', consumeDate: 'd', consumeMoney: '1', description: '热水表:测试房', consumeType: '热水表', deviceId: 489 } }
      ],
      'month=2026-11': [
        { consumeBillDTO: { orderId: '3', consumeDate: 'd', consumeMoney: '1', description: '热水表:测试房2', consumeType: '热水表', deviceId: 490 } }
      ],
      'month=2026-10': []
    }
    requestMock.mockImplementation(async (arg: { url: string }) => {
      if (arg.url.includes('/order/query/account/bill/list')) {
        const month = Object.keys(routes).find(m => arg.url.includes(m))
        return reply(month ? routes[month] : [])
      }
      if (arg.url.includes('/device/info/id') && arg.url.includes('deviceId=489')) {
        return reply(info(489, 4, 'TEST00000001', '热水表-测试房'))
      }
      if (arg.url.includes('/device/info/id') && arg.url.includes('deviceId=490')) {
        return reply(info(490, 6, 'TEST00000002', '洗衣机'))
      }
      return { statusCode: 200, data: JSON.stringify({ success: false, errorCode: 1, errorMessage: 'not found', data: null }) }
    })

    const list = await fetchQzxyRecentDevices(3, 8, new Date(2026, 11, 18))
    expect(list.map(d => d.snCode)).toEqual(['TEST00000001'])
    const deviceCalls = requestMock.mock.calls.filter(([arg]) => String(arg.url).includes('/device/info/id'))
    expect(deviceCalls).toHaveLength(2)
  })

  it('单个设备详情失败不影响其他设备；所有月份都失败则抛错以便重试', async () => {
    requestMock.mockImplementation(async (arg: { url: string }) => {
      if (arg.url.includes('month=2026-12')) {
        return reply([
          { consumeBillDTO: { orderId: '1', consumeDate: 'd', consumeMoney: '1', description: '热水表:测试房', consumeType: '热水表', deviceId: 489 } },
          { consumeBillDTO: { orderId: '2', consumeDate: 'd', consumeMoney: '1', description: '热水表:测试房2', consumeType: '热水表', deviceId: 490 } }
        ])
      }
      if (arg.url.includes('month=2026-11') || arg.url.includes('month=2026-10')) return reply([])
      if (arg.url.includes('/device/info/id') && arg.url.includes('deviceId=489')) throw new Error('network')
      if (arg.url.includes('/device/info/id') && arg.url.includes('deviceId=490')) {
        return reply({ deviceId: 490, bigTypeId: 4, snCode: 'SN490', macAddress: 'M490', deviceName: '热水表-测试房2' })
      }
      return reply([])
    })
    const list = await fetchQzxyRecentDevices(3, 8, new Date(2026, 11, 18))
    expect(list.map(d => d.snCode)).toEqual(['SN490'])

    requestMock.mockRejectedValue(new Error('offline'))
    await expect(fetchQzxyRecentDevices(3, 8, new Date(2026, 11, 18))).rejects.toThrow('账单查询失败')
  })

  it('登录失效时抛出 QzxyAuthError', async () => {
    requestMock.mockResolvedValue({
      statusCode: 200,
      data: JSON.stringify({ success: false, errorCode: 1, errorMessage: '登录已失效，请重新登录', data: null })
    })
    await expect(fetchQzxyRecentDevices(1, 8, new Date(2026, 11, 18))).rejects.toBeInstanceOf(QzxyAuthError)
  })
})
