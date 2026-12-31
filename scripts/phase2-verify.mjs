import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import JSZip from 'jszip'

const BASE = 'http://127.0.0.1:5173'
const OUT = '/tmp/heums-phase2'
const MEDIA = '/cursor/stores/bc-57a849cc-6da5-40fb-a879-49c428e50a9b/media'
const results = []

function record(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function webpSize(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('WEBP가 아닙니다')
  }
  const chunk = buf.toString('ascii', 12, 16)
  if (chunk === 'VP8X') {
    const width = 1 + buf.readUIntLE(24, 3)
    const height = 1 + buf.readUIntLE(27, 3)
    return { width, height }
  }
  if (chunk === 'VP8 ') {
    const width = buf.readUInt16LE(26) & 0x3fff
    const height = buf.readUInt16LE(28) & 0x3fff
    return { width, height }
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  throw new Error(`알 수 없는 WEBP 청크 ${chunk}`)
}

async function idbDump(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('heums-thumbnail-studio')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const read = (store) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readonly')
        const req = tx.objectStore(store).getAll()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const names = ['channels', 'templates', 'projects', 'variants', 'assets', 'fonts', 'settings']
    const data = {}
    for (const name of names) data[name] = await read(name)
    db.close()
    return data
  })
}

async function shot(page, name) {
  const file = path.join(OUT, name)
  await page.screenshot({ path: file, fullPage: true })
  await page.screenshot({ path: path.join(MEDIA, name), fullPage: true })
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

  await page.click('[data-testid="nav-templates"]')
  await page.click('[data-testid="use-template-template-channel-toesa"]')
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.waitForTimeout(700)
  await page.setInputFiles('[data-testid="background-input"]', '/tmp/heums-fixtures/bg1.png')
  await page.waitForTimeout(400)
  await page.fill('[data-testid="project-name"]', '자동저장검증')
  await page.fill('[data-testid="project-episode"]', '08')
  await page.waitForTimeout(1600)
  const saveState = await page.locator('[data-testid="save-state"]').innerText()
  record('편집 후 자동 저장', saveState.includes('자동 저장') || saveState.includes('저장됨'), saveState)
  await shot(page, 'phase2-autosave.png')

  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const restored = await page.locator('[data-testid="project-name"]').inputValue().catch(() => '')
  record('자동 저장 후 새로고침 복원', restored === '자동저장검증', restored)

  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-background"]')
  await page.waitForSelector('[data-testid="fit-cover"]')
  await page.click('[data-testid="fit-contain"]')
  await page.click('[data-testid="fit-cover"]')
  await page.locator('[data-testid="filter-brightness"]').fill('0.2')
  await page.locator('[data-testid="filter-contrast"]').fill('0.1')
  await page.locator('[data-testid="filter-saturation"]').fill('0.2')
  await page.locator('[data-testid="filter-blur"]').fill('0.08')
  await page.locator('[data-testid="crop-left"]').fill('0.05')
  await page.click('[data-testid="apply-crop"]')
  await page.waitForTimeout(300)
  const cropped = await page.evaluate(() => window.__HEUMS_ENGINE__.serialize().layers.find((layer) => layer.type === 'image'))
  await shot(page, 'phase2-image-effects.png')
  await page.click('[data-testid="tool-image"]')
  await page.setInputFiles('[data-testid="replace-image-input"]', '/tmp/heums-fixtures/bg2.jpg')
  await page.waitForTimeout(400)
  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-background"]')
  await page.waitForTimeout(400)
  const replaced = await page.evaluate(() => window.__HEUMS_ENGINE__.serialize().layers.find((layer) => layer.type === 'image'))
  await page.click('[data-testid="restore-original"]')
  await page.waitForTimeout(300)
  await page.click('[data-testid="save-project"]')
  await page.waitForTimeout(500)
  let dump = await idbDump(page)
  let project = dump.projects.find((item) => item.name === '자동저장검증')
  let variant = dump.variants.find((item) => item.id === project?.variantId)
  const image = variant?.canvas.layers.find((layer) => layer.type === 'image')
  record(
    '고급 이미지 효과와 원본 유지',
    (cropped?.cropX ?? 0) > 0 &&
      (cropped?.brightness ?? 0) > 0 &&
      Boolean(replaced?.originalAssetId) &&
      replaced.assetId !== replaced.originalAssetId &&
      image?.assetId === image?.originalAssetId,
    JSON.stringify({
      cropX: cropped?.cropX,
      brightness: cropped?.brightness,
      replaced: replaced?.assetId,
      original: replaced?.originalAssetId,
      restored: image?.assetId,
    }),
  )

  await page.click('[data-testid="tool-safe"]')
  await page.check('[data-testid="safe-area-toggle"]')
  await page.locator('[data-testid="safe-bottom"]').fill('0.28')
  await page.waitForTimeout(200)
  const overlay = await page.locator('[data-testid="safe-overlay"]').count()
  const warning = (await page.locator('[data-testid="safe-warning"]').count()) + (await page.locator('[data-testid="safe-warning-banner"]').count())
  record('9:16 안전 영역 표시', overlay > 0, `overlay=${overlay}`)
  record('안전 영역 겹침 경고', warning > 0, `warning=${warning}`)
  await shot(page, 'phase2-safe-area.png')

  await page.click('[data-testid="open-export"]')
  await page.waitForTimeout(500)
  await page.selectOption('[data-testid="export-format"]', 'webp')
  await page.waitForTimeout(400)
  const [webpDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="download-export"]'),
  ])
  const webpPath = path.join(OUT, await webpDownload.suggestedFilename())
  await webpDownload.saveAs(webpPath)
  const webpBuf = await readFile(webpPath)
  const webpDim = webpSize(webpBuf)
  record('WEBP 내보내기', webpDim.width === 1080 && webpDim.height === 1920, `${webpDownload.suggestedFilename()} ${webpDim.width}x${webpDim.height}`)
  await page.screenshot({ path: path.join(OUT, 'phase2-export-webp.png') })
  await page.screenshot({ path: path.join(MEDIA, 'phase2-export-webp.png') })
  await page.click('[data-testid="close-export"]')

  await page.click('[data-testid="open-export"]')
  await page.waitForTimeout(400)
  const previewHasGuide = await page.evaluate(async () => {
    const img = document.querySelector('img[alt="내보내기 미리보기"]')
    return Boolean(img)
  })
  record('내보내기 미리보기 표시', previewHasGuide)
  await page.click('[data-testid="close-export"]')

  await page.click('[data-testid="add-variant"]')
  await page.waitForTimeout(800)
  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-mainTitle"]')
  await page.fill('[data-testid="text-content"]', 'B안 독립 편집')
  await page.click('[data-testid="save-project"]')
  await page.waitForTimeout(400)
  await page.click('[data-testid="variant-A"]')
  await page.waitForTimeout(500)
  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-mainTitle"]')
  const aText = await page.locator('[data-testid="text-content"]').inputValue()
  record('시안 독립 편집', aText !== 'B안 독립 편집', aText)
  await page.click('[data-testid="variant-B"]')
  await page.waitForTimeout(400)
  await page.click('[data-testid="mark-final"]')
  await page.waitForTimeout(300)
  await page.click('[data-testid="compare-variants"]')
  await page.waitForSelector('[data-testid="compare-modal"]')
  await page.click('[data-testid="compare-mobile"]')
  await shot(page, 'phase2-variant-compare.png')
  const [variantDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="download-variant-B"]'),
  ])
  record('시안별 다운로드', Boolean(variantDownload.suggestedFilename()), variantDownload.suggestedFilename())
  dump = await idbDump(page)
  project = dump.projects.find((item) => item.name === '자동저장검증')
  const finals = dump.variants.filter((item) => item.projectId === project.id && item.isFinal)
  const bVariant = dump.variants.find((item) => item.projectId === project.id && item.name === 'B')
  record('A/B 시안 생성', dump.variants.filter((item) => item.projectId === project.id).length >= 2)
  record('최종 시안 지정', finals.length === 1 && finals[0].name === 'B', finals.map((item) => item.name).join(','))
  record('B안 텍스트 유지', bVariant?.canvas.layers.some((layer) => layer.text === 'B안 독립 편집'))
  await page.click('[data-testid="compare-modal"] button:has-text("닫기")')

  await page.click('[data-testid="nav-settings"]')
  await page.setInputFiles('[data-testid="font-input"]', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
  await page.waitForTimeout(600)
  const fontListed = await page.locator('[data-testid="font-DejaVuSans"]').count()
  record('사용자 TTF 폰트 등록', fontListed > 0)
  await shot(page, 'phase2-settings-fonts.png')

  await page.click('[data-testid="nav-projects"]')
  await page.click('[data-testid="open-project-자동저장검증"]')
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-mainTitle"]')
  await page.selectOption('[data-testid="font-family"]', 'DejaVuSans')
  await page.click('[data-testid="save-project"]')
  await page.waitForTimeout(400)
  await page.click('[data-testid="open-export"]')
  await page.waitForTimeout(600)
  const exportError = await page.locator('[data-testid="export-error"]').count()
  record('사용자 폰트 로딩 후 내보내기', exportError === 0)
  await page.click('[data-testid="close-export"]')

  await page.click('[data-testid="nav-projects"]')
  await page.waitForTimeout(300)
  await page.selectOption('[data-testid="project-channel-filter"]', 'channel-toesa')
  await page.fill('[data-testid="project-search"]', '08')
  await page.selectOption('[data-testid="project-sort"]', 'created')
  const galleryVisible = await page.locator('[data-testid="project-자동저장검증"]').count()
  record('갤러리 채널·회차 검색', galleryVisible > 0)
  await page.click('[data-testid="preview-project-자동저장검증"]')
  const previewOpen = await page.locator('[data-testid="project-preview-modal"]').count()
  record('프로젝트 미리보기', previewOpen > 0)
  await page.click('[data-testid="project-preview-modal"]')
  const [galleryDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="download-project-자동저장검증"]'),
  ])
  record('갤러리 이미지 다운로드', Boolean(galleryDownload.suggestedFilename()), galleryDownload.suggestedFilename())
  await page.click('[data-testid="template-project-자동저장검증"]')
  await page.waitForTimeout(400)
  dump = await idbDump(page)
  record('갤러리에서 마스터 템플릿 저장', dump.templates.some((item) => item.name === '자동저장검증 템플릿'))
  await shot(page, 'phase2-project-gallery.png')

  await page.click('[data-testid="nav-settings"]')
  const [backupDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="export-backup"]'),
  ])
  const backupPath = path.join(OUT, 'heums-backup.zip')
  await backupDownload.saveAs(backupPath)
  const zip = await JSZip.loadAsync(await readFile(backupPath))
  const manifest = JSON.parse(await zip.file('manifest.json').async('string'))
  record(
    '버전 정보 ZIP 백업',
    manifest.format === 'heums-thumbnail-studio-backup' && manifest.version === 1 && Boolean(zip.file('assets.json')) && Boolean(zip.file('fonts.json')),
    JSON.stringify(manifest.counts),
  )

  const badPath = path.join(OUT, 'bad.zip')
  await writeFile(badPath, 'not-a-zip')
  await page.setInputFiles('[data-testid="backup-input"]', badPath)
  await page.waitForTimeout(400)
  const invalidMsg = await page.locator('[data-testid="settings-message"]').innerText()
  record('잘못된 백업 유효성 검사', invalidMsg.includes('ZIP') || invalidMsg.includes('백업'), invalidMsg)

  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('heums-thumbnail-studio')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    await new Promise((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite')
      tx.objectStore('projects').clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  })
  await page.setInputFiles('[data-testid="backup-input"]', backupPath)
  await page.waitForSelector('[data-testid="restore-confirm"]')
  await shot(page, 'phase2-restore-confirm.png')
  await page.click('[data-testid="restore-confirm-button"]')
  await page.waitForTimeout(1200)
  await page.waitForSelector('[data-testid="nav-dashboard"]')
  dump = await idbDump(page)
  const restoredProject = dump.projects.find((item) => item.name === '자동저장검증')
  const restoredFont = dump.fonts.find((item) => item.family === 'DejaVuSans')
  record('백업 복원 후 프로젝트', Boolean(restoredProject), restoredProject?.name)
  record('백업 복원 후 폰트', Boolean(restoredFont), restoredFont?.family)
  record('백업 복원 후 이미지', dump.assets.length > 0, `${dump.assets.length} assets`)
  await shot(page, 'phase2-after-restore.png')

  await page.click('[data-testid="nav-projects"]')
  await page.click('[data-testid="open-project-자동저장검증"]')
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.waitForTimeout(500)
  const nameAfter = await page.locator('[data-testid="project-name"]').inputValue()
  record('복원 프로젝트 다시 열기', nameAfter === '자동저장검증', nameAfter)

  await browser.close()
  const failed = results.filter((item) => !item.ok)
  await writeFile(path.join(OUT, 'results.json'), JSON.stringify({ results, failed: failed.length }, null, 2))
  if (failed.length) {
    console.error(`\n${failed.length} failed`)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
