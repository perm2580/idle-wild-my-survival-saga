// 免登录多档位存档服务
// - 静态托管 vite 构建产物 docs/
// - 提供 /api/saves 文件接口，存档落在 SAVE_ROOT（容器内 /save，宿主机 ./SAVE）
// - 零第三方依赖，仅使用 Node 内置模块
import http from 'node:http'
import { promises as fs } from 'node:fs'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 2543
const SAVE_ROOT = path.resolve(process.env.SAVE_ROOT || '/save')
const DOCS_DIR = path.join(__dirname, 'docs')

const MANUAL_SLOTS = ['1', '2', '3', '4', '5']
const ALL_SLOTS = [...MANUAL_SLOTS, 'auto']
const MAX_BODY_BYTES = 8 * 1024 * 1024

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
}

// 内存里保存一份「目录是否可写」的状态，启动时探测一次
let saveRootWritable = false

const slotDir = (slot) => path.join(SAVE_ROOT, slot)
const saveFile = (slot) => path.join(slotDir(slot), 'save.json')
const metaFile = (slot) => path.join(slotDir(slot), 'meta.json')

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(Object.assign(new Error('请求体过大'), { statusCode: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function atomicWrite(file, data) {
  const tmp = `${file}.tmp`
  await fs.writeFile(tmp, data)
  await fs.rename(tmp, file)
}

async function ensureSaveRoot() {
  try {
    for (const slot of ALL_SLOTS) {
      await fs.mkdir(slotDir(slot), { recursive: true })
    }
    const probe = path.join(SAVE_ROOT, '.write-test')
    await fs.writeFile(probe, 'ok')
    await fs.rm(probe, { force: true })
    saveRootWritable = true
    console.log(`[save] 存档目录就绪: ${SAVE_ROOT}`)
  } catch (error) {
    saveRootWritable = false
    console.warn(`[save] 存档目录不可用（只读或权限不足）: ${SAVE_ROOT} -> ${error.message}`)
  }
}

async function handleListSaves(res) {
  const slots = []
  for (const slot of ALL_SLOTS) {
    let meta = null
    try {
      const raw = await fs.readFile(metaFile(slot), 'utf-8')
      meta = JSON.parse(raw)
    } catch {
      meta = null
    }
    slots.push(meta ? { slot, exists: true, ...meta } : { slot, exists: false })
  }
  sendJson(res, 200, { slots })
}

async function handleReadSave(res, slot) {
  try {
    const raw = await fs.readFile(saveFile(slot), 'utf-8')
    const parsed = JSON.parse(raw)
    sendJson(res, 200, { payload: parsed.payload, meta: parsed.meta || null })
  } catch (error) {
    if (error.code === 'ENOENT') {
      sendJson(res, 404, { error: '该档位没有存档' })
      return
    }
    throw error
  }
}

async function handleWriteSave(req, res, slot) {
  if (!saveRootWritable) {
    sendJson(res, 503, { error: '存档目录不可写' })
    return
  }
  const body = await readBody(req)
  let data
  try {
    data = JSON.parse(body.toString('utf-8'))
  } catch {
    sendJson(res, 400, { error: '请求体不是合法 JSON' })
    return
  }
  if (!data || typeof data.payload !== 'string' || !data.payload) {
    sendJson(res, 400, { error: 'payload 必须是非空字符串' })
    return
  }
  const meta = {
    savedAt: new Date().toISOString(),
    days: Number(data.meta?.days) || 0,
    level: Number(data.meta?.level) || 0,
    version: typeof data.meta?.version === 'string' ? data.meta.version : '',
  }
  await atomicWrite(saveFile(slot), JSON.stringify({ payload: data.payload, meta }))
  await atomicWrite(metaFile(slot), JSON.stringify(meta))
  sendJson(res, 200, { ok: true, slot, meta })
}

async function handleDeleteSave(res, slot) {
  await fs.rm(slotDir(slot), { recursive: true, force: true })
  await fs.mkdir(slotDir(slot), { recursive: true })
  sendJson(res, 200, { ok: true, slot })
}

async function serveStatic(req, res, pathname) {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    res.writeHead(400).end('Bad Request')
    return
  }
  if (decoded === '/') decoded = '/index.html'

  let filePath = path.normalize(path.join(DOCS_DIR, decoded))
  if (!filePath.startsWith(DOCS_DIR + path.sep) && filePath !== path.join(DOCS_DIR, 'index.html')) {
    res.writeHead(403).end('Forbidden')
    return
  }

  let stat = null
  try {
    stat = await fs.stat(filePath)
  } catch {
    stat = null
  }

  if (stat && stat.isDirectory()) {
    filePath = path.join(filePath, 'index.html')
    try {
      stat = await fs.stat(filePath)
    } catch {
      stat = null
    }
  }

  // SPA 回退：没有扩展名的路径回到 index.html
  if (!stat && path.extname(decoded) === '') {
    filePath = path.join(DOCS_DIR, 'index.html')
    try {
      stat = await fs.stat(filePath)
    } catch {
      stat = null
    }
  }

  if (!stat) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not Found')
    return
  }

  const mime = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Cache-Control': path.basename(filePath) === 'index.html' ? 'no-cache' : 'public, max-age=3600',
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(filePath).pipe(res)
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const { pathname } = url

  try {
    if (pathname === '/api/saves' || pathname === '/api/saves/') {
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'Method Not Allowed' })
        return
      }
      await handleListSaves(res)
      return
    }

    const match = pathname.match(/^\/api\/saves\/([^/]+)$/)
    if (match) {
      const slot = match[1]
      if (!ALL_SLOTS.includes(slot)) {
        sendJson(res, 400, { error: '非法档位' })
        return
      }
      if (req.method === 'GET') {
        await handleReadSave(res, slot)
      } else if (req.method === 'PUT' || req.method === 'POST') {
        await handleWriteSave(req, res, slot)
      } else if (req.method === 'DELETE') {
        await handleDeleteSave(res, slot)
      } else {
        sendJson(res, 405, { error: 'Method Not Allowed' })
      }
      return
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: '接口不存在' })
      return
    }

    await serveStatic(req, res, pathname)
  } catch (error) {
    const statusCode = error.statusCode || 500
    console.error('[server] 请求处理失败:', error)
    if (!res.headersSent) sendJson(res, statusCode, { error: error.message || '服务器内部错误' })
  }
})

let shuttingDown = false
function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  console.log('[server] 收到退出信号，正在关闭...')
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 3000).unref()
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

await ensureSaveRoot()
server.listen(PORT, '0.0.0.0', () => {
  console.log(`[server] 已启动: http://0.0.0.0:${PORT}`)
  console.log(`[server] 静态目录: ${DOCS_DIR}`)
  console.log(`[server] 存档目录: ${SAVE_ROOT}`)
})
