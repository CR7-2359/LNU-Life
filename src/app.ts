import { createElement, PropsWithChildren, useEffect } from 'react'
import ConfigProvider from '@taroify/core/config-provider'
import { initPwaInstall } from './services/h5/pwa'
import '@taroify/icons/index.css'
import '@taroify/core/styles/index.css'
import '@taroify/core/button-base/index.css'
import '@taroify/core/button/index.css'
import '@taroify/core/loading/index.css'
import '@taroify/core/popup/index.css'
import '@taroify/core/backdrop/index.css'
import '@taroify/core/safe-area/index.css'
import '@taroify/core/transition/index.css'
import '@taroify/core/cell/index.css'
import '@taroify/core/form/index.css'
import '@taroify/core/input/index.css'
import '@taroify/core/textarea/index.css'
import '@taroify/core/radio/index.css'
import '@taroify/core/sheet/index.css'
import '@taroify/core/action-sheet/index.css'
import '@taroify/core/empty/index.css'
import '@taroify/core/tag/index.css'
import '@taroify/core/progress/index.css'
import '@taroify/core/collapse/index.css'
import '@taroify/core/tabs/index.css'
import '@taroify/core/pull-refresh/index.css'
import '@taroify/core/dialog/index.css'
import '@taroify/core/skeleton/index.css'
import { FeedbackProvider } from './components/ui'
import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/pages.css'

initPwaInstall()

// Taroify theme variables are injected as CSS custom properties, so they use real CSS pixels.
const theme = {
  primaryColor: '#111111',
  infoColor: '#4A4A4F',
  successColor: '#1B743B',
  warningColor: '#925600',
  dangerColor: '#B42318',
  textColor: '#1D1D1F',
  textColor2: '#6E6E73',
  textColor3: '#8E8E93',
  activeColor: '#F2F2F4',
  activeOpacity: 0.68,
  disabledOpacity: 0.36,
  backgroundColor: '#F5F5F7',
  backgroundColor2: '#FFFFFF',
  backgroundColorLight: '#F2F2F4',
  borderColor: 'rgba(60,60,67,0.12)',
  borderRadiusMd: '14px',
  borderRadiusLg: '16px',
  borderRadiusMax: '999px',
  paddingBase: '16px',
  paddingSm: '12px',
  paddingMd: '16px',
  paddingLg: '20px',
  fontSizeSm: '13px',
  fontSizeMd: '15px',
  fontSizeLg: '17px',
  animationDurationBase: '220ms',
  animationDurationFast: '160ms',
  buttonBorderRadius: '14px',
  buttonHeightSmall: '40px',
  buttonHeightMedium: '44px',
  buttonHeightLarge: '50px',
  buttonFontSizeSmall: '13px',
  buttonFontSizeMedium: '15px',
  buttonFontSizeLarge: '16px',
  buttonPrimaryColor: '#FFFFFF',
  buttonPrimaryBackgroundColor: '#111111',
  buttonPrimaryBorderColor: '#111111',
  buttonDefaultColor: '#1D1D1F',
  buttonDefaultBackgroundColor: '#F2F2F4',
  buttonDefaultBorderColor: '#F2F2F4',
  cellBackgroundColor: '#FFFFFF',
  cellBorderColor: 'rgba(60,60,67,0.12)',
  cellFontSize: '15px',
  cellBriefFontSize: '12px',
  cellBriefColor: '#6E6E73',
  cellBriefLineHeight: '17px',
  cellValueColor: '#1D1D1F',
  cellLineHeight: '20px',
  cellVerticalPadding: '12px',
  cellHorizontalPadding: '16px',
  cellGroupTitleColor: '#6E6E73',
  cellGroupTitlePadding: '16px 4px 6px',
  cellGroupTitleFontSize: '12px',
  cellGroupTitleLineHeight: '17px',
  dialogBackgroundColor: '#FFFFFF',
  dialogBorderRadius: '20px',
  dialogHasTitleMessageColor: '#6E6E73',
  dialogConfirmButtonColor: '#111111',
  popupBorderRadius: '22px',
  tabsActiveColor: '#1D1D1F',
  tabsInactiveColor: '#8E8E93',
  tagPrimaryColor: '#1D1D1F',
  tagPrimaryBackgroundColor: '#F2F2F4',
  radioSize: '22px',
  radioIconFontSize: '22px',
  radioGap: '8px',
  radioFontSize: '15px',
  progressColor: '#1D1D1F',
  progressBackground: '#E8E8EC',
  navbarBackgroundColor: '#F5F5F7',
  navbarColor: '#1D1D1F',
  toastBackgroundColor: 'rgba(29,29,31,0.92)',
  toastColor: '#FFFFFF',
  emptyDescriptionColor: '#6E6E73',
  fieldPlaceholderColor: '#8E8E93'
}

function App({ children }: PropsWithChildren<any>) {
  useEffect(() => {
    if (process.env.TARO_ENV !== 'h5' || typeof document === 'undefined') return
    const win = window as unknown as { __lnuBootTimer?: number }
    if (win.__lnuBootTimer) {
      clearTimeout(win.__lnuBootTimer)
      win.__lnuBootTimer = undefined
    }
    const splash = document.getElementById('app-boot-splash')
    if (!splash) return
    splash.classList.add('is-leaving')
    const removeTimer = window.setTimeout(() => {
      splash.remove()
    }, 220)
    return () => {
      window.clearTimeout(removeTimer)
    }
  }, [])

  return createElement(
    ConfigProvider,
    { theme },
    createElement(FeedbackProvider, null, children)
  )
}

export default App
