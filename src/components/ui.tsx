import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactNode
} from 'react'
import { View, Text } from '@tarojs/components'
import { ArrowDown, ArrowLeft, ArrowUp, InfoOutlined, Success, Warning, WarningOutlined } from '@taroify/icons'
import Button from '@taroify/core/button'
import Dialog from '@taroify/core/dialog'
import Empty from '@taroify/core/empty'
import Progress from '@taroify/core/progress'
import Radio from '@taroify/core/radio'
import SafeArea from '@taroify/core/safe-area'
import Skeleton from '@taroify/core/skeleton'
import Tag from '@taroify/core/tag'

export function errorText(e: unknown, fallback = '操作失败，请稍后重试'): string {
  if (e instanceof Error && e.message) return e.message
  return fallback
}

/* -------------------------------------------------------------------------- */
/* Shared feedback dialogs                                                    */
/* -------------------------------------------------------------------------- */

export interface ConfirmOptions {
  title: string
  message?: ReactNode
  confirmText?: string
  cancelText?: string
  danger?: boolean
}

export interface AlertOptions {
  title: string
  message?: ReactNode
  confirmText?: string
  danger?: boolean
}

interface FeedbackApi {
  confirm: (options: ConfirmOptions) => Promise<boolean>
  alert: (options: AlertOptions) => Promise<void>
}

const FeedbackContext = createContext<FeedbackApi | null>(null)

interface FeedbackRequest {
  kind: 'confirm' | 'alert'
  title: string
  message?: ReactNode
  confirmText: string
  cancelText: string
  danger: boolean
  resolve: (confirmed: boolean) => void
}

export function FeedbackProvider({ children }: PropsWithChildren) {
  const [request, setRequest] = useState<FeedbackRequest | null>(null)
  const requestRef = useRef<FeedbackRequest | null>(null)
  requestRef.current = request

  const open = useCallback((next: FeedbackRequest) => {
    const previous = requestRef.current
    if (previous) previous.resolve(false)
    requestRef.current = next
    setRequest(next)
  }, [])

  const settle = useCallback((confirmed: boolean) => {
    const current = requestRef.current
    if (!current) return
    requestRef.current = null
    setRequest(null)
    current.resolve(confirmed)
  }, [])

  const api = useMemo<FeedbackApi>(() => ({
    confirm: options => new Promise<boolean>(resolve => {
      open({
        kind: 'confirm',
        title: options.title,
        message: options.message,
        confirmText: options.confirmText || '确定',
        cancelText: options.cancelText || '取消',
        danger: !!options.danger,
        resolve
      })
    }),
    alert: options => new Promise<void>(resolve => {
      open({
        kind: 'alert',
        title: options.title,
        message: options.message,
        confirmText: options.confirmText || '知道了',
        cancelText: '',
        danger: options.danger ?? true,
        resolve: () => resolve()
      })
    })
  }), [open])

  return (
    <FeedbackContext.Provider value={api}>
      {children}
      <Dialog
        open={!!request}
        className="ui-dialog"
        title={request?.title}
        message={request?.message}
        confirm={{
          children: request?.confirmText || '确定',
          color: request?.danger ? 'danger' : 'primary'
        }}
        cancel={request?.kind === 'confirm'
          ? { children: request.cancelText || '取消' }
          : undefined}
        onConfirm={() => settle(true)}
        onCancel={() => settle(false)}
        onClose={opened => {
          if (!opened) settle(false)
        }}
      />
    </FeedbackContext.Provider>
  )
}

export function useFeedback(): FeedbackApi {
  const context = useContext(FeedbackContext)
  if (!context) throw new Error('useFeedback must be used within FeedbackProvider')
  return context
}

/* -------------------------------------------------------------------------- */
/* Layout primitives                                                          */
/* -------------------------------------------------------------------------- */

export function PageShell({
  children,
  withActionBar = false,
  form = false,
  className = ''
}: PropsWithChildren<{
  withActionBar?: boolean
  form?: boolean
  className?: string
}>) {
  return (
    <View className={[
      'app-page',
      withActionBar ? 'app-page--with-action' : '',
      form ? 'app-page--form' : '',
      className
    ].filter(Boolean).join(' ')}>
      {children}
    </View>
  )
}

export function PageNav({
  title,
  onBack,
  trailing
}: {
  title?: string
  onBack?: () => void
  trailing?: ReactNode
}) {
  if (!title && !onBack) {
    return <SafeArea position="top" />
  }
  return (
    <View className="page-nav">
      <View className="page-nav__row">
        <View className="page-nav__side">
          {onBack ? (
            <View
              className="page-nav__back"
              aria-label="返回"
              aria-role="button"
              onClick={onBack}
            >
              <View className="page-nav__back-hit">
                <ArrowLeft size={24} />
              </View>
            </View>
          ) : null}
        </View>
        <Text className="page-nav__title">{title}</Text>
        <View className="page-nav__side page-nav__side--end">
          {trailing ? <View className="page-nav__action">{trailing}</View> : null}
        </View>
      </View>
    </View>
  )
}

export function PageHeading({
  title,
  subtitle,
  trailing
}: {
  title: string
  subtitle?: string
  trailing?: ReactNode
}) {
  return (
    <View className="page-heading">
      <View className="page-heading__main">
        <Text className="page-title">{title}</Text>
        {subtitle ? <Text className="page-subtitle">{subtitle}</Text> : null}
      </View>
      {trailing ? <View>{trailing}</View> : null}
    </View>
  )
}

export function Section({
  children,
  padded = false,
  plain = false,
  className = ''
}: PropsWithChildren<{
  padded?: boolean
  plain?: boolean
  className?: string
}>) {
  return (
    <View className={[
      'section-block',
      padded ? 'section-block--padded' : '',
      plain ? 'section-block--plain' : '',
      className
    ].filter(Boolean).join(' ')}>
      {children}
    </View>
  )
}

export function SectionHeading({
  title,
  meta,
  action
}: {
  title: string
  meta?: string
  action?: ReactNode
}) {
  return (
    <View className="section-heading">
      <Text className="section-heading__title">{title}</Text>
      {action ? <View className="section-heading__action">{action}</View> : null}
      {!action && meta ? <Text className="section-heading__meta">{meta}</Text> : null}
    </View>
  )
}

export function CollapsibleSection({
  title,
  meta,
  expanded,
  onToggle,
  action,
  children,
  className = ''
}: PropsWithChildren<{
  title: string
  meta?: string
  expanded: boolean
  onToggle: () => void
  action?: ReactNode
  className?: string
}>) {
  return (
    <Section className={[
      'collapsible-section',
      expanded ? '' : 'collapsible-section--collapsed',
      className
    ].filter(Boolean).join(' ')}>
      <View className="section-heading collapsible-section__heading">
        <Text className="section-heading__title">{title}</Text>
        <View className="collapsible-section__controls">
          {meta ? <Text className="section-heading__meta">{meta}</Text> : null}
          {action ? <View className="section-heading__action">{action}</View> : null}
          <Button
            variant="text"
            size="small"
            className="collapsible-section__toggle"
            onClick={onToggle}
            icon={expanded ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
            iconPosition="right"
          >
            {expanded ? '收起' : '展开'}
          </Button>
        </View>
      </View>
      {expanded ? children : null}
    </Section>
  )
}

export function StatusTag({
  children,
  tone = 'default',
  className = ''
}: {
  children: ReactNode
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'primary'
  className?: string
}) {
  return (
    <Tag size="small" shape="rounded" color={tone} variant="contained" className={`status-tag ${className}`.trim()}>
      {children}
    </Tag>
  )
}

export function AccountStrip({
  name,
  meta,
  label,
  value
}: {
  name: string
  meta: string
  label?: string
  value?: string
}) {
  return (
    <View className="account-strip">
      <View className="grow">
        <Text className="account-strip__name">{name}</Text>
        <Text className="account-strip__meta">{meta}</Text>
      </View>
      {label || value ? (
        <View className="account-strip__side">
          {label ? <Text className="account-strip__label">{label}</Text> : null}
          <Text className="account-strip__value numeric">{value || '—'}</Text>
        </View>
      ) : null}
    </View>
  )
}

/* -------------------------------------------------------------------------- */
/* Domain composites                                                          */
/* -------------------------------------------------------------------------- */

export function SessionCard({
  status,
  title,
  badge,
  timer,
  caption,
  progress,
  details = [],
  actions
}: {
  status: string
  title: string
  badge?: string
  timer: string
  caption: string
  progress?: number
  details?: string[]
  actions?: ReactNode
}) {
  return (
    <View className="session-card">
      <View className="session-card__header">
        <View className="grow">
          <View className="session-card__status">
            <View className="session-card__dot" />
            <Text>{status}</Text>
          </View>
          <Text className="session-card__title">{title}</Text>
        </View>
        {badge ? <StatusTag tone="primary" className="session-card__badge">{badge}</StatusTag> : null}
      </View>
      <Text className="session-card__timer numeric">{timer}</Text>
      <Text className="session-card__caption">{caption}</Text>
      {progress !== undefined ? (
        <View className="session-card__progress">
          <Progress percent={Math.max(0, Math.min(100, progress))} label={false} />
        </View>
      ) : null}
      {details.length > 0 ? (
        <View className="session-card__details">
          {details.map(line => <Text className="session-card__detail" key={line}>{line}</Text>)}
        </View>
      ) : null}
      {actions ? <View className="session-card__actions">{actions}</View> : null}
    </View>
  )
}

export function DeviceRow({
  glyph,
  title,
  subtitle,
  side,
  onClick,
  children,
  muted = false,
  separated = false,
  className = ''
}: {
  glyph: string
  title: string
  subtitle?: string
  side?: ReactNode
  onClick?: () => void
  children?: ReactNode
  muted?: boolean
  separated?: boolean
  className?: string
}) {
  return (
    <View
      className={[
        'device-row',
        onClick ? 'device-row--tappable pressable' : '',
        muted ? 'device-row--muted' : '',
        separated ? 'device-row--separated' : '',
        className
      ].filter(Boolean).join(' ')}
      onClick={onClick}
    >
      <View className="device-glyph">{glyph}</View>
      <View className="device-row__main">
        <Text className="device-row__title">{title}</Text>
        {subtitle ? <Text className="device-row__subtitle">{subtitle}</Text> : null}
      </View>
      {side ? <View className="device-row__side">{side}</View> : null}
      {children}
    </View>
  )
}

export function PendingOrderCard({
  eyebrow = '待处理',
  title,
  subtitle,
  amount,
  notice,
  primaryText,
  onPrimary,
  primaryLoading = false,
  secondaryText,
  onSecondary,
  secondaryLoading = false,
  cancelText = '撤销',
  onCancel,
  actionsDisabled = false,
  cancelDisabled = false,
  stackedActions = false,
  cancelAsText = false
}: {
  eyebrow?: string
  title: string
  subtitle?: string
  amount?: string
  notice?: { tone: 'info' | 'warning' | 'error' | 'success'; content: ReactNode } | null
  primaryText: string
  onPrimary: () => void
  primaryLoading?: boolean
  secondaryText?: string
  onSecondary?: () => void
  secondaryLoading?: boolean
  cancelText?: string
  onCancel?: () => void
  actionsDisabled?: boolean
  cancelDisabled?: boolean
  stackedActions?: boolean
  cancelAsText?: boolean
}) {
  return (
    <View className="pending-card">
      <View className="pending-card__top">
        <View className="grow">
          <Text className="pending-card__eyebrow">{eyebrow}</Text>
          <Text className="pending-card__title">{title}</Text>
          {subtitle ? <Text className="pending-card__subtitle">{subtitle}</Text> : null}
        </View>
        <StatusTag tone="warning">待支付</StatusTag>
      </View>
      {amount ? <Text className="pending-card__amount numeric">{amount}</Text> : null}
      {notice ? (
        <View className="pending-card__notice">
          <InlineNotice tone={notice.tone}>{notice.content}</InlineNotice>
        </View>
      ) : null}
      <View className={`pending-card__actions ${stackedActions ? 'pending-card__actions--stack' : ''}`.trim()}>
        <Button
          color="primary"
          loading={primaryLoading}
          disabled={actionsDisabled}
          onClick={onPrimary}
        >
          {primaryText}
        </Button>
        {secondaryText && onSecondary ? (
          <Button
            variant="outlined"
            loading={secondaryLoading}
            disabled={actionsDisabled || primaryLoading}
            onClick={onSecondary}
          >
            {secondaryText}
          </Button>
        ) : null}
        {onCancel ? (
          <Button
            variant={cancelAsText ? 'text' : 'outlined'}
            color={cancelAsText ? 'danger' : undefined}
            disabled={actionsDisabled || cancelDisabled || primaryLoading || secondaryLoading}
            onClick={onCancel}
          >
            {cancelText}
          </Button>
        ) : null}
      </View>
    </View>
  )
}

export function ChoiceRow({
  value,
  title,
  description,
  meta,
  selected,
  disabled = false,
  onClick
}: {
  value: string
  title: string
  description?: string
  meta?: string
  selected?: boolean
  disabled?: boolean
  onClick?: () => void
}) {
  return (
    <View
      className={`choice-row ${disabled ? 'choice-row--muted' : 'pressable'} ${selected ? 'choice-row--selected' : ''}`.trim()}
      onClick={() => { if (!disabled) onClick?.() }}
    >
      <View className="choice-row__body">
        <Text className="choice-row__title">{title}</Text>
        {description ? <Text className="choice-row__meta">{description}</Text> : null}
      </View>
      {meta ? <Text className="choice-row__price numeric">{meta}</Text> : null}
      <Radio name={value} disabled={disabled} />
    </View>
  )
}

/* -------------------------------------------------------------------------- */
/* Feedback & system states                                                   */
/* -------------------------------------------------------------------------- */

export function EmptyState({
  glyph = '—',
  title,
  description,
  action,
  children
}: {
  glyph?: ReactNode
  title: string
  description?: string
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <Empty className="empty-state">
      <View className="empty-state__glyph">{glyph}</View>
      <Empty.Description>{title}</Empty.Description>
      {description ? <Text className="empty-state__description">{description}</Text> : null}
      {action ? <View className="empty-state__action">{action}</View> : null}
      {children}
    </Empty>
  )
}

export function InlineNotice({
  tone = 'warning',
  children
}: {
  tone?: 'info' | 'warning' | 'error' | 'success'
  children: ReactNode
}) {
  const Icon = tone === 'warning'
    ? WarningOutlined
    : tone === 'error'
      ? Warning
      : tone === 'success'
        ? Success
        : InfoOutlined
  return (
    <View className={`inline-notice inline-notice--${tone}`}>
      <View className="inline-notice__icon"><Icon size={18} /></View>
      <View className="grow">{children}</View>
    </View>
  )
}

export function ScreenSkeleton({ rows = 2, plain = false }: { rows?: number; plain?: boolean }) {
  return (
    <View className={`skeleton-card ${plain ? 'skeleton-card--plain' : ''}`.trim()}>
      <Skeleton title row={rows} loading />
    </View>
  )
}

export function ActionBar({
  summaryLabel,
  summaryValue,
  buttonText,
  onClick,
  disabled = false,
  loading = false,
  buttonIcon
}: {
  summaryLabel: string
  summaryValue: string
  buttonText: string
  onClick: () => void
  disabled?: boolean
  loading?: boolean
  buttonIcon?: ReactNode
}) {
  return (
    <View className="action-bar">
      <View className="action-bar__inner">
        <View className="action-bar__summary">
          <Text className="action-bar__label">{summaryLabel}</Text>
          <Text className="action-bar__value numeric">{summaryValue}</Text>
        </View>
        <View className="action-bar__button">
          <Button
            block
            color="primary"
            size="large"
            icon={buttonIcon}
            loading={loading}
            disabled={disabled}
            onClick={onClick}
          >
            {buttonText}
          </Button>
        </View>
      </View>
      <SafeArea position="bottom" />
    </View>
  )
}
