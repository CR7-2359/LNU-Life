import { View, Text } from '@tarojs/components'
import Button from '@taroify/core/button'
import Radio from '@taroify/core/radio'
import type { QzxyState } from '../../../store/qzxyStore'
import type { QiekjState } from '../../../store/qiekjStore'
import type { EquState } from '../../../store/equStore'
import type { ShowerProvider } from '../../../store/settingsStore'
import { formatYuan, toNumber } from '../../../services/shared/money'
import { AppSheet } from '../../../components/AppSheet'
import { StatusTag } from '../../../components/ui'

export type AccountPlatform = 'qzxy' | 'qiekj' | 'equ'

interface AccountSheetProps {
  open: boolean
  tokenPlatform: AccountPlatform | null
  showerProvider: ShowerProvider
  qz: QzxyState
  qk: QiekjState
  eq: EquState
  qzxyToken: string
  qiekjToken: string
  equToken: string
  onClose: () => void
  onBack: () => void
  onChangeShowerProvider: (provider: ShowerProvider) => void
  onLogin: (platform: AccountPlatform) => void
  onShowToken: (platform: AccountPlatform) => void
  onLogout: (platform: AccountPlatform) => void
  onCopyToken: (text: string) => void
}

export function AccountSheet({
  open,
  tokenPlatform,
  showerProvider,
  qz,
  qk,
  eq,
  qzxyToken,
  qiekjToken,
  equToken,
  onClose,
  onBack,
  onChangeShowerProvider,
  onLogin,
  onShowToken,
  onLogout,
  onCopyToken
}: AccountSheetProps) {
  const astrictTotal = qk.astrict.reduce((sum, item) => sum + (toNumber(item.remainCoin) ?? 0), 0)
  const tokenText = tokenPlatform === 'qzxy'
    ? qzxyToken
    : tokenPlatform === 'equ'
      ? equToken
      : qiekjToken
  const tokenTitle = tokenPlatform === 'qzxy'
    ? '趣智校园 Token'
    : tokenPlatform === 'equ'
      ? 'e趣联 Token'
      : '胖乖生活 Token'

  const tokenFooter = tokenPlatform ? (
    tokenText ? (
      <>
        <Button block color="primary" onClick={() => onCopyToken(tokenText)}>复制 Token</Button>
        <Button block variant="outlined" onClick={onClose}>关闭</Button>
      </>
    ) : (
      <Button block variant="outlined" onClick={onClose}>关闭</Button>
    )
  ) : undefined

  return (
    <AppSheet
      open={open}
      title={tokenPlatform ? tokenTitle : '账号管理'}
      onClose={onClose}
      onBack={tokenPlatform ? onBack : undefined}
      footer={tokenFooter}
    >
      {tokenPlatform ? (
        <View className="account-token-view">
          <View className="account-token-warning">
            <Text className="account-token-warning__title">请妥善保管</Text>
            <Text className="account-token-warning__text">Token 等同账号密码，请勿分享、截图或转发给他人。</Text>
          </View>
          {tokenText ? (
            <Text className="token-box" selectable>{tokenText}</Text>
          ) : (
            <Text className="account-card__empty">未登录或 Token 不可用，请先登录对应账号。</Text>
          )}
          {tokenText ? <Text className="field-caption">复制后请仅在可信设备上使用。</Text> : null}
        </View>
      ) : (
        <View className="account-manage-list">
          <View className="account-manage-card">
            <View className="account-manage-card__head">
              <View className="account-manage-card__heading">
                <Text className="account-manage-card__name">当前洗澡平台</Text>
                <Text className="account-manage-card__service">不同宿舍楼对应不同平台，切换后在「洗澡」页生效</Text>
              </View>
            </View>
            <View className="account-manage-card__body">
              <View className="segmented">
                <Radio.Group
                  value={showerProvider}
                  onChange={value => onChangeShowerProvider(value as ShowerProvider)}
                  direction="horizontal"
                >
                  <Radio name="qzxy" shape="button">趣智校园</Radio>
                  <Radio name="equ" shape="button">e趣联</Radio>
                </Radio.Group>
              </View>
            </View>
          </View>

          {showerProvider === 'qzxy' ? (
            <View className="account-manage-card">
              <View className="account-manage-card__head">
                <View className="account-manage-card__glyph"><Text>水</Text></View>
                <View className="account-manage-card__heading">
                  <Text className="account-manage-card__name">趣智校园</Text>
                  <Text className="account-manage-card__service">宿舍热水器 · 洗澡</Text>
                </View>
                <StatusTag tone={qz.session ? 'success' : 'default'}>{qz.session ? '已登录' : '未登录'}</StatusTag>
              </View>
              <View className="account-manage-card__body">
                {qz.session ? (
                  <>
                    <View className="account-card__identity">
                      <Text className="account-card__name">{qz.account?.name || qz.session.name || '已登录'}</Text>
                      <Text className="account-card__brief">
                        {qz.account?.studentId ? `学号 ${qz.account.studentId}` : (qz.session.telephone || '已登录')}
                      </Text>
                    </View>
                    <View className="account-balance-grid">
                      <View className="account-balance-tile">
                        <Text className="account-balance-tile__label">一卡通余额</Text>
                        <Text className="account-balance-tile__value numeric">
                          {qz.account?.campusBalance != null ? formatYuan(qz.account.campusBalance) : '—'}
                        </Text>
                      </View>
                      <View className="account-balance-tile">
                        <Text className="account-balance-tile__label">趣智钱包</Text>
                        <Text className="account-balance-tile__value numeric">
                          {qz.account?.walletMoney != null ? formatYuan(qz.account.walletMoney) : '—'}
                        </Text>
                      </View>
                    </View>
                    <View className="account-card__actions">
                      <Button block variant="outlined" size="small" onClick={() => onShowToken('qzxy')}>查看 Token</Button>
                      <Button block variant="outlined" color="danger" size="small" onClick={() => onLogout('qzxy')}>退出登录</Button>
                    </View>
                  </>
                ) : (
                  <>
                    <Text className="account-card__empty">登录后控制热水器并查看账单</Text>
                    <Button block color="primary" size="medium" onClick={() => onLogin('qzxy')}>登录趣智校园</Button>
                  </>
                )}
              </View>
            </View>
          ) : (
            <View className="account-manage-card">
              <View className="account-manage-card__head">
                <View className="account-manage-card__glyph"><Text>联</Text></View>
                <View className="account-manage-card__heading">
                  <Text className="account-manage-card__name">e趣联</Text>
                  <Text className="account-manage-card__service">宿舍热水器 · 洗澡（部分楼栋）</Text>
                </View>
                <StatusTag tone={eq.session ? 'success' : 'default'}>{eq.session ? '已登录' : '未登录'}</StatusTag>
              </View>
              <View className="account-manage-card__body">
                {eq.session ? (
                  <>
                    <View className="account-card__identity">
                      <Text className="account-card__name">{eq.account?.name || eq.session.name || '已登录'}</Text>
                      <Text className="account-card__brief">
                        {eq.account?.telephone || eq.session.telephone || 'e趣联账号'}
                      </Text>
                    </View>
                    {eq.account?.balance != null ? (
                      <View className="account-balance-grid">
                        <View className="account-balance-tile">
                          <Text className="account-balance-tile__label">账户余额</Text>
                          <Text className="account-balance-tile__value numeric">{formatYuan(eq.account.balance)}</Text>
                        </View>
                      </View>
                    ) : null}
                    <View className="account-card__actions">
                      <Button block variant="outlined" size="small" onClick={() => onShowToken('equ')}>查看 Token</Button>
                      <Button block variant="outlined" color="danger" size="small" onClick={() => onLogout('equ')}>退出登录</Button>
                    </View>
                  </>
                ) : (
                  <>
                    <Text className="account-card__empty">登录后控制热水器并查看消费记录</Text>
                    <Button block color="primary" size="medium" onClick={() => onLogin('equ')}>登录 e趣联</Button>
                  </>
                )}
              </View>
            </View>
          )}

          <View className="account-manage-card">
            <View className="account-manage-card__head">
              <View className="account-manage-card__glyph"><Text>洗</Text></View>
              <View className="account-manage-card__heading">
                <Text className="account-manage-card__name">胖乖生活</Text>
                <Text className="account-manage-card__service">校园洗衣机 · 洗衣</Text>
              </View>
              <StatusTag tone={qk.token ? 'success' : 'default'}>{qk.token ? '已登录' : '未登录'}</StatusTag>
            </View>
            <View className="account-manage-card__body">
              {qk.token ? (
                <>
                  <View className="account-card__identity">
                    <Text className="account-card__name">{qk.phone || '胖乖生活'}</Text>
                    <Text className="account-card__brief">洗衣账号</Text>
                  </View>
                  <View className="account-balance-grid">
                    <View className="account-balance-tile">
                      <Text className="account-balance-tile__label">账户余额</Text>
                      <Text className="account-balance-tile__value numeric">
                        {qk.balance != null ? formatYuan(qk.balance) : '—'}
                      </Text>
                    </View>
                    <View className="account-balance-tile">
                      <Text className="account-balance-tile__label">店铺余额合计</Text>
                      <Text className="account-balance-tile__value numeric">
                        {qk.astrict.length > 0 ? formatYuan(astrictTotal) : '—'}
                      </Text>
                    </View>
                  </View>
                  {qk.astrict.length > 0 ? (
                    <View className="account-shop-list">
                      <Text className="account-shop-list__caption">店铺余额明细</Text>
                      {qk.astrict.map((item, idx) => (
                        <View className="account-shop-row" key={idx}>
                          <Text className="account-shop-row__label">{item.shopNames || item.machineTypeNames || `店铺 ${idx + 1}`}</Text>
                          <Text className="account-shop-row__value numeric">{formatYuan(item.remainCoin)}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  <View className="account-card__actions">
                    <Button block variant="outlined" size="small" onClick={() => onShowToken('qiekj')}>查看 Token</Button>
                    <Button block variant="outlined" color="danger" size="small" onClick={() => onLogout('qiekj')}>退出登录</Button>
                  </View>
                </>
              ) : (
                <>
                  <Text className="account-card__empty">登录后扫码、支付并查看洗衣订单</Text>
                  <Button block color="primary" size="medium" onClick={() => onLogin('qiekj')}>登录胖乖生活</Button>
                </>
              )}
            </View>
          </View>
        </View>
      )}
    </AppSheet>
  )
}