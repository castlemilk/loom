import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { serve } from './serve.mjs'
import { measure } from './measure.mjs'
import { standaloneAtlases, studio } from '../tests/studio.mjs'
import { archiveDemo } from '../tests/archive-demo.mjs'

const bench = process.argv.includes('--bench'),
  update = process.argv.includes('--update-golden')
const out = new URL('../artifacts/', import.meta.url)
await mkdir(out, { recursive: true })
const sites = []
let browser
const report = {}
try {
  sites.push(await serve(0, true))
  sites.push(await serve(0, false))
  browser = await chromium.launch({
    channel: process.env.LOOM_BROWSER_CHANNEL,
    headless: process.env.LOOM_HEADFUL !== '1',
    args: bench ? [] : ['--enable-unsafe-swiftshader'],
  })
  async function run(name, args = [], options = {}) {
    const ctx = await browser.newContext({
      viewport: { width: 1024, height: 768 },
      deviceScaleFactor: 1,
      reducedMotion: options.motion ?? (bench ? 'no-preference' : 'reduce'),
    })
    const page = await ctx.newPage(),
      errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    try {
      await page.goto(sites[options.isolated === false ? 1 : 0].url + '/tests/blank.html')
      const result = await page.evaluate(
        async ([n, a]) => (await import('/tests/browser-scenarios.mjs'))[n](...a),
        [name, args],
      )
      if (name === 'bubbleLayers') {
        const capture = (clip) => page.screenshot({ clip, animations: 'disabled' })
        const child = await capture(result.marker), background = await capture(result.overlap)
        await page.locator('#testFill').click()
        assert.deepEqual(await capture(result.marker), child, 'Opaque overlapping group fills must preserve child marker pixels')
        assert.notDeepEqual(await capture(result.overlap), background, 'The empty space between markers must show the group fills')
        await page.evaluate(() => document.getElementById('finishFixture').click())
      }
      if (name === 'wireMotion') {
        for (const reducedMotion of ['reduce', 'no-preference']) {
          await page.emulateMedia({ reducedMotion })
          await page.evaluate(async (reduce) => (await import('/tests/browser-scenarios.mjs')).wireMotionPreference(reduce), reducedMotion === 'reduce')
        }
      }
      assert.deepEqual(errors, [])
      return result
    } finally {
      await ctx.close()
    }
  }
  if (!bench) {
    const studioCtx = await browser.newContext({
      viewport: { width: 1160, height: 760 },
      reducedMotion: 'reduce',
    })
    try {
      const page = await studioCtx.newPage(), demoURL = sites[0].url + '/demo/'
      report.studio = await studio(page, demoURL)
      report.standaloneAtlases = await standaloneAtlases(page, demoURL)
      report.archiveDemo = await archiveDemo(await studioCtx.newPage(), demoURL + 'archives-design/')
    } finally {
      await studioCtx.close()
    }
    report.bubbleLayers = await run('bubbleLayers')
    report.lifecycle = await run('lifecycle')
    report.contextAndArt = await run('contextAndArt')
    report.shared = await run('worker', ['shared'])
    report.transfer = await run('worker', ['transfer'], { isolated: false })
    for (const transport of ['main', 'shared', 'transfer']) {
      report['orbit-' + transport] = await run('orbitTransport', [transport], { isolated: transport !== 'transfer' })
    }
    report.styledGeometry = await run('styledGeometry')
    report.wireGeometry = await run('wireGeometry')
    report.drawingStyles = await run('drawingStyles')
    report.wireMotion = await run('wireMotion', [], { motion:'no-preference' })
    report.dragPin = await run('dragPin')
    const wiki = new URL('../web/public/examples/wikispeedia/', import.meta.url)
    const manifest = JSON.parse(await readFile(new URL('manifest.json', wiki), 'utf8'))
    const blocks = JSON.parse(await readFile(new URL(manifest.full, wiki), 'utf8'))
    report.atlasGravity = await run('atlasGravity', [manifest, blocks.filter(b => b.topic === 0 || b.topic === 1)], { motion:'no-preference' })
    report.springMain = await run('springDrag', ['main'])
    report.springShared = await run('springDrag', ['shared'])
    report.springTransfer = await run('springDrag', ['transfer'], { isolated: false })
    report.reducedDrag = await run('springDrag', ['main', true])
    report.cloudDrag = await run('cloudDrag')
    report.hybridMain = await run('hybrid', ['main'])
    report.hybridShared = await run('hybrid', ['shared'])
    report.hybridTransfer = await run('hybrid', ['transfer'], { isolated: false })
    const actual = await run('golden'),
      baseline = new URL('../tests/golden.png', import.meta.url)
    await writeFile(new URL('golden-actual.png', out), Buffer.from(actual, 'base64'))
    if (update) await writeFile(baseline, Buffer.from(actual, 'base64'))
    const expected = (await readFile(baseline)).toString('base64')
    report.golden = await run('compareGolden', [actual, expected])
  } else {
    Object.assign(report, await measure(browser, run, sites[0].url))
    if (report.failures.length) process.exitCode = 1
  }
} catch (error) {
  report.error = String(error.stack ?? error)
  process.exitCode = 1
} finally {
  console.log(JSON.stringify(report, null, 2))
  await writeFile(
    new URL(bench ? 'performance.json' : 'browser.json', out),
    JSON.stringify(report, null, 2) + '\n',
  )
  await browser?.close()
  for (const { server } of sites) server.close()
}
