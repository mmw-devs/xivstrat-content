import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { listAllAssets } from '@mmw-devs/xivstrat-reference'
import { authoredEntries, compileEntries } from '../src/index.ts'
import type { CompiledEncyclopediaData, EntryIssue } from '../src/types.ts'

const scriptUrl = import.meta.url
const outDir = fileURLToPath(new URL('../dist', scriptUrl))
const outFile = path.join(outDir, 'encyclopedia.json')

export function buildEncyclopediaData(): { data: CompiledEncyclopediaData; errors: readonly EntryIssue[] } {
  const { entries, issues } = compileEntries({ assets: listAllAssets(), drafts: authoredEntries })
  const errors = issues.filter((issue) => issue.severity === 'error')
  const data: CompiledEncyclopediaData = {
    formatVersion: 1,
    generator: 'packages/encyclopedia/scripts/build-data.ts',
    entries,
  }
  return { data, errors }
}

function serialize(data: CompiledEncyclopediaData): string {
  return `${JSON.stringify(data, null, 2)}\n`
}

function isCli(): boolean {
  return process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(scriptUrl)
}

if (isCli()) {
  const { data, errors } = buildEncyclopediaData()
  if (errors.length > 0) {
    for (const issue of errors) console.error(`[错误] ${issue.entryId ? `${issue.entryId}：` : ''}${issue.message}`)
    console.error(`百科数据构建失败：${errors.length} 个错误，未写出 dist/encyclopedia.json。`)
    process.exitCode = 1
  } else {
    const text = serialize(data)
    if (process.argv.includes('--check')) {
      if (!fs.existsSync(outFile)) {
        console.error('dist/encyclopedia.json 不存在；请先运行 node scripts/build-data.ts。')
        process.exitCode = 1
      } else if (fs.readFileSync(outFile, 'utf8') !== text) {
        console.error('dist/encyclopedia.json 与源数据的重新生成结果不一致；请重新运行 node scripts/build-data.ts。')
        process.exitCode = 1
      } else {
        console.log(`dist/encyclopedia.json 与重新生成结果一致（${data.entries.length} 条词条）。`)
      }
    } else {
      fs.mkdirSync(outDir, { recursive: true })
      fs.writeFileSync(outFile, text, 'utf8')
      console.log(`已生成 dist/encyclopedia.json（${data.entries.length} 条词条，0 个错误）`)
    }
  }
}
