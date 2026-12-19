import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  AUTHORED_ENTRIES_ROOT,
  readAuthoredEntries,
} from '../src/entries.ts'

function withTempRoot(run: (root: string) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'encyclopedia-entries-'))
  try {
    const root = path.join(dir, 'encyclopedia')
    fs.cpSync(AUTHORED_ENTRIES_ROOT, root, { recursive: true })
    run(root)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('逐条词条文件：id 必须与路径一致，且同一 id 不能出现在两个文件', () => {
  withTempRoot((root) => {
    const file = path.join(root, 'entries/concept/bait.json')
    const draft = JSON.parse(fs.readFileSync(file, 'utf8')) as { id: string }
    draft.id = 'concept:not-bait'
    fs.writeFileSync(file, `${JSON.stringify(draft, null, 2)}\n`)
    assert.throws(() => readAuthoredEntries(root), /与路径不一致/)
  })

  withTempRoot((root) => {
    const override = path.join(root, 'overrides/buff/215020.json')
    const duplicate = path.join(root, 'entries/buff/215020.json')
    fs.mkdirSync(path.dirname(duplicate), { recursive: true })
    fs.copyFileSync(override, duplicate)
    assert.throws(() => readAuthoredEntries(root), /重复出现/)
  })
})
