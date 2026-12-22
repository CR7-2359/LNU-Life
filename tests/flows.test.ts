import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tarojs/taro', () => ({
  default: {
    request: async () => {
      throw new Error('network disabled in tests')
    }
  }
}))

import {
  deviceInUse,
  formatBillDescription,
  formatQzxyDeviceName,
  isAlreadyClosedMessage,
  orderPresence,
  ownedOrderNo,
  queryQzxySettlement
} from '../src/services/qzxy/shower'
import { qzxyApi } from '../src/services/qzxy/client'
import {
  normalizeDeviceDetail,
  normalizeOrder,
  normalizeSku,
  orderStatusText,
  orderTitle,
  parseQkTime
} from '../src/services/qiekj/laundry'
import { estimatedOrderEndAt, isOrderActive } from '../src/services/qiekj/washSession'
import { qiekjSign, QK_APP_SECRET, QK_VERSION } from '../src/services/qiekj/client'
import { sha256 } from '../src/services/shared/crypto'
import type { QzxyEnvelope, QzxyOrderStatus } from '../src/services/qzxy/types'

describe('趣智校园订单归属判定（照搬 linyu 规则）', () => {
  it('deviceInUse', () => {
    expect(deviceInUse({ success: true, data: { orderNo: null } })).toBe(false)
    expect(deviceInUse({ success: true, data: { orderNo: 'o1' } })).toBe(true)
    expect(deviceInUse({ success: false, errorCode: 307, data: { orderNo: 'o1', isOwner: true } })).toBe(true)
    expect(deviceInUse({ success: false, errorCode: 1, errorMessage: '网络通讯慢' })).toBeNull()
  })

  it('ownedOrderNo 只认本人且设备匹配的订单', () => {
    const env: QzxyEnvelope<QzxyOrderStatus> = {
      success: true,
      data: { orderNo: 'o1', isOwner: true, snCode: 'SN1' }
    }
    expect(ownedOrderNo(env, 'sn1')).toBe('o1')
    expect(ownedOrderNo(env, 'SN2')).toBeNull()
    expect(ownedOrderNo({ success: true, data: { orderNo: 'o1', isOwner: false } }, 'SN1')).toBeNull()
    expect(ownedOrderNo({ success: true, data: { orderNo: null, isOwner: true } }, 'SN1')).toBeNull()
  })

  it('orderPresence 区分 original / ended / unknown', () => {
    const base = { success: true, data: { orderNo: 'o1', isOwner: true, snCode: 'SN1' } } as QzxyEnvelope<QzxyOrderStatus>
    expect(orderPresence(base, 'SN1', 'o1')).toEqual({ kind: 'original', orderNo: 'o1' })
    expect(orderPresence(base, 'SN1', '')).toEqual({ kind: 'original', orderNo: 'o1' })
    // 订单被替换成另一笔
    expect(orderPresence(base, 'SN1', 'o-old')).toEqual({ kind: 'ended', replacingOrderOwner: true })
    // 设备明确空闲
    expect(orderPresence({ success: true, data: { orderNo: null, isOwner: true } }, 'SN1', 'o1')).toEqual({ kind: 'ended' })
    // 别人的订单
    expect(orderPresence({ success: true, data: { orderNo: 'o1', isOwner: false, snCode: 'SN1' } }, 'SN1', 'o1'))
      .toEqual({ kind: 'ended', replacingOrderOwner: false })
    // 网络失败不能算结束
    expect(orderPresence({ success: false, errorCode: 1 }, 'SN1', 'o1')).toEqual({ kind: 'unknown' })
    // 设备序列号对不上
    expect(orderPresence({ success: true, data: { orderNo: 'o1', isOwner: true, snCode: 'OTHER' } }, 'SN1', 'o1'))
      .toEqual({ kind: 'unknown' })
  })

  it('关阀后“订单已收口”文案识别', () => {
    expect(isAlreadyClosedMessage('订单已结束')).toBe(true)
    expect(isAlreadyClosedMessage('无订单')).toBe(true)
    expect(isAlreadyClosedMessage('网络错误')).toBe(false)
    expect(isAlreadyClosedMessage(null)).toBe(false)
  })

  it('设备名格式化', () => {
    expect(formatQzxyDeviceName('热水器-学生公寓-1号楼-3层-301')).toBe('学生公寓 1号楼 301')
    expect(formatQzxyDeviceName('洗手台54-学生公寓-1号楼-3层-301')).toBe('学生公寓 1号楼 301')
    expect(formatQzxyDeviceName('热水表--1栋宿舍-11层-1001')).toBe('1栋宿舍 1001')
    expect(formatQzxyDeviceName('')).toBe('')
    expect(formatBillDescription('热水器:学生公寓-1号楼-3层-301')).toBe('学生公寓 1号楼 301')
  })
})

describe('趣智校园结算查询', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('首次返回 0、第二次返回正数时优先取正数金额', async () => {
    vi.useFakeTimers()
    const spy = vi.spyOn(qzxyApi, 'consumeResult')
      .mockResolvedValueOnce({ success: true, data: { consumeMoney: 0 } })
      .mockResolvedValueOnce({ success: true, data: { consumeMoney: 1500 } })

    const promise = queryQzxySettlement('SN1', 'O1')
    await vi.runAllTimersAsync()
    const res = await promise

    expect(spy).toHaveBeenCalledTimes(2)
    expect(res).toEqual({ kind: 'settled', li: 1500, yuan: 1.5 })
  })

  it('连续 3 次返回 0（数字或字符串）时按 ¥0.00 已结算处理', async () => {
    vi.useFakeTimers()
    const spy = vi.spyOn(qzxyApi, 'consumeResult')
      .mockResolvedValueOnce({ success: true, data: { consumeMoney: 0 } })
      .mockResolvedValueOnce({ success: true, data: { consumeMoney: '0' } })
      .mockResolvedValueOnce({ success: true, data: { consumeMoney: '0.00' } })

    const promise = queryQzxySettlement('SN1', 'O1')
    await vi.runAllTimersAsync()
    const res = await promise

    expect(spy).toHaveBeenCalledTimes(3)
    expect(res).toEqual({ kind: 'settled', li: 0, yuan: 0 })
  })

  it('字段缺失或 data 为空时仍返回 pending', async () => {
    vi.useFakeTimers()
    vi.spyOn(qzxyApi, 'consumeResult').mockResolvedValue({ success: true, data: { consumeMoney: null } })

    const promise = queryQzxySettlement('SN1', 'O1')
    await vi.runAllTimersAsync()
    const res = await promise

    expect(res).toEqual({ kind: 'pending', message: '金额尚未生成' })
  })

  it('首次返回 0 但最后一次查询失败时不误判为 0 元', async () => {
    vi.useFakeTimers()
    vi.spyOn(qzxyApi, 'consumeResult')
      .mockResolvedValueOnce({ success: true, data: { consumeMoney: 0 } })
      .mockResolvedValueOnce({ success: true, data: { consumeMoney: 0 } })
      .mockRejectedValueOnce(new Error('网络错误'))

    const promise = queryQzxySettlement('SN1', 'O1')
    await vi.runAllTimersAsync()
    const res = await promise

    expect(res).toEqual({ kind: 'pending', message: '网络错误' })
  })
})

describe('胖乖生活洗衣数据处理', () => {
  it('parseQkTime', () => {
    expect(parseQkTime('2026-11-17 13:56:08')).toBe(new Date(2026, 10, 17, 13, 56, 8).getTime())
    expect(parseQkTime('bad')).toBeNull()
  })

  it('订单归一化与状态', () => {
    const order = normalizeOrder({
      id: '100', orderNo: 'N1', orderStatus: 2, createTime: '2026-11-17 13:56:08',
      payPrice: '0.50', markPrice: '1.00', machineName: '3号楼洗衣机', shopName: '洗衣房',
      machineFunctionName: '标准洗', markMinutes: 30,
      tradeOrderItem: [{ goodsId: 12345 }]
    })
    const start = new Date(2026, 10, 17, 13, 56, 8).getTime()
    expect(order.minutes).toBe(30)
    expect(order.goodsId).toBe('12345')
    expect(estimatedOrderEndAt(order)).toBe(start + 30 * 60 * 1000)
    expect(isOrderActive(order)).toBe(true)
    expect(isOrderActive({ ...order, status: 3 })).toBe(false)
    expect(orderTitle(order)).toBe('3号楼洗衣机')
    expect(orderStatusText(0)).toBe('待支付')
    expect(orderStatusText(2)).toBe('已支付')
    expect(orderStatusText(3)).toBe('已完成')
    expect(orderStatusText(99)).toBe('状态 99')
  })

  it('套餐与设备详情归一化', () => {
    expect(normalizeSku({ name: '无编号' })).toBeNull()
    expect(normalizeSku({ skuId: 's1', name: '标准洗', price: '2.5', unit: '元/次', stockState: '1', feature: '40分钟' }))
      .toEqual({ skuId: 's1', name: '标准洗', feature: '40分钟', price: '2.5', unit: '元/次', stockState: 1 })
    const d = normalizeDeviceDetail('g1', {
      name: '1号洗衣机', soldState: 1, orgId: 12, payTypes: ['2', 13], deviceErrorCode: null, deviceErrorMsg: null
    })
    expect(d.goodsId).toBe('g1')
    expect(d.orgId).toBe('12')
    expect(d.payTypes).toEqual([2, 13])
    expect(d.deviceErrorMsg).toBe('')
    expect(d.deviceErrorCode).toBe('')
  })

  it('请求签名：SHA256(appSecret&channel&timestamp&token&version&path)', () => {
    const path = '/goods/latestUsed'
    const token = 'tok123'
    const ts = '1790000000000'
    const expected = sha256(`appSecret=${QK_APP_SECRET}&channel=android_app&timestamp=${ts}&token=${token}&version=${QK_VERSION}&${path}`)
    expect(qiekjSign(path, token, ts)).toBe(expected)
    expect(qiekjSign(path, token, ts)).toHaveLength(64)
  })
})
