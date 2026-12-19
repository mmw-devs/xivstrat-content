import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  ASSET_KIND_LABELS,
  ASSET_KINDS,
  auditCatalog,
  rawRecordsByKind,
  type CatalogIssue,
} from '../src/audit.ts'
import type { AssetKind } from '../src/types.ts'
import { DEFAULT_ASSET_BASE_URL, resolveAssetUrl } from '../src/url.ts'
import { compareCoverage, defaultLegacyRoot, scanLegacy } from './legacy.ts'

function issueTarget(issue: CatalogIssue): string {
  const kindLabel = ASSET_KIND_LABELS[issue.kind]
  const suffix = issue.id ? ` ${issue.id}` : ''
  return `${kindLabel}（${issue.kind}）${suffix}`
}

function reportDataAudit(): boolean {
  const issues = auditCatalog()
  const errors = issues.filter((issue) => issue.severity === 'error')
  const warnings = issues.filter((issue) => issue.severity === 'warning')

  console.log('数据字段检查')
  if (issues.length === 0) {
    console.log('  通过：没有发现错误或提醒。')
  } else {
    for (const issue of issues) {
      const label = issue.severity === 'error' ? '错误' : '提醒'
      console.log(`  [${label}] ${issueTarget(issue)}：${issue.message}`)
    }
  }

  const total = ASSET_KINDS.reduce((sum, kind) => sum + rawRecordsByKind[kind].length, 0)
  console.log(`  共 ${total} 条素材，${errors.length} 个错误，${warnings.length} 个提醒。`)
  return errors.length === 0
}

function reportLegacyCoverage(legacyRoot: string): boolean {
  console.log(`\n旧项目覆盖核对（${legacyRoot}）`)

  const expected = scanLegacy(legacyRoot)
  if (!expected) {
    console.log('  未找到旧项目源码，跳过覆盖核对。')
    return true
  }

  const actual = Object.fromEntries(
    ASSET_KINDS.map((kind) => [kind, rawRecordsByKind[kind].map((record) => record.id)]),
  ) as unknown as Record<AssetKind, readonly string[]>
  const mismatches = compareCoverage(expected, actual)

  let hasErrors = false
  for (const mismatch of mismatches) {
    const label = `${ASSET_KIND_LABELS[mismatch.kind]}（${mismatch.kind}）`
    if (mismatch.missing.length === 0 && mismatch.extra.length === 0) {
      console.log(`  ${label}：${mismatch.actualCount}/${mismatch.expectedCount} 条，一致`)
      continue
    }
    console.log(
      `  ${label}：旧项目 ${mismatch.expectedCount} 条，目录 ${mismatch.actualCount} 条`,
    )
    if (mismatch.missing.length > 0) {
      hasErrors = true
      console.log(`    缺少：${mismatch.missing.join('、')}`)
    }
    if (mismatch.extra.length > 0) {
      console.log(`    多出：${mismatch.extra.join('、')}`)
    }
  }

  return !hasErrors
}

async function requestStatus(url: string, method: 'HEAD' | 'GET'): Promise<number> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10_000)
  try {
    const response = await fetch(url, {
      method,
      headers: method === 'GET' ? { Range: 'bytes=0-0' } : undefined,
      redirect: 'follow',
      signal: controller.signal,
    })
    await response.body?.cancel()
    return response.status
  } finally {
    clearTimeout(timer)
  }
}

async function probeIcon(url: string): Promise<number | string> {
  try {
    let status = await requestStatus(url, 'HEAD')
    if (status === 405 || status === 501) {
      status = await requestStatus(url, 'GET')
    }
    return status
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next
      next += 1
      if (index >= items.length) return
      results[index] = await fn(items[index] as T)
    }
  })
  await Promise.all(workers)
  return results
}

async function reportOnlineIcons(baseUrl: string): Promise<boolean> {
  console.log('\n在线图标检查')
  const targets = new Map<string, string>()

  for (const kind of ASSET_KINDS) {
    for (const record of rawRecordsByKind[kind]) {
      for (const icon of record.icons) {
        const url = resolveAssetUrl(icon, baseUrl)
        if (!targets.has(url)) {
          targets.set(url, `${ASSET_KIND_LABELS[kind]}（${kind}） ${record.id}`)
        }
      }
    }
  }

  const entries = [...targets.entries()]
  console.log(`  基础地址：${baseUrl}，共 ${entries.length} 个唯一图片地址。`)

  const results = await mapLimit(entries, 8, async ([url, label]) => {
    const status = await probeIcon(url)
    return { url, label, status }
  })

  const failures = results.filter(
    (result) => typeof result.status !== 'number' || result.status < 200 || result.status >= 300,
  )

  if (failures.length === 0) {
    console.log(`  通过：${entries.length} 个图片地址全部可访问。`)
    return true
  }

  console.log(`  失败：${failures.length} 个图片地址不可访问。`)
  for (const failure of failures) {
    console.log(`    [${failure.status}] ${failure.label}\n      ${failure.url}`)
  }
  return false
}

function printHelp(): void {
  console.log(`用法：node scripts/check.ts [选项]

选项：
  --online             同时请求每个图标地址，报告不可访问的地址（需要联网）
  --legacy-root <路径> 指定旧项目根目录（默认自动定位到当前仓库根目录）
  --help               显示这段说明`)
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    printHelp()
    return
  }

  const online = args.includes('--online')
  let legacyRoot = defaultLegacyRoot()
  const rootFlagIndex = args.indexOf('--legacy-root')
  if (rootFlagIndex !== -1) {
    const value = args[rootFlagIndex + 1]
    if (!value) {
      console.error('--legacy-root 需要一个路径')
      process.exitCode = 2
      return
    }
    legacyRoot = path.resolve(value)
  }

  let hasErrors = false

  if (!reportDataAudit()) hasErrors = true

  try {
    if (!reportLegacyCoverage(legacyRoot)) hasErrors = true
  } catch (error) {
    console.log(`  核对失败：${error instanceof Error ? error.message : String(error)}`)
    hasErrors = true
  }

  if (online) {
    const baseUrl = process.env.GAME_ASSETS_BASE_URL ?? DEFAULT_ASSET_BASE_URL
    if (!(await reportOnlineIcons(baseUrl))) hasErrors = true
  }

  process.exitCode = hasErrors ? 1 : 0
}

const entryUrl = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : ''
if (entryUrl === import.meta.url) {
  await main()
}
