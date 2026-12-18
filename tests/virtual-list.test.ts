import { describe, expect, it } from 'vitest'
import { buildVirtualOffsets, findVirtualRange } from '../src/services/shared/virtualList'

describe('虚拟列表计算', () => {
  it('buildVirtualOffsets 生成前缀和与总高度', () => {
    expect(buildVirtualOffsets([132, 232, 132])).toEqual([0, 132, 364, 496])
    expect(buildVirtualOffsets([])).toEqual([0])
  })

  it('findVirtualRange 只覆盖视口内的行（支持不同行高）', () => {
    const offsets = buildVirtualOffsets([100, 200, 100, 100, 100])
    expect(findVirtualRange(offsets, 0, 150, 0)).toEqual({ start: 0, end: 2 })
    expect(findVirtualRange(offsets, 120, 150, 0)).toEqual({ start: 1, end: 2 })
    expect(findVirtualRange(offsets, 300, 200, 0)).toEqual({ start: 2, end: 4 })
  })

  it('findVirtualRange 加上 overscan，并限制在数据范围内', () => {
    const offsets = buildVirtualOffsets([100, 100, 100, 100, 100])
    expect(findVirtualRange(offsets, 200, 100, 1)).toEqual({ start: 1, end: 4 })
    expect(findVirtualRange(offsets, 0, 100, 5)).toEqual({ start: 0, end: 5 })
    expect(findVirtualRange(offsets, 9999, 100, 2)).toEqual({ start: 2, end: 5 })
  })

  it('空列表与非法滚动值安全处理', () => {
    expect(findVirtualRange([0], 0, 300)).toEqual({ start: 0, end: 0 })
    const offsets = buildVirtualOffsets([100, 100])
    expect(findVirtualRange(offsets, -50, 100, 0)).toEqual({ start: 0, end: 1 })
  })
})


