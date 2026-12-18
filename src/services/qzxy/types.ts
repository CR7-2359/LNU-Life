/** 趣智校园（v3-api.china-qzxy.cn）接口数据结构。 */

export interface QzxyEnvelope<T = any> {
  success?: boolean
  errorCode?: number
  errorMessage?: string
  msg?: string
  message?: string
  data?: T | null
}

/** 登录后持久化的会话上下文（也是每个请求的认证参数来源） */
export interface QzxySession {
  loginCode: string
  userId: string
  accountId: string
  projectId: string
  telephone: string
  name?: string
}

export interface QzxyUserAccount {
  accountId?: number | string
  projectId?: number | string
  userId?: number | string
  name?: string | null
  accountRealMoney?: number | string
}

export interface QzxyLoginData {
  userId?: number | string
  loginCode?: string
  telephone?: string
  userAccount?: QzxyUserAccount
}

export interface QzxyDeviceInfo {
  deviceId?: number | string
  deviceName?: string
  deviceDesc?: string
  snCode?: string
  macAddress?: string
  withholdMoney?: number | string
  onlineStatusId?: number
  bigTypeId?: number | string | null
  bigTypeName?: string | null
  smallTypeId?: number | null
  smallTypeName?: string | null
  areaName?: string | null
  buildingName?: string | null
  floorName?: string | null
  roomName?: string | null
  isBle?: boolean | null
  projectId?: number | string | null
  [k: string]: any
}

export interface QzxyOrderStatus {
  orderNo?: string | null
  state?: number | null
  snCode?: string | null
  isOwner?: boolean | null
  preDeductMoney?: number | null
  expireTimes?: number | null
  [k: string]: any
}

export interface QzxyDownRateResult {
  orderNo?: string | null
  autoDisConTime?: number | null
  state?: number | null
  result?: number | null
  preDeductMoney?: number | null
  rate?: number | null
  snCode?: string | null
  [k: string]: any
}

export interface QzxyConsumeResult {
  /** ⚠️ 单位是厘（1 元 = 1000 厘） */
  consumeMoney?: number | string | null
  consumeTime?: string | null
  consumeDate?: string | null
  orderNo?: string | null
  preDeductMoney?: number | null
  preDeductMoneyAfter?: number | null
  [k: string]: any
}

export interface QzxyBillDto {
  orderId: string
  consumeDate: string
  /** 单位：元（字符串） */
  consumeMoney: string
  description: string
  deviceId?: number | string | null
  consumeType?: string | null
  deviceDescription?: string | null
  orderNo?: string | null
  deviceTypeName?: string | null
  dealDate?: string | null
  createTime?: string | null
  [k: string]: any
}

export interface QzxyBillItem {
  consumeBillDTO?: QzxyBillDto | null
  [k: string]: any
}

export interface QzxyAccountInfo {
  projectId?: number | string | null
  accountId?: number | string | null
  userId?: number | string | null
  telephone?: string | null
  name?: string | null
  idCardNumber?: string | null
  cardStatusName?: string | null
  [k: string]: any
}

export interface QzxyCampusInfo {
  studentNumber?: string | null
  studentName?: string | null
  amount?: string | null
  signStatus?: number | null
  [k: string]: any
}

export interface QzxyWallet {
  accountRealMoney?: number | string | null
  accountGivenMoney?: number | string | null
  money?: string | null
  [k: string]: any
}

export interface QzxyProjectInfo {
  projectId?: number | string | null
  projectName?: string | null
  [k: string]: any
}

/** 本地持久化的洗澡活跃订单 */
export interface QzxyActiveOrder {
  snCode: string
  orderNo: string
  deviceName: string
  startedAt: number
  /** 闲置自动关停秒数（0 表示未知） */
  autoDisconSeconds: number
  preDeductMoney?: number
}

/** 本地持久化的待对账记录（关阀后金额未确认） */
export interface QzxyPendingSettlement {
  snCode: string
  orderNo: string
  deviceName: string
  endedAt: number
}

/** 本地缓存的设备 */
export interface QzxySavedDevice {
  snCode: string
  macAddress: string
  deviceName: string
  displayName: string
  withholdMoney: number
  lastUsedAt: number
  projectId?: number | string | null
}

export interface QzxyBillView extends QzxyBillDto {
  displayName: string
}