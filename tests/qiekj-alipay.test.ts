import { beforeEach, describe, expect, it, vi } from 'vitest'

const { requestMock, storage } = vi.hoisted(() => ({ requestMock: vi.fn(), storage: new Map<string, string>() }))
vi.mock('@tarojs/taro', () => ({
  default: {
    request: requestMock,
    getStorageSync: (k: string) => storage.get(k) ?? '',
    setStorageSync: (k: string, v: string) => { storage.set(k, v) },
    removeStorageSync: (k: string) => { storage.delete(k) }
  }
}))

import {
  qiekjStore,
  qiekjLoginByToken,
  qiekjLogout,
  qiekjPlaceAlipayOrder,
  qiekjSwitchPendingToAlipay,
  qiekjCheckAlipayPaid
} from '../src/store/qiekjStore'
import { setQiekjClientToken } from '../src/services/qiekj/client'
import { buildAlipayDeepLink, parseAlipayOrderStr, resolveAlipayCashierUrl } from '../src/services/qiekj/alipay'
import type { QkDeviceDetail, QkSku } from '../src/services/qiekj/types'

const GOODS_ID = '9900000001'
const SKU_ID = '9900000010'
const ORDER_ID = 'TEST-ORDER-20261218-001'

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

const paidSku = { skuId: SKU_ID, name: '标准洗', feature: '适用常规衣物洗涤', price: '2.00', unit: '35', stockState: 1 } as QkSku

type Handler = (ctx: { form: URLSearchParams; callIndex: number }) => any
let routes: Record<string, Handler>
let calls: string[]

const ok = (data: unknown) => ({ code: 0, msg: '成功', data })

function makeOrderStr(biz: Record<string, unknown> = { total_amount: '2.00', subject: 'TEST-WASHER-01-标准洗' }): string {
  const params = new URLSearchParams()
  params.set('method', 'alipay.trade.app.pay')
  params.set('app_id', '2021000000000000')
  params.set('sign', 'TEST_SIGN')
  params.set('biz_content', JSON.stringify(biz))
  return params.toString()
}

const ORDER_STR = makeOrderStr()

beforeEach(async () => {
  qiekjLogout()
  setQiekjClientToken('')
  storage.clear()
  requestMock.mockReset()
  calls = []
  routes = {}
  requestMock.mockImplementation(async (opts: any) => {
    const path = String(opts.url).replace('https://userapi.qiekj.com', '')
    calls.push(path)
    const handler = routes[path]
    if (!handler) throw new Error('unexpected request: ' + path)
    const data = handler({ form: new URLSearchParams(opts.data || ''), callIndex: calls.filter(p => p === path).length })
    return { statusCode: 200, data: JSON.stringify(data) }
  })
})

async function login() {
  routes['/user/info'] = () => ok({ phone: '13800000000', balance: '0.00', hasVip: false })
  routes['/goods/latestUsed'] = () => ok([])
  routes['/order/list'] = () => ok({ items: [] })
  routes['/user/astrict/list'] = () => ok([])
  await qiekjLoginByToken('tok-test')
  expect(qiekjStore.getState().token).toBe('tok-test')
  calls = []
}

function mockCreateFlow() {
  routes['/pay/ticket/getAvailablePayTypeList'] = () => ok([
    { payType: 13, payTypeName: '支付宝支付', defaultFlag: 1 },
    { payType: 32, payTypeName: '微信支付', defaultFlag: 0 }
  ])
  routes['/trade/preview/v2'] = () => ok({ realPrice: '2.00', items: [{ goodsId: Number(GOODS_ID), skuId: Number(SKU_ID), num: 1 }] })
  routes['/trade/check_device_status'] = () => ok({ health: true, msgId: null, faultDesc: null })
  routes['/trade/create'] = () => ok({ tradeType: 1, tradeNo: ORDER_ID, orderId: ORDER_ID })
  routes['/pay/unify/prePay'] = () => ok({ exist: false, prepayParam: ORDER_STR, payTypeList: null })
}

describe('支付宝支付参数与 deep link', () => {
  it('解析合法 orderStr（直接字符串 / JSON 包装 / 嵌套 biz_content）', () => {
    const p = parseAlipayOrderStr(ORDER_STR, '2.00')
    expect(p.orderStr).toBe(ORDER_STR)
    expect(p.totalAmount).toBe('2.00')
    expect(p.biz.subject).toBe('TEST-WASHER-01-标准洗')

    expect(parseAlipayOrderStr(JSON.stringify({ prepayParam: ORDER_STR }), '2.00').orderStr).toBe(ORDER_STR)
    expect(parseAlipayOrderStr(ORDER_STR)).toMatchObject({ totalAmount: '2.00' })

    const params = new URLSearchParams(ORDER_STR)
    params.set('biz_content', JSON.stringify(JSON.stringify({ total_amount: '2.00' })))
    expect(parseAlipayOrderStr(params.toString(), '2.00').totalAmount).toBe('2.00')
  })

  it('金额不一致 / 缺字段 / 非 App 支付 / 空值时报错', () => {
    expect(() => parseAlipayOrderStr(ORDER_STR, '3.00')).toThrow('不一致')
    expect(() => parseAlipayOrderStr('', '2.00')).toThrow('为空')
    expect(() => parseAlipayOrderStr(null, '2.00')).toThrow('为空')

    const noSign = new URLSearchParams(ORDER_STR)
    noSign.delete('sign')
    expect(() => parseAlipayOrderStr(noSign.toString())).toThrow('不完整')

    const wap = new URLSearchParams(ORDER_STR)
    wap.set('method', 'alipay.trade.wap.pay')
    expect(() => parseAlipayOrderStr(wap.toString())).toThrow('不是 App 支付')

    const noAmount = new URLSearchParams()
    noAmount.set('method', 'alipay.trade.app.pay')
    noAmount.set('app_id', 'x')
    noAmount.set('sign', 's')
    noAmount.set('biz_content', JSON.stringify({ subject: 'x' }))
    expect(() => parseAlipayOrderStr(noAmount.toString())).toThrow('缺少金额')
  })

  it('配置了收银页 → alipays://…appId=20000067&url=<收银页>#orderStr=…&amount=…', () => {
    const link = buildAlipayDeepLink(ORDER_STR, '2.00', 'https://example.com/lnu/alipay-cashier.html')
    const u = new URL(link)
    expect(u.protocol).toBe('alipays:')
    expect(u.hostname).toBe('platformapi')
    expect(u.pathname).toBe('/startapp')
    expect(u.searchParams.get('appId')).toBe('20000067')
    expect(u.searchParams.get('startMultApp')).toBe('YES')
    const target = new URL(u.searchParams.get('url') as string)
    expect(target.origin + target.pathname).toBe('https://example.com/lnu/alipay-cashier.html')
    const hash = new URLSearchParams(target.hash.replace(/^#/, ''))
    expect(hash.get('orderStr')).toBe(ORDER_STR)
    expect(hash.get('amount')).toBe('2.00')
  })

  it('未配置收银页 → 旧 scheme appId=20000125&orderSuffix=<orderStr>', () => {
    const u = new URL(buildAlipayDeepLink(ORDER_STR, '2.00', ''))
    expect(u.protocol).toBe('alipays:')
    expect(u.searchParams.get('appId')).toBe('20000125')
    expect(u.searchParams.get('orderSuffix')).toBe(ORDER_STR)
  })

  it('H5 HTTPS 自动解析同目录收银页（支持站点根路径、子路径与 hash）', () => {
    expect(resolveAlipayCashierUrl('https://lnu-life.pages.dev/index.html#/pages/laundry-pay/index?goodsId=1', true))
      .toBe('https://lnu-life.pages.dev/alipay-cashier.html')
    expect(resolveAlipayCashierUrl('https://example.com/lnu-life/#/pages/mine/index', true))
      .toBe('https://example.com/lnu-life/alipay-cashier.html')
  })

  it('HTTP 或非 H5 不自动启用收银页', () => {
    expect(resolveAlipayCashierUrl('http://localhost:8787/#/pages/mine/index', true)).toBe('')
    expect(resolveAlipayCashierUrl('https://lnu-life.pages.dev/', false)).toBe('')
    expect(resolveAlipayCashierUrl(undefined, true)).toBe('')
  })

  it('H5 HTTPS 默认调用走当前同目录收银页；显式空串仍强制旧 scheme', () => {
    vi.stubGlobal('window', { location: { href: 'https://lnu-life.pages.dev/index.html#/pages/laundry-pay/index' } })
    const prev = process.env.TARO_ENV
    process.env.TARO_ENV = 'h5'
    try {
      const u = new URL(buildAlipayDeepLink(ORDER_STR, '2.00'))
      expect(u.searchParams.get('appId')).toBe('20000067')
      const target = new URL(u.searchParams.get('url') as string)
      expect(target.origin + target.pathname).toBe('https://lnu-life.pages.dev/alipay-cashier.html')
      const hash = new URLSearchParams(target.hash.replace(/^#/, ''))
      expect(hash.get('orderStr')).toBe(ORDER_STR)
      expect(hash.get('amount')).toBe('2.00')

      const legacy = new URL(buildAlipayDeepLink(ORDER_STR, '2.00', ''))
      expect(legacy.searchParams.get('appId')).toBe('20000125')
    } finally {
      process.env.TARO_ENV = prev ?? ''
      vi.unstubAllGlobals()
    }
  })
})

describe('支付宝支付（store 流程）：创建待支付订单 → prePay(13) → 回查', () => {
  it('创建支付宝待支付订单：prePay(13, againFlag=1) 取 orderStr，不调用余额支付', async () => {
    await login()
    mockCreateFlow()
    const res = await qiekjPlaceAlipayOrder(detail, paidSku)
    expect(res).toEqual({ orderId: ORDER_ID, orderStr: ORDER_STR })
    expect(calls).toEqual([
      '/pay/ticket/getAvailablePayTypeList',
      '/trade/preview/v2',
      '/trade/check_device_status',
      '/trade/create',
      '/pay/unify/prePay'
    ])
    expect(calls).not.toContain('/pay/unify/pay')
    const prePayForm = new URLSearchParams(requestMock.mock.calls.find(c => String(c[0].url).endsWith('/pay/unify/prePay'))![0].data)
    expect(prePayForm.get('orderNo')).toBe(ORDER_ID)
    expect(prePayForm.get('payType')).toBe('13')
    expect(prePayForm.get('againFlag')).toBe('1')

    const p = qiekjStore.getState().pendingOrder
    expect(p).toMatchObject({ orderId: ORDER_ID, skuName: '标准洗', price: '2.00', payChannel: 'alipay' })
    const saved = JSON.parse(storage.get('lnu.qiekj.state') || '{}')
    expect(saved.pendingOrder.payChannel).toBe('alipay')
  })

  it('设备未开通支付宝时直接报错，不创建订单', async () => {
    await login()
    mockCreateFlow()
    routes['/pay/ticket/getAvailablePayTypeList'] = () => ok([{ payType: 32, payTypeName: '微信支付', defaultFlag: 1 }])
    await expect(qiekjPlaceAlipayOrder(detail, paidSku)).rejects.toThrow('不支持支付宝支付')
    expect(calls).toEqual(['/pay/ticket/getAvailablePayTypeList'])
    expect(qiekjStore.getState().pendingOrder).toBeNull()
  })

  it('订单已创建但 prePay 失败（如 2011 频繁）时保留挂单并返回 message', async () => {
    await login()
    mockCreateFlow()
    routes['/pay/unify/prePay'] = () => ({ code: 2011, msg: '请求过于频繁', data: null })
    const res = await qiekjPlaceAlipayOrder(detail, paidSku)
    expect(res.orderId).toBe(ORDER_ID)
    expect(res.orderStr).toBe('')
    expect(res.message).toBe('支付宝下单请求过于频繁，请稍候再试')
    expect(qiekjStore.getState().pendingOrder).toMatchObject({ orderId: ORDER_ID, payChannel: 'alipay' })
  })

  it('prePay 返回金额与应付不一致时不返回 orderStr', async () => {
    await login()
    mockCreateFlow()
    routes['/pay/unify/prePay'] = () => ok({ prepayParam: makeOrderStr({ total_amount: '3.00' }) })
    const res = await qiekjPlaceAlipayOrder(detail, paidSku)
    expect(res.orderStr).toBe('')
    expect(res.message).toContain('不一致')
  })

  it('回查未支付时保持挂单；查到已支付（orderStatus=2）后清除挂单并记为已支付', async () => {
    await login()
    mockCreateFlow()
    await qiekjPlaceAlipayOrder(detail, paidSku)
    calls = []

    routes['/order/detail'] = () => ok({ orderStatus: 0, payPrice: '2.00' })
    routes['/order/pay_status'] = () => ok(false)
    const pending = await qiekjCheckAlipayPaid(ORDER_ID)
    expect(pending).toEqual({ paid: false, expired: false, status: 0 })
    expect(qiekjStore.getState().pendingOrder?.orderId).toBe(ORDER_ID)
    const psForm = new URLSearchParams(requestMock.mock.calls.find(c => String(c[0].url).endsWith('/order/pay_status'))![0].data)
    expect(psForm.get('payType')).toBe('13')
    expect(psForm.get('orderNo')).toBe(ORDER_ID)

    routes['/order/detail'] = () => ok({ orderStatus: 2, payPrice: '2.00' })
    routes['/order/list'] = () => ok({ items: [] })
    routes['/goods/latestUsed'] = () => ok([])
    routes['/user/info'] = () => ok({ phone: '13800000000', balance: '0.00', hasVip: false })
    routes['/user/astrict/list'] = () => ok([])
    const paid = await qiekjCheckAlipayPaid(ORDER_ID)
    expect(paid).toEqual({ paid: true, expired: false, status: 2 })
    expect(qiekjStore.getState().pendingOrder).toBeNull()
    expect(qiekjStore.getState().lastPay).toMatchObject({ orderId: ORDER_ID, paid: true })
  })

  it('订单已失效（orderStatus=1）时清除挂单并返回 expired', async () => {
    await login()
    mockCreateFlow()
    await qiekjPlaceAlipayOrder(detail, paidSku)
    routes['/order/detail'] = () => ok({ orderStatus: 1 })
    routes['/order/list'] = () => ok({ items: [] })
    routes['/goods/latestUsed'] = () => ok([])
    routes['/user/info'] = () => ok({ phone: '13800000000', balance: '0.00', hasVip: false })
    routes['/user/astrict/list'] = () => ok([])
    const res = await qiekjCheckAlipayPaid(ORDER_ID)
    expect(res).toEqual({ paid: false, expired: true, status: 1 })
    expect(qiekjStore.getState().pendingOrder).toBeNull()
  })

  it('qiekjSwitchPendingToAlipay 只对当前挂单生效', async () => {
    await login()
    mockCreateFlow()
    await qiekjPlaceAlipayOrder(detail, paidSku)
    qiekjStore.setState({ pendingOrder: { ...qiekjStore.getState().pendingOrder!, payChannel: 'wallet' } })
    expect(qiekjSwitchPendingToAlipay('other-order')).toBe(false)
    expect(qiekjStore.getState().pendingOrder?.payChannel).toBe('wallet')
    expect(qiekjSwitchPendingToAlipay(ORDER_ID)).toBe(true)
    expect(qiekjStore.getState().pendingOrder?.payChannel).toBe('alipay')
  })

  it('旧本地数据里的 payChannel=wechat 在初始化时迁移为 alipay', async () => {
    storage.set('lnu.qiekj.state', JSON.stringify({
      token: 'tok-legacy',
      phone: '13800000000',
      pendingOrder: { orderId: 'OLD-1', goodsName: 'TEST-WASHER-01', skuName: '标准洗', price: '2.00', createdAt: 1, payChannel: 'wechat' }
    }))
    vi.resetModules()
    const mod = await import('../src/store/qiekjStore')
    expect(mod.qiekjStore.getState().pendingOrder?.payChannel).toBe('alipay')
    expect(mod.qiekjStore.getState().pendingOrder?.orderId).toBe('OLD-1')
  })
})