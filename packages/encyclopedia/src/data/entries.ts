import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { EntryDraft } from '../types.ts'

/**
 * 手工维护的词条草稿。
 *
 * 权威源文件是 `authored-entries.json`，图形编辑器与手工编辑都只改这份 JSON；
 * 这个模块负责把它读成带类型的 EntryDraft 数组。构建产物和浏览页仍是派生数据，不要手改。
 */
export const AUTHORED_ENTRIES_FILE = fileURLToPath(
  new URL('./authored-entries.json', import.meta.url),
)

/** 每次调用都重新读文件，供需要检查最新磁盘内容的脚本或编辑器使用。 */
export function readAuthoredEntries(): readonly EntryDraft[] {
  const parsed: unknown = JSON.parse(fs.readFileSync(AUTHORED_ENTRIES_FILE, 'utf8'))
  if (!Array.isArray(parsed)) {
    throw new Error('authored-entries.json 必须是词条草稿数组')
  }
  return parsed as readonly EntryDraft[]
}

export const authoredEntries: readonly EntryDraft[] = readAuthoredEntries()
