import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 950 } })
  p.setDefaultTimeout(4000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const click = (s) => p.locator(s).first().click()
  const has = async (s, pattern) => assert.match(await p.innerText(s), pattern)
  await p.goto(process.argv[2] || 'file://' + process.cwd() + '/dist/standalone.html')
  await has('#diff', /52/)
  await click('#tiles button')
  await has('#body', /analytics.tsx/)
  await click('#body button')
  await has('#projection', /218/)
  await click('#preview')
  await p.waitForSelector('#insight .ref')
  await has('#insight', /Scripted/)
  await click('#insight .ref')
  await has('#title', /recharts/)
  await click('#close')
  await click('#trace')
  await has('#body', /check_budget/)
  await click('#close')
  await click('#edit')
  await p.fill('#body input', '300')
  await click('#body button')
  await has('#gap', /4 KiB available/)
  await p.selectOption('#focus', { index: 1 })
  await click('#preview')
  await p
    .getByText(/82.0 KiB/)
    .first()
    .waitFor()
  await has('#insight', /82.0 KiB/)
  await click('#live')
  await click('#body button')
  await p.waitForFunction(() =>
    document.querySelector('#insight').textContent.includes('not detected'),
  )
  await click('#mode button:nth-child(3)')
  await p.selectOption('#sample', '2')
  await has('#tiles', /No input/)
  await p.selectOption('#sample', '4')
  await p.waitForFunction(() => document.querySelector('#old').textContent.includes('131.04'))
  await has('#old', /131\.04/)
  await click('#next')
  await has('#range', /13–24/)
  await click('#import')
  const file = (n) => ({
    name: 'input.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        outputs: { 'out.js': { bytes: n, inputs: { 'secret.ts': { bytesInOutput: n } } } },
      }),
    ),
  })
  await p.locator('#body input').first().setInputFiles(file(1024))
  await p.locator('#body input').last().setInputFiles(file(4096))
  await click('#body button')
  await p.waitForSelector('#modal', { state: 'hidden' })
  await has('#diff', /3 KiB/)
  await click('#export')
  const download = p.waitForEvent('download')
  await click('#body button:last-child')
  const json = await readFile(await (await download).path(), 'utf8')
  assert.ok(!json.includes('secret'))
  assert.equal(JSON.parse(json).bundle_diff.delta, 3072)
  await p.selectOption('#sample', '0')
  for (const width of [320, 375, 390, 768, 930, 1024, 1440]) {
    await p.setViewportSize({ width, height: 900 })
    await p.waitForTimeout(150)
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'overflow ' + width,
    )
  }
  const tab = (i) => p.locator('#tabs button').nth(i).click()
  const button = (name) =>
    p.locator('#studio').getByRole('button', { name, exact: true }).first().click()
  await tab(1)
  await has('.center', /analytics/)
  await p.locator('.node').filter({ hasText: 'recharts' }).click()
  await has('.center', /recharts/)
  await button('Optimize this module')
  await button('Simulate optimization')
  await has('#studio', /218 KiB/)
  await button('Test network')
  await has('#studio', /estimated savings/)
  await tab(4)
  await button('Load example')
  await has('#studio', /2 review signals/)
  await tab(5)
  await button('Run scripted demo')
  await p.waitForSelector('.assistant')
  await has('.assistant', /6 calls/)
  await click('.permission input')
  await button('Preview tool data')
  assert.ok(!(await p.innerText('#body')).includes('bundle_diff'))
  await click('#close')
  await click('#theme')
  await p.keyboard.press('Control+k')
  await p.fill('#body input', 'graph')
  await p.keyboard.press('Enter')
  await p.waitForSelector('.surface')
  for (const width of [320, 390, 780, 1280]) {
    await p.setViewportSize({ width, height: 960 })
    for (let i = 0; i < 6; i++) {
      await tab(i)
      await p.waitForTimeout(70)
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'overflow ' + width + ' tab ' + i,
      )
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS · simulation, import chain, SDK, trace, budget, wallet fallback, unchanged build, real builds, pagination, import, redacted export, 7 widths',
  )
} finally {
  await browser.close()
}
