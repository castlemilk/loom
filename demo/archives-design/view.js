import { createGraph, parchment, WebGL2UnavailableError } from '../../dist/index.js'
import { clusterLayout } from '../../dist/clusters.js'
import { attachArtwork } from './artwork.js'
import { artworkRadius, hubRadius, paintCover } from './geometry.js'

const layouts = { force: ['drift', 0], hybrid: ['drift', .32], gravity: ['orbit', .72], diagram: ['lanes', 1] }
const coverShapes = { auto: 'Auto fit', portrait: 'Portrait', square: 'Square', landscape: 'Landscape' }
const pageSize = 25
const rootId = 'archive'
const normalize = (value) => String(value ?? '').normalize('NFKD').toLocaleLowerCase()

export function mountArchiveDemo(host, data, assets, workerURL) {
  const doc = host.ownerDocument
  const atlasURL = new URL('covers.webp', assets).href
  const title = data.title ?? 'Archives Design'
  const columns = data.columns ?? [['year', 'Year'], ['classification', 'Classification'], ['creator', 'Creator'], ['style', 'Design style']]
  const groups = (record, field) => record.groups[field]
  const iconURL = (icon) => new URL('icons/knowledge-' + icon + '.webp', assets).href
  const indexed = data.entries.map(record => ({
    record, text: normalize([record.title, record.creator, record.classification, record.year, record.tags, ...Object.values(record.groups).flat()].join(' ')),
  }))
  const lifetime = new AbortController()
  host.innerHTML = `
    <div class="la-header"><div><h1></h1><p></p></div>
      <div class="la-tabs" role="tablist" aria-label="Archive view">
        <button type="button" role="tab" id="la-graph-tab" aria-controls="la-results" data-view="graph">Graph</button>
        <button type="button" role="tab" id="la-list-tab" aria-controls="la-results" data-view="list">List</button>
      </div>
    </div>
    <div class="la-filters">
      <label>Search<input type="search" aria-label="Search" placeholder="Titles, designers, metadata"></label>
      <label>Group by<select aria-label="Group by" data-field="group"></select></label>
      <label>Filter group<select aria-label="Filter group" data-field="filter"></select></label>
      <button type="button" data-action="reset" hidden>Reset filters</button>
    </div>
    <p class="la-status" role="status"></p>
    <div class="la-workspace">
      <div id="la-results" role="tabpanel">
        <div class="la-graph">
          <div class="la-graph-tools">
            <label>Layout<select aria-label="Layout" data-field="layout"></select></label>
            <label>Card shape<select aria-label="Card shape" data-field="shape"></select></label>
            <div class="la-zoom" role="group" aria-label="Viewport">
              <button type="button" aria-label="Zoom out" data-action="out">−</button>
              <button type="button" aria-label="Zoom in" data-action="in">+</button>
              <button type="button" data-action="fit">Fit graph</button>
            </div>
          </div>
          <div class="la-stage"><canvas aria-label="Interactive archive graph" tabindex="0"></canvas></div>
        </div>
        <div class="la-list" hidden></div>
        <p class="la-empty" hidden>No artworks match these filters.</p>
      </div>
      <aside class="la-inspector" aria-label="Artwork details" hidden></aside>
    </div>
    <p class="la-source">Source collection and cover previews from <a rel="noreferrer"></a>.</p>`
  const find = (selector) => host.querySelector(selector)
  find('.la-header h1').textContent = title
  find('.la-header p').textContent = data.description ?? 'Graphic design books, posters and other printed works.'
  const sourceLink = find('.la-source a')
  sourceLink.href = data.source ?? 'https://archives.design/'
  sourceLink.textContent = data.credit ?? title
  const form = Object.fromEntries(['group', 'filter', 'layout', 'shape'].map(key => [key, find(`[data-field="${key}"]`)]))
  const search = find('input'), graphPanel = find('.la-graph'), listPanel = find('.la-list'), inspector = find('.la-inspector')
  const stage = find('.la-stage'), canvas = find('canvas'), status = find('.la-status')
  const graphTabs = [...host.querySelectorAll('[role="tab"]')]
  const previousViews = new Map()
  let view = 'graph', group = 'classification', filter = '', mode = 'hybrid', shape = 'auto'
  let query = '', page = 0, selected = null, sort = 'title', descending = false
  let graph, artwork, graphNodes = [], visible = [], filterFrame, sourceButton
  const on = (element, event, listener) => element.addEventListener(event, listener, { signal: lifetime.signal })
  const element = (tag, value) => {
    const el = doc.createElement(tag)
    if (value !== undefined) el.textContent = value
    return el
  }
  const option = (value, label) => {
    const el = element('option', label)
    el.value = value
    return el
  }
  for (const [value, label] of Object.entries(data.fields)) form.group.append(option(value, label))
  for (const [value, label] of Object.entries(coverShapes)) form.shape.append(option(value, label))
  for (const value of Object.keys(layouts)) form.layout.append(option(value, value[0].toUpperCase() + value.slice(1)))
  form.layout.value = mode

  function destroyGraph() {
    artwork?.destroy()
    graph?.destroy()
    graph = artwork = undefined
  }
  function recordSelection(record, origin) {
    sourceButton = origin
    selected = record
    graph?.select(record?.id ?? null)
    artwork?.select(record?.id ?? null)
    inspector.replaceChildren()
    inspector.hidden = !record
    if (!record) return
    const close = element('button', 'Close')
    close.type = 'button'
    close.className = 'la-close'
    close.onclick = () => {
      const returnTo = sourceButton
      recordSelection(null)
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true })
      else find(`[data-view="${view}"]`).focus({ preventScroll: true })
    }
    const heading = element('h2', record.title)
    heading.tabIndex = -1
    const cover = element('div')
    cover.className = 'la-detail-cover'
    paintCover(cover, record.cover, data.atlas, atlasURL, [240, 138], record.thumbnail)
    const fields = element('dl')
    for (const [label, value] of [...columns.map(([field, label]) => [label, record[field]]),
      ['Catalogue', record.catalogue], ['Credit', data.credit], ['Rights', record.rights]]) {
      if (value) fields.append(element('dt', label), element('dd', value))
    }
    const link = element('a', 'Open source ↗')
    link.href = record.source
    link.target = '_blank'
    link.rel = 'noreferrer'
    inspector.append(close, heading, cover)
    if (record.description) inspector.append(element('p', record.description))
    inspector.append(fields, link)
    heading.focus({ preventScroll: true })
  }

  function activate(node) {
    if (node.record) {
      recordSelection(node.record, doc.activeElement)
      return
    }
    if (node.id === rootId) {
      search.value = query = ''
      filter = ''
    } else filter = node.label
    page = 0
    update()
  }

  function showGraph() {
    destroyGraph()
    if (!visible.length) return
    const counts = new Map()
    for (const record of visible) for (const name of groups(record, group)) counts.set(name, (counts.get(name) ?? 0) + 1)
    const hub = (id, label, kind, icon) => ({ id, label, kind, section: label, icon: iconURL(icon), markerColor: parchment.bg })
    graphNodes = [hub(rootId, title, 'hub', 'archive')]
    const links = []
    const groupId = (name) => 'group:' + name
    for (const [name] of counts) {
      graphNodes.push(hub(groupId(name), name, 'group', data.icons[group]?.[name] ?? 'unknown'))
      links.push({ source: groupId(name), target: rootId })
    }
    for (const record of visible) {
      const names = groups(record, group)
      graphNodes.push({ id: record.id, label: record.title, kind: 'artwork', section: names[0], record, markerColor: parchment.bg })
      for (const name of names) links.push({ source: record.id, target: groupId(name) })
    }
    const [loomMode, blend] = layouts[mode]
    const clusters = clusterLayout(graphNodes, node => node.section, { spacing: 68, gap: 110, aspectRatio: 1.4 })
    graphNodes = graphNodes.map(node => ({ ...node, ...clusters.anchor(node), pinned: false }))
    try {
      graph = createGraph(canvas, {
        nodes: graphNodes, links, mode: loomMode,
        ...(loomMode === 'drift' && { sim: 'worker', workerURL }),
        layout: { blend, repulsion: 4, linkDistance: 115, laneGap: 230, rowGap: 110, orbitGap: 110,
          laneBy: node => node.section, laneOrder: [title, ...counts.keys()],
          anchor: mode === 'hybrid' ? clusters.anchor : undefined },
        theme: { ...parchment, labels: { visibility: 'none' },
          nodes: { artwork: false, ringWidth: 0, resolve: node => ({ radius: node.record ? artworkRadius : hubRadius, shape: 'circle' }) },
          wires: { routing: 'patch', color: '#756d5e', opacity: .5, width: 1.1 },
        },
      })
    } catch (error) {
      if (!(error instanceof WebGL2UnavailableError)) throw error
      changeView('list')
      status.textContent += ' · Graph requires WebGL 2'
      return
    }
    artwork = attachArtwork(graph, stage, graphNodes, data.atlas, atlasURL, shape, activate)
    const byID = new Map(graphNodes.map(node => [node.id, node]))
    graph.on('nodeclick', id => activate(byID.get(id)))
    if (selected) {
      graph.select(selected.id)
      artwork.select(selected.id)
    }
    const saved = previousViews.get(mode)
    if (saved) graph.setViewport(saved)
    else if (mode === 'force') {
      // Refit after the first force run settles. User-initiated pan or zoom takes precedence.
      let positions = graph.stats().simTicks, timer
      const opened = graph.getViewport()
      const stop = graph.onFrame(() => {
        const ticks = graph.stats().simTicks
        if (ticks === positions) return
        positions = ticks
        clearTimeout(timer)
        timer = setTimeout(() => {
          stop()
          const current = graph?.getViewport()
          if (current && current.x === opened.x && current.y === opened.y && current.zoom === opened.zoom) graph.fit()
        }, 160)
      })
      graph.on('destroy', () => clearTimeout(timer))
    }
  }

  function showList() {
    listPanel.replaceChildren()
    if (!visible.length) return
    const sorted = [...visible].sort((a, b) => (descending ? -1 : 1) * String(a[sort]).localeCompare(String(b[sort]), undefined, { numeric: true }))
    const table = element('table'), head = table.createTHead().insertRow(), body = table.createTBody()
    for (const [field, name] of [['title', 'Title'], ...columns]) {
      const th = element('th')
      const button = element('button', name)
      button.type = 'button'
      button.onclick = () => { descending = field === sort && !descending; sort = field; page = 0; showList() }
      if (field === sort) th.setAttribute('aria-sort', descending ? 'descending' : 'ascending')
      th.append(button)
      head.append(th)
    }
    for (const record of sorted.slice(page * pageSize, (page + 1) * pageSize)) {
      const row = body.insertRow(), first = row.insertCell()
      const cover = element('span'), button = element('button', record.title)
      cover.className = 'la-list-cover'
      const face = element('span')
      paintCover(face, record.cover, data.atlas, atlasURL, [32, 38], record.thumbnail)
      cover.append(face)
      button.type = 'button'
      button.onclick = () => recordSelection(record, button)
      first.append(cover, button)
      for (const [field] of columns) row.insertCell().textContent = record[field] || '—'
    }
    const scroller = element('div')
    scroller.className = 'la-table-wrap'
    scroller.tabIndex = 0
    scroller.setAttribute('aria-label', 'Archive list')
    scroller.append(table)
    const paging = element('div')
    paging.className = 'la-pagination'
    if (sorted.length > pageSize) {
      for (const [label, change, disabled] of [['Previous', -1, page === 0], ['Next', 1, (page + 1) * pageSize >= sorted.length]]) {
        const button = element('button', label)
        button.type = 'button'
        button.disabled = disabled
        button.onclick = () => { page += change; showList(); listPanel.querySelector('.la-table-wrap')?.focus() }
        paging.append(button)
      }
      paging.prepend(element('span', `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, sorted.length)} of ${sorted.length}`))
    }
    listPanel.append(scroller, paging)
  }

  function changeView(next) {
    if (next === view) return
    if (graph) previousViews.set(mode, graph.getViewport())
    view = next
    applyView()
  }
  function applyView() {
    graphPanel.hidden = view !== 'graph' || !visible.length
    listPanel.hidden = view !== 'list' || !visible.length
    find('.la-empty').hidden = visible.length > 0
    find('#la-results').setAttribute('aria-labelledby', `la-${view}-tab`)
    for (const tab of graphTabs) {
      const checked = tab.dataset.view === view
      tab.tabIndex = checked ? 0 : -1
      tab.setAttribute('aria-selected', String(checked))
    }
    if (view === 'graph') showGraph()
    else { destroyGraph(); showList() }
  }
  function update() {
    previousViews.clear()
    const terms = normalize(query).trim().split(/\s+/).filter(Boolean)
    const matches = indexed.filter(({ text }) => terms.every(term => text.includes(term))).map(({ record }) => record)
    const counts = new Map()
    for (const record of matches) for (const name of groups(record, group)) counts.set(name, (counts.get(name) ?? 0) + 1)
    if (filter && !counts.has(filter)) counts.set(filter, 0)
    form.filter.replaceChildren(option('', 'All groups'), ...[...counts].sort(([a], [b]) => a.localeCompare(b))
      .map(([value, count]) => option(value, `${value} (${count})`)))
    form.filter.value = filter
    visible = filter ? matches.filter(record => groups(record, group).includes(filter)) : matches
    if (selected && !visible.includes(selected)) recordSelection(null)
    find('[data-action="reset"]').hidden = !query.trim() && !filter
    status.textContent = visible.length === data.entries.length ? `${visible.length} artworks` : `${visible.length} of ${data.entries.length} artworks`
    applyView()
  }

  on(search, 'input', () => {
    query = search.value
    page = 0
    cancelAnimationFrame(filterFrame)
    filterFrame = requestAnimationFrame(update)
  })
  on(form.group, 'change', () => { group = form.group.value; filter = ''; page = 0; update() })
  on(form.filter, 'change', () => { filter = form.filter.value; page = 0; update() })
  on(form.layout, 'change', () => {
    if (graph) previousViews.set(mode, graph.getViewport())
    mode = form.layout.value
    showGraph()
  })
  on(form.shape, 'change', () => { shape = form.shape.value; artwork?.setShape(shape) })
  on(find('[data-action="reset"]'), 'click', () => { search.value = query = filter = ''; page = 0; update(); search.focus() })
  on(find('[data-action="fit"]'), 'click', () => graph?.fit())
  for (const [name, by] of [['in', 1.25], ['out', .8]]) on(find(`[data-action="${name}"]`), 'click', () => {
    if (!graph) return
    const viewport = graph.getViewport()
    graph.setViewport({ ...viewport, zoom: Math.max(.015, Math.min(32, viewport.zoom * by)) })
  })
  for (const tab of graphTabs) {
    on(tab, 'click', () => changeView(tab.dataset.view))
    on(tab, 'keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      const next = event.key === 'Home' ? 'graph' : event.key === 'End' ? 'list' : view === 'graph' ? 'list' : 'graph'
      changeView(next)
      find(`[data-view="${next}"]`).focus()
    })
  }
  on(host, 'keydown', event => {
    if (event.key === 'Escape' && selected) inspector.querySelector('.la-close')?.click()
  })
  update()
  return { destroy() { cancelAnimationFrame(filterFrame); lifetime.abort(); destroyGraph(); host.replaceChildren() } }
}
