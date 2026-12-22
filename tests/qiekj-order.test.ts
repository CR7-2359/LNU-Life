import { beforeEach, describe, expect, it, vi } from 'vitest'

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }))
vi.mock('@tarojs/taro', () => ({
  default: {
    request: requestMock
  }
}))

import { buildTradeItems, qiekjApi, setQiekjClientToken } from '../src/services/qiekj/client'
import {
  createLaundryOrder,
  decideQiekjPayMethod,
  payLaundryWithBalance,
  prepareQiekjDevice,
  prepayQiekjWallet,
  previewQiekjTrade
} from '../src/services/qiekj/laundry'
import type { QkDeviceDetail, QkSku } from '../src/services/qiekj/types'

const GOODS_ID = '9900000001'
const SKU_ID = '9900000010'

const detail = {
  goodsId: GOODS_ID,
  name: 'TEST-WASHER-01',
  orgName: '示例学校测试楼',
  orgId: '990000001',
  shopId: 'TEST-SHOP-0001',
  categoryCode: '00',
  brandName: '示例运营商',
  soldState: 1,
  serviceTelephone: '4000000000',
  deviceErrorCode: '',
  deviceErrorMsg: '',
  announcementContent: '',
  imei: '000000000000001',
  machineId: 'TEST-MACHINE-0001',
  payment: 'before',
  remainTime: 0,
  payTypes: [1, 2, 3, 6]
} as QkDeviceDetail

const zeroSku = { skuId: SKU_ID, name: '桶自洁', feature: '设备筒清洁', price: '0.00', unit: '3', stockState: 1 } as QkSku
const paidSku = { skuId: '9900000011', name: '标准洗', feature: '适用常规衣物洗涤', price: '2.00', unit: '35', stockState: 1 } as QkSku

type Handler = (ctx: { path: string; form: URLSearchParams; callIndex: number }) => any
let routes: Record<string, Handler>
let calls: string[]

function ok(data: unknown) {
  return { code: 0, msg: '成功', data }
}

beforeEach(() => {
  requestMock.mockReset()
  calls = []
  setQiekjClientToken('tok-test')
  routes = {}
  requestMock.mockImplementation(async (opts: any) => {
    const path = String(opts.url).replace('https://userapi.qiekj.com', '')
    calls.push(path)
    const handler = routes[path]
    if (!handler) throw new Error('unexpected request: ' + path)
    const form = new URLSearchParams(opts.data || '')
    const data = handler({ path, form, callIndex: calls.filter(p => p === path).length })
    return { statusCode: 200, data: JSON.stringify(data) }
  })
})

describe('胖乖下单请求格式（2026-12-16 实测修复）', () => {
  it('buildTradeItems 的 soldType / amount / num 是数字', () => {
    expect(buildTradeItems(GOODS_ID, SKU_ID)).toEqual([
      { goodsId: GOODS_ID, skuId: SKU_ID, soldType: 1, amount: 1, num: 1 }
    ])
    const item = buildTradeItems(GOODS_ID, SKU_ID)[0]
    expect(typeof item.soldType).toBe('number')
    expect(typeof item.amount).toBe('number')
    expect(typeof item.num).toBe('number')
  })

  it('createTrade 只传 items 与 promotions 空串，不再带 oldPromotionId=3482', async () => {
    routes['/trade/create'] = () => ok({ tradeType: 1, tradeNo: 'O1', orderId: 'O1' })
    const env = await qiekjApi.createTrade(GOODS_ID, SKU_ID)
    expect(env.code).toBe(0)
    const arg = requestMock.mock.calls[0][0]
    const form = new URLSearchParams(arg.data)
    expect(form.get('promotions')).toBe('')
    expect(JSON.parse(form.get('items') as string)).toEqual([
      { goodsId: GOODS_ID, skuId: SKU_ID, soldType: 1, amount: 1, num: 1 }
    ])
    expect(arg.data).not.toContain('oldPromotionId')
    expect(arg.data).not.toContain('3482')
    expect(form.get('token')).toBe('tok-test')
  })
})

describe('胖乖订单详情查询参数', () => {
  it('只传 orderNo 即可查询，不再把订单号同时当作 orderId', async () => {
    routes['/order/detail'] = () => ok({ id: 'TEST-ORDER-1', orderNo: 'TEST-ORDER-1', orderStatus: 3 })
    const env = await qiekjApi.orderDetail('TEST-ORDER-1')
    expect(env.data.orderStatus).toBe(3)
    const form = new URLSearchParams(requestMock.mock.calls[0][0].data)
    expect(form.get('orderNo')).toBe('TEST-ORDER-1')
    expect(form.has('orderId')).toBe(false)
    expect(form.get('token')).toBe('tok-test')
  })
})

describe('胖乖下单流程：预览 → 设备检查/握手 → 创建订单', () => {
  it('预览响应必须包含所选 goodsId / skuId 与有效 realPrice', async () => {
    routes['/trade/preview/v2'] = () => ok({
      realPrice: '0.00',
      items: [{ goodsId: Number(GOODS_ID), skuId: Number(SKU_ID), num: 1 }]
    })
    const preview = await previewQiekjTrade(GOODS_ID, SKU_ID)
    expect(preview.realPrice).toBe('0.00')
    const form = new URLSearchParams(requestMock.mock.calls[0][0].data)
    expect(form.get('promotions')).toBe('')
    expect(form.get('isAutoSelectPromotion')).toBe('0')
    expect(JSON.parse(form.get('items') as string)).toEqual([
      { goodsId: GOODS_ID, skuId: SKU_ID, soldType: 1, amount: 1, num: 1 }
    ])

    routes['/trade/preview/v2'] = () => ok({ realPrice: '0.00', items: [{ goodsId: GOODS_ID, skuId: 'other', num: 1 }] })
    await expect(previewQiekjTrade(GOODS_ID, SKU_ID)).rejects.toThrow('结算信息不完整')
  })

  it('完整流程按顺序请求，并返回 orderId 与 realPrice', async () => {
    routes['/trade/preview/v2'] = () => ok({
      realPrice: '0.00',
      items: [{ goodsId: Number(GOODS_ID), skuId: Number(SKU_ID), num: 1 }]
    })
    routes['/trade/check_device_status'] = () => ok({ health: true, msgId: 'msg-1', faultDesc: null })
    routes['/machine/sync'] = () => ok(true)
    routes['/trade/create'] = () => ok({ tradeType: 1, tradeNo: 'TEST-ORDER-20261218-002', orderId: 'TEST-ORDER-20261218-002' })

    const res = await createLaundryOrder(detail, zeroSku)
    expect(res).toEqual({ orderId: 'TEST-ORDER-20261218-002', realPrice: '0.00' })
    expect(calls).toEqual(['/trade/preview/v2', '/trade/check_device_status', '/machine/sync', '/trade/create'])

    const createForm = new URLSearchParams(requestMock.mock.calls[3][0].data)
    expect(createForm.get('promotions')).toBe('')
    expect(JSON.parse(createForm.get('items') as string)).toEqual([
      { goodsId: GOODS_ID, skuId: SKU_ID, soldType: 1, amount: 1, num: 1 }
    ])
  })

  it('后台结算价与套餐标价不一致时不创建订单', async () => {
    routes['/trade/preview/v2'] = () => ok({
      realPrice: '3.00',
      items: [{ goodsId: GOODS_ID, skuId: paidSku.skuId, num: 1 }]
    })
    await expect(createLaundryOrder(detail, paidSku)).rejects.toThrow('金额不一致，尚未创建订单')
    expect(calls).toEqual(['/trade/preview/v2'])
  })

  it('设备状态异常时不创建订单', async () => {
    routes['/trade/preview/v2'] = () => ok({
      realPrice: '2.00',
      items: [{ goodsId: GOODS_ID, skuId: paidSku.skuId, num: 1 }]
    })
    routes['/trade/check_device_status'] = () => ok({ health: false, msgId: null, faultDesc: '设备离线' })
    await expect(createLaundryOrder(detail, paidSku)).rejects.toThrow('设备离线')
    expect(calls).not.toContain('/trade/create')
  })

  it('machine/sync 轮询到 true 才算设备就绪；超时报错', async () => {
    routes['/trade/check_device_status'] = () => ok({ health: true, msgId: 'msg-2', faultDesc: null })
    routes['/machine/sync'] = ({ callIndex }) => ok(callIndex >= 2)
    await expect(prepareQiekjDevice(GOODS_ID, 0)).resolves.toBeUndefined()
    expect(calls.filter(p => p === '/machine/sync').length).toBe(2)

    calls = []
    routes['/machine/sync'] = () => ok(false)
    await expect(prepareQiekjDevice(GOODS_ID, 0)).rejects.toThrow('设备响应超时')
    expect(calls.filter(p => p === '/machine/sync').length).toBe(10)
  })

  it('没有 msgId 时直接视为设备就绪，不调用 machine/sync', async () => {
    routes['/trade/check_device_status'] = () => ok({ health: true, msgId: null, faultDesc: null })
    await expect(prepareQiekjDevice(GOODS_ID, 0)).resolves.toBeUndefined()
    expect(calls).toEqual(['/trade/check_device_status'])
  })
})

describe('胖乖余额支付与零元订单', () => {
  it('pay/unify/pay 成功（code=0）视为已支付', async () => {
    routes['/pay/unify/pay'] = () => ok({ orderId: 'O1' })
    await expect(payLaundryWithBalance('O1')).resolves.toEqual({ paid: true })
    const form = new URLSearchParams(requestMock.mock.calls[0][0].data)
    expect(form.get('orderNo')).toBe('O1')
    expect(form.get('payType')).toBe('2')
  })

  it("pay/unify/pay 返回 code=0 但 data.orderId='-1' 时视为被拒绝", async () => {
    routes['/pay/unify/pay'] = () => ok({ orderId: '-1' })
    const res = await payLaundryWithBalance('O1')
    expect(res.paid).toBe(false)
    expect(res.message).toBeTruthy()
  })

  it('零元订单预支付传 payType=2、againFlag=1；失败时抛错', async () => {
    routes['/pay/unify/prePay'] = () => ok({ exist: false, prepayParam: '111111' })
    await expect(prepayQiekjWallet('O1')).resolves.toBeUndefined()
    const form = new URLSearchParams(requestMock.mock.calls[0][0].data)
    expect(form.get('orderNo')).toBe('O1')
    expect(form.get('payType')).toBe('2')
    expect(form.get('againFlag')).toBe('1')

    routes['/pay/unify/prePay'] = () => ({ code: -1, msg: '预支付失败示例', data: null })
    await expect(prepayQiekjWallet('O1')).rejects.toThrow('预支付失败示例')
  })
})
describe('支付方式决策（按设备真实开通的渠道 + 余额）', () => {
  const alipay = { payType: 13, payTypeName: '支付宝支付', defaultFlag: 1 }
  const wechat = { payType: 32, payTypeName: '微信支付', defaultFlag: 0 }
  const wallet = { payType: 2, payTypeName: '余额支付', defaultFlag: 0 }

  it('设备只开通支付宝 / 微信：余额再多也不能走余额支付，一律支付宝', () => {
    expect(decideQiekjPayMethod({ price: 2, balance: 0, payOptions: [alipay, wechat] })).toBe('alipay')
    expect(decideQiekjPayMethod({ price: 2, balance: 99, payOptions: [alipay, wechat] })).toBe('alipay')
  })

  it('设备开通余额且余额充足 → 余额支付；余额不足 → 支付宝', () => {
    expect(decideQiekjPayMethod({ price: 2, balance: 2, payOptions: [wallet, alipay, wechat] })).toBe('wallet')
    expect(decideQiekjPayMethod({ price: 2, balance: 1.99, payOptions: [wallet, alipay, wechat] })).toBe('alipay')
  })

  it('零元单（桶自洁）始终走余额结算流程，即使设备没开通余额渠道', () => {
    expect(decideQiekjPayMethod({ price: 0, balance: 0, payOptions: [alipay, wechat] })).toBe('wallet')
  })

  it('设备没开通支付宝且不能余额支付 → none（即使开通了微信）', () => {
    expect(decideQiekjPayMethod({ price: 2, balance: 0, payOptions: [wechat] })).toBe('none')
    expect(decideQiekjPayMethod({ price: 2, balance: 0, payOptions: [] })).toBe('none')
  })

  it('渠道列表尚未拿到（null）时按旧逻辑兜底', () => {
    expect(decideQiekjPayMethod({ price: 2, balance: 0, payOptions: null })).toBe('alipay')
    expect(decideQiekjPayMethod({ price: 2, balance: 5, payOptions: null })).toBe('wallet')
  })
})
