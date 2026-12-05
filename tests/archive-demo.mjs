import assert from 'node:assert/strict'

export async function archiveDemo(page, url, { touch = false } = {}) {
  const errors = []
  const requests = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => requests.push(request.url()))
  await page.addInitScript(() => {
    window.archiveHeadings = 0
    new MutationObserver(() => {
      const headings = [...document.querySelectorAll('h1')].filter(heading => heading.textContent === 'Archives Design')
      window.archiveHeadings = Math.max(window.archiveHeadings, headings.length)
    }).observe(document, { childList: true, subtree: true })
  })
  await Promise.all([
    page.waitForEvent('worker', worker => worker.url().endsWith('/layout-worker.js')),
    page.goto(url),
  ])
  const graph = page.getByLabel('Interactive archive graph', { exact: true })
  await graph.waitFor()
  assert.equal(await page.evaluate(() => window.archiveHeadings), 1, 'The archive has one heading throughout loading')
  await page.getByRole('heading', { name: 'Archives Design', exact: true }).waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.la-card:not([hidden])').length > 20)
  const covers = () => requests.filter(url => url.endsWith('/covers.webp'))
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(item => item.name.endsWith('/covers.webp')))
  assert.equal(covers().length, 1)

  const layout = page.getByLabel('Layout', { exact: true })
  for (const mode of ['force', 'diagram', 'hybrid']) {
    await layout.selectOption(mode)
    await page.locator('.la-card:not([hidden])').first().waitFor()
  }
  await page.getByLabel('Card shape', { exact: true }).selectOption('landscape')
  await page.waitForFunction(() => {
    const cards = Array.from(document.querySelectorAll('.la-card:not([hidden]) .la-card-face'))
    const icons = Array.from(document.querySelectorAll('.la-hub:not([hidden]) img'), img => img.getBoundingClientRect())
    return cards.length > 20 && icons.length > 4 && cards.every(card => {
      const style = getComputedStyle(card)
      const face = card.getBoundingClientRect()
      return Math.abs(parseFloat(style.width) / parseFloat(style.height) - 1.5) < .025 &&
        icons.every(icon => face.right <= icon.left || face.left >= icon.right || face.bottom <= icon.top || face.top >= icon.bottom)
    })
  })
  const search = page.getByLabel('Search', { exact: true })
  await search.fill('Hawaii')
  await page.getByRole('tab', { name: 'List', exact: true }).click()
  const item = page.getByRole('button', { name: 'Hawaii Travel Poster', exact: true })
  if (touch) await item.tap()
  else await item.click()
  const inspector = page.getByRole('complementary', { name: 'Artwork details', exact: true })
  await inspector.getByRole('heading', { name: 'Hawaii Travel Poster', exact: true }).waitFor()
  await inspector.getByText('Continental Airlines', { exact: true }).waitFor()
  assert.match(await inspector.getByRole('link', { name: 'Open source', exact: false }).getAttribute('href'), /^https:\/\//)
  assert.equal(await page.getByRole('columnheader', { name: 'Classification', exact: true }).count(), 1)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.equal(covers().length, 1)
  assert.deepEqual(errors, [])
  return { artworkAtlasRequests: covers().length, touch }
}

export async function letterformDemo(page, url, { touch = false } = {}) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(url)
  await page.getByRole('heading', { name: 'Letterform Archive', exact: true }).waitFor()
  await page.getByLabel('Interactive archive graph', { exact: true }).waitFor()
  await page.getByLabel('Group by', { exact: true }).selectOption('creator')
  await page.getByLabel('Filter group', { exact: true }).selectOption('Gans')
  await page.getByLabel('Search', { exact: true }).fill('Escritura Isabel')
  await page.getByRole('tab', { name: 'List', exact: true }).click()
  await page.getByRole('columnheader', { name: 'Foundry' }).waitFor()
  const item = page.getByRole('button', { name: 'Escritura Isabel, Gans specimen', exact: true })
  if (touch) await item.tap()
  else await item.click()
  const inspector = page.getByRole('complementary', { name: 'Artwork details', exact: true })
  assert.match(await inspector.getByRole('link', { name: 'Open source', exact: false }).getAttribute('href'),
    /^https:\/\/www\.flickr\.com\/photos\/letterformarchive\/\d+\/$/)
  assert.ok((await inspector.locator('.la-detail-cover').getAttribute('style')).includes('https://live.staticflickr.com/'))
  await inspector.getByText('Gans', { exact: true }).waitFor()
  await inspector.getByText('No known copyright restrictions', { exact: true }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  return { touch }
}
