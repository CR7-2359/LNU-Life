import { useRef, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { ArrowRight } from '@taroify/icons'
import PullRefresh from '@taroify/core/pull-refresh'
import {
  qzxyStore,
  refreshQzxyAccount,
  qzxyLogout
} from '../../store/qzxyStore'
import {
  qiekjStore,
  refreshQiekjAll,
  qiekjLogout
} from '../../store/qiekjStore'
import {
  equStore,
  refreshEquAccount,
  equLogout
} from '../../store/equStore'
import { setShowerProvider, settingsStore } from '../../store/settingsStore'
import { encodeQzxyToken } from '../../services/qzxy/token'
import { isAndroidWebViewShell, pwaFlow, pwaStore } from '../../services/h5/pwa'
import {
  PageHeading,
  PageNav,
  PageShell,
  useFeedback
} from '../../components/ui'
import { AboutSheet } from './components/AboutSheet'
import { AccountSheet, type AccountPlatform } from './components/AccountSheet'
import { DesktopGuideSheet } from './components/DesktopGuideSheet'

export default function MinePage() {
  const qz = qzxyStore.useStore()
  const qk = qiekjStore.useStore()
  const eq = equStore.useStore()
  const settings = settingsStore.useStore()
  const pwa = pwaStore.useStore()
  const feedback = useFeedback()

  const [accountOpen, setAccountOpen] = useState(false)
  const [accountTokenPlatform, setAccountTokenPlatform] = useState<AccountPlatform | null>(null)
  const [pwaGuideOpen, setPwaGuideOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [pwaPrompting, setPwaPrompting] = useState(false)
  const pwaPromptingRef = useRef(false)

  useDidShow(() => {
    if (qzxyStore.getState().session) void refreshQzxyAccount()
    if (qiekjStore.getState().token) void refreshQiekjAll()
    if (equStore.getState().session) void refreshEquAccount()
  })

  async function onRefresh() {
    if (refreshing) return
    setRefreshing(true)
    try {
      const tasks: Promise<unknown>[] = []
      if (qzxyStore.getState().session) tasks.push(refreshQzxyAccount())
      if (qiekjStore.getState().token) tasks.push(refreshQiekjAll())
      if (equStore.getState().session) tasks.push(refreshEquAccount())
      await Promise.allSettled(tasks)
    } finally {
      setRefreshing(false)
    }
  }

  async function onQzxyLogout() {
    const confirmed = await feedback.confirm({
      title: '退出趣智校园',
      message: '将清除本机保存的常用设备、活跃订单和账单缓存。',
      confirmText: '退出',
      danger: true
    })
    if (confirmed) qzxyLogout()
  }

  async function onQiekjLogout() {
    const hasPending = !!qiekjStore.getState().pendingOrder
    const confirmed = await feedback.confirm({
      title: '退出胖乖生活',
      message: hasPending ? '当前有未支付订单，退出后本机记录会被清除。' : '将清除本机登录凭证与订单记录。',
      confirmText: '退出',
      danger: true
    })
    if (confirmed) qiekjLogout()
  }

  async function onEquLogout() {
    const confirmed = await feedback.confirm({
      title: '退出 e趣联',
      message: '将清除本机保存的 e趣联登录态、常用设备与订单记录。',
      confirmText: '退出',
      danger: true
    })
    if (confirmed) equLogout()
  }

  const qzxyTokenText = qz.session ? encodeQzxyToken(qz.session) : ''
  const qiekjTokenText = qk.token || ''
  const equTokenText = eq.session?.token || ''

  async function onCopyToken(text: string) {
    try {
      await Taro.setClipboardData({ data: text })
      void Taro.showToast({ title: '已复制', icon: 'none' })
    } catch {
      void Taro.showToast({ title: '复制失败，请长按选择', icon: 'none' })
    }
  }

  const isH5 = process.env.TARO_ENV === 'h5'
  const inAndroidShell = isH5 && typeof navigator !== 'undefined' && isAndroidWebViewShell(navigator.userAgent || '')
  const showPwaEntry = isH5 && pwa.mobile && pwa.mode !== 'installed'
  const androidBridge = inAndroidShell && typeof window !== 'undefined'
    ? (window as unknown as { LnuLifeAndroid?: { checkUpdate?: () => void; getVersionName?: () => string } }).LnuLifeAndroid
    : undefined
  const androidVersionName = androidBridge?.getVersionName?.() || ''
  const showerSession = settings.showerProvider === 'equ' ? eq.session : qz.session
  const loggedAccounts = (showerSession ? 1 : 0) + (qk.token ? 1 : 0)
  const accountSummary = loggedAccounts === 0 ? '未登录' : `${loggedAccounts}/2 已登录`

  function onOpenAccounts() {
    setAccountTokenPlatform(null)
    setAccountOpen(true)
  }

  function onCloseAccounts() {
    setAccountOpen(false)
    setAccountTokenPlatform(null)
  }

  function onGoLogin(platform: AccountPlatform) {
    onCloseAccounts()
    void Taro.navigateTo({ url: `/pages/login/index?platform=${platform}` })
  }

  function onAddToDesktop() {
    setPwaGuideOpen(true)
  }

  async function onInstallPwa() {
    if (pwaPromptingRef.current) return
    if (pwa.mode !== 'prompt') return
    pwaPromptingRef.current = true
    setPwaPrompting(true)
    try {
      const outcome = await pwaFlow.promptInstall()
      if (outcome === 'accepted') {
        setPwaGuideOpen(false)
        void Taro.showToast({ title: '已添加到手机桌面', icon: 'none' })
      } else if (outcome === 'unavailable') {
        void Taro.showToast({ title: '当前浏览器不支持一键安装，请按步骤手动添加', icon: 'none' })
      }
    } finally {
      pwaPromptingRef.current = false
      setPwaPrompting(false)
    }
  }

  function onDownloadApk() {
    if (pwa.inAppBrowser) {
      void Taro.showToast({ title: `请先在系统浏览器中打开后再下载`, icon: 'none' })
      return
    }
    if (typeof document === 'undefined') return
    const link = document.createElement('a')
    link.href = './downloads/lnu-life.apk'
    link.download = 'lnu-life.apk'
    document.body.appendChild(link)
    link.click()
    link.remove()
    void Taro.showToast({ title: '开始下载安卓安装包', icon: 'none' })
  }

  async function onCheckAndroidUpdate() {
    if (androidBridge?.checkUpdate) {
      androidBridge.checkUpdate()
      return
    }
    const copy = await feedback.confirm({
      title: '需要更新安装包',
      message: '当前安装包版本较旧，不支持应用内直接下载。请复制下载链接后，在手机系统浏览器中打开安装新版。',
      confirmText: '复制下载链接',
      cancelText: '关闭'
    })
    if (copy) {
      try {
        await Taro.setClipboardData({ data: 'https://lnu-life.ddll.online/downloads/lnu-life.apk' })
        void Taro.showToast({ title: '下载链接已复制', icon: 'none' })
      } catch {
        void Taro.showToast({ title: '复制失败，请用浏览器打开 lnu-life.ddll.online', icon: 'none' })
      }
    }
  }

  async function onCopyPageLink() {
    if (typeof window === 'undefined') return
    try {
      await Taro.setClipboardData({ data: window.location.href })
      void Taro.showToast({ title: '链接已复制', icon: 'none' })
    } catch {
      void Taro.showToast({ title: '复制失败，请长按地址栏复制', icon: 'none' })
    }
  }

  return (
    <PageShell>
      <PageNav />
      <PageHeading title="我的" />

      <PullRefresh loading={refreshing} onRefresh={() => { void onRefresh() }}>
        <View className="mine-list-card">
          <View
            className="mine-row"
            hoverClass="mine-row--active"
            aria-label="打开账号管理"
            aria-role="button"
            onClick={onOpenAccounts}
          >
            <Text className="mine-row__title">账号管理</Text>
            <View className="mine-row__side">
              <Text className={`mine-row__meta ${loggedAccounts > 0 ? 'mine-row__meta--active' : ''}`.trim()}>
                {accountSummary}
              </Text>
              <ArrowRight size={18} className="mine-row__arrow" />
            </View>
          </View>

          {showPwaEntry ? (
            <View
              className="mine-row"
              hoverClass="mine-row--active"
              aria-label="添加到手机桌面"
              aria-role="button"
              onClick={onAddToDesktop}
            >
              <Text className="mine-row__title">添加到手机桌面</Text>
              <View className="mine-row__side">
                <Text className="mine-row__meta">{pwa.platform === 'ios' ? 'PWA' : 'PWA / APK'}</Text>
                <ArrowRight size={18} className="mine-row__arrow" />
              </View>
            </View>
          ) : null}

          {inAndroidShell ? (
            <View
              className="mine-row"
              hoverClass="mine-row--active"
              aria-label="检查安卓端更新"
              aria-role="button"
              onClick={() => { void onCheckAndroidUpdate() }}
            >
              <Text className="mine-row__title">检查安卓端更新</Text>
              <View className="mine-row__side">
                {androidVersionName ? <Text className="mine-row__meta">v{androidVersionName}</Text> : null}
                <ArrowRight size={18} className="mine-row__arrow" />
              </View>
            </View>
          ) : null}

          <View
            className="mine-row"
            hoverClass="mine-row--active"
            aria-label="关于 LNU Life"
            aria-role="button"
            onClick={() => setAboutOpen(true)}
          >
            <Text className="mine-row__title">关于 LNU Life</Text>
            <View className="mine-row__side">
              <ArrowRight size={18} className="mine-row__arrow" />
            </View>
          </View>
        </View>

        <Text className="mine-footnote">LNU Life · 非官方校园客户端</Text>
      </PullRefresh>

      <AccountSheet
        open={accountOpen}
        tokenPlatform={accountTokenPlatform}
        showerProvider={settings.showerProvider}
        qz={qz}
        qk={qk}
        eq={eq}
        qzxyToken={qzxyTokenText}
        qiekjToken={qiekjTokenText}
        equToken={equTokenText}
        onClose={onCloseAccounts}
        onBack={() => setAccountTokenPlatform(null)}
        onChangeShowerProvider={provider => {
          setShowerProvider(provider)
          void Taro.showToast({
            title: `已切换为${provider === 'equ' ? 'e趣联' : '趣智校园'}`,
            icon: 'none'
          })
        }}
        onLogin={onGoLogin}
        onShowToken={platform => setAccountTokenPlatform(platform)}
        onLogout={platform => {
          if (platform === 'qzxy') void onQzxyLogout()
          else if (platform === 'equ') void onEquLogout()
          else void onQiekjLogout()
        }}
        onCopyToken={text => { void onCopyToken(text) }}
      />

      <DesktopGuideSheet
        open={pwaGuideOpen}
        platform={pwa.platform}
        inAppBrowser={pwa.inAppBrowser}
        canPromptPwa={pwa.mode === 'prompt'}
        pwaPrompting={pwaPrompting}
        onInstallPwa={() => { void onInstallPwa() }}
        onDownloadApk={onDownloadApk}
        onClose={() => setPwaGuideOpen(false)}
        onCopyLink={() => { void onCopyPageLink() }}
      />

      <AboutSheet open={aboutOpen} androidVersion={androidVersionName} onClose={() => setAboutOpen(false)} />
    </PageShell>
  )
}
