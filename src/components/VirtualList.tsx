import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { ScrollView, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { buildVirtualOffsets, findVirtualRange } from '../services/shared/virtualList'

export interface VirtualListProps<T> {
  items: T[]
  /** 列表视口高度（设计稿 px，750 基准） */
  height: number
  /** 单条高度（设计稿 px），或按数据返回不同高度 */
  itemHeight: number | ((item: T, index: number) => number)
  overscan?: number
  renderItem: (item: T, index: number) => ReactNode
  keyExtractor?: (item: T, index: number) => string
  className?: string
}

/** 设计稿 px → 当前环境 CSS px 的比例（H5 按根字号，小程序按窗口宽度） */
function readDesignScale(): number {
  if (process.env.TARO_ENV === 'h5' && typeof document !== 'undefined') {
    const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize || '')
    if (Number.isFinite(rootSize) && rootSize > 0) return rootSize / 40
  }
  try {
    const info = Taro.getSystemInfoSync()
    if (info.windowWidth && info.windowWidth > 0) return info.windowWidth / 750
  } catch {
    // 测试/无窗口环境使用默认比例
  }
  return 0.5
}

/**
 * 轻量虚拟列表：只渲染视口附近（含 overscan）的行，固定/可变行高都支持。
 * 行高与视口统一用设计稿 px 描述，组件内部换算为当前环境的 CSS px。
 */
export function VirtualList<T>({
  items,
  height,
  itemHeight,
  overscan = 2,
  renderItem,
  keyExtractor,
  className = ''
}: VirtualListProps<T>) {
  const [scale, setScale] = useState(readDesignScale)
  const [scrollTop, setScrollTop] = useState(0)

  useEffect(() => {
    if (process.env.TARO_ENV !== 'h5' || typeof window === 'undefined') return
    const update = () => setScale(readDesignScale())
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const heights = useMemo(
    () => items.map((item, index) => {
      const raw = typeof itemHeight === 'function' ? itemHeight(item, index) : itemHeight
      return Number.isFinite(raw) ? Math.max(1, raw) : 1
    }),
    [items, itemHeight]
  )
  const offsets = useMemo(() => buildVirtualOffsets(heights), [heights])
  const totalHeight = offsets[offsets.length - 1] ?? 0
  const viewportHeight = Math.min(height, totalHeight || height)
  const range = findVirtualRange(offsets, scrollTop, viewportHeight, overscan)

  const px = (designPx: number) => `${(designPx * scale).toFixed(2)}px`

  const handleScroll: NonNullable<ComponentProps<typeof ScrollView>['onScroll']> = e => {
    const next = Number(e.detail?.scrollTop ?? 0)
    if (Number.isFinite(next)) setScrollTop(Math.max(0, next) / scale)
  }

  const rows: ReactNode[] = []
  for (let i = range.start; i < range.end; i++) {
    const item = items[i]
    const key = keyExtractor ? keyExtractor(item, i) : String(i)
    rows.push(
      <View className="virtual-list__row" key={key} style={{ height: px(heights[i]) }}>
        {renderItem(item, i)}
      </View>
    )
  }

  if (items.length === 0) return null

  return (
    <ScrollView
      scrollY
      className={`virtual-list ${className}`.trim()}
      style={{ height: px(viewportHeight) }}
      onScroll={handleScroll}
    >
      <View className="virtual-list__spacer" style={{ height: px(totalHeight) }}>
        <View
          className="virtual-list__window"
          style={{ transform: `translate3d(0, ${px(offsets[range.start] ?? 0)}, 0)` }}
        >
          {rows}
        </View>
      </View>
    </ScrollView>
  )
}
