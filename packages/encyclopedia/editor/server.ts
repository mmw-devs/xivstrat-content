import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Asset } from '@mmw-devs/xivstrat-reference'
import { listAllAssets } from '@mmw-devs/xivstrat-reference'
import { compileEntries } from '../src/compile.ts'
import {
  AUTHORED_ENTRIES_ROOT,
  readAuthoredEntries,
  readAuthoredEntryFiles,
  removeAuthoredEntryFile,
  resolveAuthoredEntryRelativePath,
  writeAuthoredEntryFile,
} from '../src/entries.ts'
import type { Entry, EntryDraft, EntryIssue } from '../src/types.ts'

const PUBLIC_DIR = fileURLToPath(new URL('./public', import.meta.url))
const SOURCE_LABEL = 'data/encyclopedia/'
const MAX_BODY_BYTES = 2 * 1024 * 1024

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
}

export interface EditorServerOptions {
  /** 测试或多工作区时替换词条目录；默认使用仓库根 data/encyclopedia/。 */
  entriesRoot?: string
}

function compile(drafts: readonly EntryDraft[]) {
  const assets = listAllAssets()
  return {
    assets,
    ...compileEntries({ assets, drafts }),
  }
}

function errorsOf(issues: readonly EntryIssue[]): readonly EntryIssue[] {
  return issues.filter((issue) => issue.severity === 'error')
}

function payload(
  drafts: readonly EntryDraft[],
  entries: readonly Entry[],
  catalogEntries: readonly Entry[],
  assets: readonly Asset[],
  issues: readonly EntryIssue[],
) {
  return {
    drafts,
    entries,
    catalogEntries,
    assets: assets.map((asset) => ({
      kind: asset.kind,
      key: asset.key,
      name: asset.name,
      description: asset.description ?? '',
    })),
    issues,
    sourceFile: SOURCE_LABEL,
  }
}

function fullPayload(root: string) {
  const drafts = readAuthoredEntries(root)
  const assets = listAllAssets()
  const compiled = compileEntries({ assets, drafts })
  const catalog = compileEntries({ assets, drafts: [] })
  return payload(drafts, compiled.entries, catalog.entries, assets, compiled.issues)
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_BODY_BYTES) {
      throw Object.assign(new Error('请求体过大'), { statusCode: 413 })
    }
    chunks.push(buffer)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (raw.trim() === '') return {}
  try {
    return JSON.parse(raw)
  } catch {
    throw Object.assign(new Error('请求体不是合法 JSON'), { statusCode: 400 })
  }
}

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): boolean {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  let relative: string
  if (pathname === '/' || pathname === '/index.html') relative = 'index.html'
  else if (pathname === '/styles.css') relative = 'styles.css'
  else if (pathname === '/app.js') relative = 'app.js'
  else if (pathname === '/favicon.ico') {
    res.writeHead(204)
    res.end()
    return true
  } else return false

  const file = path.join(PUBLIC_DIR, relative)
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Not found')
    return true
  }
  const data = fs.readFileSync(file)
  res.writeHead(200, {
    'content-type': CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
    'content-length': data.length,
  })
  if (req.method === 'HEAD') res.end()
  else res.end(data)
  return true
}

export function createEditorServer(options: EditorServerOptions = {}): http.Server {
  const entriesRoot = options.entriesRoot ?? AUTHORED_ENTRIES_ROOT

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const { pathname } = url

    try {
      if (serveStatic(req, res, pathname)) return

      if (req.method === 'GET' && pathname === '/api/data') {
        sendJson(res, 200, fullPayload(entriesRoot))
        return
      }

      if (req.method === 'POST' && pathname === '/api/validate') {
        const body = await readJsonBody(req)
        if (!isRecord(body) || !Array.isArray(body.drafts)) {
          sendJson(res, 400, { error: 'drafts 必须是数组' })
          return
        }
        const drafts = body.drafts as readonly EntryDraft[]
        const assets = listAllAssets()
        const result = compileEntries({ assets, drafts })
        sendJson(res, 200, { entries: result.entries, issues: result.issues })
        return
      }

      if (req.method === 'PUT' && pathname === '/api/entry') {
        const body = await readJsonBody(req)
        if (!isRecord(body) || !isRecord(body.draft) || typeof body.draft.id !== 'string') {
          sendJson(res, 400, { error: '缺少词条草稿或词条 id' })
          return
        }
        const draft = body.draft as unknown as EntryDraft
        const files = readAuthoredEntryFiles(entriesRoot)
        const existing = files.find((item) => item.draft.id === draft.id)
        const drafts = files.map((item) => item.draft)
        if (existing === undefined) drafts.push(draft)
        else drafts[drafts.indexOf(existing.draft)] = draft
        const assets = listAllAssets()
        const result = compileEntries({ assets, drafts })
        const errors = errorsOf(result.issues)
        if (errors.length > 0) {
          sendJson(res, 422, {
            ok: false,
            issues: result.issues,
            error: `存在 ${errors.length} 个错误，未保存`,
          })
          return
        }
        let relativePath: string
        try {
          relativePath =
            existing?.relativePath ??
            resolveAuthoredEntryRelativePath(draft, (kind, key) =>
              assets.some((asset) => asset.kind === kind && asset.key === key),
            )
        } catch (error) {
          sendJson(res, 422, {
            ok: false,
            issues: result.issues,
            error: error instanceof Error ? error.message : String(error),
          })
          return
        }
        writeAuthoredEntryFile(entriesRoot, relativePath, draft)
        sendJson(res, 200, { ok: true, ...fullPayload(entriesRoot) })
        return
      }

      if (req.method === 'DELETE' && pathname === '/api/entry') {
        const id = url.searchParams.get('id') ?? ''
        const files = readAuthoredEntryFiles(entriesRoot)
        const target = files.find((item) => item.draft.id === id)
        if (target === undefined) {
          sendJson(res, 404, { error: `未找到手工词条：${id}` })
          return
        }
        const drafts = files.filter((item) => item !== target).map((item) => item.draft)
        const assets = listAllAssets()
        const result = compileEntries({ assets, drafts })
        const errors = errorsOf(result.issues)
        if (errors.length > 0) {
          sendJson(res, 422, {
            ok: false,
            issues: result.issues,
            error: `删除后会产生 ${errors.length} 个错误，未删除`,
          })
          return
        }
        removeAuthoredEntryFile(entriesRoot, target.relativePath)
        sendJson(res, 200, { ok: true, ...fullPayload(entriesRoot) })
        return
      }

      sendJson(res, 404, { error: '接口不存在' })
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode ?? 500
      if (statusCode >= 500) console.error(error)
      sendJson(res, statusCode, {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  })
}

const isCli =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isCli) {
  const port = Number(process.env.ENCYCLOPEDIA_EDITOR_PORT ?? 4310)
  const server = createEditorServer()
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`端口 ${port} 已被占用；可设置 ENCYCLOPEDIA_EDITOR_PORT 换一个端口。`)
    } else {
      console.error(error)
    }
    process.exitCode = 1
  })
  server.listen(port, '127.0.0.1', () => {
    console.log(`百科词条编辑器已启动：http://127.0.0.1:${port}`)
    console.log(`数据源：${SOURCE_LABEL}`)
    console.log('按 Ctrl+C 停止。')
  })
}
