import { useEffect, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import Button from '@taroify/core/button'
import Field from '@taroify/core/field'
import Input from '@taroify/core/input'
import Radio from '@taroify/core/radio'
import Textarea from '@taroify/core/textarea'
import { sendQzxySmsCode } from '../../services/qzxy/auth'
import { qzxyLoginByPassword, qzxyLoginBySms, qzxyLoginByToken } from '../../store/qzxyStore'
import { qiekjSendCode, qiekjLogin, qiekjLoginByToken } from '../../store/qiekjStore'
import { equLoginByMobile, equLoginByToken } from '../../store/equStore'
import {
  errorText,
  InlineNotice,
  PageNav,
  PageShell,
  Section,
  SectionHeading
} from '../../components/ui'

type Platform = 'qzxy' | 'qiekj' | 'equ'
type LoginMode = 'sms' | 'password' | 'token'
type FieldKey = 'phone' | 'code' | 'password' | 'token'
type FieldErrors = Partial<Record<FieldKey, string>>

export default function LoginPage() {
  const router = useRouter()
  const initialPlatform: Platform = router.params.platform === 'qiekj'
    ? 'qiekj'
    : router.params.platform === 'equ'
      ? 'equ'
      : 'qzxy'
  const [platform, setPlatform] = useState<Platform>(initialPlatform)
  const [mode, setMode] = useState<LoginMode>(initialPlatform === 'equ' ? 'password' : 'sms')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState('')
  const [countdown, setCountdown] = useState(0)
  const [sending, setSending] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (countdown <= 0) return
    const id = setTimeout(() => setCountdown(c => Math.max(0, c - 1)), 1000)
    return () => clearTimeout(id)
  }, [countdown])

  function clearErrors() {
    setErrors({})
    setFormError('')
  }

  function clearFieldError(key: FieldKey) {
    if (!errors[key] && !formError) return
    setErrors(prev => ({ ...prev, [key]: undefined }))
    if (formError) setFormError('')
  }

  function switchPlatform(p: Platform) {
    if (submitting || p === platform) return
    setPlatform(p)
    setCode('')
    setCountdown(0)
    setToken('')
    clearErrors()
    if (p === 'qiekj' && mode === 'password') setMode('sms')
    if (p === 'equ' && mode === 'sms') setMode('password')
  }

  function switchMode(m: LoginMode) {
    if (submitting || m === mode) return
    setMode(m)
    clearErrors()
  }

  function backToTarget(target: Platform) {
    const pages = Taro.getCurrentPages()
    if (pages.length > 1) {
      void Taro.navigateBack()
    } else {
      void Taro.switchTab({ url: target === 'qiekj' ? '/pages/laundry/index' : '/pages/shower/index' })
    }
  }

  const phoneValid = /^1\d{10}$/.test(phone)
  const codeValid = /^\d{4,6}$/.test(code)
  const tokenValid = token.trim().length > 0
  const passwordValid = password.length > 0
  const formValid = mode === 'token'
    ? tokenValid
    : phoneValid && (mode === 'sms' ? codeValid : passwordValid)

  function validatePhone(showEmpty = true): boolean {
    if (!phoneValid) {
      setErrors(prev => ({ ...prev, phone: showEmpty && !phone ? '请输入手机号' : '请输入 11 位手机号' }))
      return false
    }
    setErrors(prev => ({ ...prev, phone: undefined }))
    return true
  }

  async function onSendCode() {
    if (sending || countdown > 0 || !validatePhone()) return
    setSending(true)
    setFormError('')
    try {
      if (platform === 'qzxy') await sendQzxySmsCode(phone)
      else await qiekjSendCode(phone)
      setCountdown(60)
      void Taro.showToast({ title: '验证码已发送', icon: 'none' })
    } catch (e) {
      setFormError(errorText(e, '验证码发送失败'))
    } finally {
      setSending(false)
    }
  }

  function validateForm(): boolean {
    const next: FieldErrors = {}
    if (mode === 'token') {
      if (!tokenValid) next.token = '请粘贴 Token'
    } else {
      if (!phoneValid) next.phone = phone ? '请输入 11 位手机号' : '请输入手机号'
      if (mode === 'sms' && !codeValid) next.code = code ? '请输入 4–6 位验证码' : '请输入短信验证码'
      if (mode === 'password' && !passwordValid) next.password = '请输入登录密码'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function onSubmit() {
    if (submitting || !validateForm()) return
    setSubmitting(true)
    setFormError('')
    try {
      if (mode === 'token') {
        if (platform === 'qzxy') await qzxyLoginByToken(token.trim())
        else if (platform === 'equ') await equLoginByToken(token.trim())
        else await qiekjLoginByToken(token.trim())
      } else if (platform === 'qzxy') {
        if (mode === 'sms') await qzxyLoginBySms(phone, code)
        else await qzxyLoginByPassword(phone, password)
      } else if (platform === 'equ') {
        await equLoginByMobile(phone, password)
      } else {
        await qiekjLogin(phone, code)
      }
      void Taro.showToast({ title: '登录成功', icon: 'success' })
      setTimeout(() => backToTarget(platform), 350)
    } catch (e) {
      setFormError(errorText(e))
    } finally {
      setSubmitting(false)
    }
  }

  const isQzxy = platform === 'qzxy'
  const isEqu = platform === 'equ'
  const platformName = isQzxy ? '趣智校园' : isEqu ? 'e趣联' : '胖乖生活'
  const submitLabel = mode === 'token'
    ? '使用 Token 登录'
    : mode === 'password'
      ? '登录'
      : '验证码登录'

  return (
    <PageShell form>
      <PageNav title="登录" onBack={() => backToTarget(platform)} />

      <Section className="login-section">
        <SectionHeading title="账号" />
        <View className="section-body">
          <View className="segmented">
            <Radio.Group
              value={platform}
              onChange={value => switchPlatform(value as Platform)}
              direction="horizontal"
            >
              <Radio name="qzxy" shape="button">趣智校园</Radio>
              <Radio name="equ" shape="button">e趣联</Radio>
              <Radio name="qiekj" shape="button">胖乖生活</Radio>
            </Radio.Group>
          </View>
          <Text className="form-context">
            {platform === 'qiekj' ? '洗衣账号' : '洗澡账号'}
          </Text>
        </View>
      </Section>

      <Section className="login-section">
        <SectionHeading title="登录方式" />
        <View className="section-body">
          <View className="segmented form-methods">
            <Radio.Group
              value={mode}
              onChange={value => switchMode(value as LoginMode)}
              direction="horizontal"
            >
              {!isEqu ? <Radio name="sms" shape="button">验证码</Radio> : null}
              {platform !== 'qiekj' ? <Radio name="password" shape="button">密码</Radio> : null}
              <Radio name="token" shape="button">Token</Radio>
            </Radio.Group>
          </View>

          <View className="form-fields">
            {mode === 'token' ? (
              <Field label={{ align: 'top', children: `${platformName} Token` }} feedback={errors.token || undefined}>
                <Textarea
                  className="token-input"
                  value={token}
                  placeholder="粘贴完整 Token"
                  maxlength={2000}
                  showConfirmBar={false}
                  onBlur={() => {
                    if (!tokenValid) setErrors(prev => ({ ...prev, token: token ? '请粘贴完整 Token' : '请粘贴 Token' }))
                  }}
                  onInput={e => {
                    setToken(e.detail.value)
                    clearFieldError('token')
                  }}
                />
              </Field>
            ) : (
              <>
                <Field label={{ align: 'top', children: '手机号' }} feedback={errors.phone || undefined}>
                  <Input
                    type="number"
                    placeholder="11 位手机号"
                    maxlength={11}
                    value={phone}
                    onBlur={() => {
                      if (phone && !phoneValid) validatePhone()
                    }}
                    onInput={e => {
                      setPhone(e.detail.value)
                      clearFieldError('phone')
                    }}
                  />
                </Field>

                {platform !== 'qiekj' && mode === 'password' ? (
                  <Field label={{ align: 'top', children: '密码' }} feedback={errors.password || undefined}>
                    <Input
                      password
                      placeholder="登录密码"
                      value={password}
                      onBlur={() => {
                        if (!password) setErrors(prev => ({ ...prev, password: '请输入登录密码' }))
                      }}
                      onInput={e => {
                        setPassword(e.detail.value)
                        clearFieldError('password')
                      }}
                    />
                  </Field>
                ) : (
                  <Field label={{ align: 'top', children: '验证码' }} feedback={errors.code || undefined}>
                    <View className="field-row">
                      <Input
                        type="number"
                        placeholder="短信验证码"
                        maxlength={6}
                        value={code}
                        onInput={e => {
                          setCode(e.detail.value)
                          clearFieldError('code')
                        }}
                      />
                      <Button
                        size="small"
                        variant="outlined"
                        color="primary"
                        loading={sending}
                        disabled={countdown > 0 || sending || !phoneValid}
                        onClick={() => { void onSendCode() }}
                      >
                        {countdown > 0 ? `${countdown}s` : sending ? '发送中' : '获取验证码'}
                      </Button>
                    </View>
                  </Field>
                )}
              </>
            )}
          </View>

          {formError ? (
            <View className="login-form-error">
              <InlineNotice tone="error">{formError}</InlineNotice>
            </View>
          ) : null}

          {mode === 'token' ? <Text className="field-caption">Token 等同账号密码，请勿分享。</Text> : null}

          <View className="form-actions">
            <Button
              block
              color="primary"
              size="large"
              loading={submitting}
              disabled={!formValid}
              onClick={() => { void onSubmit() }}
            >
              {submitLabel}
            </Button>
          </View>
        </View>
      </Section>
    </PageShell>
  )
}
