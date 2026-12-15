const { _electron } = require('playwright-core')
const path = require('node:path')
const assert = require('node:assert/strict')
async function check() {
  const app = await _electron.launch({
    executablePath: require('electron'),
    args: [
      'tests/loopback-main.cjs',
      '--user-data-dir=' + path.resolve('build', 'loopback'),
      '--use-fake-device-for-media-stream',
      '--mute-audio',
    ],
    timeout: 15000,
  })
  try {
    const page = await app.firstWindow()
    page.on('console', (msg) => console.log(msg.text()))
    page.on('dialog', (d) => d.accept())
    page.on('pageerror', (e) => console.error(e))
    page.setDefaultTimeout(3500)
    const click = async (a) => {
      await page.click(a)
      await page.waitForSelector('body:not(.busy)')
      if (await page.isVisible('#toast.error')) throw Error(await page.innerText('#toast'))
    }
    await page.fill('#token', 'fake')
    await click('[data-do=connect]')
    await click('nav [data-id=voice]')
    assert.match(await page.innerText('#vcLog'), /Discord から本文/)
    await click('[data-do=vcHistory]')
    assert.equal(await page.isVisible('#histSearchBar'), false)
    assert.equal(await page.isVisible('#postList [data-do=histOpen]'), true)
    await page.fill('#histBody', '下書き')
    await click('#postList [data-do=contentHelp]')
    assert.match(await page.innerText('#modal'), /Message Content Intent/)
    await click('[data-do=recheckContent]')
    assert.equal(await page.inputValue('#histBody'), '下書き')
    assert.equal(await page.isVisible('#histSearchBar'), true)
    assert.equal(await page.isVisible('.intentHint'), false)
    assert.match(await page.innerText('.postEmbed'), /接続しました <b>テスト<\/b>\s+［切断］/)
    assert.equal(await page.locator('.postEmbed b').count(), 0)
    await page.fill('#histBody', '')
    await click('[data-do=histExit]')
    assert.match(await page.innerText('#vcLog'), /接続しました/)
    console.log('Bot card and permission recheck OK')
    await click('#monitor')
    await click('#mic')
    await page.waitForFunction(() => document.querySelector('#micLevel').value > 0)
    await page.waitForFunction(() => document.querySelector('#outLevel').value > 0)
    await page.fill('#say', 'テストです。')
    await click('[data-do=speak]')
    await click('[data-do=auto]')
    await page.waitForTimeout(650)
    const stats = await app.evaluate(() => globalThis.stats)
    console.log('Synthetic microphone / Discord Opus / local receiver', stats)
    assert.ok(stats.input > 10 && stats.packets > 10 && stats.output > 10)
    await click('[data-do=muteNow]')
    await page.waitForSelector('#mic[aria-pressed=false]')
    await click('#mic')
    await click('nav [data-id=home]')
    await click('nav [data-id=voice]')
    assert.equal(await page.getAttribute('#mic', 'aria-pressed'), 'false')
    assert.equal(await page.getAttribute('#monitor', 'aria-pressed'), 'false')
    assert.match(await page.innerText('#autoLabel'), /有効/)
    await click('[data-do=leave]')
    console.log('Loopback OK')
  } finally {
    await app.close()
  }
}
check().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
