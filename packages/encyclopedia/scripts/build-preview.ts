import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { listAllAssets } from '@mmw-devs/xivstrat-reference'
import {
  authoredEntries,
  compileEntries,
  createEntryIndex,
  resolveBody,
  type Entry,
  type EntryIssue,
  type ResolvedInlineNode,
} from '../src/index.ts'

const scriptUrl = import.meta.url
const outputPath = fileURLToPath(new URL('../encyclopedia.html', scriptUrl))

function esc(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function anchor(id: string): string {
  return `entry-${id.replace(/[^A-Za-z0-9_-]/g, '-')}`
}

function renderIssue(issue: EntryIssue): string {
  const where = issue.entryId ? `<code>${esc(issue.entryId)}</code> ` : ''
  return `<li><span class="badge ${issue.severity}">${issue.severity === 'error' ? '错误' : '提醒'}</span>${where}${esc(issue.message)}</li>`
}

function renderBody(entry: Entry, index: ReadonlyMap<string, Entry>): string {
  const body = resolveBody(entry.body, index)
  if (!body) return '<p class="broken">正文含有无法解析的引用。</p>'
  return body
    .map((paragraph) => {
      const nodes = paragraph
        .map((node: ResolvedInlineNode) => {
          if (node.type === 'text') return esc(node.text)
          return `<a href="#${esc(anchor(node.target.id))}" data-ref-target="${esc(node.target.id)}">${esc(node.label)}</a>`
        })
        .join('')
      return `<p>${nodes}</p>`
    })
    .join('')
}

export function renderEncyclopediaPage(): string {
  const { entries, issues } = compileEntries({
    assets: listAllAssets(),
    drafts: authoredEntries,
  })
  const index = createEntryIndex(entries)
  const categories = [
    { prefix: 'concept:', title: '概念与机制' },
    { prefix: 'buff:', title: '状态' },
    { prefix: 'job:', title: '职业与职能' },
    { prefix: 'role:', title: '角色选择器' },
    { prefix: 'action:', title: '技能' },
    { prefix: 'entity:', title: '战斗实体' },
    { prefix: 'indicator:', title: '战斗标记' },
  ]
  const grouped = categories
    .map((category) => {
      const list = entries.filter((entry) => entry.id.startsWith(category.prefix))
      if (list.length === 0) return ''
      const rows = list
        .map((entry) => {
          const asset = entry.asset
            ? `<div class="meta">素材：<code>${esc(entry.asset.kind)}:${esc(entry.asset.key)}</code></div>`
            : ''
          const aliases = entry.aliases.length > 0
            ? `<div class="meta">别名：${entry.aliases.map((alias) => esc(alias)).join('、')}</div>`
            : ''
          return `<article class="entry" id="${esc(anchor(entry.id))}" data-search="${esc(
            [entry.id, entry.title, entry.aliases.join(' '), entry.origin].join(' ').toLowerCase(),
          )}">
<h3>${esc(entry.title)} <code>${esc(entry.id)}</code></h3>
<div class="meta">来源：${entry.origin === 'authored' ? '人工' : '素材目录'}</div>
${asset}${aliases}
<div class="body">${renderBody(entry, index)}</div>
</article>`
        })
        .join('\n')
      return `<section class="category" data-category="${esc(category.prefix)}">
<h2>${esc(category.title)}（${list.length} 条）</h2>
${rows}
</section>`
    })
    .join('\n')

  const errorCount = issues.filter((issue) => issue.severity === 'error').length
  const warningCount = issues.filter((issue) => issue.severity === 'warning').length
  const issueList = issues.length > 0
    ? `<ul class="issues">${issues.map(renderIssue).join('\n')}</ul>`
    : '<p class="muted">没有发现问题。</p>'

  return `<!-- 自动生成：packages/encyclopedia/scripts/build-preview.ts；请勿手改。 -->
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="generator" content="packages/encyclopedia/scripts/build-preview.ts" />
<title>百科词条</title>
<style>
:root { color-scheme: light; --bg: #f4f6f8; --panel: #fff; --text: #1f2937; --muted: #6b7280; --border: #dce2ea; --accent: #0f766e; --error: #b91c1c; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans SC", "Microsoft YaHei", sans-serif; line-height: 1.65; }
main { max-width: 960px; margin: 0 auto; padding: 24px; }
header { margin-bottom: 16px; }
h1 { margin: 0 0 4px; }
.panel, .category { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 18px 20px; margin-bottom: 18px; }
h2 { margin: 0 0 10px; font-size: 20px; }
.entry { padding: 12px 0; border-bottom: 1px dashed var(--border); }
.entry:last-child { border-bottom: 0; }
.entry h3 { margin: 0 0 4px; font-size: 17px; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.88em; background: #eef2f7; padding: 1px 5px; border-radius: 4px; }
.meta { color: var(--muted); font-size: 13px; }
.body p { margin: 8px 0; }
.body a { color: var(--accent); }
.muted { color: var(--muted); }
.broken { color: var(--error); }
.badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; margin-right: 6px; }
.badge.error { color: var(--error); background: #fee2e2; }
.badge.warning { color: #a16207; background: #fef3c7; }
.issues { margin: 8px 0 0; padding-left: 20px; }
[hidden] { display: none !important; }
</style>
</head>
<body>
<main>
<header>
<h1>百科词条</h1>
<p class="muted">共 ${entries.length} 条词条；本页由源数据自动生成，请勿手改。引用显示为指向目标词条的链接。</p>
</header>
<section class="panel">
<h2>检查结果</h2>
<p><span class="badge error">${errorCount} 个错误</span><span class="badge warning">${warningCount} 个提醒</span></p>
${issueList}
</section>
<p><label for="search">搜索</label> <input id="search" type="search" placeholder="按标识、标题、别名或来源筛选" /></p>
${grouped}
</main>
<script>
(function () {
  var input = document.getElementById('search');
  var entries = Array.prototype.slice.call(document.querySelectorAll('.entry[data-search]'));
  var sections = Array.prototype.slice.call(document.querySelectorAll('.category[data-category]'));
  if (!input) return;
  input.addEventListener('input', function () {
    var query = input.value.trim().toLowerCase();
    entries.forEach(function (entry) {
      entry.hidden = query !== '' && (entry.getAttribute('data-search') || '').indexOf(query) === -1;
    });
    sections.forEach(function (section) {
      var visible = Array.prototype.slice.call(section.querySelectorAll('.entry[data-search]')).some(function (entry) { return !entry.hidden; });
      section.hidden = query !== '' && !visible;
    });
  });
})();
</script>
</body>
</html>
`
}

function isCli(): boolean {
  return process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(scriptUrl)
}

if (isCli()) {
  const html = renderEncyclopediaPage()
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(outputPath)) {
      console.error('encyclopedia.html 不存在；请先运行 node scripts/build-preview.ts 生成。')
      process.exitCode = 1
    } else if (fs.readFileSync(outputPath, 'utf8') !== html) {
      console.error('encyclopedia.html 与源数据的重新生成结果不一致；请重新运行 node scripts/build-preview.ts，不要手改生成物。')
      process.exitCode = 1
    } else {
      console.log('encyclopedia.html 与重新生成结果一致。')
    }
  } else {
    fs.writeFileSync(outputPath, html, 'utf8')
    console.log(`已生成 ${outputPath}`)
  }
}
