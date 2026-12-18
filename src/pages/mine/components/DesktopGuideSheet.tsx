import { View, Text } from '@tarojs/components'
import Button from '@taroify/core/button'
import type { PwaInAppBrowser, PwaPlatform } from '../../../services/h5/pwa'
import { AppSheet } from '../../../components/AppSheet'

const IOS_STEPS = [
  '用 Safari 打开本页（已用 Safari 可跳过）',
  '点击底部「共享」按钮',
  '选择「添加到主屏幕」，再点击右上角「添加」'
]

const ANDROID_STEPS = [
  '点击浏览器右上角菜单',
  '选择「安装应用」或「添加到主屏幕」',
  '在弹出的确认框中点击「安装」或「添加」'
]

interface DesktopGuideSheetProps {
  open: boolean
  platform: PwaPlatform
  inAppBrowser: PwaInAppBrowser
  canPromptPwa: boolean
  pwaPrompting: boolean
  onInstallPwa: () => void
  onDownloadApk: () => void
  onClose: () => void
  onCopyLink: () => void
}

export function DesktopGuideSheet({
  open,
  platform,
  inAppBrowser,
  canPromptPwa,
  pwaPrompting,
  onInstallPwa,
  onDownloadApk,
  onClose,
  onCopyLink
}: DesktopGuideSheetProps) {
  const showAndroidOptions = platform !== 'ios'
  const sections = platform === 'ios'
    ? [{ title: 'iPhone / iPad', steps: IOS_STEPS }]
    : platform === 'android'
      ? [{ title: '方式二：PWA 添加到桌面', steps: ANDROID_STEPS }]
      : [
          { title: '方式二：PWA 添加到桌面（Android）', steps: ANDROID_STEPS },
          { title: 'iPhone / iPad', steps: IOS_STEPS }
        ]

  const subtitle = inAppBrowser
    ? `当前在${inAppBrowser}内打开，无法直接下载安装包或添加 PWA。请点击右上角菜单，选择“在浏览器打开”，再按下面的方式安装。`
    : showAndroidOptions
      ? '可选择下载安卓安装包，或通过浏览器将 PWA 添加到手机桌面。'
      : '添加后可以像 App 一样从桌面直接打开 LNU Life。'

  return (
    <AppSheet
      open={open}
      title="添加到手机桌面"
      subtitle={subtitle}
      onClose={onClose}
      footer={(
        <>
          <Button block color="primary" variant={showAndroidOptions ? 'outlined' : 'contained'} onClick={onCopyLink}>
            复制页面链接
          </Button>
          <Button block variant="outlined" onClick={onClose}>关闭</Button>
        </>
      )}
    >
      <View className="pwa-guide">
        {showAndroidOptions ? (
          <View className="pwa-guide__section">
            <Text className="pwa-guide__title">方式一：安卓安装包（APK）</Text>
            <Text className="pwa-guide__desc">
              下载原生 WebView 外壳安装包，支持桌面图标启动、相机扫码与拉起支付宝，后续网页更新无需重装。
            </Text>
            <View className="pwa-guide__action">
              <Button block color="primary" onClick={onDownloadApk}>
                下载安卓安装包（APK）
              </Button>
            </View>
          </View>
        ) : null}

        {sections.map(section => (
          <View className="pwa-guide__section" key={section.title}>
            {sections.length > 1 || showAndroidOptions ? (
              <Text className="pwa-guide__title">{section.title}</Text>
            ) : null}
            {showAndroidOptions && section.title.includes('PWA') && canPromptPwa ? (
              <>
                <Text className="pwa-guide__desc">
                  无需下载安装包，由当前浏览器直接添加快捷方式到手机桌面。
                </Text>
                <View className="pwa-guide__action">
                  <Button
                    block
                    color="primary"
                    variant="outlined"
                    loading={pwaPrompting}
                    onClick={onInstallPwa}
                  >
                    一键安装 PWA
                  </Button>
                </View>
              </>
            ) : (
              section.steps.map((step, index) => (
                <View className="pwa-guide__step" key={step}>
                  <View className="pwa-guide__index"><Text>{index + 1}</Text></View>
                  <Text className="pwa-guide__text">{step}</Text>
                </View>
              ))
            )}
          </View>
        ))}
      </View>
      {showAndroidOptions ? (
        <View className="pwa-guide__tip">
          <Text className="pwa-guide__tip-title">安装提示</Text>
          <Text className="pwa-guide__tip-text">
            首次安装 APK 时系统会提示“允许安装未知应用”，确认允许即可。使用 Edge 安装 PWA 若跳转到系统设置，请允许创建桌面快捷方式后返回重试。
          </Text>
        </View>
      ) : null}
    </AppSheet>
  )
}
