import { useEffect, useState } from 'react'

export interface Store<T extends object> {
  getState(): T
  setState(updater: Partial<T> | ((state: T) => Partial<T>)): void
  subscribe(listener: () => void): () => void
  /** React hook：订阅整个 store 快照（浅合并更新） */
  useStore(): T
}

/** 极简全局 store：模块级单例 + 订阅通知，H5 / 小程序通用 */
export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial
  const listeners = new Set<() => void>()

  const store: Store<T> = {
    getState: () => state,
    setState(updater) {
      const patch = typeof updater === 'function' ? (updater as (s: T) => Partial<T>)(state) : updater
      if (!patch) return
      state = { ...state, ...patch }
      listeners.forEach(fn => {
        try {
          fn()
        } catch {
          // 单个监听器异常不影响其它监听器
        }
      })
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    useStore() {
      const [snap, setSnap] = useState<T>(state)
      useEffect(() => {
        setSnap(state)
        return store.subscribe(() => setSnap(state))
      }, [])
      return snap
    }
  }
  return store
}