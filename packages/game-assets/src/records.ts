import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASSET_KINDS } from './kinds.ts'
import type { AssetKind, AssetRecord } from './types.ts'

function findDataRoot(): string {
  const candidates = ['./data/game-assets/', '../../../data/game-assets/']
  for (const candidate of candidates) {
    const dir = fileURLToPath(new URL(candidate, import.meta.url))
    if (fs.existsSync(dir)) return dir
  }
  throw new Error('找不到 data/game-assets 目录；发布包应由构建脚本把数据复制到 dist/data/game-assets/')
}

const dataRoot = findDataRoot()

function readKind(kind: AssetKind): readonly AssetRecord[] {
  const dir = path.join(dataRoot, kind)
  if (!fs.existsSync(dir)) return Object.freeze([])
  const files = fs.readdirSync(dir).filter((file) => file.endsWith('.json')).sort()
  return Object.freeze(
    files.map((file) => {
      const key = file.slice(0, -'.json'.length)
      const record = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as AssetRecord
      if (record === null || typeof record !== 'object' || Array.isArray(record)) {
        throw new Error(`${kind}/${file} 必须是单条素材的 JSON 对象`)
      }
      if (record.key !== key) {
        throw new Error(`${kind}/${file} 的 key 字段（${String(record.key)}）与文件名不一致`)
      }
      return record
    }),
  )
}

/** 目录里的全部原始记录，按素材类别与文件名（key）排序。 */
export const rawRecordsByKind: Record<AssetKind, readonly AssetRecord[]> = Object.freeze({
  role: readKind('role'),
  job: readKind('job'),
  buff: readKind('buff'),
  action: readKind('action'),
  entity: readKind('entity'),
  indicator: readKind('indicator'),
}) as Record<AssetKind, readonly AssetRecord[]>
