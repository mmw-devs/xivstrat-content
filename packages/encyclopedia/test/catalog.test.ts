import assert from 'node:assert/strict'
import test from 'node:test'
import { listAllAssets } from '@xivstrat/game-assets'
import { authoredEntries, compileEntries } from '../src/index.ts'

test('素材目录的 99 条素材生成 95 条基础词条，4 条无名素材不自动生成', () => {
  const assets = listAllAssets()
  assert.equal(assets.length, 99)

  const { entries, issues } = compileEntries({ assets })
  assert.deepEqual(issues, [])
  assert.equal(entries.length, 95)
  assert.equal(entries.filter((entry) => entry.origin === 'catalog').length, 95)

  for (const id of ['role:boss', 'role:enemy_level1', 'entity:061712', 'entity:061707']) {
    assert.equal(entries.some((entry) => entry.id === id), false, id)
  }
})

test('状态 215520 的基础词条保留目录里的名称与说明', () => {
  const { entries } = compileEntries({ assets: listAllAssets() })
  const entry = entries.find((item) => item.id === 'buff:215520')
  assert.ok(entry)
  assert.equal(entry.title, '伤害降低')
  assert.equal(entry.origin, 'catalog')
  assert.deepEqual(entry.asset, { kind: 'buff', id: '215520' })
  assert.deepEqual(entry.body, [[{ type: 'text', text: '攻击所造成的伤害降低' }]])
})

test('当前手工词条与素材目录合起来没有错误', () => {
  const { entries, issues } = compileEntries({
    assets: listAllAssets(),
    drafts: authoredEntries,
  })
  assert.deepEqual(
    issues.filter((issue) => issue.severity === 'error'),
    [],
  )
  assert.ok(entries.length >= 95)
})
