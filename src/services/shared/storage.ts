import Taro from '@tarojs/taro'

/** 基于 Taro 本地存储的 JSON 存取封装（H5 → localStorage，小程序 → wx storage）。 */

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = Taro.getStorageSync(key)
    if (raw === '' || raw === null || raw === undefined) return fallback
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) as T
      } catch {
        return fallback
      }
    }
    return raw as T
  } catch {
    return fallback
  }
}

export function saveJson(key: string, value: unknown): void {
  try {
    Taro.setStorageSync(key, JSON.stringify(value))
  } catch {
    // 存储写满或被浏览器禁用时忽略，避免阻断主流程
  }
}

export function removeKey(key: string): void {
  try {
    Taro.removeStorageSync(key)
  } catch {
    // ignore
  }
}