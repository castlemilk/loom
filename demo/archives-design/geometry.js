export const artworkRadius = 26
export const hubRadius = 38
export const glyphMinimum = 3.5

export const shapes = { auto: 44 / 54, portrait: 44 / 54, square: 1, landscape: 3 / 2 }
const cardBase = artworkRadius * 2.65 + 2
const maximumSide = cardBase * 1.6
const minimumZoom = glyphMinimum / hubRadius
// The worker reserves room for the widest or tallest card and a legible glyph.
export const hubClearance = Math.ceil(maximumSide / 2 + 4.25 / minimumZoom + 8)

export function cardSize(shape, cover) {
  const ratio = shape === 'auto' && cover ? cover[2] / cover[3] : shapes[shape]
  const w = cardBase * Math.sqrt(ratio / shapes.portrait)
  const h = w / ratio
  const scale = Math.min(1, maximumSide / Math.max(w, h))
  return { w: w * scale, h: h * scale }
}

export function paintCover(element, cover, atlas, atlasURL, bounds, thumbnail) {
  if (!cover) return
  const [x, y, w, h] = cover
  element.style.aspectRatio = w / h
  if (bounds) element.style.width = Math.min(bounds[0], bounds[1] * w / h) + 'px'
  if (thumbnail) {
    element.style.backgroundImage = `url("${thumbnail}")`
    element.style.backgroundSize = 'contain'
    element.style.backgroundPosition = 'center'
    return
  }
  const [width, height] = atlas
  element.style.backgroundImage = `url("${atlasURL}")`
  element.style.backgroundSize = `${100 * width / w}% ${100 * height / h}%`
  element.style.backgroundPosition = `${100 * x / (width - w)}% ${100 * y / (height - h)}%`
}
