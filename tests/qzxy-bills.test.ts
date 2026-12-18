import { describe, expect, it, vi } from 'vitest'

vi.mock('@tarojs/taro', () => ({
  default: {
    request: async () => {
      throw new Error('network disabled in tests')
    }
  }
}))
import { mergeQzxyBills } from '../src/services/qzxy/shower'
import type { QzxyBillView } from '../src/services/qzxy/types'

function bill(orderId: string, consumeDate: string, consumeMoney = '1.00'): QzxyBillView {
  return { orderId, consumeDate, consumeMoney, description: '洗澡消费', displayName: '洗澡消费' }
}

describe('mergeQzxyBills', () => {
  it('merges recent months and sorts newest first', () => {
    const merged = mergeQzxyBills(['2026-12', '2026-11', '2026-10'], {
      '2026-12': [bill('a', '2026-12-03 20:00'), bill('b', '2026-12-18 21:10')],
      '2026-11': [bill('c', '2026-11-30 07:30')],
      '2026-10': [bill('d', '2026-10-01 22:00')]
    })
    expect(merged.map(item => item.orderId)).toEqual(['b', 'a', 'c', 'd'])
  })

  it('deduplicates bills that show up in more than one month and tolerates missing months', () => {
    const merged = mergeQzxyBills(['2026-12', '2026-11'], {
      '2026-12': [bill('same', '2026-12-01 10:00')],
      '2026-11': [bill('same', '2026-12-01 10:00'), bill('other', '2026-11-02 10:00')]
    })
    expect(merged.map(item => item.orderId)).toEqual(['same', 'other'])
  })
})
