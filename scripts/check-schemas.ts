import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Ajv from 'ajv'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function listJsonFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  const files: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listJsonFiles(full))
    else if (entry.isFile() && entry.name.endsWith('.json')) files.push(full)
  }
  return files
}

const ajv = new Ajv({ allErrors: true, strict: false })
const validators = [
  {
    schema: readJson(path.join(ROOT, 'schemas/asset-record.schema.json')),
    dir: path.join(ROOT, 'data/game-assets'),
  },
  {
    schema: readJson(path.join(ROOT, 'schemas/entry-draft.schema.json')),
    dir: path.join(ROOT, 'data/encyclopedia'),
  },
].map(({ schema, dir }) => ({ validate: ajv.compile(schema), dir }))

let count = 0
let invalid = 0
for (const { validate, dir } of validators) {
  for (const file of listJsonFiles(dir)) {
    count += 1
    if (!validate(readJson(file))) {
      invalid += 1
      for (const error of validate.errors ?? []) {
        const location = error.instancePath === '' ? '(根)' : error.instancePath
        console.error(`${path.relative(ROOT, file)} ${location}: ${error.message ?? '不符合结构定义'}`)
      }
    }
  }
}

if (invalid > 0) {
  console.error(`结构校验失败：${invalid}/${count} 个文件不符合 schemas/ 中的定义。`)
  process.exitCode = 1
} else {
  console.log(`结构校验通过：${count} 个数据文件符合 schemas/ 中的定义。`)
}
