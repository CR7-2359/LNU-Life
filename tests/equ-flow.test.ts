import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockStorage, requestMock } = vi.hoisted(() => ({
  mockStorage: new Map<string, string>(),
  requestMock: vi.fn()
}))

vi.mock('@tarojs/taro', () => ({
  default: {
    getStorageSync: (k: string) => mockStorage.get(k) ?? '',
    setStorageSync: (k: string, v: string) => { mockStorage.set(k, v) },
    removeStorageSync: (k: string) => { mockStorage.delete(k) },
    request: requestMock
  }
}))

import { setShowerProvider, settingsStore } from '../src/store/settingsStore'
import {
  equAddDeviceByInput,
  equLoadOrders,
  equLoginByMobile,
  equLogout,
  equRemoveDevice,
  equStartShower,
  equStopShower,
  equStore
} from '../src/store/equStore'
import { setEquSignSalt } from '../src/services/equ/client'

beforeEach(() => {
  mockStorage.clear()
  requestMock.mockReset()
  setEquSignSalt('1qaz*IK<@')
  equLogout()
  setShowerProvider('qzxy')
})

describe('默认洗澡平台切换与 e趣联主流程', () => {
  it('settingsStore 切换并持久化默认洗澡平台', () => {
    expect(settingsStore.getState().showerProvider).toBe('qzxy')
    setShowerProvider('equ')
    expect(settingsStore.getState().showerProvider).toBe('equ')
    expect(JSON.parse(mockStorage.get('lnu.settings.showerProvider') || '""')).toBe('equ')
  })

  it('e趣联登录、扫码/输码加设备、开阀与关阀全流程', async () => {
    // 1. 登录 + 自动拉取用户资料
    requestMock
      .mockResolvedValueOnce({
        statusCode: 200,
        data: JSON.stringify({
          code: 200,
          token: 'eq-tok-1',
          data: { id: 99, project_id: 13, telephone: '13800138000' }
        })
      })
      .mockResolvedValueOnce({
        statusCode: 200,
        data: JSON.stringify({
          code: 200,
          data: { real_name: '张三', telephone: '13800138000', balance: '18.50' }
        })
      })

    await equLoginByMobile('13800138000', '123456')
    expect(equStore.getState().session?.token).toBe('eq-tok-1')
    expect(equStore.getState().account?.balance).toBe('18.50')

    // 2. 添加设备（学校真实设备为 supplier_id=1，走 KlHelper HTTP）
    requestMock.mockResolvedValueOnce({
      statusCode: 200,
      data: JSON.stringify({
        code: 200,
        data: { deviceId: 'DEV100', snCode: 'SN1000000001', deviceName: '1栋-1楼-101', supplier_id: 1, category_id: 1 }
      })
    })
    const device = await equAddDeviceByInput('DEV100')
    expect(device.displayName).toBe('1栋-1楼-101')
    expect(device.supplierId).toBe(1)
    expect(equStore.getState().devices).toHaveLength(1)

    // 3. 开始洗澡（KlHelper/WaterMeterStart）
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-19T14:00:00Z'))
    requestMock.mockResolvedValueOnce({
      statusCode: 200,
      data: JSON.stringify({
        code: 200,
        orderSn: 'ORD888'
      })
    })
    const active = await equStartShower(device)
    expect(active.orderId).toBe('ORD888')
    expect(requestMock.mock.calls[requestMock.mock.calls.length - 1][0].url).toBe('https://gateway.lwtec.net/App/KlHelper/WaterMeterStart')
    expect(equStore.getState().activeOrders).toHaveLength(1)

    // 4. 15 秒内禁止关阀，15 秒后调用 KlHelper/WaterMeterStop
    await expect(equStopShower('ORD888')).rejects.toThrow('15 秒')
    vi.advanceTimersByTime(15000)
    requestMock.mockResolvedValueOnce({
      statusCode: 200,
      data: JSON.stringify({ code: 200, data: null })
    })
    await equStopShower('ORD888')
    const stopCall = requestMock.mock.calls[requestMock.mock.calls.length - 1][0]
    expect(stopCall.url).toBe('https://gateway.lwtec.net/App/KlHelper/WaterMeterStop')
    expect(JSON.parse(stopCall.data)).toEqual({ snCode: 'SN1000000001', orderNo: 'ORD888' })
    expect(equStore.getState().activeOrders).toHaveLength(0)
    vi.useRealTimers()

    // 5. 消费记录使用 page + limit 并解析 items
    requestMock.mockResolvedValueOnce({
      statusCode: 200,
      data: JSON.stringify({
        code: 200,
        data: { items: [{ order_sn: 'C1', order_money: '1.20' }], total: 1 }
      })
    })
    const orders = await equLoadOrders(1)
    const orderCall = requestMock.mock.calls[requestMock.mock.calls.length - 1][0]
    expect(JSON.parse(orderCall.data)).toEqual({ page: 1, limit: 20 })
    expect(orders).toHaveLength(1)

    // 5. 删除设备与登出隔离
    equRemoveDevice('DEV100')
    expect(equStore.getState().devices).toHaveLength(0)

    mockStorage.set('lnu.qzxy.session', '{"loginCode":"keep-qzxy"}')
    equLogout()
    expect(equStore.getState().session).toBeNull()
    expect(mockStorage.get('lnu.qzxy.session')).toBe('{"loginCode":"keep-qzxy"}')
  })
})
