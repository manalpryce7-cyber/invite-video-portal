import express from 'express'
import fs from 'fs'
import path from 'path'
import url from 'url'
import dotenv from 'dotenv'
import cookieParser from 'cookie-parser'
import helmet from 'helmet'
import morgan from 'morgan'

dotenv.config()

const __filename = url.fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const PORT = process.env.PORT || 3000
const SESSION_COOKIE = 'ivp_session'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7 // 7 days
const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || path.join(__dirname, 'media'))
const INVITE_CODES = (process.env.INVITE_CODES || '').split(',').map(s => s.trim()).filter(Boolean)
const SESSION_SECRET = process.env.SESSION_SECRET || 'change_me'

// --- 基本安全與解析 ---
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }))
app.use(morgan('tiny'))
app.use(express.json())
app.use(cookieParser(SESSION_SECRET))
app.use(express.static(path.join(__dirname, 'public'), { index: false }))

// --- 小工具 ---
function isLoggedIn(req) {
  try {
    const v = req.signedCookies?.[SESSION_COOKIE]
    return v && v.logged === true && typeof v.ts === 'number' && (Date.now() - v.ts) < SESSION_TTL_MS
  } catch { return false }
}

function authGuard(req, res, next) {
  if (isLoggedIn(req)) return next()
  return res.status(401).json({ ok: false, error: 'UNAUTHORIZED' })
}

// --- API: 登入 ---
app.post('/api/login', (req, res) => {
  const code = (req.body?.code || '').trim()
  if (!code) return res.status(400).json({ ok: false, error: 'EMPTY_CODE' })
  if (!INVITE_CODES.includes(code)) return res.status(403).json({ ok: false, error: 'INVALID_CODE' })

  res.cookie(SESSION_COOKIE, { logged: true, ts: Date.now() }, {
    httpOnly: true,
    sameSite: 'lax',
    signed: true,
    maxAge: SESSION_TTL_MS
  })
  res.json({ ok: true })
})

// --- API: 登出 ---
app.post('/api/logout', (req, res) => {
  res.clearCookie(SESSION_COOKIE)
  res.json({ ok: true })
})

// --- API: 劇集資料夾清單 ---
app.get('/api/folders', authGuard, (req, res) => {
  try {
    if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true })
    const folders = fs.readdirSync(MEDIA_DIR)
      .filter(f => fs.statSync(path.join(MEDIA_DIR, f)).isDirectory())
    res.json({ ok: true, items: folders })
  } catch (e) {
    console.error(e)
    res.status(500).json({ ok: false, error: 'LIST_FAIL' })
  }
})

// --- API: 某資料夾的集數清單（顯示 1.mp4 ~ N.mp4） ---
app.get('/api/folder/:name', authGuard, (req, res) => {
  try {
    const folder = path.join(MEDIA_DIR, req.params.name)
    if (!fs.existsSync(folder)) return res.json({ ok: true, items: [] })

    const files = fs.readdirSync(folder)
      .filter(f => /\.(mp4|webm|mkv|mov)$/i.test(f))
      .map((name, idx) => {
        const stat = fs.statSync(path.join(folder, name))
        return { 
          name,  // 真實檔名
          displayName: `${idx + 1}.mp4`,  // 顯示名稱
          size: stat.size,
          mtime: stat.mtimeMs
        }
      })

    res.json({ ok: true, items: files })
  } catch (e) {
    console.error(e)
    res.status(500).json({ ok: false, error: 'LIST_FAIL' })
  }
})

// --- 串流端點 ---
app.get('/stream/:folder/:filename', authGuard, (req, res) => {
  const file = path.join(MEDIA_DIR, req.params.folder, req.params.filename)
  if (!fs.existsSync(file)) return res.status(404).end()

  const stat = fs.statSync(file)
  const fileSize = stat.size
  const range = req.headers.range
  const ext = path.extname(file).toLowerCase()
  const type = ext === '.mp4' ? 'video/mp4'
    : ext === '.webm' ? 'video/webm'
    : ext === '.mkv' ? 'video/x-matroska'
    : ext === '.mov' ? 'video/quicktime' : 'application/octet-stream'

  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range)
    const start = match ? parseInt(match[1], 10) : 0
    const end = match && match[2] ? parseInt(match[2], 10) : fileSize - 1
    const chunkSize = (end - start) + 1

    const fileStream = fs.createReadStream(file, { start, end })
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': type
    })
    fileStream.pipe(res)
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': type
    })
    fs.createReadStream(file).pipe(res)
  }
})

// --- 入口頁面 ---
app.get('/', (req, res) => {
  const target = isLoggedIn(req) ? 'app.html' : 'index.html'
  res.sendFile(path.join(__dirname, 'public', target))
})

app.get('/app', (req, res) => {
  if (!isLoggedIn(req)) return res.redirect('/')
  res.sendFile(path.join(__dirname, 'public', 'app.html'))
})

app.listen(PORT, () => {
  console.log(`Invite Video Portal running on http://localhost:${PORT}`)
  console.log(`Media directory: ${MEDIA_DIR}`)
})
