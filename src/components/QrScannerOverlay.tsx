import { useEffect, useRef, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Button from '@taroify/core/button'
import jsQR from 'jsqr'

interface Props {
  title?: string
  hint?: string
  manualText?: string
  onCancel: () => void
  onManual?: () => void
  onResult: (text: string) => void
}

/**
 * H5 浏览器相机扫码浮层（getUserMedia + jsQR）。
 * 需要 HTTPS 或 localhost 才能打开相机；微信小程序里不走这个组件，直接用 Taro.scanCode。
 */
export function QrScannerOverlay({
  title = '扫描二维码',
  hint = '将二维码放入取景框',
  manualText = '手动输入',
  onCancel,
  onManual,
  onResult
}: Props) {
  const boxRef = useRef<any>(null)
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult
  const [error, setError] = useState('')

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let video: HTMLVideoElement | null = null
    let raf = 0

    const stop = () => {
      stopped = true
      if (raf) cancelAnimationFrame(raf)
      try {
        stream?.getTracks().forEach(t => t.stop())
      } catch {
        // ignore
      }
      try {
        if (video) {
          video.srcObject = null
          video.remove()
        }
      } catch {
        // ignore
      }
    }

    const start = async () => {
      try {
        const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : null
        if (!md || !md.getUserMedia) {
          setError('当前浏览器无法使用相机，请改用手动输入。')
          return
        }
        stream = await md.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        if (stopped) {
          stream.getTracks().forEach(t => t.stop())
          return
        }
        video = document.createElement('video')
        video.setAttribute('playsinline', 'true')
        video.muted = true
        video.srcObject = stream
        video.style.width = '100%'
        video.style.height = '100%'
        video.style.objectFit = 'cover'
        const box = boxRef.current as HTMLElement | null
        if (box) {
          box.innerHTML = ''
          box.appendChild(video)
        }
        await video.play().catch(() => undefined)

        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true } as any) as CanvasRenderingContext2D | null
        const tick = () => {
          if (stopped) return
          if (video && ctx && video.readyState >= 2) {
            const w = video.videoWidth
            const h = video.videoHeight
            if (w > 0 && h > 0) {
              if (canvas.width !== w) canvas.width = w
              if (canvas.height !== h) canvas.height = h
              ctx.drawImage(video, 0, 0, w, h)
              const img = ctx.getImageData(0, 0, w, h)
              const code = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' })
              if (code && code.data) {
                stop()
                onResultRef.current(code.data)
                return
              }
            }
          }
          raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
      } catch (e: any) {
        const msg = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
          ? '相机权限未开启，请允许访问相机后重试。'
          : '无法打开相机，请检查权限或改用手动输入。'
        setError(msg)
      }
    }
    void start()
    return stop
  }, [])

  return (
    <View className="scan-overlay">
      <View className="scan-top">
        <Text className="scan-title">{title}</Text>
        <View className="scan-cancel pressable" onClick={onCancel}>
          <Text>取消</Text>
        </View>
      </View>
      <View className="scan-stage">
        <View className="scan-box" ref={boxRef} />
        <View className="scan-frame" aria-hidden />
      </View>
      {error ? <View className="scan-error"><Text>{error}</Text></View> : null}
      <View className="scan-footer">
        <Text className="scan-hint">{hint}</Text>
        {onManual ? (
          <Button
            className="scan-manual"
            variant="outlined"
            onClick={onManual}
          >
            {manualText}
          </Button>
        ) : null}
      </View>
    </View>
  )
}
