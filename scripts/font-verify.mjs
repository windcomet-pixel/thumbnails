import { chromium } from 'playwright'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const BASE = 'http://127.0.0.1:5173'
const OUT = '/tmp/heums-fonts'
const MEDIA = '/cursor/stores/bc-57a849cc-6da5-40fb-a879-49c428e50a9b/media'
const results = []

function record(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: true })
  await page.screenshot({ path: path.join(MEDIA, name), fullPage: true })
}

async function exportPng(page, filename) {
  await page.click('[data-testid="open-export"]')
  await page.waitForSelector('[data-testid="download-export"]')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="download-export"]'),
  ])
  const file = path.join(OUT, filename)
  await download.saveAs(file)
  await page.click('[data-testid="close-export"]')
  return file
}

async function main() {
  await mkdir(OUT, { recursive: true })
  await mkdir(MEDIA, { recursive: true })
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  })
  const page = await context.newPage()
  page.on('pageerror', (err) => console.log('PAGEERROR', err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('CONSOLE', msg.text())
  })

  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase('heums-thumbnail-studio')
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
      req.onblocked = () => resolve()
    })
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid="nav-dashboard"]')

  await page.click('[data-testid="nav-settings"]')
  await page.waitForSelector('[data-testid="upload-font"]')
  await page.waitForSelector('[data-testid="font-input"]', { state: 'attached' })
  const settingsText = await page.locator('body').innerText()
  record('설정에 사용자 폰트 업로드 유지', settingsText.includes('폰트 업로드'))
  record('설정에 Noto Sans KR 표시', settingsText.includes('Noto Sans KR'))
  record('설정에 Cafe24 Ssurround 표시', settingsText.includes('Cafe24 Ssurround'))
  await shot(page, 'fonts-settings.png')

  await page.click('[data-testid="nav-templates"]')
  await page.click('[data-testid="use-template-template-channel-toesa"]')
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.waitForTimeout(800)
  await page.setInputFiles('[data-testid="background-input"]', '/tmp/heums-fixtures/bg1.png')
  await page.waitForTimeout(400)
  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-mainTitle"]')
  await page.waitForSelector('[data-testid="font-family"]')

  const options = await page.locator('[data-testid="font-family"] option').allTextContents()
  const required = [
    'Pretendard',
    'Noto Sans KR',
    'Black Han Sans',
    'Gmarket Sans',
    'Cafe24 Ssurround',
    'Nanum Pen Script',
    'Bebas Neue',
    'Playfair Display',
  ]
  const missing = required.filter((family) => !options.includes(family))
  record('폰트 선택 목록에 기본 글꼴 표시', missing.length === 0 && options.length >= 60, `${options.length}개, 누락 ${missing.join(', ') || '없음'}`)
  await page.locator('[data-testid="font-family"]').evaluate((element) => {
    element.size = 14
  })
  await shot(page, 'fonts-picker.png')
  await page.locator('[data-testid="font-family"]').evaluate((element) => {
    element.size = 1
  })

  const korean = '갑자기 주말에 출근하라고요?'
  await page.fill('[data-testid="text-content"]', korean)
  await page.selectOption('[data-testid="font-family"]', 'Noto Sans KR')
  await page.waitForTimeout(800)
  const notoFamily = await page.locator('[data-testid="font-family"]').inputValue()
  const notoLoaded = await page.evaluate(async () => {
    await document.fonts.load('700 72px "Noto Sans KR"', '갑자기 주말에 출근하라고요?')
    return document.fonts.check('700 72px "Noto Sans KR"', '갑자기 주말에 출근하라고요?')
  })
  record('한글 글꼴 Noto Sans KR 로딩', notoLoaded && notoFamily === 'Noto Sans KR', notoFamily)
  await shot(page, 'fonts-korean-noto.png')
  const koreanExport = await exportPng(page, 'fonts-korean-noto-export.png')
  record('한글 텍스트를 Noto Sans KR로 내보내기', notoFamily === 'Noto Sans KR', koreanExport)

  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-mainTitle"]')
  await page.waitForSelector('[data-testid="font-family"]')
  await page.selectOption('[data-testid="font-family"]', 'Black Han Sans')
  await page.waitForTimeout(800)
  const blackHanFamily = await page.locator('[data-testid="font-family"]').inputValue()
  await shot(page, 'fonts-korean-blackhan.png')
  const blackHanExport = await exportPng(page, 'fonts-korean-blackhan-export.png')
  record('한글 텍스트를 Black Han Sans로 내보내기', blackHanFamily === 'Black Han Sans', blackHanExport)

  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-mainTitle"]')
  await page.waitForSelector('[data-testid="text-content"]')
  await page.fill('[data-testid="text-content"]', 'WEEKEND SHIFT')
  await page.selectOption('[data-testid="font-family"]', 'Bebas Neue')
  await page.waitForTimeout(800)
  const englishFamily = await page.locator('[data-testid="font-family"]').inputValue()
  const bebasLoaded = await page.evaluate(async () => {
    await document.fonts.load('400 72px "Bebas Neue"', 'WEEKEND SHIFT')
    return document.fonts.check('400 72px "Bebas Neue"', 'WEEKEND SHIFT')
  })
  record('영문 글꼴 Bebas Neue 로딩', bebasLoaded && englishFamily === 'Bebas Neue', englishFamily)
  await shot(page, 'fonts-english-bebas.png')
  const englishExport = await exportPng(page, 'fonts-english-bebas-export.png')
  record('영문 텍스트를 Bebas Neue로 내보내기', englishFamily === 'Bebas Neue', englishExport)

  const notoBytes = await readFile(koreanExport)
  const blackHanBytes = await readFile(blackHanExport)
  record('한글 내보내기에서 선택한 글꼴이 서로 다름', !notoBytes.equals(blackHanBytes), `${notoBytes.length} vs ${blackHanBytes.length}`)
  await copyFile(koreanExport, path.join(MEDIA, 'fonts-korean-noto-export.png'))
  await copyFile(blackHanExport, path.join(MEDIA, 'fonts-korean-blackhan-export.png'))
  await copyFile(englishExport, path.join(MEDIA, 'fonts-english-bebas-export.png'))

  const failed = results.filter((item) => !item.ok)
  await writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2))
  await browser.close()
  if (failed.length) {
    console.error(`FAILED ${failed.length}`)
    process.exit(1)
  }
  console.log(`ALL ${results.length} PASSED`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
