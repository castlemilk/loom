import { cardSize, glyphMinimum, paintCover } from './geometry.js'

// Drift, lanes and orbit share Loom's orthographic projection. Transform the
// entire artwork layer once for pan/zoom; only moving nodes update their own CSS.
export function attachArtwork(graph, stage, nodes, atlas, atlasURL, shape, select) {
  const document = stage.ownerDocument
  const layer = document.createElement('div')
  layer.className = 'la-artwork-layer'
  const labels = document.createElement('div')
  labels.className = 'la-hub-layer'
  stage.append(layer, labels)
  const cards = [], hubs = []
  nodes.forEach((node, i) => {
    if (node.record) cards.push({ node, i: i * 4, size: cardSize(shape, node.record.cover) })
    else {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'la-hub'
      const icon = document.createElement('img')
      icon.alt = ''
      icon.src = node.icon
      const title = document.createElement('span')
      title.textContent = node.label
      button.append(icon, title)
      button.onclick = () => select(node)
      labels.append(button)
      hubs.push({ i: i * 4, button, icon })
    }
  })
  let lastTransform = '', lastProjection, selection = null

  function applySize(card) {
    const { w, h } = card.size
    card.element.style.width = w + 'px'
    card.element.style.height = h + 'px'
  }
  function mount(card) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'la-card'
    button.setAttribute('aria-label', card.node.label)
    button.title = card.node.label
    button.onclick = () => select(card.node)
    const face = document.createElement('span')
    face.className = 'la-card-face'
    const cover = document.createElement('span')
    cover.className = 'la-card-cover'
    paintCover(cover, card.node.record.cover, atlas, atlasURL, undefined, card.node.record.thumbnail)
    const faceWidth = card.size.w, faceHeight = card.size.h
    if (card.node.record.cover) {
      const ratio = card.node.record.cover[2] / card.node.record.cover[3]
      cover.style.width = Math.min(100, 100 * faceHeight * ratio / faceWidth) + '%'
    }
    face.append(cover)
    button.append(face)
    layer.append(button)
    card.element = button
    card.cover = cover
    applySize(card)
    if (selection === card.node.id) button.setAttribute('aria-current', 'true')
  }
  function project({ points, width, height, zoom, projectionVersion }) {
    if (projectionVersion !== undefined && lastProjection === projectionVersion) return
    lastProjection = projectionVersion
    const viewport = graph.getViewport()
    const left = width / 2 - viewport.x * zoom
    const top = height / 2 - viewport.y * zoom
    const transform = `translate(${left}px,${top}px) scale(${zoom})`
    if (transform !== lastTransform) {
      layer.style.transform = lastTransform = transform
    }
    for (const card of cards) {
      const { w, h } = card.size
      const x = points[card.i], y = points[card.i + 1]
      const hw = w * zoom / 2, hh = h * zoom / 2
      const visible = Math.max(hw, hh) >= 5 &&
        x + hw >= 0 && y + hh >= 0 && x - hw <= width && y - hh <= height
      card.visible = visible
      if (!visible) {
        if (card.element && !card.element.hidden && document.activeElement !== card.element) card.element.hidden = true
        continue
      }
      if (!card.element) mount(card)
      if (card.element.hidden) card.element.hidden = false
      // Quantize world coordinates to ignore float noise from projecting a pan.
      const wx = Math.round((x - left) / zoom * 32) / 32
      const wy = Math.round((y - top) / zoom * 32) / 32
      if (wx !== card.x || wy !== card.y) {
        card.element.style.transform = `translate(${wx}px,${wy}px) translate(-50%,-50%)`
        card.x = wx
        card.y = wy
      }
    }
    for (const { i, button, icon } of hubs) {
      const x = points[i], y = points[i + 1], r = points[i + 2]
      const visible = r >= glyphMinimum && x >= 0 && y >= 0 && x <= width && y <= height
      if (button.hidden === visible) button.hidden = !visible
      if (!visible) continue
      const size = Math.min(34, Math.max(8, Math.round(1.8 * r))) + 'px'
      if (icon.style.width !== size) icon.style.width = icon.style.height = size
      const position = `translate(${Math.round(x)}px,${Math.round(y)}px) translateX(-50%)`
      if (button.style.transform !== position) button.style.transform = position
    }
  }
  const unsubscribe = graph.onFrame(project)
  const background = graph.on('backgroundclick', ({ x, y }) => {
    const { points, zoom } = graph.getFrame()
    const card = cards.findLast(({ i, visible, size }) => visible &&
      Math.abs(points[i] - x) * 2 <= size.w * zoom && Math.abs(points[i + 1] - y) * 2 <= size.h * zoom)
    if (card) select(card.node)
  })
  return {
    setShape(next) {
      lastProjection = undefined
      for (const card of cards) {
        card.size = cardSize(next, card.node.record.cover)
        if (!card.element) continue
        applySize(card)
        const cover = card.node.record.cover
        if (cover) card.cover.style.width = Math.min(100, 100 * card.size.h * cover[2] / cover[3] / card.size.w) + '%'
      }
      graph.invalidate()
    },
    select(id) {
      selection = id
      for (const { node, element } of cards) {
        if (element?.hasAttribute('aria-current') && node.id !== id) element.removeAttribute('aria-current')
        if (element && node.id === id && !element.hasAttribute('aria-current')) element.setAttribute('aria-current', 'true')
      }
    },
    destroy() {
      unsubscribe()
      background()
      layer.remove()
      labels.remove()
    },
  }
}
