// 构建 Android WebView APK，并将产物同步到 dist/android 与 src/static/h5-assets/downloads/lnu-life.apk
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const androidDir = path.join(root, 'android')
const apkSource = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk')
const h5DownloadDir = path.join(root, 'src', 'static', 'h5-assets', 'downloads')
const h5ApkTarget = path.join(h5DownloadDir, 'lnu-life.apk')

function findGradleExecutable() {
  const isWin = process.platform === 'win32'
  const wrapper = path.join(androidDir, isWin ? 'gradlew.bat' : 'gradlew')
  if (fs.existsSync(wrapper)) return wrapper

  const distsRoot = path.join(os.homedir(), '.gradle', 'wrapper', 'dists')
  if (fs.existsSync(distsRoot)) {
    for (const distName of fs.readdirSync(distsRoot).sort().reverse()) {
      const distDir = path.join(distsRoot, distName)
      if (!fs.statSync(distDir).isDirectory()) continue
      for (const hashDir of fs.readdirSync(distDir)) {
        const inner = path.join(distDir, hashDir)
        if (!fs.statSync(inner).isDirectory()) continue
        for (const sub of fs.readdirSync(inner)) {
          const bin = path.join(inner, sub, 'bin', isWin ? 'gradle.bat' : 'gradle')
          if (fs.existsSync(bin)) return bin
        }
      }
    }
  }

  return isWin ? 'gradle.bat' : 'gradle'
}

const gradle = findGradleExecutable()
console.log(`[build:android] 使用 Gradle: ${gradle}`)

const isWin = process.platform === 'win32'
const cmd = isWin ? 'cmd.exe' : gradle
const cmdArgs = isWin ? ['/c', gradle, 'assembleRelease', '--no-daemon'] : ['assembleRelease', '--no-daemon']
execFileSync(cmd, cmdArgs, {
  cwd: androidDir,
  stdio: 'inherit'
})

if (!fs.existsSync(apkSource)) {
  console.error(`[build:android] 未找到构建产物: ${apkSource}`)
  process.exit(1)
}

fs.mkdirSync(h5DownloadDir, { recursive: true })
fs.copyFileSync(apkSource, h5ApkTarget)

const sizeKb = (fs.statSync(h5ApkTarget).size / 1024).toFixed(1)
console.log(`[build:android] 已输出 APK (${sizeKb} KB): ${h5ApkTarget}`)
