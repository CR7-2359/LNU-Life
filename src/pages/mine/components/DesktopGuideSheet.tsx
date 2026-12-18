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
  onClose: () => void
  onCopyLink: () => void
}

export function DesktopGuideSheet({
  open,
  platform,
  inAppBrowser,
  onClose,
  onCopyLink
}: DesktopGuideSheetProps) {
  const sections = platform === 'ios'
    ? [{ title: 'iPhone / iPad', steps: IOS_STEPS }]
    : platform === 'android'
      ? [{ title: 'Android 手机', steps: ANDROID_STEPS }]
      : [
          { title: 'iPhone / iPad', steps: IOS_STEPS },
          { title: 'Android 手机', steps: ANDROID_STEPS }
        ]

  const subtitle = inAppBrowser
    ? `当前在${inAppBrowser}内打开，无法直接添加到手机桌面。请点击右上角菜单，选择“在浏览器打开”，再按下面的步骤添加。`
    : '添加后可以像 App 一样从桌面直接打开 LNU Life。'

  return (
    <AppSheet
      open={open}
      title="添加到手机桌面"
      subtitle={subtitle}
      onClose={onClose}
      footer={(
        <>
          <Button block color="primary" onClick={onCopyLink}>复制页面链接</Button>
          <Button block variant="outlined" onClick={onClose}>关闭</Button>
        </>
      )}
    >
      <View className="pwa-guide">
        {sections.map(section => (
          <View className="pwa-guide__section" key={section.title}>
            {sections.length > 1 ? <Text className="pwa-guide__title">{section.title}</Text> : null}
            {section.steps.map((step, index) => (
              <View className="pwa-guide__step" key={step}>
                <View className="pwa-guide__index"><Text>{index + 1}</Text></View>
                <Text className="pwa-guide__text">{step}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
      {platform !== 'ios' ? (
        <View className="pwa-guide__tip">
          <Text className="pwa-guide__tip-title">Edge 提示</Text>
          <Text className="pwa-guide__tip-text">如果点击后跳转到系统设置，请允许 Edge 创建桌面快捷方式或安装未知应用，然后返回本页重试。</Text>
        </View>
      ) : null}
    </AppSheet>
  )
}