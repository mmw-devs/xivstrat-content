import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ASSET_KINDS,
  rawRecordsByKind,
} from '../src/audit.ts'
import type { AssetKind } from '../src/types.ts'
import {
  compareCoverage,
  defaultLegacyRoot,
  scanLegacy,
} from '../scripts/legacy.ts'

test('旧项目覆盖核对：当前目录覆盖旧项目出现的全部标识', (t) => {
  const expected = scanLegacy(defaultLegacyRoot())
  if (!expected) {
    t.skip('未找到旧项目源码')
    return
  }

  assert.equal(expected.role.length, 17)
  assert.equal(expected.job.length, 27)
  assert.equal(expected.buff.length, 52)
  assert.equal(expected.action.length, 1)
  assert.equal(expected.entity.length, 17)
  assert.equal(expected.indicator.length, 21)

  const actual = Object.fromEntries(
    ASSET_KINDS.map((kind) => [kind, rawRecordsByKind[kind].map((record) => record.key)]),
  ) as unknown as Record<AssetKind, readonly string[]>

  const mismatches = compareCoverage(expected, actual)
  assert.deepEqual(mismatches.flatMap((mismatch) => mismatch.missing), [])
  assert.deepEqual(mismatches.flatMap((mismatch) => mismatch.extra), [])
})
