import { describe, expect, it, vi } from 'vitest'
import {
  createPwaInstallFlow,
  detectInAppBrowser,
  detectPwaEnvironment,
  detectPwaPlatform,
  isAndroidWebViewShell,
  isStandaloneState,
  type InstallPromptLike,
  type PwaInstallState
} from '../src/services/h5/pwa'

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const IPADOS_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const WECHAT_ANDROID = `${ANDROID_CHROME} MicroMessenger/8.0.50.2701 NetType/WIFI Language/zh_CN`
const QQ_IN_APP = `${ANDROID_CHROME} V1_AND_SQ_9.0.0 QQ/9.0.0.1234`
const QQ_BROWSER = 'Mozilla/5.0 (Linux; Android 13; 22081212C) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/109.0.5414.86 MQQBrowser/14.3 Mobile Safari/537.36'
const ALIPAY = `${ANDROID_CHROME} AlipayClient/10.5.80`

const ANDROID_INITIAL: PwaInstallState = {
  mobile: true,
  platform: 'android',
  mode: 'manual',
  inAppBrowser: ''
}

function makePromptEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const prompt = vi.fn(() => Promise.resolve())
  const event: InstallPromptLike = {
    prompt,
    userChoice: Promise.resolve({ outcome })
  }
  return { event, prompt }
}

function makePendingPromptEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const prompt = vi.fn(() => pending)
  const event: InstallPromptLike = {
    prompt,
    userChoice: Promise.resolve({ outcome })
  }
  return { event, prompt, release }
}

describe('PWA 环境识别', () => {
  it('识别 iPhone、iPadOS 桌面模式、Android 与桌面浏览器', () => {
    expect(detectPwaPlatform(IPHONE_SAFARI)).toBe('ios')
    expect(detectPwaPlatform(IPADOS_DESKTOP, 5)).toBe('ios')
    expect(detectPwaPlatform(IPADOS_DESKTOP, 0)).toBe('other')
    expect(detectPwaPlatform(ANDROID_CHROME)).toBe('android')
    expect(detectPwaPlatform(WINDOWS_CHROME)).toBe('other')
  })

  it('只把手机/平板标记为 mobile，桌面浏览器不显示手机安装入口', () => {
    expect(detectPwaEnvironment({ userAgent: IPHONE_SAFARI, standalone: false, canPrompt: false }).mobile).toBe(true)
    expect(detectPwaEnvironment({ userAgent: IPADOS_DESKTOP, maxTouchPoints: 5, standalone: false, canPrompt: false }).mobile).toBe(true)
    expect(detectPwaEnvironment({ userAgent: ANDROID_CHROME, standalone: false, canPrompt: false }).mobile).toBe(true)
    expect(detectPwaEnvironment({ userAgent: WINDOWS_CHROME, standalone: false, canPrompt: false }).mobile).toBe(false)
  })

  it('识别常见内置浏览器，且不会把 QQ 浏览器当成 QQ 内置浏览器', () => {
    expect(detectInAppBrowser(WECHAT_ANDROID)).toBe('微信')
    expect(detectInAppBrowser(QQ_IN_APP)).toBe('QQ')
    expect(detectInAppBrowser(QQ_BROWSER)).toBe('')
    expect(detectInAppBrowser(ALIPAY)).toBe('支付宝')
    expect(detectInAppBrowser(ANDROID_CHROME)).toBe('')
  })

  it('standalone 状态、原生提示能力与内置浏览器共同决定模式', () => {
    expect(isStandaloneState({ displayModeStandalone: true })).toBe(true)
    expect(isStandaloneState({ navigatorStandalone: true })).toBe(true)
    expect(isStandaloneState({})).toBe(false)

    expect(detectPwaEnvironment({ userAgent: ANDROID_CHROME, standalone: true, canPrompt: true }).mode).toBe('installed')
    expect(detectPwaEnvironment({ userAgent: ANDROID_CHROME, standalone: false, canPrompt: true }).mode).toBe('prompt')
    expect(detectPwaEnvironment({ userAgent: ANDROID_CHROME, standalone: false, canPrompt: false }).mode).toBe('manual')

    const inWeChat = detectPwaEnvironment({ userAgent: WECHAT_ANDROID, standalone: false, canPrompt: true })
    expect(inWeChat.mode).toBe('manual')
    expect(inWeChat.inAppBrowser).toBe('微信')

    const inAndroidShell = detectPwaEnvironment({
      userAgent: `${ANDROID_CHROME} LnuLifeAndroid/0.1.0`,
      standalone: false,
      canPrompt: true
    })
    expect(isAndroidWebViewShell(`${ANDROID_CHROME} LnuLifeAndroid/0.1.0`)).toBe(true)
    expect(inAndroidShell.mode).toBe('installed')
  })
})

describe('PWA 安装流程', () => {
  it('捕获安装事件后变为 prompt；接受后进入 installed 且事件只消费一次', async () => {
    const flow = createPwaInstallFlow(ANDROID_INITIAL)
    const { event, prompt } = makePromptEvent('accepted')

    flow.capturePrompt(event)
    expect(flow.store.getState().mode).toBe('prompt')

    await expect(flow.promptInstall()).resolves.toBe('accepted')
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(flow.store.getState().mode).toBe('installed')

    await expect(flow.promptInstall()).resolves.toBe('unavailable')
    expect(prompt).toHaveBeenCalledTimes(1)
  })

  it('取消安装回到 manual，且可以接收浏览器之后再次触发的新事件', async () => {
    const flow = createPwaInstallFlow(ANDROID_INITIAL)
    const first = makePromptEvent('dismissed')
    flow.capturePrompt(first.event)
    await expect(flow.promptInstall()).resolves.toBe('dismissed')
    expect(flow.store.getState().mode).toBe('manual')

    const second = makePromptEvent('accepted')
    flow.capturePrompt(second.event)
    expect(flow.store.getState().mode).toBe('prompt')
    await expect(flow.promptInstall()).resolves.toBe('accepted')
    expect(flow.store.getState().mode).toBe('installed')
  })

  it('并发点击时只调用一次原生 prompt', async () => {
    const flow = createPwaInstallFlow(ANDROID_INITIAL)
    const { event, prompt, release } = makePendingPromptEvent('accepted')
    flow.capturePrompt(event)

    const first = flow.promptInstall()
    await expect(flow.promptInstall()).resolves.toBe('unavailable')
    expect(prompt).toHaveBeenCalledTimes(1)

    release()
    await expect(first).resolves.toBe('accepted')
  })

  it('prompt 抛错时返回 unavailable 并回退 manual', async () => {
    const flow = createPwaInstallFlow(ANDROID_INITIAL)
    const event: InstallPromptLike = {
      prompt: vi.fn().mockRejectedValue(new Error('not allowed')),
      userChoice: Promise.resolve({ outcome: 'accepted' })
    }
    flow.capturePrompt(event)
    await expect(flow.promptInstall()).resolves.toBe('unavailable')
    expect(flow.store.getState().mode).toBe('manual')
  })

  it('已安装或内置浏览器中忽略新的安装事件', async () => {
    const installedFlow = createPwaInstallFlow(ANDROID_INITIAL)
    const event = makePromptEvent('accepted').event
    installedFlow.markInstalled()
    installedFlow.capturePrompt(event)
    expect(installedFlow.store.getState().mode).toBe('installed')
    await expect(installedFlow.promptInstall()).resolves.toBe('unavailable')

    const inAppFlow = createPwaInstallFlow({ ...ANDROID_INITIAL, inAppBrowser: '微信' })
    inAppFlow.capturePrompt(event)
    expect(inAppFlow.store.getState().mode).toBe('manual')
    await expect(inAppFlow.promptInstall()).resolves.toBe('unavailable')
  })
})