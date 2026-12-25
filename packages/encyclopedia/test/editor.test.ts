import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createEditorServer } from '../editor/server.ts'
import {
  AUTHORED_ENTRIES_ROOT,
  readAuthoredEntries,
  readAuthoredEntryFiles,
} from '../src/entries.ts'
import type { Entry, EntryDraft, EntryIssue } from '../src/types.ts'

interface EditorData {
  drafts: EntryDraft[]
  entries: Entry[]
  catalogEntries: Entry[]
  issues: EntryIssue[]
  sourceFile: string
  ok?: boolean
}

async function withServer(run: (baseUrl: string, entriesRoot: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'encyclopedia-editor-'))
  const entriesRoot = path.join(dir, 'encyclopedia')
  fs.cpSync(AUTHORED_ENTRIES_ROOT, entriesRoot, { recursive: true })
  const server = createEditorServer({ entriesRoot })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert(address && typeof address === 'object')
  try {
    await run(`http://127.0.0.1:${address.port}`, entriesRoot)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('编辑器服务提供词条数据、静态页面并校验草稿', async () => {
  await withServer(async (baseUrl, entriesRoot) => {
    assert.equal(readAuthoredEntryFiles(entriesRoot).length, 22)
    assert.equal(fs.existsSync(path.join(entriesRoot, 'authored-entries.json')), false)

    const dataResponse = await fetch(`${baseUrl}/api/data`)
    assert.equal(dataResponse.status, 200)
    const data = (await dataResponse.json()) as EditorData
    assert.equal(data.drafts.length, 22)
    assert.equal(data.entries.length, 150)
    assert.equal(data.catalogEntries.length, 131)
    assert.equal(data.issues.length, 0)
    assert.equal(data.sourceFile, 'data/encyclopedia/')
    assert.equal(data.drafts.find((draft) => draft.id === 'buff:215020')?.body !== undefined, true)

    const page = await fetch(`${baseUrl}/`)
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') ?? '', /text\/html/)
    assert.match(await page.text(), /百科词条编辑器/)
    assert.equal((await fetch(`${baseUrl}/app.js`)).status, 200)
    assert.equal((await fetch(`${baseUrl}/favicon.ico`)).status, 204)

    const valid = await fetch(`${baseUrl}/api/validate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ drafts: data.drafts }),
    })
    assert.equal(valid.status, 200)
    assert.equal(((await valid.json()) as { issues: EntryIssue[] }).issues.length, 0)

    const missing = await fetch(`${baseUrl}/api/validate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ drafts: [{ id: 'concept:broken', title: '坏引用', body: [[{ type: 'ref', target: 'concept:missing' }]] }] }),
    })
    assert.equal(missing.status, 200)
    const missingBody = (await missing.json()) as { issues: EntryIssue[] }
    assert(missingBody.issues.some((issue) => issue.code === 'unresolved-ref'))
  })
})

test('编辑器服务按单条文件保存、拒绝非法修改并可删除手工词条', async () => {
  await withServer(async (baseUrl, entriesRoot) => {
    const draft = {
      id: 'concept:editor-smoke',
      title: '编辑器测试词条',
      aliases: ['测试别名'],
      body: [[{ type: 'text', text: '测试正文' }]],
    }
    const put = await fetch(`${baseUrl}/api/entry`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ draft }),
    })
    assert.equal(put.status, 200)
    const saved = (await put.json()) as EditorData
    assert.equal(saved.ok, true)
    assert(saved.entries.some((entry) => entry.id === draft.id && entry.title === draft.title))
    const savedFile = path.join(entriesRoot, 'entries/concept/editor-smoke.json')
    assert.equal(fs.existsSync(savedFile), true)
    assert.equal((JSON.parse(fs.readFileSync(savedFile, 'utf8')) as EntryDraft).id, draft.id)
    assert.equal(readAuthoredEntries(entriesRoot).length, 23)
    assert(readAuthoredEntries(entriesRoot).some((entry) => entry.id === draft.id))

    const broken = { ...draft, id: 'concept:editor-broken', title: '坏引用', body: [[{ type: 'ref', target: 'concept:missing' }]] }
    const rejected = await fetch(`${baseUrl}/api/entry`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ draft: broken }),
    })
    assert.equal(rejected.status, 422)
    const rejectedBody = (await rejected.json()) as { ok: boolean }
    assert.equal(rejectedBody.ok, false)
    assert.equal(readAuthoredEntries(entriesRoot).length, 23)
    assert.equal(fs.existsSync(path.join(entriesRoot, 'entries/concept/editor-broken.json')), false)
    assert(!readAuthoredEntries(entriesRoot).some((entry) => entry.id === broken.id))

    const remove = await fetch(`${baseUrl}/api/entry?id=${encodeURIComponent(draft.id)}`, { method: 'DELETE' })
    assert.equal(remove.status, 200)
    const removed = (await remove.json()) as EditorData
    assert.equal(removed.ok, true)
    assert(!removed.drafts.some((entry) => entry.id === draft.id))
    assert.equal(fs.existsSync(savedFile), false)
    assert.equal(readAuthoredEntries(entriesRoot).length, 22)
    assert.equal((await fetch(`${baseUrl}/api/entry?id=missing`, { method: 'DELETE' })).status, 404)
    assert.equal((await fetch(`${baseUrl}/api/nope`)).status, 404)
  })
})

test('编辑器服务覆盖素材词条时留在 overrides 目录', async () => {
  await withServer(async (baseUrl, entriesRoot) => {
    const files = readAuthoredEntryFiles(entriesRoot)
    const existing = files.find((item) => item.relativePath === 'overrides/buff/215020.json')
    assert(existing)
    const updated = { ...existing.draft, title: '测试覆盖标题' }
    const put = await fetch(`${baseUrl}/api/entry`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ draft: updated }),
    })
    assert.equal(put.status, 200)
    const saved = (await put.json()) as EditorData
    assert.equal(saved.ok, true)
    assert.equal(saved.drafts.find((draft) => draft.id === updated.id)?.title, updated.title)
    assert.equal(fs.existsSync(path.join(entriesRoot, 'overrides/buff/215020.json')), true)
    assert.equal(fs.existsSync(path.join(entriesRoot, 'entries/buff/215020.json')), false)
    assert.equal(readAuthoredEntries(entriesRoot).length, 22)
  })
})
