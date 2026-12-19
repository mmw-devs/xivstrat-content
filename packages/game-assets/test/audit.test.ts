import assert from 'node:assert/strict'
import test from 'node:test'
import { auditCatalog, rawRecordsByKind } from '../src/audit.ts'
import type { AssetKind, AssetRecord } from '../src/types.ts'

test('目录自检：结构没有错误，已知缺口被列为提醒', () => {
  const issues = auditCatalog()
  const errors = issues.filter((issue) => issue.severity === 'error')
  assert.deepEqual(errors, [])

  const keys = issues.map((issue) => `${issue.kind}:${issue.id}:${issue.code}`)
  assert.ok(keys.includes('role:boss:empty-name'))
  assert.ok(keys.includes('role:enemy_level1:empty-name'))
  assert.ok(keys.includes('entity:061712:empty-name'))
  assert.ok(keys.includes('entity:061707:empty-name'))
  assert.ok(keys.includes('buff:214152:absolute-url'))
  assert.ok(keys.includes('buff:214152:placeholder-icon'))
})

test('目录自检能发现重复标识和空字段', () => {
  const records: Record<AssetKind, readonly AssetRecord[]> = {
    role: [
      { id: 'same', name: '甲', icons: ['pixi/role/any.png'] },
      { id: 'same', name: '', icons: [] },
      { id: 'same', name: '乙', icons: [''] },
    ],
    job: [],
    buff: [],
    action: [],
    entity: [],
  }

  const issues = auditCatalog(records)
  const codes = issues.map((issue) => issue.code)
  assert.ok(codes.includes('duplicate-id'))
  assert.ok(codes.includes('missing-name'))
  assert.ok(codes.includes('missing-icons'))
  assert.ok(codes.includes('empty-icon'))
})

test('各类原始记录数量', () => {
  assert.equal(rawRecordsByKind.role.length, 17)
  assert.equal(rawRecordsByKind.job.length, 27)
  assert.equal(rawRecordsByKind.buff.length, 52)
  assert.equal(rawRecordsByKind.action.length, 1)
  assert.equal(rawRecordsByKind.entity.length, 2)
})
