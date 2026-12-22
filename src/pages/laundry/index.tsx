import { useEffect, useMemo, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import ActionSheet from '@taroify/core/action-sheet'
import Button from '@taroify/core/button'
import Field from '@taroify/core/field'
import Input from '@taroify/core/input'
import Popup from '@taroify/core/popup'
import { ArrowRight, Qr } from '@taroify/icons'
import { QrScannerOverlay } from '../../components/QrScannerOverlay'
import { AccountSkeleton, RowSkeletons, SkeletonPreview, previewSkeleton } from '../../components/ServiceSkeleton'
import { VirtualList } from '../../components/VirtualList'
import {
  qiekjStore,
  refreshQiekjAll,
  qiekjScanToGoodsId,
  qiekjRetryPay,
  qiekjCancelOrder,
  qiekjCheckAlipayPaid,
  qiekjRefreshWashLive
} from '../../store/qiekjStore'
import { orderStatusText, orderTitle } from '../../services/qiekj/laundry'
import { buildWashSessions, isOrderActive, orderSessionKey } from '../../services/qiekj/washSession'
import { QiekjAuthError } from '../../services/qiekj/client'
import type { QkOrder } from '../../services/qiekj/types'
import { formatDateTime } from '../../services/shared/time'
import { formatYuan } from '../../services/shared/money'
import {
  AccountStrip,
  CollapsibleSection,
  DeviceRow,
  EmptyState,
  errorText,
  PageHeading,
  PageNav,
  PageShell,
  PendingOrderCard,
  Section,
  SectionHeading,
  SessionCard,
  StatusTag,
  useFeedback
} from '../../components/ui'

function orderRowHeight(order: QkOrder, hasSession: boolean): number {
  const orderId = order.id || order.orderNo || ''
  if (order.status === 0 && orderId) return 232
  if (hasSession) return 176
  return 136
}

export default function LaundryPage() {
  if (previewSkeleton) return <SkeletonPreview laundry />
  return <LaundryView />
}

function LaundryView() {
  const state = qiekjStore.useStore()
  const initialLoad = state.ordersLoading && state.ordersUpdatedAt === null && !state.ordersError
  const loadingOrders = initialLoad && state.orders.length === 0
  const feedback = useFeedback()
  const [now, setNow] = useState(Date.now())
  const [scanning, setScanning] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [addMethodOpen, setAddMethodOpen] = useState(false)
  const [manualValue, setManualValue] = useState('')
  const [manualError, setManualError] = useState('')
  const [busy, setBusy] = useState(false)
  const [activeAction, setActiveAction] = useState('')
  const [ordersOpen, setOrdersOpen] = useState(false)
  const [pageVisible, setPageVisible] = useState(false)

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  useDidShow(() => {
    setPageVisible(true)
    const st = qiekjStore.getState()
    if (st.token) void refreshQiekjAll()
    const p = st.pendingOrder
    if (p && p.payChannel === 'alipay') {
      void qiekjCheckAlipayPaid(p.orderId)
        .then(res => { if (res.paid) void Taro.showToast({ title: '支付成功', icon: 'none' }) })
        .catch(() => {})
    }
  })

  useDidHide(() => {
    setPageVisible(false)
  })

  const hasActiveOrder = useMemo(
    () => state.orders.some(isOrderActive),
    [state.orders]
  )
  const sessions = useMemo(
    () => buildWashSessions(state.orders, state.liveByOrder, now),
    [state.orders, state.liveByOrder, now]
  )
  const sessionsByOrder = useMemo(
    () => new Map(sessions.map(session => [orderSessionKey(session.order), session])),
    [sessions]
  )

  useEffect(() => {
    if (!state.token || !pageVisible || !hasActiveOrder) return
    const timer = setInterval(() => {
      void qiekjRefreshWashLive()
    }, 15_000)
    return () => clearInterval(timer)
  }, [state.token, pageVisible, hasActiveOrder])

  function messageOf(e: unknown) {
    return e instanceof QiekjAuthError ? e.message || '登录已过期，请重新登录' : errorText(e)
  }

  async function onCheckAlipay(orderId: string, actionKey = 'check') {
    if (activeAction) return
    setActiveAction(actionKey)
    try {
      const res = await qiekjCheckAlipayPaid(orderId)
      if (res.paid) void Taro.showToast({ title: '支付成功', icon: 'none' })
      else if (res.expired) void Taro.showToast({ title: '订单已失效', icon: 'none' })
      else void Taro.showToast({ title: '暂未查询到支付结果', icon: 'none' })
    } catch (e) {
      await feedback.alert({ title: '查询失败', message: messageOf(e) })
    } finally {
      setActiveAction('')
    }
  }

  function openDevice(goodsId: string) {
    if (!goodsId) return
    void Taro.navigateTo({ url: '/pages/laundry-pay/index?goodsId=' + encodeURIComponent(goodsId) })
  }

  async function handleScanText(text: string, fromManual = false) {
    if (busy) return
    setBusy(true)
    setManualError('')
    try {
      const goodsId = await qiekjScanToGoodsId(text)
      setManualOpen(false)
      setManualValue('')
      openDevice(goodsId)
    } catch (e) {
      const message = messageOf(e)
      if (fromManual) setManualError(message)
      else await feedback.alert({ title: '识别失败', message })
    } finally {
      setBusy(false)
    }
  }

  async function startScan() {
    setAddMethodOpen(false)
    if (process.env.TARO_ENV !== 'h5') {
      try {
        const res = await Taro.scanCode({ onlyFromCamera: false, scanType: ['qrCode'] })
        await handleScanText(res.result)
      } catch {
        // 用户取消扫码
      }
      return
    }
    setScanning(true)
  }

  function openManual() {
    setAddMethodOpen(false)
    setManualError('')
    setManualOpen(true)
  }

  function onManualConfirm() {
    const text = manualValue.trim()
    if (!text) {
      setManualError('请输入机器码或二维码内容')
      return
    }
    void handleScanText(text, true)
  }

  async function onRetryPay(orderId: string, actionKey = 'retry') {
    if (activeAction) return
    setActiveAction(actionKey)
    try {
      const res = await qiekjRetryPay(orderId)
      if (res.paid) {
        void Taro.showToast({ title: '支付成功', icon: 'none' })
      } else {
        await feedback.alert({ title: '支付未成功', message: res.message || '余额不足或订单状态异常' })
      }
    } catch (e) {
      await feedback.alert({ title: '支付失败', message: messageOf(e) })
    } finally {
      setActiveAction('')
    }
  }

  async function onCancelOrder(orderId: string, actionKey = 'cancel') {
    if (activeAction) return
    const confirmed = await feedback.confirm({
      title: '撤销订单',
      message: '撤销后订单失效，未支付订单不会扣费。',
      confirmText: '撤销',
      danger: true
    })
    if (!confirmed) return
    setActiveAction(actionKey)
    try {
      await qiekjCancelOrder(orderId)
      void Taro.showToast({ title: '订单已撤销', icon: 'none' })
    } catch (e) {
      await feedback.alert({ title: '撤销失败', message: messageOf(e) })
    } finally {
      setActiveAction('')
    }
  }

  function isAlipayPendingOrder(order: QkOrder): boolean {
    const p = state.pendingOrder
    if (!p || p.payChannel !== 'alipay') return false
    const id = order.id || order.orderNo
    return !!id && (p.orderId === id || p.orderId === order.orderNo)
  }

  function renderOrderRow(order: QkOrder) {
    const session = sessionsByOrder.get(orderSessionKey(order))
    const orderId = order.id || order.orderNo || ''
    const isPending = order.status === 0
    const payingBusy = activeAction === `pay:${orderId}`
    const checkingBusy = activeAction === `check:${orderId}`
    const cancelBusy = activeAction === `cancel:${orderId}`
    const tone = order.status === 0 ? 'warning' : order.status === 2 ? 'primary' : order.status === 3 ? 'success' : 'default'
    return (
      <View className="bill-row">
        <View className="bill-row__main">
          <Text className="bill-row__title">{orderTitle(order)}</Text>
          <Text className="bill-row__sub">
            {[order.createTime, order.shopName].filter(Boolean).join(' · ')}
          </Text>
          {session ? <Text className="bill-row__sub">{session.timer} · {session.caption}</Text> : null}
          {isPending && orderId ? (
            <View className="order-actions">
              <Button
                size="small"
                color="primary"
                loading={payingBusy || checkingBusy}
                disabled={!!activeAction && !(payingBusy || checkingBusy)}
                onClick={() => {
                  if (isAlipayPendingOrder(order)) void onCheckAlipay(orderId, `check:${orderId}`)
                  else void onRetryPay(orderId, `pay:${orderId}`)
                }}
              >
                {isAlipayPendingOrder(order) ? '查询结果' : '重试支付'}
              </Button>
              <Button
                size="small"
                variant="outlined"
                loading={cancelBusy}
                disabled={!!activeAction && !cancelBusy}
                onClick={() => { void onCancelOrder(orderId, `cancel:${orderId}`) }}
              >
                撤销
              </Button>
            </View>
          ) : null}
        </View>
        <View className="bill-row__side">
          <Text className="bill-row__amount numeric">{formatYuan(order.payPrice || order.markPrice)}</Text>
          <View className="bill-row__badge"><StatusTag tone={tone}>{orderStatusText(order.status)}</StatusTag></View>
        </View>
      </View>
    )
  }

  const pending = state.pendingOrder
  const pendingAlipay = pending?.payChannel === 'alipay'
  const pendingNotice = pending
    ? pendingAlipay
      ? { tone: 'warning' as const, content: '支付宝付款后会自动确认。' }
      : state.lastPay && !state.lastPay.paid && state.lastPay.orderId === pending.orderId
        ? { tone: 'error' as const, content: state.lastPay.message || '上次支付未成功，可重试或撤销。' }
        : null
    : null

  return (
    <PageShell>
      <PageNav />
      <PageHeading title="洗衣" subtitle="校园自助洗衣机" />

      {!state.token ? (
        <Section padded>
          <EmptyState
            glyph={<Qr size={34} />}
            title="登录后开始洗衣"
            description="连接胖乖生活账号"
            action={(
              <Button
                block
                color="primary"
                size="large"
                onClick={() => { void Taro.navigateTo({ url: '/pages/login/index?platform=qiekj' }) }}
              >
                登录胖乖生活
              </Button>
            )}
          />
        </Section>
      ) : (
        <>
          {initialLoad && state.balance == null ? <AccountSkeleton /> : (
            <AccountStrip
              name="胖乖生活"
              meta={state.phone || '已登录'}
              label="账户余额"
              value={state.balance != null ? formatYuan(state.balance) : '—'}
            />
          )}

          {pending ? (
            <PendingOrderCard
              eyebrow={pendingAlipay ? '等待支付宝付款' : '余额支付未完成'}
              title={pending.goodsName}
              subtitle={pending.skuName}
              amount={formatYuan(pending.price)}
              notice={pendingNotice}
              primaryText={pendingAlipay ? '查询支付结果' : '重试余额支付'}
              primaryLoading={activeAction === 'check' || activeAction === 'retry'}
              onPrimary={() => {
                if (pendingAlipay) void onCheckAlipay(pending.orderId)
                else void onRetryPay(pending.orderId)
              }}
              onCancel={() => { void onCancelOrder(pending.orderId) }}
              actionsDisabled={!!activeAction}
            />
          ) : null}

          {state.ordersError ? (
            <Section padded>
              <Text className="bill-row__sub">
                {state.ordersUpdatedAt
                  ? `洗衣状态尚未刷新，上次确认于 ${formatDateTime(state.ordersUpdatedAt)}。`
                  : '暂时无法确认当前洗衣状态。'}
              </Text>
              <Button
                size="small"
                variant="outlined"
                loading={state.ordersLoading}
                onClick={() => { void refreshQiekjAll() }}
              >
                重新确认
              </Button>
            </Section>
          ) : null}

          {sessions.map(session => {
            const order = session.order
            const estimated = session.estimatedEndAt
              ? `${session.overdue ? '原预计' : '预计'} ${formatDateTime(session.estimatedEndAt)} 结束`
              : ''
            return (
              <SessionCard
                key={order.id || order.orderNo}
                status={session.status}
                title={orderTitle(order)}
                badge={session.badge}
                timer={session.timer}
                caption={session.caption}
                progress={session.progress}
                details={[
                  [order.functionName || '标准洗', order.shopName].filter(Boolean).join(' · '),
                  estimated
                ].filter(Boolean)}
              />
            )
          })}

          {hasActiveOrder && state.liveDevicesError ? (
            <Section padded>
              <Text className="bill-row__sub">
                设备实时剩余时间暂不可用，当前按套餐时长显示预计时间；订单仍以服务端状态为准。
              </Text>
            </Section>
          ) : null}

          <Section>
            <SectionHeading
              title="最近使用"
              meta={`${state.recentDevices.length} 台`}
              action={(
                <Button variant="text" size="small" onClick={() => setAddMethodOpen(true)}>
                  添加
                </Button>
              )}
            />
            {initialLoad && !state.recentDevices.length ? (
              <RowSkeletons />
            ) : state.recentDevices.length === 0 ? (
              <EmptyState
                glyph={<Qr size={34} />}
                title="还没有使用记录"
                description="扫描机器二维码开始选择套餐"
                action={(
                  <Button block color="primary" onClick={() => setAddMethodOpen(true)}>
                    选择洗衣机
                  </Button>
                )}
              />
            ) : (
              state.recentDevices.map(dev => {
                const using = dev.workStatus === 20
                const idle = dev.workStatus === 10
                return (
                  <DeviceRow
                    key={dev.goodsId}
                    glyph="洗"
                    title={dev.name || '洗衣机'}
                    subtitle={dev.orgName || '选择套餐并支付'}
                    muted={using}
                    separated
                    onClick={using ? undefined : () => openDevice(dev.goodsId)}
                    side={(
                      <>
                        {idle ? <StatusTag tone="success">空闲</StatusTag> : null}
                        {using ? <StatusTag tone="warning">使用中</StatusTag> : null}
                        {!using ? <ArrowRight className="device-row__chevron" size={20} /> : null}
                      </>
                    )}
                  />
                )
              })
            )}
          </Section>

          <CollapsibleSection
            title="洗衣订单"
            meta={loadingOrders ? '加载中' : `${state.orders.length} 笔`}
            expanded={ordersOpen}
            onToggle={() => setOrdersOpen(open => !open)}
          >
            {loadingOrders ? (
              <RowSkeletons bills />
            ) : state.orders.length === 0 ? (
              <EmptyState
                glyph="洗"
                title="暂无洗衣订单"
                description="完成一次洗衣后会出现在这里"
              />
            ) : (
              <VirtualList
                items={state.orders}
                height={520}
                itemHeight={order => orderRowHeight(order, sessionsByOrder.has(orderSessionKey(order)))}
                keyExtractor={(order, idx) => `${order.id || order.orderNo || 'order'}-${idx}`}
                renderItem={order => renderOrderRow(order)}
              />
            )}
          </CollapsibleSection>
        </>
      )}

      <ActionSheet
        open={addMethodOpen}
        description="选择洗衣机"
        actions={[
          { name: '扫码选择', value: 'scan' },
          { name: '输入机器码', value: 'manual' }
        ]}
        onSelect={action => {
          if (action.value === 'scan') void startScan()
          else openManual()
        }}
        onClose={() => setAddMethodOpen(false)}
      />

      <Popup open={manualOpen} placement="bottom" rounded onClose={() => setManualOpen(false)}>
        <View className="sheet-content sheet-form">
          <View className="sheet-handle" />
          <Text className="sheet-title">输入洗衣机</Text>
          <Field label={{ align: 'top', children: '机器码或二维码内容' }} feedback={manualError || undefined}>
            <Input
              placeholder="粘贴二维码内容或输入 NQT 机器码"
              value={manualValue}
              onInput={e => {
                setManualValue(e.detail.value)
                if (manualError) setManualError('')
              }}
            />
          </Field>
          <View className="sheet-actions">
            <Button block color="primary" size="large" loading={busy} onClick={onManualConfirm}>
              识别并选择套餐
            </Button>
          </View>
        </View>
      </Popup>

      {scanning ? (
        <QrScannerOverlay
          title="扫描洗衣机二维码"
          hint="将二维码放入取景框"
          onCancel={() => setScanning(false)}
          onManual={() => { setScanning(false); openManual() }}
          onResult={text => {
            setScanning(false)
            void handleScanText(text)
          }}
        />
      ) : null}
    </PageShell>
  )
}
