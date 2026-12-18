import { createStore, type Store } from '../../store/createStore'

export type PwaPlatform = 'ios' | 'android' | 'other'
export type PwaInstallMode = 'installed' | 'prompt' | 'manual'
export type PwaInAppBrowser = '' | '微信' | 'QQ' | '支付宝' | '微博' | '钉钉'
export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable'

export interface PwaInstallState {
  /** 是否为手机/平板浏览器环境；桌面浏览器不展示手机安装引导 */
  mobile: boolean
  platform: PwaPlatform
  mode: PwaInstallMode
  inAppBrowser: PwaInAppBrowser
}

export interface PwaEnvironmentInput {
  userAgent: string
  maxTouchPoints?: number
  standalone: boolean
  canPrompt: boolean
}

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export interface InstallPromptLike {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export interface PwaInstallFlow {
  store: Store<PwaInstallState>
  capturePrompt: (event: InstallPromptLike) => void
  markInstalled: () => void
  promptInstall: () => Promise<PwaInstallOutcome>
}

const IN_APP_PATTERNS: Array<{ name: Exclude<PwaInAppBrowser, ''>; test: (ua: string) => boolean }> = [
  { name: '微信', test: ua => /MicroMessenger/i.test(ua) },
  { name: '支付宝', test: ua => /AlipayClient/i.test(ua) },
  { name: '钉钉', test: ua => /DingTalk/i.test(ua) },
  { name: '微博', test: ua => /Weibo/i.test(ua) },
  // QQ 内置浏览器带有 " QQ/xx" 标识；QQ 浏览器本身使用 MQQBrowser，不应被当作内置浏览器
  { name: 'QQ', test: ua => !/MQQBrowser/i.test(ua) && /\sQQ\//i.test(ua) }
]

export function detectPwaPlatform(userAgent: string, maxTouchPoints = 0): PwaPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios'
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'other'
}

export function detectInAppBrowser(userAgent: string): PwaInAppBrowser {
  const matched = IN_APP_PATTERNS.find(item => item.test(userAgent))
  return matched ? matched.name : ''
}

export function isAndroidWebViewShell(userAgent: string): boolean {
  return /LnuLifeAndroid\//i.test(userAgent)
}

export function isStandaloneState(input: { displayModeStandalone?: boolean; navigatorStandalone?: boolean }): boolean {
  return !!(input.displayModeStandalone || input.navigatorStandalone)
}

export function detectPwaEnvironment(input: PwaEnvironmentInput): PwaInstallState {
  const platform = detectPwaPlatform(input.userAgent, input.maxTouchPoints ?? 0)
  const inAppBrowser = detectInAppBrowser(input.userAgent)
  const mobile = platform !== 'other' || /Mobi/i.test(input.userAgent)
  const inShell = isAndroidWebViewShell(input.userAgent)
  const mode: PwaInstallMode = (input.standalone || inShell)
    ? 'installed'
    : (input.canPrompt && !inAppBrowser ? 'prompt' : 'manual')
  return { mobile, platform, mode, inAppBrowser }
}

export function createPwaInstallFlow(initial: PwaInstallState): PwaInstallFlow {
  const store = createStore<PwaInstallState>({ ...initial })
  let deferredPrompt: InstallPromptLike | null = null

  function capturePrompt(event: InstallPromptLike) {
    const current = store.getState()
    if (current.mode === 'installed' || current.inAppBrowser) return
    deferredPrompt = event
    store.setState({ mode: 'prompt' })
  }

  function markInstalled() {
    deferredPrompt = null
    store.setState({ mode: 'installed' })
  }

  async function promptInstall(): Promise<PwaInstallOutcome> {
    const promptEvent = deferredPrompt
    if (!promptEvent || store.getState().mode === 'installed') return 'unavailable'

    // beforeinstallprompt 提供的对象只能消费一次，先清空避免重复触发
    deferredPrompt = null
    let outcome: PwaInstallOutcome
    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      outcome = choice.outcome === 'accepted' ? 'accepted' : 'dismissed'
    } catch {
      outcome = 'unavailable'
    }

    if (outcome === 'accepted') {
      markInstalled()
    } else {
      store.setState({ mode: 'manual' })
    }
    return outcome
  }

  return { store, capturePrompt, markInstalled, promptInstall }
}

const DEFAULT_PWA_STATE: PwaInstallState = {
  mobile: false,
  platform: 'other',
  mode: 'manual',
  inAppBrowser: ''
}

const isH5Runtime = process.env.TARO_ENV === 'h5'
const hasDom = typeof window !== 'undefined' && typeof navigator !== 'undefined'

function readRuntimeState(): PwaInstallState {
  if (!isH5Runtime || !hasDom) return { ...DEFAULT_PWA_STATE }

  const displayModeStandalone = typeof window.matchMedia === 'function'
    ? window.matchMedia('(display-mode: standalone)').matches
    : false
  const navigatorStandalone = !!(window.navigator as Navigator & { standalone?: boolean }).standalone

  return detectPwaEnvironment({
    userAgent: window.navigator.userAgent || '',
    maxTouchPoints: window.navigator.maxTouchPoints || 0,
    standalone: isStandaloneState({ displayModeStandalone, navigatorStandalone }),
    canPrompt: false
  })
}

export const pwaFlow = createPwaInstallFlow(readRuntimeState())
export const pwaStore = pwaFlow.store

let initialized = false

/** 仅生产 H5 注册 Service Worker；开发模式或注册失败都不影响页面使用。 */
export function registerPwaServiceWorker(): void {
  if (!isH5Runtime || process.env.NODE_ENV !== 'production') return
  if (!hasDom || typeof document === 'undefined' || !('serviceWorker' in window.navigator)) return

  const register = () => {
    window.navigator.serviceWorker.register('./sw.js').catch(error => {
      console.warn('[PWA] Service Worker 注册失败', error)
    })
  }

  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}

/** 在应用入口尽早调用，避免错过只触发一次的 beforeinstallprompt。 */
export function initPwaInstall(): void {
  if (!isH5Runtime || !hasDom || initialized) return
  initialized = true

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    pwaFlow.capturePrompt(event as unknown as BeforeInstallPromptEvent)
  })
  window.addEventListener('appinstalled', () => {
    pwaFlow.markInstalled()
  })

  registerPwaServiceWorker()
}