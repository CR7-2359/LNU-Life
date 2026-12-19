import type { PropsWithChildren, ReactNode } from 'react'
import { ScrollView, View, Text } from '@tarojs/components'
import { ArrowLeft, Cross } from '@taroify/icons'
import Popup from '@taroify/core/popup'

export interface AppSheetProps extends PropsWithChildren {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  onBack?: () => void
  footer?: ReactNode
  className?: string
}

/** 手机端统一底部抽屉：固定头部、内部滚动内容、可选底部操作区。 */
export function AppSheet({
  open,
  title,
  subtitle,
  onClose,
  onBack,
  footer,
  className = '',
  children
}: AppSheetProps) {
  return (
    <Popup open={open} placement="bottom" rounded destroyOnClose lock={false} onClose={onClose}>
      <View className={`app-sheet ${footer ? 'app-sheet--with-footer' : ''} ${className}`.trim()}>
        <View className="app-sheet__handle" />
        <View className="app-sheet__bar">
          {onBack ? (
            <View className="app-sheet__nav" aria-label="返回" aria-role="button" onClick={onBack}>
              <ArrowLeft size={22} />
            </View>
          ) : (
            <View className="app-sheet__nav app-sheet__nav--placeholder" />
          )}
          <Text className="app-sheet__title">{title}</Text>
          <View className="app-sheet__nav" aria-label="关闭" aria-role="button" onClick={onClose}>
            <Cross size={19} />
          </View>
        </View>
        {subtitle ? <Text className="app-sheet__subtitle">{subtitle}</Text> : null}
        <ScrollView scrollY className="app-sheet__body">{children}</ScrollView>
        {footer ? <View className="app-sheet__footer">{footer}</View> : null}
      </View>
    </Popup>
  )
}