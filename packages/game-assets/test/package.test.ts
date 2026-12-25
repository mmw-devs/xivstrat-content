import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import {
  allAssets,
  currentVersion,
  getAsset,
  getAssetByIdentifier,
  listAllAssets,
  migrateJson,
  migrateRefs,
  migrationManifests,
} from '@mmw-devs/xivstrat-reference'

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distRoot = path.join(packageRoot, 'dist')

test('发布入口可直接查询构建期内联的数据，不需要源码读盘', () => {
  assert.equal(currentVersion, '0.4.0')
  assert.equal(allAssets.length, 135)
  assert.equal(listAllAssets().length, allAssets.filter((asset) => asset.status === 'active').length)
  const role = getAsset('role', 'tank')
  assert.equal(role?.name, 'T')
  assert.equal(getAssetByIdentifier('role:tank')?.key, 'tank')
  assert.equal(migrationManifests.length, 2)
})

test('当前版本迁移是幂等的；没有历史路径时返回可读问题', () => {
  assert.deepEqual(migrateRefs(['role:tank'], { fromVersion: currentVersion }), {
    refs: ['role:tank'],
    changes: [],
    issues: [],
  })
  const unknown = migrateRefs(['role:tank'], { fromVersion: '0.2.0' })
  assert.deepEqual(unknown.refs, ['role:tank'])
  assert.equal(unknown.issues[0]?.code, 'unknown-version')
  const json = migrateJson({ ref: 'role:tank', nested: ['role:none'] }, { fromVersion: currentVersion })
  assert.equal(json.value.ref, 'role:tank')
  assert.deepEqual(json.issues, [])
})

test('发布入口的模块图不依赖任何 node: 内置模块', () => {
  const visited = new Set<string>()
  const queue = [path.join(distRoot, 'public.js')]
  const importPattern = /(?:from\s*|import\s*\(\s*)['"](\.[^'"]+)['"]/gu
  while (queue.length > 0) {
    const file = queue.pop() as string
    if (visited.has(file)) continue
    visited.add(file)
    const source = fs.readFileSync(file, 'utf8')
    assert.ok(!/from\s*['"]node:/.test(source), `${path.relative(distRoot, file)} 引入了 node: 模块`)
    assert.ok(!/import\s*\(\s*['"]node:/.test(source), `${path.relative(distRoot, file)} 动态引入了 node: 模块`)
    for (const match of source.matchAll(importPattern)) {
      const specifier = match[1] as string
      const resolved = path.resolve(path.dirname(file), specifier)
      assert.ok(fs.existsSync(resolved), `${path.relative(distRoot, file)} 的导入不存在：${specifier}`)
      queue.push(resolved)
    }
  }
  assert.ok(visited.size > 3)
})

test('发布包 registry.json 与迁移清单记录当前版本', () => {
  const registry = JSON.parse(fs.readFileSync(path.join(distRoot, 'registry.json'), 'utf8')) as {
    formatVersion: number
    package: string
    version: string
    assets: unknown[]
  }
  assert.equal(registry.formatVersion, 1)
  assert.equal(registry.package, '@mmw-devs/xivstrat-reference')
  assert.equal(registry.version, currentVersion)
  assert.equal(registry.assets.length, 135)
  const migrations = JSON.parse(fs.readFileSync(path.join(distRoot, 'migrations.json'), 'utf8')) as {
    currentVersion: string
    manifests: unknown[]
  }
  assert.equal(migrations.currentVersion, currentVersion)
  assert.equal(migrations.manifests.length, migrationManifests.length)
})
