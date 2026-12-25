import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ASSET_KIND_LABELS,
  ASSET_KINDS,
  auditCatalog,
  rawRecordsByKind,
  type CatalogIssue,
} from '../src/audit.ts'
import type { AssetKind, AssetRecord } from '../src/types.ts'
import { DEFAULT_ASSET_BASE_URL, resolveAssetUrl } from '../src/url.ts'
import { compareCoverage, defaultLegacyRoot, scanLegacy, type LegacyExpected } from './legacy.ts'

const CATEGORY_DESCRIPTIONS: Record<AssetKind, string> = {
  role: '角色选择器里的职能、分组、双图标组合角色，以及敌人标记。',
  job: '战斗职业与职能分组。',
  buff: '状态（旧项目称 Buff），包含通用状态与副本专属状态，按游戏状态 ID 收录。',
  action: '技能图标；旧项目目前只有极限技提供图标与标识。',
  entity: '敌人、首领和场上对象。',
  indicator: '伤害类型、判定图标与副本机制标记。',
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character)
}

function anchorId(kind: AssetKind, id: string): string {
  return `${kind}-${id.replace(/[^A-Za-z0-9_-]/g, '-')}`
}

function renderIssueList(issues: readonly CatalogIssue[]): string {
  if (issues.length === 0) {
    return '<p class="muted">数据自检没有发现问题。</p>'
  }
  const items = issues
    .map((issue) => {
      const label = issue.severity === 'error' ? '错误' : '提醒'
      const target = anchorId(issue.kind, issue.key)
      const targetText = `${ASSET_KIND_LABELS[issue.kind]} ${issue.key || '（无标识）'}`
      const targetHtml = issue.key
        ? `<a href="#${escapeHtml(target)}">${escapeHtml(targetText)}</a>`
        : `<span>${escapeHtml(targetText)}</span>`
      return `<li class="issue"><span class="badge ${issue.severity}">${label}</span>${targetHtml}<span>${escapeHtml(issue.message)}</span></li>`
    })
    .join('\n')
  return `<ul class="issues">${items}</ul>`
}

function renderCoverage(): string {
  let expected: LegacyExpected | null
  try {
    expected = scanLegacy(defaultLegacyRoot())
  } catch (error) {
    return `<p class="muted">旧项目覆盖核对未能执行：${escapeHtml(error instanceof Error ? error.message : String(error))}</p>`
  }
  if (!expected) {
    return '<p class="muted">未找到旧项目源码，跳过覆盖核对。</p>'
  }

  const actual = Object.fromEntries(
    ASSET_KINDS.map((kind) => [kind, rawRecordsByKind[kind].map((record) => record.key)]),
  ) as unknown as Record<AssetKind, readonly string[]>
  const mismatches = compareCoverage(expected, actual)
  const rows = mismatches
    .map((mismatch) => {
      const missing = mismatch.missing.length > 0 ? `缺少：${mismatch.missing.join('、')}` : ''
      const extra = mismatch.extra.length > 0 ? `多出：${mismatch.extra.join('、')}` : ''
      const detail = [missing, extra].filter(Boolean).join('；') || '一致'
      const className = mismatch.missing.length > 0 ? ' class="mismatch-error"' : ''
      return `<tr${className}><td>${escapeHtml(ASSET_KIND_LABELS[mismatch.kind])}（${mismatch.kind}）</td><td class="num">${mismatch.expectedCount}</td><td class="num">${mismatch.actualCount}</td><td>${escapeHtml(detail)}</td></tr>`
    })
    .join('\n')

  return `<div class="table-wrap"><table class="coverage-table">
<thead><tr><th>类别</th><th>旧项目条数</th><th>目录条数</th><th>核对结果</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>
<p class="muted coverage-note">“目录条数”包含旧项目之外的补充条目；“缺少”表示旧项目里有而目录里没有，“多出”表示目录里有而旧项目里没有。</p>`
}

function renderIcons(record: AssetRecord, baseUrl: string, kindLabel: string): string {
  if (record.icons.length === 0) {
    return '<span class="muted">无图标</span>'
  }
  const alt = `${kindLabel} ${record.name || record.key}`
  return record.icons
    .map((icon) => {
      const url = resolveAssetUrl(icon, baseUrl)
      return `<img class="asset-icon" src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" loading="lazy" />`
    })
    .join('')
}

function renderRow(
  kind: AssetKind,
  record: AssetRecord,
  baseUrl: string,
): string {
  const kindLabel = ASSET_KIND_LABELS[kind]
  const name = record.name.trim()
  const description = record.description?.trim() ?? ''
  const notes = record.notes?.trim() ?? ''
  const variant = record.nameVariant?.trim() ?? ''
  const searchText = [kind, kindLabel, record.key, record.gameId ?? '', name, description, notes, variant]
    .join(' ')
    .toLowerCase()
  const nameHtml = name === '' ? '<span class="muted">（空）</span>' : `<strong>${escapeHtml(name)}</strong>`
  const variantHtml = variant
    ? `<span class="variant">名称配色：${escapeHtml(variant)}</span>`
    : ''
  const descriptionHtml =
    description === ''
      ? '<span class="muted">—</span>'
      : `<p class="description">${escapeHtml(description)}</p>`
  const notesHtml =
    notes === '' ? '' : `<p class="note">备注：${escapeHtml(notes)}</p>`

  return `<tr id="${escapeHtml(anchorId(kind, record.key))}" data-search="${escapeHtml(searchText)}">
<td><div class="icons">${renderIcons(record, baseUrl, kindLabel)}</div></td>
<td><code>${escapeHtml(record.key)}</code>${record.gameId ? `<br /><span class="muted">gameId ${escapeHtml(record.gameId)}</span>` : ''}</td>
<td>${nameHtml}${variantHtml}</td>
<td>${descriptionHtml}${notesHtml}</td>
</tr>`
}

function renderCategory(kind: AssetKind, baseUrl: string): string {
  const records = rawRecordsByKind[kind]
  const label = ASSET_KIND_LABELS[kind]
  const rows = records.map((record) => renderRow(kind, record, baseUrl)).join('\n')
  const body =
    records.length === 0
      ? '<tr><td colspan="4" class="muted">暂无记录</td></tr>'
      : rows
  return `<section class="category" id="kind-${kind}" data-category="${kind}">
<div class="category-header">
<div>
<h2>${escapeHtml(label)} <code>${kind}</code></h2>
<p>${escapeHtml(CATEGORY_DESCRIPTIONS[kind])}</p>
</div>
<span class="category-count">${records.length} 条</span>
</div>
<div class="table-wrap">
<table>
<thead><tr><th>图标</th><th>标识</th><th>名称</th><th>说明与备注</th></tr></thead>
<tbody>${body}</tbody>
</table>
</div>
</section>`
}

export function renderCatalogPage(): string {
  const baseUrl = process.env.GAME_ASSETS_BASE_URL ?? DEFAULT_ASSET_BASE_URL
  const issues = auditCatalog()
  const errors = issues.filter((issue) => issue.severity === 'error').length
  const warnings = issues.filter((issue) => issue.severity === 'warning').length
  const total = ASSET_KINDS.reduce((sum, kind) => sum + rawRecordsByKind[kind].length, 0)

  const stats = ASSET_KINDS.map((kind) => {
    return `<a class="stat" href="#kind-${kind}">
<span class="stat-number">${rawRecordsByKind[kind].length}</span>
<span class="stat-label">${escapeHtml(ASSET_KIND_LABELS[kind])}</span>
<code>${kind}</code>
</a>`
  }).join('\n')

  const categories = ASSET_KINDS.map((kind) => renderCategory(kind, baseUrl)).join('\n')

  return `<!-- 自动生成：packages/game-assets/scripts/build-preview.ts；请勿手改。 -->
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="generator" content="packages/game-assets/scripts/build-preview.ts" />
<title>游戏素材目录</title>
<style>
:root {
  color-scheme: light;
  --bg: #f3f5f8;
  --panel: #ffffff;
  --text: #1f2937;
  --muted: #6b7280;
  --border: #dfe4ec;
  --accent: #0f766e;
  --error: #b91c1c;
  --warning: #a16207;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  line-height: 1.55;
}
code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.9em;
  background: #eef2f7;
  padding: 1px 5px;
  border-radius: 4px;
}
.page-header {
  background: #133a36;
  color: #ffffff;
  padding: 28px 24px;
}
.page-header-inner {
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: flex-start;
}
.page-header h1 { margin: 0 0 8px; font-size: 28px; }
.page-header p { margin: 0; max-width: 760px; color: #d7ebe8; }
.page-header code { background: rgba(255, 255, 255, 0.16); color: #ffffff; }
.total { text-align: right; white-space: nowrap; }
.total strong { font-size: 36px; line-height: 1; display: block; }
.total span { color: #d7ebe8; }
main { max-width: 1200px; margin: 0 auto; padding: 24px; }
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
  margin-bottom: 20px;
}
.stat {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 14px 16px;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 10px;
  color: inherit;
  text-decoration: none;
}
.stat:hover { border-color: var(--accent); }
.stat-number { font-size: 26px; font-weight: 700; line-height: 1.2; }
.stat-label { font-weight: 600; }
.stat code { font-size: 11px; }
.panel {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 18px 20px;
  margin-bottom: 20px;
}
.panel h2 { margin: 0 0 6px; font-size: 18px; }
.panel .muted { margin: 0; }
.muted { color: var(--muted); }
.issue-summary { display: flex; gap: 8px; margin: 10px 0; }
.badge {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.badge.error { color: var(--error); background: #fee2e2; }
.badge.warning { color: var(--warning); background: #fef3c7; }
.issues { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 8px; }
.issue {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fafbfc;
}
.issue a { color: var(--accent); }
.coverage-note { margin-top: 10px !important; font-size: 13px; }
.mismatch-error td { color: var(--error); }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); vertical-align: middle; }
th { color: var(--muted); font-weight: 600; font-size: 13px; white-space: nowrap; }
.num { text-align: right; white-space: nowrap; }
.toolbar {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  padding: 12px 0;
  margin-bottom: 8px;
  background: var(--bg);
}
.toolbar label { font-weight: 600; }
.toolbar input {
  flex: 1 1 260px;
  max-width: 460px;
  padding: 8px 10px;
  border: 1px solid #c8d0dc;
  border-radius: 8px;
  font: inherit;
}
.toolbar input:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
#result-count { color: var(--muted); font-size: 13px; }
.category {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 18px 20px;
  margin-bottom: 20px;
}
.category-header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  margin-bottom: 10px;
}
.category-header h2 { margin: 0 0 4px; font-size: 20px; }
.category-header p { margin: 0; color: var(--muted); font-size: 13px; }
.category-count { white-space: nowrap; color: var(--muted); font-size: 13px; padding-top: 6px; }
.icons { display: flex; gap: 6px; align-items: center; }
.asset-icon { width: 44px; height: 44px; object-fit: contain; display: block; }
.asset-icon.is-broken { outline: 2px solid var(--error); opacity: 0.35; border-radius: 4px; }
.description { margin: 0; }
.note { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
.variant {
  display: inline-block;
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #eef2f7;
  color: var(--muted);
  font-size: 12px;
}
.empty { color: var(--muted); padding: 16px 0; }
footer { max-width: 1200px; margin: 0 auto; padding: 0 24px 28px; color: var(--muted); font-size: 12px; }
[hidden] { display: none !important; }
@media (max-width: 720px) {
  .page-header-inner { flex-direction: column; }
  .total { text-align: left; }
  th, td { padding: 8px; }
}
</style>
</head>
<body>
<header class="page-header">
<div class="page-header-inner">
<div>
<h1>游戏素材目录</h1>
<p>给一个游戏对象的标识，查看它的图标、名称和说明。本页由数据表自动生成，请勿手改；修改数据后运行 <code>node scripts/build-preview.ts</code> 重新生成。</p>
</div>
<div class="total"><strong>${total}</strong><span>条素材</span></div>
</div>
</header>
<main>
<nav class="stats" aria-label="素材类别">
${stats}
</nav>
<section class="panel">
<h2>缺口与提醒</h2>
<p class="muted">以下内容由自动检查从当前数据中列出。错误表示需要修复，提醒表示已知缺口或需要人工确认的情况。</p>
<div class="issue-summary">
<span class="badge error">${errors} 个错误</span>
<span class="badge warning">${warnings} 个提醒</span>
</div>
${renderIssueList(issues)}
</section>
<section class="panel">
<h2>旧项目覆盖核对</h2>
${renderCoverage()}
</section>
<div class="toolbar">
<label for="search">搜索</label>
<input id="search" type="search" placeholder="按名称、标识、说明或备注筛选" autocomplete="off" />
<span id="result-count"></span>
</div>
<p id="empty" class="empty" hidden>没有匹配的条目。</p>
${categories}
</main>
<footer>本页用于人工核对目录内容；图片地址基于 ${escapeHtml(baseUrl)} 解析，加载失败的图标会显示红色边框。</footer>
<script>
(function () {
  var input = document.getElementById('search');
  var empty = document.getElementById('empty');
  var resultCount = document.getElementById('result-count');
  var rows = Array.prototype.slice.call(document.querySelectorAll('tr[data-search]'));
  var sections = Array.prototype.slice.call(document.querySelectorAll('section[data-category]'));
  if (!input) return;

  Array.prototype.forEach.call(document.querySelectorAll('img.asset-icon'), function (img) {
    function markBroken() {
      img.classList.add('is-broken');
      img.title = '图标加载失败：' + img.src;
    }
    if (img.complete && img.naturalWidth === 0) markBroken();
    img.addEventListener('error', markBroken);
  });

  function applyFilter() {
    var query = input.value.trim().toLowerCase();
    var visibleTotal = 0;
    rows.forEach(function (row) {
      var text = row.getAttribute('data-search') || '';
      var match = query === '' || text.indexOf(query) !== -1;
      row.hidden = !match;
      if (match) visibleTotal += 1;
    });
    sections.forEach(function (section) {
      var sectionRows = section.querySelectorAll('tr[data-search]');
      var visible = 0;
      Array.prototype.forEach.call(sectionRows, function (row) {
        if (!row.hidden) visible += 1;
      });
      section.hidden = query !== '' && visible === 0;
      var count = section.querySelector('.category-count');
      if (count) {
        count.textContent = query === '' ? sectionRows.length + ' 条' : visible + ' / ' + sectionRows.length + ' 条';
      }
    });
    if (resultCount) {
      resultCount.textContent = query === '' ? rows.length + ' 条素材' : '匹配 ' + visibleTotal + ' / ' + rows.length + ' 条';
    }
    if (empty) empty.hidden = visibleTotal !== 0 || query === '';
  }

  input.addEventListener('input', applyFilter);
  applyFilter();
})();
</script>
</body>
</html>
`
}

const outputPath = fileURLToPath(new URL('../catalog.html', import.meta.url))

function isCli(): boolean {
  return process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
}

if (isCli()) {
  const html = renderCatalogPage()
  const total = ASSET_KINDS.reduce((sum, kind) => sum + rawRecordsByKind[kind].length, 0)
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(outputPath)) {
      console.error('catalog.html 不存在；请先运行 node scripts/build-preview.ts 生成。')
      process.exitCode = 1
    } else {
      const current = fs.readFileSync(outputPath, 'utf8')
      if (current !== html) {
        console.error('catalog.html 与源数据的重新生成结果不一致；请重新运行 node scripts/build-preview.ts，不要手改生成物。')
        process.exitCode = 1
      } else {
        console.log(`catalog.html 与重新生成结果一致（${total} 条素材）。`)
      }
    }
  } else {
    fs.writeFileSync(outputPath, html, 'utf8')
    console.log(`已生成 ${outputPath}（${total} 条素材）`)
  }
}
