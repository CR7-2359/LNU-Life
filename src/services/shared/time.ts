/** 时间格式化辅助 */

export function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n)
}

/** 秒数 → "MM:SS" 或 "HH:MM:SS" */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${pad2(h)}:${pad2(m)}:${pad2(sec)}`
  return `${pad2(m)}:${pad2(sec)}`
}

export function formatDateTime(ms: number): string {
  const d = new Date(ms)
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** 解析胖乖订单时间 "2026-11-17 13:56:08"（也兼容 ISO 串） */
export function parseQkTime(text: string): number | null {
  const m = (text ?? '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/)
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0))
    const t = d.getTime()
    return Number.isFinite(t) ? t : null
  }
  const t = Date.parse(text)
  return Number.isFinite(t) ? t : null
}

export function currentMonth(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-')
  if (!y || !m) return month
  return `${Number(m)}月`
}

/** 前 n 个月（包含当前月），如 ["2026-12", "2026-11", ...] */
export function recentMonths(count: number, now = new Date()): string[] {
  const out: string[] = []
  let y = now.getFullYear()
  let m = now.getMonth() + 1
  for (let i = 0; i < count; i++) {
    out.push(`${y}-${pad2(m)}`)
    m -= 1
    if (m === 0) {
      m = 12
      y -= 1
    }
  }
  return out
}
