/** e趣联通用响应信封（code === 200 或 ret === 200 表示成功；code === 1 表示 token 失效） */
export interface EquEnvelope<T = unknown> {
  code?: number
  ret?: number
  msg?: string
  message?: string
  /** 登录接口在顶层返回 token（不是 data.token） */
  token?: string
  /** KlHelper/WaterMeterStart 可能在顶层返回 orderSn */
  orderSn?: string
  data?: T
}

export interface EquSession {
  token: string
  telephone?: string
  userId?: string | number
  projectId?: string | number
  name?: string
}

export interface EquUserDetail {
  id?: string | number
  user_id?: string | number
  telephone?: string
  mobile?: string
  real_name?: string
  nickname?: string
  name?: string
  student_id?: string
  project_id?: string | number
  project_name?: string
  balance?: string | number
  money?: string | number
  [key: string]: unknown
}

export interface EquLoginData {
  token?: string
  user_id?: string | number
  id?: string | number
  project_id?: string | number
  telephone?: string
  real_name?: string
  name?: string
  [key: string]: unknown
}

export interface EquScanInfo {
  device_no?: string
  deviceId?: string | number
  device_id?: string | number
  snCode?: string
  sn_code?: string
  category_id?: number
  [key: string]: unknown
}

export interface EquDeviceInfo {
  id?: string | number
  deviceId?: string | number
  device_no?: string
  snCode?: string
  sn_code?: string
  device_name?: string
  deviceName?: string
  room_location?: string
  name?: string
  category_id?: number
  project_id?: string | number
  supplier_id?: string | number
  selTypeId?: string | number
  status?: number | string
  [key: string]: unknown
}

export interface EquSavedDevice {
  deviceId: string
  snCode: string
  displayName: string
  supplierId?: number | string
  selTypeId?: string | number
  categoryId?: number
  addedAt: number
}

export interface EquOrderInfo {
  orderId?: string | number
  order_id?: string | number
  orderNo?: string
  order_no?: string
  snCode?: string
  sn_code?: string
  deviceName?: string
  device_name?: string
  status?: number | string
  money?: string | number
  amount?: string | number
  pay_money?: string | number
  create_time?: string
  start_time?: string
  [key: string]: unknown
}

export interface EquActiveOrder {
  orderId: string
  snCode: string
  deviceName: string
  supplierId?: number | string
  startedAt: number
}
