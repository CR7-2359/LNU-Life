import { beforeEach, describe, expect, it, vi } from 'vitest'

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }))
vi.mock('@tarojs/taro', () => ({
  default: {
    request: requestMock
  }
}))

import { ApiError, requestJson } from '../src/services/shared/request'

beforeEach(() => {
  requestMock.mockReset()
})

describe('requestJson（H5 / 小程序共用）', () => {
  it("使用 dataType='text' 取原始文本并解析 JSON（H5 端 'other' 会得到 null）", async () => {
    requestMock.mockResolvedValue({ statusCode: 200, data: '{"success":true,"data":{"x":1}}' })
    const res = await requestJson<{ success: boolean; data: { x: number } }>('https://example.test/api', {
      method: 'GET',
      query: { a: 1, b: 'x y' }
    })
    expect(res).toEqual({ success: true, data: { x: 1 } })
    const arg = requestMock.mock.calls[0][0]
    expect(arg.dataType).toBe('text')
    expect(arg.method).toBe('GET')
    expect(arg.url).toBe('https://example.test/api?a=1&b=x%20y')
  })

  it('POST 表单编码到 data 并保留自定义头', async () => {
    requestMock.mockResolvedValue({ statusCode: 200, data: '{"code":200}' })
    await requestJson('https://example.test/api', { method: 'POST', form: { token: 't1', n: 2 }, headers: { Authorization: 't1' } })
    const arg = requestMock.mock.calls[0][0]
    expect(arg.data).toBe('token=t1&n=2')
    expect(arg.header.Authorization).toBe('t1')
    expect(arg.header['content-type']).toContain('application/x-www-form-urlencoded')
  })

  it('非 2xx 抛出带状态码的 ApiError，并优先取响应体里的错误文案', async () => {
    requestMock.mockResolvedValue({ statusCode: 500, data: '{"msg":"系统繁忙"}' })
    const err = await requestJson('https://example.test/api', { method: 'POST' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(500)
    expect((err as ApiError).message).toBe('系统繁忙')
  })

  it('网络异常统一转换为 NETWORK ApiError', async () => {
    requestMock.mockRejectedValue(new Error('offline'))
    const err = await requestJson('https://example.test/api', { method: 'GET' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).code).toBe('NETWORK')
  })
})