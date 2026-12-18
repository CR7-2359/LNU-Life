/** 金额解析与格式化（元 / 厘）。 */

export function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const t = value.trim()
    if (!t) return null
    const n = Number(t)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** 元数值 → "0.04"；无效返回 "—" */
export function formatYuanPlain(value: unknown): string {
  const n = toNumber(value)
  if (n === null) return '—'
  return n.toFixed(2)
}

/** 元数值 → "¥0.04"；无效返回 "—" */
export function formatYuan(value: unknown): string {
  const plain = formatYuanPlain(value)
  return plain === '—' ? plain : '¥' + plain
}

/** 厘 → 元（趣智校园 consumeOrder/result/query 的 consumeMoney 单位是厘） */
export function liToYuan(li: unknown): number | null {
  const n = toNumber(li)
  if (n === null) return null
  return n / 1000
}

/** 厘数值 → "¥0.04" */
export function formatLi(li: unknown): string {
  const yuan = liToYuan(li)
  if (yuan === null) return '—'
  return '¥' + yuan.toFixed(2)
}