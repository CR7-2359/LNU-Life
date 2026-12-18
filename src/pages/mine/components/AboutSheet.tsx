import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import Button from '@taroify/core/button'
import { ArrowRight, DescriptionOutlined, LinkOutlined } from '@taroify/icons'
import {
  APP_NAME,
  GITHUB_REPO_URL,
  SITE_URL
} from '../../../constants/appInfo'
import { AppSheet } from '../../../components/AppSheet'

interface AboutSheetProps {
  open: boolean
  androidVersion?: string
  onClose: () => void
}

async function copyText(text: string, successTitle: string) {
  try {
    await Taro.setClipboardData({ data: text })
    void Taro.showToast({ title: successTitle, icon: 'none' })
  } catch {
    void Taro.showToast({ title: '复制失败，请手动复制', icon: 'none' })
  }
}

export function AboutSheet({ open, androidVersion, onClose }: AboutSheetProps) {
  function onOpenGithub() {
    if (process.env.TARO_ENV === 'h5' && typeof window !== 'undefined') {
      const opened = window.open(GITHUB_REPO_URL, '_blank')
      if (opened) {
        try { opened.opener = null } catch {}
        return
      }
    }
    void copyText(GITHUB_REPO_URL, 'GitHub 链接已复制')
  }

  return (
    <AppSheet
      open={open}
      title="关于 LNU Life"
      onClose={onClose}
      footer={<Button block color="primary" onClick={onClose}>关闭</Button>}
    >
      <View className="about-hero">
        <View className="about-hero__mark"><Text className="about-hero__glyph">水</Text></View>
        <View className="about-hero__main">
          <Text className="about-hero__name">{APP_NAME}</Text>
          <Text className="about-hero__meta">
            {androidVersion ? `版本 v${androidVersion} · 非官方客户端` : '非官方校园客户端'}
          </Text>
        </View>
      </View>

      <Text className="about-lead">
        面向岭南师范学院校园洗澡与洗衣场景的一体化客户端。设备控制、计费与支付由趣智校园和胖乖生活平台完成。
      </Text>

      <View className="about-tags">
        <Text className="about-tag">趣智校园 · 洗澡</Text>
        <Text className="about-tag">胖乖生活 · 洗衣</Text>
        <Text className="about-tag">PWA · 桌面安装</Text>
      </View>

      <View className="about-links">
        <View className="about-link" aria-label="打开 GitHub 仓库" aria-role="button" onClick={onOpenGithub}>
          <View className="about-link__icon"><DescriptionOutlined size={20} /></View>
          <View className="about-link__main">
            <Text className="about-link__title">GitHub 仓库</Text>
            <Text className="about-link__meta">github.com/CR7-2359/LNU-Life</Text>
          </View>
          <ArrowRight size={18} className="about-link__arrow" />
        </View>
        <View
          className="about-link"
          aria-label="复制线上地址"
          aria-role="button"
          onClick={() => { void copyText(SITE_URL, '线上地址已复制') }}
        >
          <View className="about-link__icon"><LinkOutlined size={20} /></View>
          <View className="about-link__main">
            <Text className="about-link__title">线上地址</Text>
            <Text className="about-link__meta">{SITE_URL.replace(/^https?:\/\/|\/$/g, '')}</Text>
          </View>
          <Text className="about-link__action">复制</Text>
        </View>
      </View>

      <View className="about-notice">
        <Text className="about-notice__title">非官方说明</Text>
        <Text className="about-notice__text">
          本项目与趣智校园、胖乖生活及岭南师范学院无任何关联。接口来自公开实现，可能随时变化，使用产生的账号与费用风险请自行评估。
        </Text>
      </View>
    </AppSheet>
  )
}