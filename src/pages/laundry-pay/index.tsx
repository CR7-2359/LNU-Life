import { useEffect, useMemo, useRef, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import Button from '@taroify/core/button'
import Radio from '@taroify/core/radio'
import { Fail, Success } from '@taroify/icons'
import {
  qiekjStore,
  refreshQiekjAll,
  qiekjLoadDevice,
  qiekjPlaceAndPay,
  qiekjPlaceAlipayOrder,
  qiekjRefreshAlipayOrderStr,
  qiekjCheckAlipayPaid,
  qiekjSwitchPendingToAlipay,
  qiekjRetryPay,
  qiekjCancelOrder
} from '../../store/qiekjStore'
import type { QkDeviceDetail, QkPayOption, QkSku } from '../../services/qiekj/types'
import { decideQiekjPayMethod, fetchQiekjAvailablePayTypes } from '../../services/qiekj/laundry'
import { buildAlipayDeepLink } from '../../services/qiekj/alipay'
import { QiekjAuthError } from '../../services/qiekj/client'
import { formatYuan, toNumber } from '../../services/shared/money'
import {
  ActionBar,
  ChoiceRow,
  EmptyState,
  errorText,
  InlineNotice,
  PageNav,
  PageShell,
  PendingOrderCard,
  ScreenSkeleton,
  Section,
  SectionHeading,
  StatusTag,
  useFeedback
} from '../../components/ui'

interface PayResultView {
  status: 'success' | 'failed'
  orderId?: string
  message?: string
}

type PayMethod = 'wallet' | 'alipay'

function skuAvailable(sku: QkSku): boolean {
  return sku.stockState === 0 || sku.stockState === 1
}

function canLaunchAlipay(): boolean {
  return process.env.TARO_ENV === 'h5' && typeof window !== 'undefined'
}

export default function LaundryPayPage() {
  const router = useRouter()
  const store = qiekjStore.useStore()
  const feedback = useFeedback()
  const goodsId = useMemo(() => {
    try {
      return decodeURIComponent(router.params?.goodsId ?? '')
    } catch {
      return router.params?.goodsId ?? ''
    }
  }, [router.params?.goodsId])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<QkDeviceDetail | null>(null)
  const [skus, setSkus] = useState<QkSku[]>([])
  const [selectedSkuId, setSelectedSkuId] = useState('')
  const [paying, setPaying] = useState(false)
  const [checking, setChecking] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState('')
  const [actionError, setActionError] = useState('')
  const [payOptions, setPayOptions] = useState<QkPayOption[] | null>(null)
  const [methodOverride, setMethodOverride] = useState<PayMethod | null>(null)
  const [result, setResult] = useState<PayResultView | null>(null)
  const checkingRef = useRef(false)
  const orderStrRef = useRef<{ orderId: string; orderStr: string } | null>(null)

  const selectedSku = useMemo(
    () => skus.find(s => s.skuId === selectedSkuId) ?? null,
    [skus, selectedSkuId]
  )

  const deviceError = useMemo(() => {
    if (!detail) return ''
    const msg = (detail.deviceErrorMsg || '').trim()
    if (msg) return msg
    const code = (detail.deviceErrorCode || '').trim()
    if (code && code !== '0' && code.toLowerCase() !== 'null') return `设备异常（${code}）`
    return ''
  }, [detail])

  const disabled = !detail || detail.soldState !== 1 || !!deviceError
  const balance = toNumber(store.balance)
  const price = selectedSku ? toNumber(selectedSku.price) : null
  const lowBalance = balance !== null && price !== null && price > balance
  const walletEnabled = payOptions === null ? true : payOptions.some(p => p.payType === 2)
  const alipayEnabled = payOptions === null ? true : payOptions.some(p => p.payType === 13)
  const walletAvailable = walletEnabled && !lowBalance
  const autoMethod = decideQiekjPayMethod({ price, balance, payOptions })
  const payMethod: PayMethod | 'none' = methodOverride === 'wallet' && walletAvailable
    ? 'wallet'
    : methodOverride === 'alipay' && alipayEnabled
      ? 'alipay'
      : autoMethod === 'none'
        ? 'none'
        : autoMethod
  const useAlipay = payMethod === 'alipay'
  const priceText = selectedSku ? formatYuan(selectedSku.price) : '—'

  useEffect(() => {
    setMethodOverride(null)
    setActionError('')
  }, [selectedSkuId, payOptions])

  function selectMethod(method: PayMethod) {
    setMethodOverride(method)
    setActionError('')
  }

  async function load() {
    if (!goodsId) {
      setError('缺少设备编号，请返回重新扫码')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await qiekjLoadDevice(goodsId)
      setDetail(res.detail)
      setSkus(res.skus)
      const first = res.skus.find(s => skuAvailable(s)) ?? res.skus[0]
      setSelectedSkuId(first ? first.skuId : '')
      try {
        setPayOptions(await fetchQiekjAvailablePayTypes(res.detail))
      } catch {
        setPayOptions(null)
      }
    } catch (e) {
      if (e instanceof QiekjAuthError) {
        setError(e.message || '登录已过期，请重新登录')
      } else {
        setError(errorText(e, '设备信息加载失败'))
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goodsId])

  useEffect(() => {
    if (qiekjStore.getState().token) void refreshQiekjAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function goLaundry() {
    void Taro.switchTab({ url: '/pages/laundry/index' })
  }

  function goMine() {
    void Taro.switchTab({ url: '/pages/mine/index' })
  }

  function messageOf(e: unknown, fallback = '操作失败，请稍后重试') {
    return e instanceof QiekjAuthError ? e.message || '登录已过期，请重新登录' : errorText(e, fallback)
  }

  function launchAlipay(orderStr: string, amount: unknown): boolean {
    if (!canLaunchAlipay()) {
      setLaunchError('请到手机浏览器打开本应用后使用支付宝支付')
      return false
    }
    setLaunchError('')
    window.location.href = buildAlipayDeepLink(orderStr, amount)
    return true
  }

  async function onPay() {
    if (!detail || !selectedSku || paying) return
    if (disabled) {
      setActionError(deviceError || '设备当前不可用')
      return
    }
    if (payMethod === 'none') {
      setActionError('当前设备没有可用支付方式')
      return
    }
    if (useAlipay && !canLaunchAlipay()) {
      await feedback.alert({
        title: '请使用浏览器支付',
        message: '小程序内无法拉起支付宝，请到手机浏览器打开本应用。'
      })
      return
    }
    setPaying(true)
    setActionError('')
    setLaunchError('')
    try {
      if (useAlipay) {
        const res = await qiekjPlaceAlipayOrder(detail, selectedSku)
        if (res.orderStr) {
          orderStrRef.current = { orderId: res.orderId, orderStr: res.orderStr }
          const amount = qiekjStore.getState().pendingOrder?.price ?? selectedSku.price
          launchAlipay(res.orderStr, amount)
        } else {
          setLaunchError(res.message || '获取支付宝支付参数失败')
        }
      } else {
        const res = await qiekjPlaceAndPay(detail, selectedSku)
        if (res.paid) {
          setResult({ status: 'success', orderId: res.orderId })
        } else {
          setResult({ status: 'failed', orderId: res.orderId, message: res.message || '余额支付失败' })
        }
      }
    } catch (e) {
      if (e instanceof QiekjAuthError) {
        void Taro.showToast({ title: messageOf(e), icon: 'none' })
        goLaundry()
      } else {
        setActionError(errorText(e, '下单失败'))
      }
    } finally {
      setPaying(false)
    }
  }

  async function onRetryPay(orderId: string) {
    if (paying) return
    setPaying(true)
    setLaunchError('')
    setActionError('')
    try {
      const res = await qiekjRetryPay(orderId)
      if (res.paid) setResult({ status: 'success', orderId })
      else setResult({ status: 'failed', orderId, message: res.message || '余额支付失败' })
    } catch (e) {
      if (e instanceof QiekjAuthError) {
        void Taro.showToast({ title: messageOf(e), icon: 'none' })
        goLaundry()
      } else {
        setResult({ status: 'failed', orderId, message: errorText(e, '支付失败') })
      }
    } finally {
      setPaying(false)
    }
  }

  async function onCancelOrder(orderId: string) {
    if (paying) return
    const confirmed = await feedback.confirm({
      title: '撤销订单',
      message: '撤销后订单失效，未支付订单不会扣费。',
      confirmText: '撤销',
      danger: true
    })
    if (!confirmed) return
    setPaying(true)
    try {
      await qiekjCancelOrder(orderId)
      setResult(null)
      setLaunchError('')
      setActionError('')
      orderStrRef.current = null
      void Taro.showToast({ title: '订单已撤销', icon: 'none' })
    } catch (e) {
      await feedback.alert({ title: '撤销失败', message: messageOf(e) })
    } finally {
      setPaying(false)
    }
  }

  const pendingOrder = store.pendingOrder
  const alipayPending = pendingOrder && pendingOrder.payChannel === 'alipay' ? pendingOrder : null
  const alipayOrderId = alipayPending ? alipayPending.orderId : ''

  async function checkAlipay(silent: boolean) {
    if (!alipayOrderId || checkingRef.current) return
    checkingRef.current = true
    setChecking(true)
    try {
      const res = await qiekjCheckAlipayPaid(alipayOrderId)
      if (res.paid) {
        setResult({ status: 'success', orderId: alipayOrderId })
        void Taro.showToast({ title: '支付成功', icon: 'none' })
      } else if (res.expired) {
        setResult(null)
        await feedback.alert({ title: '订单已失效', message: '请重新选择套餐下单。' })
      } else if (!silent) {
        void Taro.showToast({ title: '暂未查询到支付结果', icon: 'none' })
      }
    } catch (e) {
      if (e instanceof QiekjAuthError) {
        void Taro.showToast({ title: messageOf(e), icon: 'none' })
        goLaundry()
      } else if (!silent) {
        await feedback.alert({ title: '查询失败', message: errorText(e, '查询失败') })
      }
    } finally {
      checkingRef.current = false
      setChecking(false)
    }
  }
  const checkAlipayRef = useRef<(silent: boolean) => void>(() => {})
  checkAlipayRef.current = checkAlipay

  useEffect(() => {
    if (!alipayOrderId) return
    if (process.env.TARO_ENV !== 'h5') return
    if (typeof document === 'undefined' || typeof window === 'undefined') return
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkAlipayRef.current(true)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') checkAlipayRef.current(true)
    }, 5000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      clearInterval(timer)
    }
  }, [alipayOrderId])

  useDidShow(() => {
    if (qiekjStore.getState().token) void refreshQiekjAll()
    if (alipayOrderId) checkAlipayRef.current(true)
  })

  async function onLaunchAlipay() {
    if (!alipayPending || launching || paying) return
    const pendingNow = alipayPending
    if (!canLaunchAlipay()) {
      setLaunchError('请到手机浏览器打开本应用后使用支付宝支付')
      return
    }
    setLaunching(true)
    setLaunchError('')
    try {
      let orderStr = orderStrRef.current && orderStrRef.current.orderId === pendingNow.orderId
        ? orderStrRef.current.orderStr
        : ''
      if (!orderStr) {
        orderStr = await qiekjRefreshAlipayOrderStr(pendingNow.orderId)
        orderStrRef.current = { orderId: pendingNow.orderId, orderStr }
      }
      launchAlipay(orderStr, pendingNow.price)
    } catch (e) {
      if (e instanceof QiekjAuthError) {
        void Taro.showToast({ title: messageOf(e), icon: 'none' })
        goLaundry()
      } else {
        setLaunchError(errorText(e, '获取支付宝支付参数失败'))
      }
    } finally {
      setLaunching(false)
    }
  }

  async function onSwitchAlipay(orderId: string) {
    if (paying || launching) return
    if (!qiekjSwitchPendingToAlipay(orderId)) {
      await feedback.alert({ title: '无法切换支付方式', message: '未找到待支付订单。' })
      return
    }
    setResult(null)
    setLaunchError('')
    orderStrRef.current = null
    if (!canLaunchAlipay()) {
      void Taro.showToast({ title: '请在手机浏览器中打开', icon: 'none' })
      return
    }
    setLaunching(true)
    try {
      const pendingNow = qiekjStore.getState().pendingOrder
      const orderStr = await qiekjRefreshAlipayOrderStr(orderId)
      orderStrRef.current = { orderId, orderStr }
      launchAlipay(orderStr, pendingNow?.price)
    } catch (e) {
      if (e instanceof QiekjAuthError) {
        void Taro.showToast({ title: messageOf(e), icon: 'none' })
        goLaundry()
      } else {
        setResult({ status: 'failed', orderId, message: errorText(e, '获取支付宝支付参数失败') })
      }
    } finally {
      setLaunching(false)
    }
  }

  if (loading) {
    return (
      <PageShell>
        <PageNav title="确认洗衣" onBack={goLaundry} />
        <ScreenSkeleton rows={2} />
        <ScreenSkeleton rows={3} />
      </PageShell>
    )
  }

  if (error || !detail) {
    return (
      <PageShell>
        <PageNav title="确认洗衣" onBack={goLaundry} />
        <Section padded>
          <EmptyState
            glyph="!"
            title="无法打开这台洗衣机"
            description={error || '设备信息为空'}
            action={(
              <View className="stack">
                <Button block color="primary" onClick={() => { void load() }}>重试</Button>
                <Button block variant="outlined" onClick={goLaundry}>返回洗衣页</Button>
              </View>
            )}
          />
        </Section>
      </PageShell>
    )
  }

  if (result) {
    const ok = result.status === 'success'
    return (
      <PageShell>
        <PageNav title="支付结果" onBack={goLaundry} />
        <Section padded className="result-panel">
          <View className={`result-icon ${ok ? 'result-icon--success' : 'result-icon--fail'}`}>
            {ok ? <Success size={42} /> : <Fail size={42} />}
          </View>
          <Text className="result-title">{ok ? '支付成功' : '支付未成功'}</Text>
          <Text className="result-subtitle">
            {ok ? '洗衣机即将启动，请关好机门。' : (result.message || '订单尚未支付。')}
          </Text>
          {detail && selectedSku ? (
            <View className="result-summary">
              <Text className="result-summary__main">{detail.name || '洗衣机'} · {selectedSku.name}</Text>
              <Text className="result-summary__price numeric">{formatYuan(selectedSku.price)}</Text>
            </View>
          ) : null}
          {!ok && launchError ? (
            <View className="result-feedback"><InlineNotice tone="error">{launchError}</InlineNotice></View>
          ) : null}
          <View className="result-actions">
            {!ok && result.orderId ? (
              <>
                <Button block color="primary" loading={paying} onClick={() => { void onRetryPay(result.orderId!) }}>
                  重试余额支付
                </Button>
                <Button block variant="outlined" loading={launching} disabled={paying} onClick={() => { void onSwitchAlipay(result.orderId!) }}>
                  改用支付宝
                </Button>
                <Button block variant="text" color="danger" disabled={paying || launching} onClick={() => { void onCancelOrder(result.orderId!) }}>
                  撤销订单
                </Button>
              </>
            ) : (
              <>
                <Button block color="primary" onClick={goMine}>查看订单</Button>
                <Button block variant="outlined" onClick={goLaundry}>返回洗衣页</Button>
              </>
            )}
          </View>
        </Section>
      </PageShell>
    )
  }

  if (pendingOrder) {
    const isAlipay = pendingOrder.payChannel === 'alipay'
    const notice = launchError
      ? { tone: 'error' as const, content: launchError }
      : isAlipay
        ? { tone: 'warning' as const, content: '支付宝付款后返回本页，会自动确认结果。' }
        : null
    return (
      <PageShell>
        <PageNav title="确认洗衣" onBack={goLaundry} />
        <PendingOrderCard
          eyebrow={isAlipay ? '等待支付宝付款' : '余额支付未完成'}
          title={pendingOrder.goodsName}
          subtitle={[pendingOrder.skuName, detail.orgName, detail.brandName].filter(Boolean).join(' · ')}
          amount={formatYuan(pendingOrder.price)}
          notice={notice}
          primaryText={isAlipay ? '打开支付宝付款' : `重试余额支付 ${formatYuan(pendingOrder.price)}`}
          primaryLoading={isAlipay ? launching : paying}
          onPrimary={() => {
            if (isAlipay) void onLaunchAlipay()
            else void onRetryPay(pendingOrder.orderId)
          }}
          secondaryText={isAlipay ? '我已完成支付' : undefined}
          onSecondary={isAlipay ? () => { void checkAlipay(false) } : undefined}
          secondaryLoading={checking}
          cancelText="撤销订单"
          cancelAsText
          stackedActions
          onCancel={() => { void onCancelOrder(pendingOrder.orderId) }}
          actionsDisabled={paying || checking}
        />
      </PageShell>
    )
  }

  const hasMultipleMethods = walletEnabled && alipayEnabled
  const buttonText = disabled
    ? '设备不可用'
    : paying
      ? '处理中…'
      : payMethod === 'alipay'
        ? `支付宝支付 ${priceText}`
        : payMethod === 'none'
          ? '暂不可用'
          : `余额支付 ${priceText}`
  const walletDescription = lowBalance
    ? `${balance !== null ? `余额 ${formatYuan(balance)} · ` : ''}余额不足`
    : balance !== null
      ? `账户余额 ${formatYuan(store.balance)}`
      : '使用胖乖生活账户余额'
  const singleMethodName = walletEnabled ? '余额支付' : '支付宝'
  const singleMethodDescription = walletEnabled
    ? lowBalance
      ? `${balance !== null ? `余额 ${formatYuan(balance)} · ` : ''}余额不足`
      : balance !== null
        ? `账户余额 ${formatYuan(store.balance)}`
        : '使用账户余额'
    : '跳转支付宝完成付款'

  return (
    <PageShell withActionBar>
      <PageNav title="确认洗衣" onBack={goLaundry} />

      <Section padded className="pay-device">
        <View className="row row--between">
          <View className="grow">
            <Text className="pay-device__name">{detail.name || '洗衣机'}</Text>
            <Text className="pay-device__meta">{[detail.orgName, detail.brandName].filter(Boolean).join(' · ')}</Text>
          </View>
          <StatusTag tone={disabled ? 'danger' : 'success'}>{disabled ? '不可用' : '可用'}</StatusTag>
        </View>
        {deviceError ? (
          <View className="pay-device__notice"><InlineNotice tone="error">{deviceError}</InlineNotice></View>
        ) : null}
        {detail.announcementContent ? (
          <View className="pay-device__notice"><InlineNotice tone="warning">{detail.announcementContent}</InlineNotice></View>
        ) : null}
      </Section>

      <Section>
        <SectionHeading title="选择套餐" meta={skus.length > 0 ? `${skus.filter(skuAvailable).length} 个可选` : undefined} />
        {skus.length === 0 ? (
          <EmptyState
            glyph="—"
            title="暂无可选套餐"
            description="请返回更换设备"
            action={<Button block variant="outlined" onClick={goLaundry}>返回洗衣页</Button>}
          />
        ) : (
          <View className="choice-list">
            <Radio.Group value={selectedSkuId} onChange={value => setSelectedSkuId(String(value))}>
              {skus.map(sku => {
                const available = skuAvailable(sku)
                const selected = sku.skuId === selectedSkuId
                return (
                  <ChoiceRow
                    key={sku.skuId}
                    value={sku.skuId}
                    title={sku.name || '套餐'}
                    description={available ? (sku.feature || '') : '当前不可选'}
                    meta={formatYuan(sku.price)}
                    selected={selected}
                    disabled={!available}
                    onClick={() => setSelectedSkuId(sku.skuId)}
                  />
                )
              })}
            </Radio.Group>
          </View>
        )}
      </Section>

      <Section>
        <SectionHeading
          title="支付方式"
          meta={balance !== null ? `余额 ${formatYuan(store.balance)}` : undefined}
        />
        {hasMultipleMethods ? (
          <View className="choice-list">
            <Radio.Group
              value={payMethod === 'none' ? '' : payMethod}
              onChange={value => selectMethod(value as PayMethod)}
            >
              <ChoiceRow
                value="wallet"
                title="余额支付"
                description={walletDescription}
                selected={payMethod === 'wallet'}
                disabled={!walletAvailable}
                onClick={() => { if (walletAvailable) selectMethod('wallet') }}
              />
              <ChoiceRow
                value="alipay"
                title="支付宝"
                description="跳转支付宝完成付款"
                selected={payMethod === 'alipay'}
                disabled={!alipayEnabled}
                onClick={() => { if (alipayEnabled) selectMethod('alipay') }}
              />
            </Radio.Group>
          </View>
        ) : (
          <View className="info-list">
            <View className="info-row">
              <View className="grow">
                <Text className="choice-row__title">{singleMethodName}</Text>
                <Text className="choice-row__meta">{singleMethodDescription}</Text>
              </View>
              <StatusTag tone={lowBalance && walletEnabled ? 'warning' : 'default'}>
                {lowBalance && walletEnabled ? '余额不足' : '当前方式'}
              </StatusTag>
            </View>
          </View>
        )}
        {payMethod === 'none' ? (
          <View className="section-footer">
            <InlineNotice tone="error">当前设备没有可用支付方式。</InlineNotice>
          </View>
        ) : null}
      </Section>

      {actionError || launchError ? (
        <InlineNotice tone="error">{actionError || launchError}</InlineNotice>
      ) : null}

      <ActionBar
        summaryLabel={selectedSku ? `合计 · ${selectedSku.name}` : '合计'}
        summaryValue={priceText}
        buttonText={buttonText}
        loading={paying}
        disabled={disabled || !selectedSku || payMethod === 'none'}
        onClick={() => { void onPay() }}
      />
    </PageShell>
  )
}
