import assert from 'node:assert/strict'
import test from 'node:test'
import { listAllAssets } from '@mmw-devs/xivstrat-reference'
import { authoredEntries, compileEntries } from '../src/index.ts'
import { assetEntryId } from '../src/helpers.ts'

test('素材目录只为基础词条里有名称的素材生成词条，无名素材不自动生成', () => {
  const assets = listAllAssets()
  assert.ok(assets.length > 0)

  const { entries, issues } = compileEntries({ assets })
  assert.deepEqual(issues, [])

  const named = assets.filter((asset) => asset.name.trim() !== '')
  assert.equal(entries.filter((entry) => entry.origin === 'catalog').length, named.length)

  for (const asset of assets.filter((item) => item.name.trim() === '')) {
    const id = assetEntryId(asset.kind, asset.key)
    assert.equal(entries.some((entry) => entry.id === id), false, id)
  }
})

test('状态 215520 的基础词条保留目录里的名称与说明', () => {
  const { entries } = compileEntries({ assets: listAllAssets() })
  const entry = entries.find((item) => item.id === 'buff:215520')
  assert.ok(entry)
  assert.equal(entry.title, '伤害降低')
  assert.equal(entry.origin, 'catalog')
  assert.deepEqual(entry.asset, { kind: 'buff', key: '215520' })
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
  assert.ok(entries.length > 0)
})
