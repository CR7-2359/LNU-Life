// 极简静态服务器：本地预览 dist/h5（不用于生产）
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'h5')
const port = Number(process.env.PORT || 8787)
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.apk': 'application/vnd.android.package-archive'
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
  let file = path.join(root, urlPath === '/' ? 'index.html' : urlPath)
  if (!file.startsWith(root)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(root, 'index.html')
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404)
      res.end('Not Found')
      return
    }
    const headers = {
      'Content-Type': path.basename(file) === 'manifest.json'
        ? 'application/manifest+json; charset=utf-8'
        : (types[path.extname(file)] || 'application/octet-stream'),
      // 本地预览禁止缓存 HTML / sw.js / manifest，方便反复验证 PWA 安装与更新
      'Cache-Control': 'no-store'
    }
    res.writeHead(200, headers)
    res.end(buf)
  })
})

server.listen(port, '127.0.0.1', () => {
  console.log(`LNU Life H5 preview: http://localhost:${port}`)
})