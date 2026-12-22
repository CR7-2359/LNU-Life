import { useEffect, useMemo, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import ActionSheet from '@taroify/core/action-sheet'
import Button from '@taroify/core/button'
import Field from '@taroify/core/field'
import Input from '@taroify/core/input'
import Popup from '@taroify/core/popup'
import { MoreOutlined, Plus, Qr } from '@taroify/icons'
import { QrScannerOverlay } from '../../components/QrScannerOverlay'
import { AccountSkeleton, RowSkeletons, SkeletonPreview, previewSkeleton } from '../../components/ServiceSkeleton'
import { VirtualList } from '../../components/VirtualList'
import { settingsStore } from '../../store/settingsStore'
import { EquShowerView } from './components/EquShowerView'
import {
  qzxyStore,
  refreshQzxyAccount,
  qzxyAddDeviceBySerial,
  qzxyClearSettlementNotice,
  qzxyDismissPendingSettlement,
  qzxyEnsureInitialDevices,
  qzxyLoadBills,
  qzxyPollActiveOrders,
  qzxyRemoveDevice,
  qzxyRetryPendingSettlement,
  qzxyStartShower,
  qzxyStopShower
} from '../../store/qzxyStore'
import { parseQzxyQr } from '../../services/shared/qr'
import { mergeQzxyBills } from '../../services/qzxy/shower'
import { formatDateTime, formatDuration, recentMonths } from '../../services/shared/time'
import { formatYuan } from '../../services/shared/money'
import { QzxyAuthError } from '../../services/qzxy/client'
import type { QzxyActiveOrder, QzxySavedDevice } from '../../services/qzxy/types'
import {
  AccountStrip,
  CollapsibleSection,
  DeviceRow,
  EmptyState,
  errorText,
  InlineNotice,
  PageHeading,
  PageNav,
  PageShell,
  Section,
  SectionHeading,
  SessionCard,
  StatusTag,
  useFeedback
} from '../../components/ui'


export default function ShowerPage() {
  const { showerProvider } = settingsStore.useStore()
  if (previewSkeleton) return <SkeletonPreview />
  if (showerProvider === 'equ') return <EquShowerView />
  return <QzxyShowerView />
}

function QzxyShowerView() {
  const state = qzxyStore.useStore()
  const feedback = useFeedback()
  const [accountLoading, setAccountLoading] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [busySn, setBusySn] = useState('')
  const [adding, setAdding] = useState(false)
  const [retryingNo, setRetryingNo] = useState('')
  const [scanning, setScanning] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [manualValue, setManualValue] = useState('')
  const [manualError, setManualError] = useState('')
  const [actionDevice, setActionDevice] = useState<QzxySavedDevice | null>(null)
  const [addMethodOpen, setAddMethodOpen] = useState(false)
  const months = useMemo(() => recentMonths(3), [])
  const [billsOpen, setBillsOpen] = useState(false)
  const [billsLoading, setBillsLoading] = useState(false)
  const [billsError, setBillsError] = useState('')

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!state.session) return
    if (months.every(m => state.bills[m])) return
    void loadBills()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.session?.loginCode])

  useDidShow(() => {
    const st = qzxyStore.getState()
    if (st.session) {
      setAccountLoading(true)
      void refreshQzxyAccount().finally(() => setAccountLoading(false))
      void qzxyPollActiveOrders()
      void qzxyEnsureInitialDevices()
    }
  })

  useEffect(() => {
    if (state.session && !state.devicesSynced) void qzxyEnsureInitialDevices()
  }, [state.session?.loginCode])

  useEffect(() => {
    if (!state.session || state.activeOrders.length === 0) return
    void qzxyPollActiveOrders()
    const id = setInterval(() => {
      void qzxyPollActiveOrders()
    }, 15000)
    return () => clearInterval(id)
  }, [state.session?.loginCode, state.activeOrders.length])

  function messageOf(e: unknown) {
    return e instanceof QzxyAuthError ? e.message || '登录已过期，请重新登录' : errorText(e)
  }

  async function loadBills(force = false) {
    setBillsLoading(true)
    setBillsError('')
    try {
      const results = await Promise.allSettled(months.map(m => qzxyLoadBills(m, force)))
      const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
      if (failed) {
        const e: unknown = failed.reason
        if (e instanceof QzxyAuthError) setBillsError(e.message || '登录已过期，请重新登录')
        else setBillsError(e instanceof Error ? e.message : '账单加载失败')
      }
    } finally {
      setBillsLoading(false)
    }
  }

  async function addDevice(serial: string, fromManual: boolean) {
    if (adding) return
    setAdding(true)
    setManualError('')
    try {
      const saved = await qzxyAddDeviceBySerial(serial)
      setManualOpen(false)
      setManualValue('')
      void Taro.showToast({ title: `已添加 ${saved.displayName}`, icon: 'none' })
    } catch (e) {
      const message = messageOf(e)
      if (fromManual) setManualError(message)
      else await feedback.alert({ title: '添加失败', message })
    } finally {
      setAdding(false)
    }
  }

  async function handleScanText(text: string) {
    const parsed = parseQzxyQr(text)
    if (!parsed) {
      await feedback.alert({
        title: '无法识别该二维码',
        message: '请扫描热水器上的设备二维码，或改用手动输入设备号。'
      })
      return
    }
    await addDevice(parsed.serial, false)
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

  function onManualAdd() {
    const text = manualValue.trim()
    if (!text) {
      setManualError('请输入设备号')
      return
    }
    const parsed = parseQzxyQr(text)
    if (!parsed) {
      setManualError('设备号应为 12 位十六进制字符')
      return
    }
    void addDevice(parsed.serial, true)
  }

  async function onStart(dev: QzxySavedDevice) {
    if (busySn) return
    setBusySn(dev.snCode)
    try {
      const res = await qzxyStartShower(dev.snCode)
      if (res.ok) {
        void Taro.showToast({ title: res.resumed ? '已恢复使用' : '已开启', icon: 'none' })
      } else {
        await feedback.alert({ title: '开启失败', message: res.message || '请稍后重试' })
      }
    } catch (e) {
      await feedback.alert({ title: '开启失败', message: messageOf(e) })
    } finally {
      setBusySn('')
    }
  }

  async function onStop(order: QzxyActiveOrder) {
    if (busySn) return
    const confirmed = await feedback.confirm({
      title: '结束使用',
      message: `结束「${order.deviceName}」的用水？`,
      confirmText: '结束使用',
      cancelText: '继续使用',
      danger: true
    })
    if (!confirmed) return
    setBusySn(order.snCode)
    try {
      const res = await qzxyStopShower(order.snCode)
      if (!res.ok) {
        await feedback.alert({ title: '关闭未确认', message: res.message || '请稍后重试' })
      }
    } catch (e) {
      await feedback.alert({ title: '关闭失败', message: messageOf(e) })
    } finally {
      setBusySn('')
    }
  }

  async function onRemove(dev: QzxySavedDevice) {
    setActionDevice(null)
    const confirmed = await feedback.confirm({
      title: '删除常用设备',
      message: `从常用设备中删除「${dev.displayName}」？`,
      confirmText: '删除',
      danger: true
    })
    if (confirmed) qzxyRemoveDevice(dev.snCode)
  }

  async function onRetryPending(orderNo: string) {
    if (retryingNo) return
    setRetryingNo(orderNo)
    try {
      const res = await qzxyRetryPendingSettlement(orderNo)
      if (res && !res.pending) {
        const tip = res.amountYuan === 0 ? '已确认未产生消费' : `已确认 ${formatYuan(res.amountYuan)}`
        void Taro.showToast({ title: tip, icon: 'none' })
      } else if (!res) {
        void Taro.showToast({ title: '金额尚未生成', icon: 'none' })
      }
    } catch (e) {
      await feedback.alert({ title: '查询失败', message: messageOf(e) })
    } finally {
      setRetryingNo('')
    }
  }

  const notice = state.settlementNotice
  const activeBySn = new Map(state.activeOrders.map(order => [order.snCode, order]))
  const bills = useMemo(() => mergeQzxyBills(months, state.bills), [months, state.bills])
  const billsMeta = billsLoading && bills.length === 0
    ? '加载中'
    : billsError && bills.length === 0
      ? '加载失败'
      : `${bills.length} 笔`

  return (
    <PageShell>
      <PageNav />
      <PageHeading title="洗澡" subtitle={state.account?.schoolName || '宿舍热水器'} />

      {!state.session ? (
        <Section padded>
          <EmptyState
            glyph={<Qr size={34} />}
            title="登录后开始洗澡"
            description="连接趣智校园账号"
            action={(
              <Button
                block
                color="primary"
                size="large"
                onClick={() => { void Taro.navigateTo({ url: '/pages/login/index?platform=qzxy' }) }}
              >
                登录趣智校园
              </Button>
            )}
          />
        </Section>
      ) : (
        <>
          {accountLoading && !state.account ? <AccountSkeleton /> : (
            <AccountStrip
              name={state.account?.name || state.session.name || '趣智校园'}
              meta={state.account?.studentId ? `学号 ${state.account.studentId}` : state.session.telephone}
              label="钱包余额"
              value={state.account?.walletMoney != null ? formatYuan(state.account.walletMoney) : '—'}
            />
          )}

          {state.activeOrders.map(order => {
            const elapsed = Math.max(0, Math.floor((now - order.startedAt) / 1000))
            const autoRemain = order.autoDisconSeconds > 0 ? order.autoDisconSeconds - elapsed : null
            const details: string[] = []
            if (autoRemain !== null) {
              details.push(autoRemain > 0 ? `自动关闭倒计时 ${formatDuration(autoRemain)}` : '正在确认设备状态')
            }
            return (
              <SessionCard
                key={order.snCode}
                status="正在出水"
                title={order.deviceName}
                badge="使用中"
                timer={formatDuration(elapsed)}
                caption="已使用时长"
                details={details}
                actions={(
                  <Button
                    block
                    color="primary"
                    loading={busySn === order.snCode}
                    onClick={() => { void onStop(order) }}
                  >
                    结束使用
                  </Button>
                )}
              />
            )
          })}

          {state.pendingSettlements.length > 0 ? (
            <Section>
              <SectionHeading title="待确认金额" meta={`${state.pendingSettlements.length} 笔`} />
              {state.pendingSettlements.map(p => (
                <DeviceRow
                  key={p.orderNo}
                  glyph="账"
                  title={p.deviceName}
                  subtitle={`${formatDateTime(p.endedAt)} 结束`}
                  separated
                >
                  <View className="device-row__side">
                    <Button
                      size="small"
                      variant="outlined"
                      loading={retryingNo === p.orderNo}
                      onClick={() => { void onRetryPending(p.orderNo) }}
                    >
                      查询
                    </Button>
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => qzxyDismissPendingSettlement(p.orderNo)}
                    >
                      忽略
                    </Button>
                  </View>
                </DeviceRow>
              ))}
            </Section>
          ) : null}

          <Section>
            <SectionHeading
              title="常用热水器"
              meta={`${state.devices.length} 台`}
              action={(
                <Button variant="text" size="small" onClick={() => setAddMethodOpen(true)}>
                  添加
                </Button>
              )}
            />
            {state.devices.length === 0 ? (
              state.deviceSyncing ? (
                <RowSkeletons />
              ) : (
                <EmptyState
                  glyph={<Plus size={34} />}
                  title="还没有常用热水器"
                  description="官方记录里暂未找到，扫描二维码或手动添加设备"
                  action={(
                    <Button block color="primary" onClick={() => setAddMethodOpen(true)}>
                      添加设备
                    </Button>
                  )}
                />
              )
            ) : (
              state.devices.map(dev => {
                const active = activeBySn.has(dev.snCode)
                return (
                  <DeviceRow
                    key={dev.snCode}
                    glyph="水"
                    title={dev.displayName}
                    subtitle={active ? '当前正在使用' : dev.deviceName}
                    separated
                  >
                    {active ? (
                      <StatusTag tone="success">使用中</StatusTag>
                    ) : (
                      <View className="device-row__side">
                        <Button
                          size="small"
                          color="primary"
                          className="device-action"
                          loading={busySn === dev.snCode}
                          onClick={() => { void onStart(dev) }}
                        >
                          开启
                        </Button>
                        <Button
                          variant="text"
                          size="small"
                          aria-label="更多操作"
                          onClick={() => setActionDevice(dev)}
                        >
                          <MoreOutlined size={22} />
                        </Button>
                      </View>
                    )}
                  </DeviceRow>
                )
              })
            )}
          </Section>

          <CollapsibleSection
            title="洗澡账单"
            meta={billsMeta}
            expanded={billsOpen}
            onToggle={() => setBillsOpen(open => !open)}
            action={(
              <Button
                variant="text"
                size="small"
                loading={billsLoading}
                onClick={() => { void loadBills(true) }}
              >
                刷新
              </Button>
            )}
          >
            {billsError ? (
              <View className="activity-feedback">
                <InlineNotice tone="error">{billsError}</InlineNotice>
                <Button size="small" variant="outlined" onClick={() => { void loadBills(true) }}>
                  重新加载
                </Button>
              </View>
            ) : null}
            {billsLoading && bills.length === 0 ? (
              <RowSkeletons bills />
            ) : bills.length === 0 ? (
              billsError ? null : <EmptyState glyph="账" title="暂无洗澡账单" />
            ) : (
              <VirtualList
                items={bills}
                height={520}
                itemHeight={136}
                keyExtractor={(bill, idx) => `${bill.orderId}-${bill.consumeDate}-${idx}`}
                renderItem={bill => (
                  <View className="bill-row">
                    <View className="bill-row__main">
                      <Text className="bill-row__title">{bill.displayName || bill.description || '洗澡消费'}</Text>
                      <Text className="bill-row__sub">{bill.consumeDate}</Text>
                    </View>
                    <View className="bill-row__side">
                      <Text className="bill-row__amount numeric">{formatYuan(bill.consumeMoney)}</Text>
                    </View>
                  </View>
                )}
              />
            )}
          </CollapsibleSection>
        </>
      )}

      <ActionSheet
        open={addMethodOpen}
        description="添加热水器"
        actions={[
          { name: '扫码添加', value: 'scan' },
          { name: '手动输入设备号', value: 'manual' }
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
          <Text className="sheet-title">手动添加</Text>
          <Field label={{ align: 'top', children: '设备号' }} feedback={manualError || undefined}>
            <Input
              placeholder="12 位设备号"
              maxlength={24}
              value={manualValue}
              onInput={e => {
                setManualValue(e.detail.value)
                if (manualError) setManualError('')
              }}
            />
          </Field>
          <View className="sheet-actions">
            <Button block color="primary" size="large" loading={adding} onClick={onManualAdd}>
              添加设备
            </Button>
          </View>
        </View>
      </Popup>

      <ActionSheet
        open={!!actionDevice}
        actions={[{ name: '删除设备', value: 'delete', color: '#B42318' }]}
        onSelect={() => {
          if (actionDevice) void onRemove(actionDevice)
        }}
        onClose={() => setActionDevice(null)}
      />

      <Popup open={!!notice} placement="center" rounded onClose={() => qzxyClearSettlementNotice()}>
        <View className="center-sheet">
          <Text className="sheet-title">
            {notice?.pending ? '金额待确认' : notice?.amountYuan === 0 ? '本次未产生消费' : '本次消费'}
          </Text>
          <Text className="settlement-amount numeric">
            {notice?.pending ? '—' : formatYuan(notice?.amountYuan)}
          </Text>
          <Text className="section-heading__meta">{notice?.deviceName}</Text>
          {notice?.pending ? (
            <View className="center-sheet__notice">
              <InlineNotice tone="warning">结算可能延迟，可稍后重新查询。</InlineNotice>
            </View>
          ) : null}
          <View className="sheet-actions">
            {notice?.pending && notice.orderNo ? (
              <Button
                block
                variant="outlined"
                loading={retryingNo === notice.orderNo}
                onClick={() => { void onRetryPending(notice.orderNo) }}
              >
                重新查询
              </Button>
            ) : null}
            <Button block color="primary" onClick={() => qzxyClearSettlementNotice()}>
              知道了
            </Button>
          </View>
        </View>
      </Popup>

      {scanning ? (
        <QrScannerOverlay
          title="扫描热水器二维码"
          hint="将热水器上的二维码放入取景框"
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
