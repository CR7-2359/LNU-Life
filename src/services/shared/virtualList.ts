export interface VirtualRange {
  start: number
  end: number
}

/** 由每条高度（设计稿 px）生成前缀和 offsets，长度 = heights.length + 1 */
export function buildVirtualOffsets(heights: number[]): number[] {
  const offsets = new Array<number>(heights.length + 1)
  offsets[0] = 0
  for (let i = 0; i < heights.length; i++) {
    const h = Number.isFinite(heights[i]) ? Math.max(1, heights[i]) : 1
    offsets[i + 1] = offsets[i] + h
  }
  return offsets
}

/** 根据滚动位置计算需要渲染的区间 [start, end)，包含上下 overscan 条 */
export function findVirtualRange(
  offsets: number[],
  scrollTop: number,
  viewportHeight: number,
  overscan = 2
): VirtualRange {
  const count = offsets.length - 1
  if (count <= 0) return { start: 0, end: 0 }
  const totalHeight = offsets[count]
  const viewport = Math.max(0, viewportHeight)
  const maxScroll = Math.max(0, totalHeight - viewport)
  const top = Math.min(Math.max(0, scrollTop), maxScroll)
  const limit = top + viewport

  let lo = 0
  let hi = count - 1
  let first = count - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (offsets[mid + 1] > top) {
      first = mid
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }

  let end = first
  while (end < count && offsets[end] < limit) end++

  const pad = Math.max(0, Math.floor(overscan))
  return {
    start: Math.max(0, first - pad),
    end: Math.min(count, end + pad)
  }
}
