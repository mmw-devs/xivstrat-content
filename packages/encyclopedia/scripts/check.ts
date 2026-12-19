import process from 'node:process'
import { listAllAssets } from '@mmw-devs/xivstrat-reference'
import { authoredEntries, compileEntries } from '../src/index.ts'
import type { EntryIssue } from '../src/types.ts'

function formatIssue(issue: EntryIssue): string {
  const where = issue.entryId ? `${issue.entryId}：` : ''
  return `[${issue.severity === 'error' ? '错误' : '提醒'}] ${where}${issue.message}`
}

const assets = listAllAssets()
const { entries, issues } = compileEntries({ assets, drafts: authoredEntries })
const catalogEntries = entries.filter((entry) => entry.origin === 'catalog').length
const authoredCount = entries.length - catalogEntries
const errors = issues.filter((issue) => issue.severity === 'error')
const warnings = issues.filter((issue) => issue.severity === 'warning')

console.log('百科词条检查')
console.log(
  `  素材目录：${assets.length} 条素材；词条：${entries.length} 条（素材生成 ${catalogEntries} 条，人工 ${authoredCount} 条）`,
)

const linkedKeys = new Set(
  entries.flatMap((entry) =>
    entry.asset ? [`${entry.asset.kind}:${entry.asset.key}`] : [],
  ),
)
const unlinked = assets.filter(
  (asset) => !linkedKeys.has(`${asset.kind}:${asset.key}`),
)
if (unlinked.length > 0) {
  console.log(
    `  尚未生成词条的素材：${unlinked.length} 条（${unlinked
      .map((asset) => `${asset.kind}:${asset.key}`)
      .join('、')}）`,
  )
}

for (const issue of issues) console.log(`  ${formatIssue(issue)}`)
console.log(`  共 ${errors.length} 个错误，${warnings.length} 个提醒。`)

if (errors.length > 0) process.exitCode = 1
