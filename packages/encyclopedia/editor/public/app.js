const $ = (selector, root = document) => root.querySelector(selector)
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]

const KIND_LABELS = {
  role: '角色选择器',
  job: '职业与职能',
  buff: '状态',
  action: '技能',
  entity: '战斗实体',
  indicator: '战斗标记',
}

const KIND_ORDER = ['concept', 'buff', 'job', 'role', 'action', 'entity', 'indicator']

const state = {
  drafts: [],
  entries: [],
  catalogEntries: [],
  assets: [],
  issues: [],
  sourceFile: '',
  draftById: new Map(),
  entryById: new Map(),
  catalogById: new Map(),
  selectedId: null,
  isNew: false,
  supplementEditing: false,
  working: null,
  original: null,
  dirty: false,
  filter: 'all',
  query: '',
  validationIssues: [],
  previewEntries: [],
  validationToken: 0,
  validationTimer: null,
  validationPending: false,
  saving: false,
  modal: null,
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers ?? {}),
    },
  })
  let payload = null
  try {
    payload = await response.json()
  } catch {
    payload = { error: `请求失败（${response.status}）` }
  }
  if (!response.ok) {
    const error = new Error(payload?.error || `请求失败（${response.status}）`)
    error.status = response.status
    error.payload = payload
    throw error
  }
  return payload
}

function rebuildMaps() {
  state.draftById = new Map(state.drafts.map((draft) => [draft.id, draft]))
  state.entryById = new Map(state.entries.map((entry) => [entry.id, entry]))
  state.catalogById = new Map(state.catalogEntries.map((entry) => [entry.id, entry]))
}

function applyData(data) {
  state.drafts = data.drafts
  state.entries = data.entries
  state.catalogEntries = data.catalogEntries
  state.assets = data.assets
  state.issues = data.issues
  state.sourceFile = data.sourceFile
  rebuildMaps()
  $('#source-path').textContent = `数据源：${state.sourceFile}`
}

/** 只保留实际写进 JSON 的字段，去掉空标题、空别名与 undefined。 */
function cleanDraft(draft) {
  const result = { id: draft.id }
  if (typeof draft.title === 'string' && draft.title !== '') result.title = draft.title
  if (Array.isArray(draft.aliases)) {
    result.aliases = [...new Set(draft.aliases.map((alias) => String(alias).trim()).filter(Boolean))]
  }
  if (draft.asset && typeof draft.asset === 'object') {
    result.asset = { kind: draft.asset.kind, key: draft.asset.key }
  }
  if (draft.body !== undefined) result.body = clone(draft.body)
  return result
}

function currentBaseEntry() {
  if (!state.working?.id) return null
  return state.catalogById.get(state.working.id) ?? null
}

function currentSavedDraft() {
  return state.selectedId ? state.draftById.get(state.selectedId) ?? null : null
}

function hasOverrides(draft = cleanDraft(state.working)) {
  return Object.keys(draft).some((key) => key !== 'id')
}

function isFormMode() {
  return state.isNew || Boolean(state.selectedId && (state.draftById.has(state.selectedId) || state.supplementEditing))
}

function recomputeDirty() {
  if (!state.working) {
    state.dirty = false
    return
  }
  const baseline = state.original !== null ? cleanDraft(state.original) : state.isNew ? null : { id: state.selectedId }
  const current = cleanDraft(state.working)
  state.dirty = JSON.stringify(current) !== JSON.stringify(baseline)
}

function markDirty() {
  recomputeDirty()
  renderPreview()
  updateHeader()
  scheduleValidation()
}

function getVisibleEntries() {
  const query = state.query.trim().toLowerCase()
  const issueIds = new Map()
  for (const issue of state.issues) {
    if (!issue.entryId) continue
    const current = issueIds.get(issue.entryId)
    if (current === 'error') continue
    if (issue.severity === 'error' || !current) issueIds.set(issue.entryId, issue.severity)
  }
  return state.entries.filter((entry) => {
    if (state.filter === 'authored' && entry.origin !== 'authored') return false
    if (state.filter === 'catalog' && entry.origin !== 'catalog') return false
    if (state.filter === 'issues' && !issueIds.has(entry.id)) return false
    if (query) {
      const haystack = [entry.id, entry.title, ...(entry.aliases ?? [])].join(' ').toLowerCase()
      if (!haystack.includes(query)) return false
    }
    return true
  })
}

function issueMap() {
  const map = new Map()
  for (const issue of state.issues) {
    if (!issue.entryId) continue
    if (issue.severity === 'error') map.set(issue.entryId, 'error')
    else if (!map.has(issue.entryId)) map.set(issue.entryId, 'warning')
  }
  return map
}

function renderList() {
  const issueSeverity = issueMap()
  const visible = getVisibleEntries()
  const authored = state.entries.filter((entry) => entry.origin === 'authored').length
  const catalog = state.entries.length - authored
  const issueCount = [...issueSeverity.keys()].length
  for (const button of $$('.filter')) {
    const filter = button.dataset.filter
    button.classList.toggle('is-active', filter === state.filter)
    const counts = { all: state.entries.length, authored, catalog, issues: issueCount }
    const target = $('[data-count]', button)
    if (target) target.textContent = String(counts[filter])
  }
  $('#clear-search').hidden = state.query === ''
  $('#entry-count').textContent = state.query
    ? `匹配 ${visible.length} / ${state.entries.length} 条词条`
    : `共 ${state.entries.length} 条词条`

  const list = $('#entry-list')
  if (visible.length === 0) {
    list.innerHTML = '<li class="issue-empty">没有匹配的词条。</li>'
    return
  }
  list.innerHTML = visible
    .map((entry) => {
      const severity = issueSeverity.get(entry.id)
      const dirtyBadge = state.selectedId === entry.id && state.dirty ? '<span class="badge dirty">未保存</span>' : ''
      return `<li class="entry-item">
        <button type="button" class="entry-button ${state.selectedId === entry.id ? 'is-active' : ''}" data-entry-id="${escapeHtml(entry.id)}">
          <div class="entry-main">
            ${severity ? `<span class="issue-dot ${severity}" title="存在校验问题"></span>` : ''}
            <span class="entry-title">${escapeHtml(entry.title || '（无标题）')}</span>
            ${dirtyBadge}
            <span class="badge ${entry.origin}">${entry.origin === 'authored' ? '手工' : '素材'}</span>
          </div>
          <div class="entry-id">${escapeHtml(entry.id)}</div>
        </button>
      </li>`
    })
    .join('')
}

function updateHeader() {
  const saveStatus = $('#save-status')
  const discardBtn = $('#discard-btn')
  const saveBtn = $('#save-btn')
  const base = currentBaseEntry()
  const errors = state.validationIssues.filter((issue) => issue.severity === 'error').length
  let text = '已保存'
  let className = 'save-status'
  if (state.saving) text = '保存中…'
  else if (state.validationPending) text = '校验中…'
  else if (state.dirty) {
    text = errors > 0 ? `未保存 · ${errors} 个错误` : '未保存的修改'
    if (errors > 0) className += ' is-error'
  } else if (!state.isNew && state.selectedId && !state.draftById.has(state.selectedId) && !isFormMode()) {
    text = '素材目录基础词条（只读）'
  }
  saveStatus.textContent = text
  saveStatus.className = className

  let disabled = !state.working || !state.dirty || state.saving || state.validationPending
  if (base && !state.isNew && !hasOverrides()) disabled = true
  if (state.isNew && !String(state.working?.id ?? '').trim()) disabled = true
  if (errors > 0) disabled = true
  saveBtn.disabled = Boolean(disabled)
  saveBtn.textContent = state.saving ? '保存中…' : '保存'
  discardBtn.disabled = !state.dirty || state.saving
}

function renderIssues() {
  const list = $('#issue-list')
  const badge = $('#validation-state')
  const errors = state.validationIssues.filter((issue) => issue.severity === 'error')
  const warnings = state.validationIssues.filter((issue) => issue.severity === 'warning')
  if (state.validationPending) {
    badge.textContent = '校验中…'
    badge.className = 'badge muted'
  } else if (errors.length > 0) {
    badge.textContent = `${errors.length} 个错误${warnings.length ? ` · ${warnings.length} 个提醒` : ''}`
    badge.className = 'badge error'
  } else if (warnings.length > 0) {
    badge.textContent = `${warnings.length} 个提醒`
    badge.className = 'badge warning'
  } else {
    badge.textContent = '通过'
    badge.className = 'badge authored'
  }

  if (state.validationIssues.length === 0) {
    list.innerHTML = '<li class="issue-empty">没有发现问题。</li>'
    return
  }
  const sorted = [...state.validationIssues].sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'error' ? -1 : 1
    return (a.entryId ?? '').localeCompare(b.entryId ?? '')
  })
  list.innerHTML = sorted
    .map(
      (issue) => `<li class="issue-item ${issue.severity}">
        <span class="issue-code">${escapeHtml(issue.code)}</span>
        <span>${issue.entryId ? `<code>${escapeHtml(issue.entryId)}</code> · ` : ''}${escapeHtml(issue.message)}</span>
      </li>`,
    )
    .join('')
}

function renderResolvedNodes(nodes, indexMap) {
  return (nodes ?? [])
    .map((node) => {
      if (node?.type === 'text') return escapeHtml(node.text ?? '')
      if (node?.type === 'ref') {
        const target = indexMap.get(node.target)
        const title = target?.title ?? node.label ?? node.target
        return `<span class="preview-card__inline-ref">${escapeHtml(title)}</span>`
      }
      return ''
    })
    .join('')
}

function renderResolvedBody(body, indexMap) {
  const paragraphs = (body ?? [])
    .map((nodes) => {
      const content = renderResolvedNodes(nodes, indexMap)
      return content.trim() ? `<p>${content}</p>` : ''
    })
    .filter(Boolean)
  return paragraphs.length ? paragraphs.join('') : '<p class="muted">暂无说明。</p>'
}

function previewIndex(workingEntry) {
  const index = new Map(state.previewEntries.map((entry) => [entry.id, entry]))
  if (workingEntry?.id) index.set(workingEntry.id, workingEntry)
  return index
}

function buildPreviewEntry() {
  if (!state.working) return null
  const id = state.working.id ?? ''
  const base = state.catalogById.get(id) ?? null
  const compiled = state.previewEntries.find((entry) => entry.id === id) ?? null
  const saved = state.entryById.get(id) ?? null
  const aliases =
    state.working.aliases !== undefined
      ? state.working.aliases
      : base?.aliases ?? compiled?.aliases ?? saved?.aliases ?? []
  const body =
    state.working.body !== undefined
      ? state.working.body
      : base?.body ?? compiled?.body ?? saved?.body ?? []
  const title = state.working.title ?? base?.title ?? compiled?.title ?? saved?.title ?? ''
  const asset = state.working.asset ?? base?.asset ?? compiled?.asset ?? saved?.asset
  return {
    id,
    title,
    aliases,
    body,
    ...(asset ? { asset } : {}),
  }
}

function relatedEntries(entry, indexMap) {
  const related = new Set()
  for (const paragraph of entry.body ?? []) {
    for (const node of paragraph ?? []) {
      if (node?.type === 'ref' && typeof node.target === 'string') related.add(node.target)
    }
  }
  for (const other of state.previewEntries) {
    if (other.id === entry.id) continue
    const refs = (other.body ?? []).flatMap((paragraph) => paragraph ?? [])
    if (refs.some((node) => node?.type === 'ref' && node.target === entry.id)) related.add(other.id)
  }
  return [...related]
    .map((id) => indexMap.get(id))
    .filter((item) => item && item.id !== entry.id)
    .slice(0, 6)
}

function renderPreview() {
  const container = $('#preview-container')
  const metaBadge = $('#preview-meta')
  if (!state.working) {
    metaBadge.textContent = '未选择'
    metaBadge.className = 'badge muted'
    container.innerHTML = '<div class="preview-empty">选择一个词条后在这里预览悬停内容。</div>'
    return
  }

  const entry = buildPreviewEntry()
  const indexMap = previewIndex(entry)
  const base = currentBaseEntry()
  const compiled = state.previewEntries.find((item) => item.id === entry.id)
  const origin = state.isNew || state.draftById.has(entry.id) || (base && hasOverrides()) || compiled?.origin === 'authored' ? 'authored' : 'catalog'

  const paragraphs = (entry.body ?? [])
    .map((paragraph) => {
      const inline = (paragraph ?? [])
        .map((node) => {
          if (node?.type === 'text') return escapeHtml(node.text ?? '')
          if (node?.type === 'ref') {
            const target = indexMap.get(node.target)
            const title = target?.title ?? node.label ?? node.target
            return `<span class="preview-card__inline-ref">${escapeHtml(title)}</span>`
          }
          return ''
        })
        .join('')
      return inline.trim() ? `<p>${inline}</p>` : ''
    })
    .filter(Boolean)
    .join('')
  const aliases = Array.isArray(entry.aliases) && entry.aliases.length > 0
    ? `<p class="preview-card__aliases">别名：${escapeHtml(entry.aliases.join('、'))}</p>`
    : ''
  const related = relatedEntries(entry, indexMap)
  const relatedHtml = related.length
    ? `<div class="preview-card__related"><p class="preview-card__related-title">相关词条</p><ul>${related
        .map((item) => `<li><span class="preview-card__entry-ref">${escapeHtml(item.title ?? item.id)}</span></li>`)
        .join('')}</ul></div>`
    : ''
  const body = paragraphs || '<p class="preview-card__empty">暂无说明。</p>'
  const pin = '<svg class="preview-card__pin-progress" viewBox="0 0 20 20" aria-hidden="true"><circle class="preview-card__pin-track" cx="10" cy="10" r="8"></circle><circle class="preview-card__pin-fill" cx="10" cy="10" r="8"></circle></svg>'
  const title = entry.title || '（未填写标题）'

  container.innerHTML = `<div class="preview-card">
    <p class="preview-card__title">${escapeHtml(title)}</p>
    ${aliases}
    ${body}
    ${relatedHtml}
    ${pin}
  </div>`

  const overrideKeys = base && !state.isNew ? Object.keys(cleanDraft(state.working)).filter((key) => key !== 'id') : []
  const overrideLabels = { title: '标题', aliases: '别名', asset: '素材', body: '正文' }
  const metaItems = [
    `<li>ID：<code>${escapeHtml(entry.id || '—')}</code></li>`,
    `<li>来源：${origin === 'authored' ? '手工' : '素材目录'}</li>`,
  ]
  if (base) {
    metaItems.push(
      `<li>${overrideKeys.length ? `覆盖：${overrideKeys.map((key) => overrideLabels[key] ?? key).join('、')}` : '继承素材目录'}</li>`,
    )
  }
  if (overrideKeys.length) metaBadge.textContent = '已有手工覆盖'
  else if (origin === 'authored') metaBadge.textContent = '手工词条'
  else metaBadge.textContent = '素材目录'
  metaBadge.className = `badge ${origin}`
  container.insertAdjacentHTML('beforeend', `<ul class="preview-meta-list">${metaItems.join('')}</ul>`)
}

function renderCatalogView() {
  const id = state.selectedId
  const entry = state.catalogById.get(id) ?? state.entryById.get(id)
  const indexMap = state.entryById
  if (!entry) {
    $('#editor-content').innerHTML = '<div class="empty-state"><h2>未找到词条</h2></div>'
    return
  }
  const aliasText = entry.aliases?.length
    ? `<div class="field"><span class="field-label">别名</span><div class="readonly-box">${escapeHtml(entry.aliases.join('、'))}</div></div>`
    : ''
  const assetText = entry.asset
    ? `<div class="field"><span class="field-label">关联素材</span><div class="readonly-box"><code>${escapeHtml(entry.asset.kind)}:${escapeHtml(entry.asset.key)}</code></div></div>`
    : ''
  $('#editor-content').innerHTML = `<div class="editor-header">
      <div>
        <h2>${escapeHtml(entry.title || '（无标题）')}</h2>
        <div class="editor-subtitle">${escapeHtml(entry.id)}</div>
        <div class="inline-row" style="margin-top:8px">
          <span class="badge catalog">素材目录基础词条</span>
          <span class="badge">只读</span>
        </div>
      </div>
      <div class="editor-actions">
        <button id="start-supplement-btn" class="btn primary" type="button">添加手工内容</button>
      </div>
    </div>
    <div class="form-section">
      <div class="section-heading"><h3>素材目录信息</h3></div>
      ${aliasText}
      ${assetText}
      <div class="field">
        <span class="field-label">基础说明</span>
        <div class="inherited-body">${renderResolvedBody(entry.body, indexMap)}</div>
      </div>
      <p class="muted tip">名称、图标与素材说明来自素材目录。若素材事实有误，请修改素材目录源数据；这里可以添加解释、别名或覆盖正文。</p>
    </div>`
  $('#start-supplement-btn').addEventListener('click', startSupplement)
}

function startSupplement() {
  state.supplementEditing = true
  state.working = { id: state.selectedId }
  state.original = null
  state.validationIssues = state.issues
  state.previewEntries = state.entries
  state.validationPending = false
  recomputeDirty()
  renderAll()
  $('#field-title')?.focus()
}

function renderEditor() {
  const emptyState = $('#empty-state')
  const content = $('#editor-content')
  if (!state.working || (!state.selectedId && !state.isNew)) {
    emptyState.hidden = false
    content.hidden = true
    content.innerHTML = ''
    return
  }
  emptyState.hidden = true
  content.hidden = false
  if (!isFormMode()) {
    renderCatalogView()
    return
  }

  const base = currentBaseEntry()
  const saved = state.draftById.get(state.working.id)
  const isSupplement = Boolean(base && !saved && !state.isNew)
  const heading = state.isNew ? '新建词条' : isSupplement ? '补充素材词条' : '编辑词条'
  const originBadge = state.isNew
    ? '<span class="badge ">新词条</span>'
    : isSupplement
      ? '<span class="badge catalog">素材目录词条</span>'
      : '<span class="badge authored">手工词条</span>'
  const deleteButton = saved
    ? `<button id="delete-btn" class="btn danger small" type="button">${base ? '恢复为素材目录默认' : '删除词条'}</button>`
    : ''

  const aliases = state.working.aliases ?? []
  const aliasChips = aliases
    .map(
      (alias, index) => `<span class="alias-chip">${escapeHtml(alias)}<button type="button" data-remove-alias="${index}" aria-label="移除别名 ${escapeHtml(alias)}">×</button></span>`,
    )
    .join('')

  const idField = state.isNew
    ? `<div class="field">
        <label for="field-id">词条 ID</label>
        <input id="field-id" type="text" value="${escapeHtml(state.working.id ?? '')}" placeholder="concept:example" autocomplete="off" spellcheck="false" />
        <div class="field-hint">保存后不可修改。建议使用 <code>concept:xxx</code>；若使用已有素材 ID（如 <code>buff:215020</code>），会作为该素材的手工补充。</div>
      </div>`
    : `<div class="field">
        <label for="field-id">词条 ID</label>
        <input id="field-id" type="text" value="${escapeHtml(state.working.id ?? '')}" disabled />
        <div class="field-hint">${base ? '素材目录基础词条；填写以下内容会作为手工覆盖保存。' : '独立手工词条。'}</div>
      </div>`

  const titlePlaceholder = base ? base.title : '请输入词条标题'
  const titleField = `<div class="field">
      <label for="field-title">标题</label>
      <div class="inline-row">
        <input id="field-title" type="text" value="${escapeHtml(state.working.title ?? '')}" placeholder="${escapeHtml(titlePlaceholder)}" />
        ${base ? `<button id="reset-title-btn" class="btn small ghost" type="button" ${state.working.title === undefined ? 'hidden' : ''}>恢复继承</button>` : ''}
      </div>
      <div class="field-hint">${base ? '留空或点击“恢复继承”时沿用素材目录标题；填写后只覆盖本词条标题。' : '独立词条必须填写标题。'}</div>
    </div>`

  const assetField = base
    ? `<div class="field">
        <span class="field-label">关联素材</span>
        <div class="readonly-box">${base.asset ? `<code>${escapeHtml(base.asset.kind)}:${escapeHtml(base.asset.key)}</code>` : '无'}（由素材目录基础词条自动关联）</div>
      </div>`
    : (() => {
        const currentAsset = state.working.asset ? `${state.working.asset.kind}:${state.working.asset.key}` : ''
        const optionsByKind = new Map()
        for (const asset of state.assets) {
          if (!optionsByKind.has(asset.kind)) optionsByKind.set(asset.kind, [])
          optionsByKind.get(asset.kind).push(asset)
        }
        const groups = KIND_ORDER.filter((kind) => optionsByKind.has(kind))
          .map((kind) => {
            const options = optionsByKind
              .get(kind)
              .map((asset) => {
                const value = `${asset.kind}:${asset.key}`
                const name = asset.name || '（无名称）'
                return `<option value="${escapeHtml(value)}" ${currentAsset === value ? 'selected' : ''}>${escapeHtml(name)} · ${escapeHtml(value)}</option>`
              })
              .join('')
            return `<optgroup label="${escapeHtml(KIND_LABELS[kind] ?? kind)}">${options}</optgroup>`
          })
          .join('')
        return `<div class="field">
          <label for="field-asset">关联素材（可选）</label>
          <select id="field-asset">
            <option value="">不关联素材</option>
            ${groups}
          </select>
          <div class="field-hint">独立概念通常可以留空；id 与素材标识相同时会自动关联。</div>
        </div>`
      })()

  const bodyField = `<div class="form-section" style="padding:14px 16px">
      <div class="section-heading"><h3>正文</h3></div>
      <div id="body-container"></div>
      <p class="muted tip">正文由段落组成，每段可以混排普通文字和词条引用。保存只写入 data/encyclopedia 下的单个词条文件；生成物与站点页面需要重新构建才会更新。</p>
    </div>`

  content.innerHTML = `<div class="editor-header">
      <div>
        <h2>${heading}</h2>
        <div class="editor-subtitle">${escapeHtml(state.working.id || '尚未填写 ID')}</div>
        <div class="inline-row" style="margin-top:8px">${originBadge}${state.dirty ? '<span class="badge dirty">未保存</span>' : ''}</div>
      </div>
      <div class="editor-actions">${deleteButton}</div>
    </div>
    <div class="form-section">
      ${idField}
      ${titleField}
      <div class="field">
        <span class="field-label">别名</span>
        <div class="alias-editor" id="alias-editor">
          ${aliasChips}
          <input id="alias-input" type="text" placeholder="输入别名后回车" autocomplete="off" />
        </div>
        <div class="field-hint">别名会参与正文自动匹配；只添加确实需要提示的叫法，避免与其它词条冲突。</div>
      </div>
      ${assetField}
    </div>
    ${bodyField}`

  bindForm()
  renderBodyEditor()
}

function bindForm() {
  const idInput = $('#field-id')
  if (state.isNew) {
    idInput.addEventListener('input', () => {
      state.working.id = idInput.value
      const subtitle = $('.editor-subtitle')
      if (subtitle) subtitle.textContent = state.working.id || '尚未填写 ID'
      markDirty()
    })
  }

  const titleInput = $('#field-title')
  titleInput.addEventListener('input', () => {
    const value = titleInput.value
    if (value === '') delete state.working.title
    else state.working.title = value
    const resetButton = $('#reset-title-btn')
    if (resetButton) resetButton.hidden = state.working.title === undefined
    markDirty()
  })
  $('#reset-title-btn')?.addEventListener('click', () => {
    delete state.working.title
    titleInput.value = ''
    $('#reset-title-btn').hidden = true
    markDirty()
  })

  const aliasInput = $('#alias-input')
  const commitAliases = () => {
    const parts = aliasInput.value
      .split(/[,，\n]/)
      .map((part) => part.trim())
      .filter(Boolean)
    if (parts.length === 0) {
      aliasInput.value = ''
      return
    }
    const aliases = [...(state.working.aliases ?? [])]
    let changed = false
    for (const part of parts) {
      if (!aliases.includes(part)) {
        aliases.push(part)
        changed = true
      }
    }
    aliasInput.value = ''
    if (!changed) return
    state.working.aliases = aliases
    markDirty()
    renderEditor()
    $('#alias-input')?.focus()
  }
  aliasInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
      event.preventDefault()
      commitAliases()
    } else if (event.key === 'Backspace' && aliasInput.value === '' && (state.working.aliases?.length ?? 0) > 0) {
      state.working.aliases = state.working.aliases.slice(0, -1)
      markDirty()
      renderEditor()
      $('#alias-input')?.focus()
    }
  })
  aliasInput.addEventListener('blur', () => {
    if (aliasInput.value.trim() !== '') commitAliases()
  })
  $('#alias-editor').addEventListener('click', (event) => {
    const removeButton = event.target.closest('[data-remove-alias]')
    if (!removeButton) return
    const index = Number(removeButton.dataset.removeAlias)
    const aliases = [...(state.working.aliases ?? [])]
    aliases.splice(index, 1)
    state.working.aliases = aliases
    markDirty()
    renderEditor()
    $('#alias-input')?.focus()
  })

  const assetSelect = $('#field-asset')
  if (assetSelect) {
    assetSelect.addEventListener('change', () => {
      if (!assetSelect.value) delete state.working.asset
      else {
        const [kind, ...rest] = assetSelect.value.split(':')
        state.working.asset = { kind, key: rest.join(':') }
      }
      markDirty()
    })
  }

  $('#delete-btn')?.addEventListener('click', deleteCurrent)
}

function renderBodyEditor() {
  const host = $('#body-container')
  if (!host) return
  const base = currentBaseEntry()
  const baseBody = base?.body ?? []
  const draft = state.working
  const indexMap = state.entryById
  let html = ''

  if (draft.body === undefined && base && baseBody.length > 0) {
    html += `<div class="inherited-note">
      <span>正文当前继承素材目录说明；改为手工正文后会保存一份覆盖内容，不再随素材目录更新。</span>
      <span class="inline-row">
        <button type="button" class="btn small" data-action="override-body">改为手工正文</button>
        <button type="button" class="btn small ghost" data-action="blank-body">从空白开始</button>
      </span>
    </div>
    <div class="inherited-body">${renderResolvedBody(baseBody, indexMap)}</div>`
    host.innerHTML = html
    bindBodyHost(host)
    return
  }

  if (draft.body !== undefined && base && baseBody.length > 0) {
    html += `<div class="inherited-note">
      <span>正文已覆盖素材目录说明。</span>
      <button type="button" class="btn small ghost" data-action="reset-body">恢复继承基础说明</button>
    </div>`
  }

  const paragraphs = Array.isArray(draft.body) ? draft.body : []
  if (paragraphs.length === 0) {
    html += `<div class="empty-body">暂无正文段落。</div>`
  } else {
    html += '<div class="paragraph-list">'
    paragraphs.forEach((paragraph, paragraphIndex) => {
      const nodesHtml = (paragraph ?? [])
        .map((node, nodeIndex) => {
          if (node?.type === 'text') {
            return `<span class="text-node" contenteditable="true" role="textbox" aria-label="正文文字" data-p="${paragraphIndex}" data-n="${nodeIndex}" data-placeholder="输入文字">${escapeHtml(node.text ?? '')}</span>`
          }
          if (node?.type === 'ref') {
            const target = state.entryById.get(node.target)
            const label = node.label || target?.title || node.target
            const broken = !target ? ' is-broken' : ''
            return `<span class="ref-chip${broken}" data-p="${paragraphIndex}" data-n="${nodeIndex}" title="点击修改引用">
              <span class="ref-label">→ ${escapeHtml(label)}</span>
              <button class="ref-remove" type="button" data-remove-node="true" aria-label="移除引用">×</button>
            </span>`
          }
          return ''
        })
        .join('')
      html += `<div class="paragraph-card">
        <div class="paragraph-toolbar">
          <span>第 ${paragraphIndex + 1} 段</span>
          <div class="paragraph-toolbar-actions">
            <button type="button" data-action="move-paragraph" data-dir="-1" data-p="${paragraphIndex}" ${paragraphIndex === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" data-action="move-paragraph" data-dir="1" data-p="${paragraphIndex}" ${paragraphIndex === paragraphs.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" data-action="remove-paragraph" data-p="${paragraphIndex}">删除</button>
          </div>
        </div>
        <div class="paragraph-content">${nodesHtml}</div>
        <div class="paragraph-actions">
          <button type="button" data-action="add-text" data-p="${paragraphIndex}">＋ 文字</button>
          <button type="button" data-action="add-ref" data-p="${paragraphIndex}">＋ 引用</button>
        </div>
      </div>`
    })
    html += '</div>'
  }
  html += '<button type="button" class="btn small add-paragraph-btn" data-action="add-paragraph">＋ 添加段落</button>'
  host.innerHTML = html
  bindBodyHost(host)
}

function bindBodyHost(host) {
  host.onclick = (event) => {
    const removeNodeButton = event.target.closest('[data-remove-node]')
    if (removeNodeButton) {
      event.stopPropagation()
      const chip = removeNodeButton.closest('.ref-chip')
      if (!chip) return
      removeBodyNode(Number(chip.dataset.p), Number(chip.dataset.n))
      return
    }
    const refChip = event.target.closest('.ref-chip')
    if (refChip) {
      openRefModal({ mode: 'edit', p: Number(refChip.dataset.p), n: Number(refChip.dataset.n) })
      return
    }
    const button = event.target.closest('[data-action]')
    if (!button) return
    const action = button.dataset.action
    const p = button.dataset.p === undefined ? null : Number(button.dataset.p)
    if (action === 'override-body') {
      const base = currentBaseEntry()
      state.working.body = clone(base?.body ?? [])
      markDirty()
      renderEditor()
    } else if (action === 'blank-body') {
      state.working.body = []
      markDirty()
      renderEditor()
    } else if (action === 'reset-body') {
      delete state.working.body
      markDirty()
      renderEditor()
    } else if (action === 'add-paragraph') {
      if (!Array.isArray(state.working.body)) state.working.body = []
      const newIndex = state.working.body.length
      state.working.body.push([{ type: 'text', text: '' }])
      markDirty()
      renderEditor()
      focusTextNode(newIndex, 0)
    } else if (action === 'add-text') {
      const paragraph = state.working.body?.[p]
      if (!Array.isArray(paragraph)) return
      const nodeIndex = paragraph.length
      paragraph.push({ type: 'text', text: '' })
      markDirty()
      renderEditor()
      focusTextNode(p, nodeIndex)
    } else if (action === 'add-ref') {
      const paragraph = state.working.body?.[p]
      if (!Array.isArray(paragraph)) return
      openRefModal({ mode: 'append', p })
    } else if (action === 'remove-paragraph') {
      state.working.body.splice(p, 1)
      markDirty()
      renderEditor()
    } else if (action === 'move-paragraph') {
      const dir = Number(button.dataset.dir)
      const target = p + dir
      if (target < 0 || target >= state.working.body.length) return
      const body = state.working.body
      ;[body[p], body[target]] = [body[target], body[p]]
      markDirty()
      renderEditor()
    }
  }

  host.oninput = (event) => {
    const span = event.target.closest('.text-node')
    if (!span) return
    const p = Number(span.dataset.p)
    const n = Number(span.dataset.n)
    const node = state.working.body?.[p]?.[n]
    if (!node || node.type !== 'text') return
    node.text = span.textContent ?? ''
    markDirty()
  }

  host.onkeydown = (event) => {
    const span = event.target.closest('.text-node')
    if (!span) return
    if (event.key === 'Enter') event.preventDefault()
  }

  host.onpaste = (event) => {
    const span = event.target.closest('.text-node')
    if (!span) return
    event.preventDefault()
    const text = (event.clipboardData?.getData('text/plain') ?? '').replace(/\r?\n/g, ' ')
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    range.deleteContents()
    const textNode = document.createTextNode(text)
    range.insertNode(textNode)
    range.setStartAfter(textNode)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
    const p = Number(span.dataset.p)
    const n = Number(span.dataset.n)
    const node = state.working.body?.[p]?.[n]
    if (node && node.type === 'text') node.text = span.textContent ?? ''
    markDirty()
  }
}

function removeBodyNode(p, n) {
  const paragraph = state.working.body?.[p]
  if (!Array.isArray(paragraph)) return
  paragraph.splice(n, 1)
  markDirty()
  renderEditor()
}

function focusTextNode(p, n) {
  requestAnimationFrame(() => {
    const element = document.querySelector(`.text-node[data-p="${p}"][data-n="${n}"]`)
    if (!element) return
    element.focus()
    const range = document.createRange()
    range.selectNodeContents(element)
    range.collapse(false)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  })
}

function renderRefTargets(query) {
  const list = $('#ref-target-list')
  if (!list) return
  const needle = query.trim().toLowerCase()
  const selfId = state.working?.id
  const entries = state.entries.filter((entry) => {
    if (entry.id === selfId) return false
    if (!needle) return true
    return [entry.id, entry.title, ...(entry.aliases ?? [])].join(' ').toLowerCase().includes(needle)
  })
  if (entries.length === 0) {
    list.innerHTML = '<p class="issue-empty">没有匹配的词条。</p>'
    return
  }
  const currentTarget = state.modal?.currentTarget
  const groups = []
  for (const kind of KIND_ORDER) {
    const prefix = `${kind}:`
    const items = entries.filter((entry) => entry.id.startsWith(prefix))
    if (items.length > 0) {
      groups.push(`<div class="target-group-title">${escapeHtml(kind === 'concept' ? '概念与机制' : KIND_LABELS[kind] ?? kind)}</div>`)
      groups.push(
        items
          .map(
            (entry) => `<button type="button" class="target-button" data-target-id="${escapeHtml(entry.id)}" style="${entry.id === currentTarget ? 'border-color:#b9d2c2;background:#f2f8f4' : ''}">
              <span><strong>${escapeHtml(entry.title || '（无标题）')}</strong><code>${escapeHtml(entry.id)}</code></span>
              <span class="badge ${entry.origin}">${entry.origin === 'authored' ? '手工' : '素材'}</span>
            </button>`,
          )
          .join(''),
      )
    }
  }
  const other = entries.filter((entry) => !KIND_ORDER.some((kind) => entry.id.startsWith(`${kind}:`)))
  if (other.length > 0) {
    groups.push('<div class="target-group-title">其他</div>')
    groups.push(
      other
        .map(
          (entry) => `<button type="button" class="target-button" data-target-id="${escapeHtml(entry.id)}">
            <span><strong>${escapeHtml(entry.title || '（无标题）')}</strong><code>${escapeHtml(entry.id)}</code></span>
            <span class="badge ${entry.origin}">${entry.origin === 'authored' ? '手工' : '素材'}</span>
          </button>`,
        )
        .join(''),
    )
  }
  list.innerHTML = groups.join('')
}

function openRefModal({ mode, p, n }) {
  let existing = null
  if (mode === 'edit' && n !== null) {
    const node = state.working?.body?.[p]?.[n]
    if (node?.type === 'ref') existing = node
  }
  state.modal = {
    type: 'ref',
    mode,
    p,
    n: mode === 'edit' ? n : null,
    label: existing?.label ?? '',
    currentTarget: existing?.target ?? '',
  }
  renderModal()
}

function renderModal() {
  const root = $('#modal-root')
  if (!state.modal) {
    root.innerHTML = ''
    return
  }
  const modal = state.modal
  root.innerHTML = `<div class="modal-backdrop" data-modal-backdrop="true">
    <div class="modal" role="dialog" aria-modal="true" aria-label="${modal.mode === 'edit' ? '修改引用' : '插入引用'}">
      <div class="modal-header">
        <h3>${modal.mode === 'edit' ? '修改引用' : '插入引用'}${modal.currentTarget ? ` · 当前目标 ${escapeHtml(modal.currentTarget)}` : ''}</h3>
        <button type="button" class="icon-btn" data-close-modal="true" aria-label="关闭">×</button>
      </div>
      <div class="modal-body">
        <label class="modal-label" for="ref-label">显示文字（可选，留空使用目标词条标题）</label>
        <input id="ref-label" type="text" value="${escapeHtml(modal.label)}" placeholder="例如：分摊" autocomplete="off" />
        <label class="modal-label" for="ref-search">选择目标词条</label>
        <input id="ref-search" type="search" placeholder="搜索标题、ID 或别名" autocomplete="off" />
        <div id="ref-target-list" class="target-list" style="margin-top:8px"></div>
      </div>
    </div>
  </div>`
  renderRefTargets('')
  const search = $('#ref-search')
  search.addEventListener('input', () => renderRefTargets(search.value))
  requestAnimationFrame(() => search.focus())
}

function closeModal() {
  state.modal = null
  renderModal()
}

function chooseRefTarget(targetId) {
  const modal = state.modal
  if (!modal) return
  const label = ($('#ref-label')?.value ?? '').trim()
  const node = label ? { type: 'ref', target: targetId, label } : { type: 'ref', target: targetId }
  if (!Array.isArray(state.working.body)) state.working.body = []
  if (modal.mode === 'edit') {
    const paragraph = state.working.body[modal.p]
    if (paragraph && modal.n !== null) paragraph[modal.n] = node
  } else {
    const paragraph = state.working.body[modal.p]
    if (paragraph) paragraph.push(node)
    else state.working.body.push([node])
  }
  closeModal()
  markDirty()
  renderEditor()
}

function selectEntry(id, { force = false } = {}) {
  if (!force && state.dirty && !window.confirm('当前词条有未保存的修改，确定放弃吗？')) return
  clearTimeout(state.validationTimer)
  state.validationTimer = null
  state.validationToken += 1
  state.selectedId = id
  state.isNew = false
  state.supplementEditing = false
  state.modal = null
  renderModal()
  const draft = state.draftById.get(id)
  if (draft) {
    state.working = clone(draft)
    state.original = clone(draft)
    state.supplementEditing = true
  } else {
    state.working = { id }
    state.original = null
  }
  state.dirty = false
  state.validationIssues = state.issues
  state.previewEntries = state.entries
  state.validationPending = false
  const pane = $('.editor-pane')
  if (pane) pane.scrollTop = 0
  renderAll()
}

function startNewEntry() {
  if (state.dirty && !window.confirm('当前词条有未保存的修改，确定放弃吗？')) return
  clearTimeout(state.validationTimer)
  state.validationTimer = null
  state.validationToken += 1
  state.selectedId = null
  state.isNew = true
  state.supplementEditing = true
  state.working = { id: 'concept:', title: '', aliases: [], body: [] }
  state.original = null
  state.dirty = true
  state.validationIssues = []
  state.previewEntries = []
  state.validationPending = false
  state.modal = null
  renderModal()
  const pane = $('.editor-pane')
  if (pane) pane.scrollTop = 0
  renderAll()
  updateHeader()
  scheduleValidation()
  requestAnimationFrame(() => {
    const input = $('#field-id')
    if (input) {
      input.focus()
      input.setSelectionRange(input.value.length, input.value.length)
    }
  })
}

function draftsForValidation() {
  const list = [...state.drafts]
  if (!state.working) return list
  const draft = cleanDraft(state.working)
  const include = state.isNew || state.draftById.has(draft.id) || hasOverrides(draft)
  if (!include) return list
  const index = list.findIndex((item) => item.id === draft.id)
  if (index === -1) list.push(draft)
  else list[index] = draft
  return list
}

function scheduleValidation() {
  clearTimeout(state.validationTimer)
  if (!state.working) return
  state.validationPending = true
  state.validationToken += 1
  const token = state.validationToken
  updateHeader()
  state.validationTimer = setTimeout(async () => {
    try {
      const result = await api('/api/validate', {
        method: 'POST',
        body: JSON.stringify({ drafts: draftsForValidation() }),
      })
      if (token !== state.validationToken) return
      state.previewEntries = result.entries
      state.validationIssues = result.issues
      state.validationPending = false
      renderPreview()
      renderIssues()
      updateHeader()
    } catch (error) {
      if (token !== state.validationToken) return
      state.validationPending = false
      state.validationIssues = [
        { severity: 'error', code: 'network', message: `校验请求失败：${error.message}` },
      ]
      renderIssues()
      updateHeader()
      toast(error.message, true)
    }
  }, 220)
}

async function saveCurrent() {
  if (!state.working || state.saving) return
  const base = currentBaseEntry()
  const draft = cleanDraft(state.working)
  if (state.isNew) {
    const id = String(draft.id ?? '').trim()
    if (!id) {
      toast('请填写词条 ID', true)
      return
    }
    draft.id = id
    if (state.entryById.has(id) || state.draftById.has(id)) {
      toast('该词条 ID 已存在，请从左侧选择对应词条', true)
      return
    }
  }
  if (base && !state.isNew && !hasOverrides(draft)) {
    toast('至少填写一项手工内容，或点击“恢复为素材目录默认”', true)
    return
  }
  state.saving = true
  updateHeader()
  try {
    const result = await api('/api/entry', {
      method: 'PUT',
      body: JSON.stringify({ draft }),
    })
    applyData(result)
    state.selectedId = draft.id
    state.isNew = false
    state.supplementEditing = true
    const saved = state.draftById.get(draft.id)
    state.working = clone(saved ?? { id: draft.id })
    state.original = clone(saved ?? null)
    state.dirty = false
    state.validationIssues = state.issues
    state.previewEntries = state.entries
    state.validationPending = false
    renderAll()
    toast('已保存到 data/encyclopedia')
  } catch (error) {
    if (error.status === 422 && Array.isArray(error.payload?.issues)) {
      state.validationIssues = error.payload.issues
      state.validationPending = false
      renderPreview()
      renderIssues()
      updateHeader()
    }
    toast(error.message, true)
  } finally {
    state.saving = false
    updateHeader()
  }
}

async function deleteCurrent() {
  if (!state.selectedId || !state.draftById.has(state.selectedId)) return
  const id = state.selectedId
  const base = state.catalogById.get(id)
  const message = base
    ? '恢复为素材目录默认会删除这个手工词条的所有覆盖内容，继续吗？'
    : '确定删除这个手工词条吗？如果其他词条引用了它，删除会被阻止。'
  if (!window.confirm(message)) return
  try {
    const result = await api(`/api/entry?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    applyData(result)
    clearTimeout(state.validationTimer)
    state.validationToken += 1
    state.validationPending = false
    state.validationIssues = state.issues
    state.previewEntries = state.entries
    state.dirty = false
    if (base) {
      state.selectedId = id
      state.isNew = false
      state.supplementEditing = false
      state.working = { id }
      state.original = null
      renderAll()
    } else {
      const next = state.entries.find((entry) => entry.origin === 'authored') ?? state.entries[0]
      if (next) selectEntry(next.id, { force: true })
      else {
        state.selectedId = null
        state.working = null
        renderAll()
      }
    }
    toast(base ? '已恢复为素材目录默认' : '已删除词条')
  } catch (error) {
    if (error.status === 422 && Array.isArray(error.payload?.issues)) {
      state.validationIssues = error.payload.issues
      state.validationPending = false
      renderPreview()
      renderIssues()
      updateHeader()
    }
    toast(error.message, true)
  }
}

function discardCurrent() {
  if (!state.dirty) return
  clearTimeout(state.validationTimer)
  state.validationTimer = null
  state.validationToken += 1
  state.validationPending = false
  state.modal = null
  renderModal()
  if (state.isNew) {
    state.isNew = false
    state.working = null
    state.original = null
    state.dirty = false
    const first = state.entries.find((entry) => entry.origin === 'authored') ?? state.entries[0]
    if (first) selectEntry(first.id, { force: true })
    else {
      state.selectedId = null
      renderAll()
    }
    return
  }
  const saved = currentSavedDraft()
  if (saved) {
    state.working = clone(saved)
    state.original = clone(saved)
    state.supplementEditing = true
  } else {
    state.working = { id: state.selectedId }
    state.original = null
    state.supplementEditing = false
  }
  state.dirty = false
  state.validationIssues = state.issues
  state.previewEntries = state.entries
  renderAll()
}

function toast(message, isError = false) {
  for (const existing of $$('.toast')) existing.remove()
  const element = document.createElement('div')
  element.className = `toast${isError ? ' error' : ''}`
  element.textContent = message
  document.body.append(element)
  setTimeout(() => element.remove(), 2600)
}

function bindGlobalEvents() {
  $('#save-btn').addEventListener('click', saveCurrent)
  $('#discard-btn').addEventListener('click', discardCurrent)
  $('#new-entry-btn').addEventListener('click', startNewEntry)
  $('#empty-new-btn').addEventListener('click', startNewEntry)
  $('#search-input').addEventListener('input', (event) => {
    state.query = event.target.value
    renderList()
  })
  $('#clear-search').addEventListener('click', () => {
    state.query = ''
    $('#search-input').value = ''
    renderList()
  })
  $('.filters').addEventListener('click', (event) => {
    const button = event.target.closest('.filter')
    if (!button) return
    state.filter = button.dataset.filter
    renderList()
  })
  $('#entry-list').addEventListener('click', (event) => {
    const button = event.target.closest('.entry-button')
    if (button) selectEntry(button.dataset.entryId)
  })
  $('#modal-root').addEventListener('click', (event) => {
    if (event.target.matches('[data-modal-backdrop]')) {
      closeModal()
      return
    }
    if (event.target.closest('[data-close-modal]')) {
      closeModal()
      return
    }
    const target = event.target.closest('[data-target-id]')
    if (target) chooseRefTarget(target.dataset.targetId)
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.modal) {
      closeModal()
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (!$('#save-btn').disabled) saveCurrent()
    }
  })
  window.addEventListener('beforeunload', (event) => {
    if (state.dirty) {
      event.preventDefault()
      event.returnValue = ''
    }
  })
}

function renderAll() {
  renderList()
  renderEditor()
  renderPreview()
  renderIssues()
  updateHeader()
}

async function init() {
  bindGlobalEvents()
  try {
    const data = await api('/api/data')
    applyData(data)
    const first = state.entries.find((entry) => entry.origin === 'authored') ?? state.entries[0]
    if (first) selectEntry(first.id, { force: true })
    else renderAll()
  } catch (error) {
    $('#source-path').textContent = `加载失败：${error.message}`
    $('#empty-state').hidden = false
    $('#editor-content').hidden = true
    toast(error.message, true)
  }
}

init()
