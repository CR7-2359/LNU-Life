// 在 taro build --type h5 之后生成带内容哈希版本号的 Service Worker。
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'h5')
const EXCLUDED = new Set(['sw.js', '_headers', '_redirects'])
const REQUIRED = ['index.html', 'manifest.json', 'alipay-cashier.html', 'icons/icon-192.png', 'icons/icon-512.png']

function walk(dir, base = dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(full, base, files)
    } else if (entry.isFile()) {
      const rel = path.relative(base, full).split(path.sep).join('/')
      files.push(rel)
    }
  }
  return files
}

if (!fs.existsSync(root)) {
  console.error('dist/h5 不存在，请先执行 taro build --type h5')
  process.exit(1)
}

for (const required of REQUIRED) {
  if (!fs.existsSync(path.join(root, required))) {
    console.error(`缺少构建产物：dist/h5/${required}`)
    process.exit(1)
  }
}

const files = walk(root)
  .filter(rel => !EXCLUDED.has(rel) && !rel.startsWith('.') && !rel.startsWith('downloads/') && !rel.endsWith('.map') && !rel.endsWith('.LICENSE.txt') && !rel.endsWith('.apk'))
  .sort()

const hash = createHash('sha256')
for (const rel of files) {
  hash.update(rel)
  hash.update('\0')
  hash.update(fs.readFileSync(path.join(root, rel)))
  hash.update('\0')
}
const version = hash.digest('hex').slice(0, 12)
const cacheName = `lnu-life-${version}`
const precacheUrls = files.map(rel => `./${rel}`)

const serviceWorker = `/* 由 scripts/generate-sw.mjs 生成，请勿手动修改 dist/h5/sw.js */
const CACHE_PREFIX = 'lnu-life-'
const CACHE_NAME = ${JSON.stringify(cacheName)}
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)}
const APP_SHELL_URL = './index.html'
const CASHIER_URL = './alipay-cashier.html'

function resolveUrl(url) {
  return new URL(url, self.registration.scope).href
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    await Promise.all(PRECACHE_URLS.map(async url => {
      const resolved = resolveUrl(url)
      const response = await fetch(new Request(resolved, { cache: 'reload' }))
      if (!response.ok) throw new Error('Precache failed: ' + url + ' (' + response.status + ')')
      if (!response.redirected) {
        await cache.put(resolved, response)
        return
      }
      // Cloudflare Pages 会把 .html 308 到无后缀路径；重建一个可缓存响应，避免破坏预缓存安装
      const body = await response.arrayBuffer()
      const contentType = response.headers.get('Content-Type') || 'application/octet-stream'
      await cache.put(resolved, new Response(body, {
        status: 200,
        statusText: 'OK',
        headers: { 'Content-Type': contentType }
      }))
    }))
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

async function handleNavigation(request) {
  try {
    return await fetch(request)
  } catch (error) {
    const direct = await caches.match(request, { ignoreSearch: true })
    if (direct) return direct
    const url = new URL(request.url)
    if (url.pathname.endsWith('/alipay-cashier') || url.pathname.endsWith('/alipay-cashier.html')) {
      const cashier = await caches.match(resolveUrl(CASHIER_URL))
      if (cashier) return cashier
    }
    const shell = await caches.match(resolveUrl(APP_SHELL_URL))
    if (shell) return shell
    throw error
  }
}

async function handleStatic(request) {
  const cached = await caches.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response && response.ok && response.type === 'basic' && !response.redirected) {
    const cache = await caches.open(CACHE_NAME)
    await cache.put(request, response.clone())
  }
  return response
}

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.endsWith('/sw.js')) return
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request))
    return
  }
  event.respondWith(handleStatic(request))
})
`

fs.writeFileSync(path.join(root, 'sw.js'), serviceWorker, 'utf8')
console.log(`Generated dist/h5/sw.js (${cacheName}, ${precacheUrls.length} precached files)`)