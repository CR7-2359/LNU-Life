import { AccountSkeleton, RowSkeletons } from '../../../components/ServiceSkeleton'
import { useEffect, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import ActionSheet from '@taroify/core/action-sheet'
import Button from '@taroify/core/button'
import Field from '@taroify/core/field'
import Input from '@taroify/core/input'
import Popup from '@taroify/core/popup'
import { MoreOutlined, Plus, Qr } from '@taroify/icons'
import { QrScannerOverlay } from '../../../components/QrScannerOverlay'
import {
  equAddDeviceByInput,
  equEnsureInitialDevices,
  equLoadOrders,
  equPollActiveOrders,
  equRemoveDevice,
  equStartShower,
  equStopShower,
  equStore,
  refreshEquAccount
} from '../../../store/equStore'
import { EquAuthError } from '../../../services/equ/client'
import type { EquActiveOrder, EquSavedDevice } from '../../../services/equ/types'
import { formatDateTime, formatDuration } from '../../../services/shared/time'
import { formatYuan, toNumber } from '../../../services/shared/money'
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
} from '../../../components/ui'

export function EquShowerView() {
  const state = equStore.useStore()
  const feedback = useFeedback()
  const [accountLoading, setAccountLoading] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [busyId, setBusyId] = useState('')
  const [adding, setAdding] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [manualValue, setManualValue] = useState('')
  const [manualError, setManualError] = useState('')
  const [actionDevice, setActionDevice] = useState<EquSavedDevice | null>(null)
  const [addMethodOpen, setAddMethodOpen] = useState(false)
  const [ordersOpen, setOrdersOpen] = useState(false)
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState('')

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  useDidShow(() => {
    const st = equStore.getState()
    if (st.session) {
      setAccountLoading(true)
      void refreshEquAccount().finally(() => setAccountLoading(false))
      void equPollActiveOrders()
      void equEnsureInitialDevices()
    }
  })

  useEffect(() => {
    if (state.session && !state.devicesSynced) void equEnsureInitialDevices()
  }, [state.session?.token])

  useEffect(() => {
    if (!state.session || state.activeOrders.length === 0) return
    void equPollActiveOrders()
    const id = setInterval(() => {
      void equPollActiveOrders()
    }, 15000)
    return () => clearInterval(id)
  }, [state.session?.token, state.activeOrders.length])

  function messageOf(e: unknown) {
    return e instanceof EquAuthError ? e.message || '登录已过期，请重新登录' : errorText(e)
  }

  async function loadOrders() {
    setOrdersLoading(true)
    setOrdersError('')
    try {
      await equLoadOrders(1)
    } catch (e) {
      setOrdersError(messageOf(e))
    } finally {
      setOrdersLoading(false)
    }
  }

  function openManual() {
    setManualError('')
    setManualOpen(true)
  }

  async function addDevice(input: string, fromManual: boolean) {
    if (adding) return
    setAdding(true)
    setManualError('')
    try {
      const saved = await equAddDeviceByInput(input)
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

  async function startScan() {
    if (process.env.TARO_ENV === 'h5') {
      setScanning(true)
      return
    }
    try {
      const res = await Taro.scanCode({ onlyFromCamera: false, scanType: ['qrCode'] })
      if (res.result) await addDevice(res.result, false)
    } catch (e: any) {
      const msg = String(e?.errMsg ?? '')
      if (msg.includes('cancel')) return
      await feedback.alert({ title: '无法扫码', message: '请改用手动输入设备号，或检查相机权限。' })
    }
  }

  async function onStart(device: EquSavedDevice) {
    if (busyId) return
    const ok = await feedback.confirm({
      title: '开始洗澡',
      message: `将开启「${device.displayName}」，产生的水费按 e趣联规则结算。`,
      confirmText: '开启'
    })
    if (!ok) return
    setBusyId(device.deviceId)
    try {
      await equStartShower(device)
      void Taro.showToast({ title: '已开启设备', icon: 'success' })
    } catch (e) {
      await feedback.alert({ title: '开启失败', message: messageOf(e) })
    } finally {
      setBusyId('')
    }
  }

  async function onStop(order: EquActiveOrder) {
    if (busyId) return
    const ok = await feedback.confirm({
      title: '结束洗澡',
      message: `确定关闭「${order.deviceName}」吗？`,
      confirmText: '结束',
      danger: true
    })
    if (!ok) return
    setBusyId(order.orderId)
    try {
      await equStopShower(order.orderId)
      void Taro.showToast({ title: '已结束洗澡', icon: 'success' })
    } catch (e) {
      await feedback.alert({ title: '结束失败', message: messageOf(e) })
    } finally {
      setBusyId('')
    }
  }

  async function onRemove(device: EquSavedDevice) {
    setActionDevice(null)
    const ok = await feedback.confirm({
      title: '移除常用设备',
      message: `确定从列表中移除「${device.displayName}」吗？`,
      confirmText: '移除',
      danger: true
    })
    if (ok) equRemoveDevice(device.deviceId)
  }

  function goLogin() {
    void Taro.navigateTo({ url: '/pages/login/index?platform=equ' })
  }

  const activeBySn = new Map<string, EquActiveOrder>()
  for (const o of state.activeOrders) {
    activeBySn.set(o.snCode, o)
  }

  return (
    <PageShell>
      <PageNav />
      <PageHeading title="洗澡" subtitle="当前平台：e趣联（可在「我的-账号管理」切换）" />

      {!state.session ? (
        <Section padded>
          <EmptyState
            glyph={<Qr size={34} />}
            title="登录后开始洗澡"
            description="连接 e趣联账号（部分宿舍楼使用）"
            action={(
              <Button block color="primary" size="large" onClick={goLogin}>
                登录 e趣联
              </Button>
            )}
          />
        </Section>
      ) : (
        <>
          {accountLoading && !state.account ? <AccountSkeleton /> : (
            <AccountStrip
              name={state.account?.name || state.session.name || 'e趣联'}
              meta={state.account?.telephone || state.session.telephone || 'e趣联账号'}
              label="账户余额"
              value={state.account?.balance != null ? formatYuan(state.account.balance) : '—'}
            />
          )}

          {state.activeOrders.map(order => {
            const elapsed = Math.max(0, Math.floor((now - order.startedAt) / 1000))
            return (
              <SessionCard
                key={order.orderId}
                status="正在出水"
                title={order.deviceName}
                badge="使用中"
                timer={formatDuration(elapsed)}
                caption="已使用时长"
                details={[`订单号 ${order.orderId}`]}
                actions={(
                  <Button
                    block
                    color="primary"
                    loading={busyId === order.orderId}
                    onClick={() => { void onStop(order) }}
                  >
                    结束使用
                  </Button>
                )}
              />
            )
          })}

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
                  description="扫描二维码或手动输入设备号添加"
                  action={(
                    <Button block color="primary" onClick={() => setAddMethodOpen(true)}>
                      添加设备
                    </Button>
                  )}
                />
              )
            ) : (
              state.devices.map(device => {
                const active = activeBySn.get(device.snCode || device.deviceId)
                return (
                  <DeviceRow
                    key={device.deviceId}
                    glyph="联"
                    title={device.displayName}
                    subtitle={active ? '当前正在使用' : `设备号 ${device.snCode || device.deviceId}`}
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
                          loading={busyId === device.deviceId}
                          onClick={() => { void onStart(device) }}
                        >
                          开启
                        </Button>
                        <Button
                          variant="text"
                          size="small"
                          aria-label="更多操作"
                          onClick={() => setActionDevice(device)}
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
            title="消费记录"
            meta={state.orders.length > 0 ? `${state.orders.length} 条` : undefined}
            expanded={ordersOpen}
            onToggle={() => {
              const next = !ordersOpen
              setOrdersOpen(next)
              if (next && state.orders.length === 0) void loadOrders()
            }}
            action={(
              <Button
                variant="text"
                size="small"
                loading={ordersLoading}
                onClick={() => { void loadOrders() }}
              >
                刷新
              </Button>
            )}
          >
            {ordersError ? (
              <View className="activity-feedback">
                <InlineNotice tone="error">{ordersError}</InlineNotice>
                <Button size="small" variant="outlined" onClick={() => { void loadOrders() }}>
                  重新加载
                </Button>
              </View>
            ) : null}
            {ordersLoading && state.orders.length === 0 ? (
              <RowSkeletons bills />
            ) : state.orders.length === 0 ? (
              ordersError ? null : <EmptyState glyph="账" title="暂无消费记录" />
            ) : (
              <View className="bill-list">
                {state.orders.slice(0, 20).map((item, idx) => {
                  const id = String(item.orderId ?? item.order_id ?? item.orderNo ?? idx)
                  const name = String(item.deviceName ?? item.device_name ?? 'e趣联洗浴')
                  const rawTime = String(item.create_time ?? item.start_time ?? '')
                  const parsedTime = rawTime ? Date.parse(rawTime) : NaN
                  const money = item.money ?? item.pay_money ?? item.amount
                  const moneyNum = toNumber(money)
                  return (
                    <View className="bill-row" key={id}>
                      <View className="bill-row__main">
                        <Text className="bill-row__title">{name}</Text>
                        <Text className="bill-row__sub">
                          {Number.isFinite(parsedTime) ? formatDateTime(parsedTime) : (rawTime || `订单 ${id}`)}
                        </Text>
                      </View>
                      <View className="bill-row__side">
                        <Text className="bill-row__amount numeric">
                          {moneyNum !== null ? formatYuan(moneyNum) : '—'}
                        </Text>
                      </View>
                    </View>
                  )
                })}
              </View>
            )}
          </CollapsibleSection>
        </>
      )}

      <ActionSheet
        open={addMethodOpen}
        description="添加 e趣联设备"
        actions={[
          { name: '扫码添加', value: 'scan' },
          { name: '手动输入设备号', value: 'manual' }
        ]}
        onSelect={action => {
          setAddMethodOpen(false)
          if (action.value === 'scan') void startScan()
          else openManual()
        }}
        onClose={() => setAddMethodOpen(false)}
      />

      <Popup open={manualOpen} placement="bottom" rounded onClose={() => setManualOpen(false)}>
        <View className="sheet-content sheet-form">
          <View className="sheet-handle" />
          <Text className="sheet-title">手动添加</Text>
          <Field label={{ align: 'top', children: '设备号 / 二维码' }} feedback={manualError || undefined}>
            <Input
              placeholder="如 AABBCCDDEEFF（不带冒号的大写设备号）"
              value={manualValue}
              onInput={e => {
                setManualValue(e.detail.value)
                if (manualError) setManualError('')
              }}
            />
          </Field>
          <Text className="field-caption">若设备显示 MAC 地址（如 aa:bb:cc:dd:ee:ff），请去掉冒号并转为大写（如 AABBCCDDEEFF）。</Text>
          <View className="sheet-actions">
            <Button
              block
              color="primary"
              size="large"
              loading={adding}
              disabled={!manualValue.trim()}
              onClick={() => { void addDevice(manualValue, true) }}
            >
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

      {scanning ? (
        <QrScannerOverlay
          title="扫描热水器二维码"
          hint="将 e趣联设备上的二维码放入取景框"
          onCancel={() => setScanning(false)}
          onManual={() => { setScanning(false); openManual() }}
          onResult={text => {
            setScanning(false)
            void addDevice(text, false)
          }}
        />
      ) : null}
    </PageShell>
  )
}
