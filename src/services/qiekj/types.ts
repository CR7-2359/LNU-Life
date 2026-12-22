/** 胖乖生活（userapi.qiekj.com）接口数据结构 */

export interface QkEnvelope<T = any> {
  code?: number
  msg?: string
  message?: string
  data?: T | null
  t?: number
}

export interface QkUserInfo {
  phone?: string | null
  balance?: string | number | null
  hasVip?: boolean | null
  [k: string]: any
}

/** /user/astrict/list 店铺（受限）余额 */
export interface QkAstrictBalance {
  remainCoin?: string | number | null
  shopNames?: string | null
  machineTypeNames?: string | null
  [k: string]: any
}

/** /goods/latestUsed?categoryCode=wash 最近用过的洗衣机 */
export interface QkRecentDevice {
  goodsId: string
  name: string
  orgName: string
  workStatus: number
}

/** /goods/normal/details 洗衣机详情 */
export interface QkDeviceDetail {
  goodsId: string
  name: string
  orgName: string
  orgId: string
  shopId: string
  categoryCode: string
  brandName: string
  soldState: number
  serviceTelephone: string
  deviceErrorCode: string
  deviceErrorMsg: string
  announcementContent: string
  imei: string
  machineId: string
  payment: string
  remainTime: number
  payTypes: number[]
}

/** /goods/normal/skus 洗衣机套餐 */
export interface QkSku {
  skuId: string
  name: string
  feature: string
  price: string
  unit: string
  stockState: number
}

/** /order/list 一条订单 */
export interface QkOrder {
  id: string
  orderNo: string
  /** 0 待支付 / 1 已超时 / 2 已支付 / 3 已完成 / 4 已取消 / 5 退款中 / 6 已退款 */
  status: number
  createTime: string
  payPrice: string
  markPrice: string
  machineName: string
  shopName: string
  functionName: string
  minutes: number
  /** /order/list 的 lineItems / tradeOrderItem 内嵌的设备 ID，用于关联设备实时状态 */
  goodsId: string
  /** 以下时间目前只在 /order/detail（或部分服务端版本）出现，存在时才保留 */
  payTime: string
  finishTime: string
}

/** 与某笔订单关联的一次设备详情观察（运行时字段，remainTime 的原始单位见接口报告） */
export interface QkLiveDevice {
  goodsId: string
  forOrderKey: string
  remainingMinutes: number
  deviceErrorCode: string
  observedAt: number
}

export interface QkScanData {
  id?: string
  goodsId?: string
  shopId?: string
  categoryCode?: string
  categoryName?: string
  [k: string]: any
}

/** 支付渠道：wallet=余额支付（payType=2）；alipay=支付宝支付（payType=13，拉起支付宝收银台后回来查单） */
export type QkPayChannel = 'wallet' | 'alipay'

/** 本地保存的待支付订单（下单成功但尚未完成支付） */
export interface QkPendingOrder {
  orderId: string
  goodsName: string
  skuName: string
  price: string
  createdAt: number
  /** 缺省视为 wallet（兼容旧数据） */
  payChannel?: QkPayChannel
}

/** /pay/ticket/getAvailablePayTypeList 的一项 */
export interface QkPayOption {
  payType: number
  payTypeName: string
  defaultFlag: number
}
