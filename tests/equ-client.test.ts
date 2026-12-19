import { beforeEach, describe, expect, it, vi } from 'vitest'

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }))
vi.mock('@tarojs/taro', () => ({
  default: {
    request: requestMock
  }
}))

import { md5 } from '../src/services/shared/crypto'
import {
  buildEquSignedPayload,
  equApi,
  EquAuthError,
  setEquClientSession
} from '../src/services/equ/client'

beforeEach(() => {
  requestMock.mockReset()
  setEquClientSession(null)
})

describe('e趣联 MD5 签名与网关客户端', () => {
  it('buildEquSignedPayload 过滤空值、保留 0、按字典序排序并分离 header 鉴权字段', () => {
    const { payload, sign, authHeader } = buildEquSignedPayload(
      {
        b: 0,
        a: 'hello',
        empty: '',
        nil: null,
        undef: undefined,
        obj: { k: 1 }
      },
      { token: 'tok123', timestamp: 1700000000, salt: 'SALT' }
    )

    // timestamp / token 只放请求头，不进入 body/query；对象值按小程序 p() 规则先 JSON.stringify
    expect(payload).toEqual({
      a: 'hello',
      b: 0,
      obj: '{"k":1}'
    })
    expect(authHeader).toEqual({
      timestamp: '1700000000',
      token: 'tok123'
    })
    const expectedRaw = 'a=hello&b=0&obj={"k":1}&timestamp=1700000000&token=tok123&SALT'
    expect(sign).toBe(md5(expectedRaw).toUpperCase())
  })

  it('真实抓包样本：notoken 签名与线上 GetProjectInfo 请求一致', () => {
    // 2026-12-19 线上 POST /App/User/GetProjectInfo/notoken（code === 200）的请求签名样本
    const timestamp = 1797660271
    const { payload, sign, authHeader } = buildEquSignedPayload({}, { noToken: true, timestamp })

    expect(payload).toEqual({})
    expect(authHeader).toEqual({ timestamp: String(timestamp) })
    expect(sign).toBe('4B1C4E04B51C48CECE3E3D27F88C3BB8')
  })

  it('/notoken 接口自动裁剪后缀、不注入 token，timestamp 只放请求头并通过 JSON 发送参数', async () => {
    requestMock.mockResolvedValue({
      statusCode: 200,
      data: JSON.stringify({ code: 200, token: 't-new', data: { id: 1 } })
    })

    const res = await equApi.loginMobile('13800138000', 'secret')
    expect(res.code).toBe(200)
    expect(requestMock).toHaveBeenCalledTimes(1)

    const req = requestMock.mock.calls[0][0]
    expect(req.url).toBe('https://gateway.lwtec.net/App/User/LoginMobile')
    expect(req.method).toBe('POST')
    expect(req.header['content-type']).toContain('application/json')
    expect(req.header.sign).toMatch(/^[0-9A-F]{32}$/)
    expect(req.header.timestamp).toMatch(/^\d+$/)
    expect(req.header.token).toBeUndefined()

    const sent = JSON.parse(req.data)
    expect(sent).toEqual({ telephone: '13800138000', password: 'secret' })
    const expected = buildEquSignedPayload(
      { telephone: '13800138000', password: 'secret' },
      { noToken: true, timestamp: Number(req.header.timestamp) }
    ).sign
    expect(req.header.sign).toBe(expected)
  })

  it('鉴权接口把 token 放请求头并参与签名，且 code === 1 抛出 EquAuthError', async () => {
    setEquClientSession({ token: 'tok-expired' })
    requestMock.mockResolvedValue({
      statusCode: 200,
      data: JSON.stringify({ code: 1, msg: 'token已过期' })
    })

    await expect(equApi.getUserDetailInfo()).rejects.toBeInstanceOf(EquAuthError)
    const req = requestMock.mock.calls[0][0]
    const sent = JSON.parse(req.data)
    expect(req.header.token).toBe('tok-expired')
    expect(req.header.timestamp).toMatch(/^\d+$/)
    expect(sent.token).toBeUndefined()
    expect(sent.timestamp).toBeUndefined()
    const expected = buildEquSignedPayload(
      {},
      { token: 'tok-expired', timestamp: Number(req.header.timestamp) }
    ).sign
    expect(req.header.sign).toBe(expected)
  })
})
