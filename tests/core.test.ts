import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { md5, sha256, qzxyEncryptPassword, qzxySmsSecret } from '../src/services/shared/crypto'
import { formatLi, formatYuan, formatYuanPlain, liToYuan, toNumber } from '../src/services/shared/money'
import { formatDuration, recentMonths } from '../src/services/shared/time'
import { parseQiekjQr, parseQzxyQr, qiekjScanCandidates, qzxyLookupCandidates, normalizeHex12 } from '../src/services/shared/qr'

describe('crypto: md5', () => {
  it('matches standard vectors', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e')
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72')
    expect(md5('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0')
    expect(md5('中文')).toBe(createHash('md5').update('中文', 'utf8').digest('hex'))
  })
  it('趣智校园密码：MD5 取后 10 位大写', () => {
    expect(md5('mypassword')).toBe('34819d7beeabb9260a5c854bc85b3e44')
    // 注意：linyu 文档里示例写成 C854BC85B3 是笔误，按 linyu 的 MD5Utils.encryptPassword 逻辑应为：
    expect(qzxyEncryptPassword('mypassword')).toBe('4BC85B3E44')
  })
  it('趣智校园短信 secret = MD5(前3位+后4位+klcx)', () => {
    expect(qzxySmsSecret('13800000000')).toBe('18cd336d35b00ab76974f7052d6732a6')
    expect(() => qzxySmsSecret('123')).toThrow()
  })
})

describe('crypto: sha256', () => {
  it('matches standard vectors', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  })
  it('handles long inputs (> 64 bytes blocks)', () => {
    const text = 'a'.repeat(1000) + '胖乖生活'
    expect(sha256(text)).toBe(createHash('sha256').update(text, 'utf8').digest('hex'))
    expect(md5(text)).toBe(createHash('md5').update(text, 'utf8').digest('hex'))
  })
})

describe('money', () => {
  it('厘 → 元（1000 倍）', () => {
    expect(liToYuan(40)).toBe(0.04)
    expect(formatLi(40)).toBe('¥0.04')
    expect(formatLi(80)).toBe('¥0.08')
    expect(formatLi(0)).toBe('¥0.00')
    expect(formatLi(null)).toBe('—')
  })
  it('元格式化', () => {
    expect(formatYuan('16.76')).toBe('¥16.76')
    expect(formatYuan(2)).toBe('¥2.00')
    expect(formatYuan(undefined)).toBe('—')
    expect(formatYuan('')).toBe('—')
    expect(formatYuan('abc')).toBe('—')
    expect(formatYuanPlain(0)).toBe('0.00')
    expect(toNumber(' 3.5 ')).toBe(3.5)
    expect(toNumber('')).toBeNull()
  })
})

describe('time', () => {
  it('formatDuration', () => {
    expect(formatDuration(0)).toBe('00:00')
    expect(formatDuration(59)).toBe('00:59')
    expect(formatDuration(60)).toBe('01:00')
    expect(formatDuration(3661)).toBe('01:01:01')
    expect(formatDuration(-5)).toBe('00:00')
  })
  it('recentMonths crosses year boundary', () => {
    expect(recentMonths(3, new Date(2026, 0, 15))).toEqual(['2026-01', '2025-12', '2025-11'])
    expect(recentMonths(3, new Date(2026, 11, 16))).toEqual(['2026-12', '2026-11', '2026-10'])
  })
})

describe('qr: 趣智校园', () => {
  it('解析 KLCXKJ-Water 贴纸', () => {
    const r = parseQzxyQr('KLCXKJ-Water,W,A1B2C3D4E5F6')
    expect(r).toEqual({ serial: 'A1B2C3D4E5F6', macColon: 'A1:B2:C3:D4:E5:F6' })
  })
  it('支持带冒号 MAC 与手输 12 位', () => {
    expect(parseQzxyQr('KLCXKJ-Water,W,a1:b2:c3:d4:e5:f6')?.serial).toBe('A1B2C3D4E5F6')
    expect(parseQzxyQr('A1B2C3D4E5F6')?.serial).toBe('A1B2C3D4E5F6')
    expect(parseQzxyQr('not-a-code')).toBeNull()
    expect(parseQzxyQr('KLCXKJ-Water,W,123')).toBeNull()
  })
  it('lookup candidates', () => {
    const c = qzxyLookupCandidates('A1B2C3D4E5F6')
    expect(c[0]).toBe('A1B2C3D4E5F6')
    expect(c).toContain('a1b2c3d4e5f6')
    expect(c).toContain('A1:B2:C3:D4:E5:F6')
    expect(normalizeHex12('a1b2c3d4e5f6')).toBe('A1B2C3D4E5F6')
  })
})

describe('qr: 胖乖生活', () => {
  const url = 'https://h5.qiekj.com/skip?Company=qiekj&CommunicateType=1&Ver=4&NQT=c13d3b8d-1111-2222-3333-444455556666&extra=1'
  it('解析洗衣机二维码链接', () => {
    expect(parseQiekjQr(url)).toEqual({
      Company: 'qiekj',
      CommunicateType: '1',
      Ver: '4',
      NQT: 'c13d3b8d-1111-2222-3333-444455556666'
    })
  })
  it('候选字段：裸码先当 NQT 再当 SN', () => {
    const c = qiekjScanCandidates('c13d3b8d-1111')
    expect(c).toEqual([{ NQT: 'c13d3b8d-1111' }, { SN: 'c13d3b8d-1111' }])
    expect(qiekjScanCandidates(url)[0].NQT).toBe('c13d3b8d-1111-2222-3333-444455556666')
  })
})