import { createCatalog } from './core.ts'
import { createMigrator } from './migrate.ts'
import { rawRecordsByKind } from './generated/catalog.ts'
import { currentVersion, migrationManifests } from './generated/migrations.ts'

// 浏览器/发布包入口：数据与迁移清单在构建期生成并内联，不依赖 node:fs。
export * from './core.ts'
export * from './migrate.ts'
export * from './registry.ts'
export { rawRecordsByKind } from './generated/catalog.ts'
export { currentVersion, migrationManifests } from './generated/migrations.ts'

const catalog = createCatalog(rawRecordsByKind)

export const allAssets = catalog.allAssets
export const getAsset = catalog.getAsset
export const getAssetByGameId = catalog.getAssetByGameId
export const getAssetByIdentifier = catalog.getAssetByIdentifier
export const getRole = catalog.getRole
export const getJob = catalog.getJob
export const getBuff = catalog.getBuff
export const getAction = catalog.getAction
export const getEntity = catalog.getEntity
export const listAssets = catalog.listAssets
export const listAllAssets = catalog.listAllAssets

const migrator = createMigrator(migrationManifests, currentVersion)

export const versions = migrator.versions
export const migrateRefs = migrator.migrateRefs
export const migrateJson = migrator.migrateJson
