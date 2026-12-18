import { beforeEach, describe, expect, it, vi } from 'vitest'

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }))
vi.mock('@tarojs/taro', () => ({
  default: {
    request: requestMock
  }
}))

import { encodeQzxyToken, parseQzxyToken } from '../src/services/qzxy/token'
import { loginQzxyByToken } from '../src/services/qzxy/auth'
import { getQzxyClientSession, setQzxyClientSession } from '../src/services/qzxy/client'
import { loginQiekjByToken } from '../src/services/qiekj/auth'
import { getQiekjClientToken, setQiekjClientToken } from '../src/services/qiekj/client'

const session = {
  loginCode: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6',
  userId: '12345678',
  accountId: '12345',
  projectId: '999',
  telephone: '13800001111'
}

function httpOk(data: unknown) {
  return { statusCode: 200, data }
}

beforeEach(() => {
  requestMock.mockReset()
  setQzxyClientSession(null)
  setQiekjClientToken('')
})

describe('趣智校园 Token 编解码', () => {
  it('encode → parse 往返一致，忽略多余字段与首尾空白', () => {
    const token = encodeQzxyToken({ ...session, name: '张三' } as any)
    expect(JSON.parse(token)).toEqual(session)
    expect(parseQzxyToken(token)).toEqual(session)
    expect(parseQzxyToken('  ' + token + '\n')).toEqual(session)
  })

  it('兼容 URL 查询串、字段别名与数字值', () => {
    expect(parseQzxyToken('loginCode=abc&userId=1&accountId=2&projectId=3&telPhone=13800001111'))
      .toEqual({ loginCode: 'abc', userId: '1', accountId: '2', projectId: '3', telephone: '13800001111' })
    expect(parseQzxyToken(JSON.stringify({
      loginCode: 'abc', user_id: 1, accountId: 2, projectId: 3, phone: 13800001111
    }))).toEqual({ loginCode: 'abc', userId: '1', accountId: '2', projectId: '3', telephone: '13800001111' })
  })

  it('格式错误 / 字段缺失时给出可读的错误', () => {
    expect(() => parseQzxyToken('')).toThrow('请粘贴趣智校园 Token')
    expect(() => parseQzxyToken('just-a-login-code')).toThrow('Token 格式不正确')
    expect(() => parseQzxyToken('{"loginCode":"abc"}')).toThrow('缺少字段：userId、accountId、projectId、telephone')
    expect(() => parseQzxyToken(JSON.stringify({ ...session, projectId: '0' }))).toThrow('projectId 无效')
    expect(() => parseQzxyToken(JSON.stringify({ ...session, telephone: '12345' }))).toThrow('手机号格式不正确')
  })
})

describe('趣智校园 Token 登录', () => {
  it('校验通过后返回并设置会话', async () => {
    requestMock.mockResolvedValue(httpOk({ success: true, data: { name: '张三', idCardNumber: '20240001' } }))
    const result = await loginQzxyByToken(JSON.stringify(session))
    expect(result).toEqual(session)
    expect(getQzxyClientSession()).toEqual(session)
    expect(requestMock).toHaveBeenCalledTimes(1)
    const arg = requestMock.mock.calls[0][0]
    expect(arg.url).toContain('https://v3-api.china-qzxy.cn/account/info?')
    expect(arg.url).toContain('loginCode=' + session.loginCode)
    expect(arg.url).toContain('telPhone=13800001111')
    expect(arg.header['Config-Project']).toBe('999')
  })

  it('服务端判定会话失效时抛出错误且不保留会话', async () => {
    requestMock.mockResolvedValue(httpOk({ success: false, errorCode: 4004, errorMessage: '登录失效，请重新登录' }))
    await expect(loginQzxyByToken(JSON.stringify(session))).rejects.toThrow('Token 无效或已过期，请重新获取')
    expect(getQzxyClientSession()).toBeNull()
  })

  it('格式错误时不发请求', async () => {
    await expect(loginQzxyByToken('bad-token')).rejects.toThrow('Token 格式不正确')
    expect(requestMock).not.toHaveBeenCalled()
    expect(getQzxyClientSession()).toBeNull()
  })

  it('网络异常时抛出网络错误并清空临时会话', async () => {
    requestMock.mockRejectedValue(new Error('offline'))
    await expect(loginQzxyByToken(JSON.stringify(session))).rejects.toThrow('网络异常，请检查网络后重试')
    expect(getQzxyClientSession()).toBeNull()
  })
})

describe('胖乖生活 Token 登录', () => {
  it('校验通过后返回 token / 手机号 / 余额', async () => {
    requestMock.mockResolvedValue(httpOk({ code: 200, data: { phone: '13800001111', balance: '12.50', hasVip: true } }))
    const result = await loginQiekjByToken('  tok123\n ')
    expect(result).toEqual({ token: 'tok123', balance: '12.50', hasVip: true, phone: '13800001111' })
    expect(getQiekjClientToken()).toBe('tok123')
    const arg = requestMock.mock.calls[0][0]
    expect(arg.url).toBe('https://userapi.qiekj.com/user/info')
    expect(arg.data).toContain('token=tok123')
    expect(arg.header.Authorization).toBe('tok123')
  })

  it('空 token 直接报错', async () => {
    await expect(loginQiekjByToken('   ')).rejects.toThrow('请粘贴胖乖生活 Token')
    expect(requestMock).not.toHaveBeenCalled()
  })

  it('token 失效（code=2）时抛出错误并清空客户端 token', async () => {
    requestMock.mockResolvedValue(httpOk({ code: 2, msg: '未登录' }))
    await expect(loginQiekjByToken('bad-token')).rejects.toThrow('Token 无效或已过期，请重新获取')
    expect(getQiekjClientToken()).toBe('')
  })

  it('其他业务错误原样提示', async () => {
    requestMock.mockResolvedValue(httpOk({ code: 500, msg: '系统繁忙' }))
    await expect(loginQiekjByToken('tok123')).rejects.toThrow('系统繁忙')
    expect(getQiekjClientToken()).toBe('')
  })

  it('网络异常时清空客户端 token', async () => {
    requestMock.mockRejectedValue(new Error('offline'))
    await expect(loginQiekjByToken('tok123')).rejects.toThrow('网络异常，请检查网络后重试')
    expect(getQiekjClientToken()).toBe('')
  })
})