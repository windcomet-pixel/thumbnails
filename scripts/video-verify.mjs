import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const BASE = 'http://127.0.0.1:5173'
const OUT = '/tmp/heums-video'
const FIXTURES = '/tmp/heums-fixtures'
const MEDIA = '/cursor/stores/bc-57a849cc-6da5-40fb-a879-49c428e50a9b/media'
const results = []

function record(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function makeVideo(file, colorA, colorB) {
  const result = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=${colorA}:s=640x360:d=1:r=10`,
      '-f',
      'lavfi',
      '-i',
      `color=c=${colorB}:s=640x360:d=1:r=10`,
      '-filter_complex',
      '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p',
      '-movflags',
      '+faststart',
      file,
    ],
    { encoding: 'utf8' },
  )
  if (result.status !== 0) {
    throw new Error(result.stderr || `ffmpeg failed for ${file}`)
  }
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
    const [projects, variants, assets] = await Promise.all([read('projects'), read('variants'), read('assets')])
    db.close()
    return { projects, variants, assets }
  })
}

async function setRange(page, testId, value) {
  await page.locator(`[data-testid="${testId}"]`).evaluate((el, next) => {
    const input = el
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, String(next))
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, value)
}

async function sampleExportPixel(page, pngPath) {
  await page.click('[data-testid="open-export"]')
  await page.selectOption('[data-testid="export-format"]', 'png')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="download-export"]')])
  await download.saveAs(pngPath)
  await page.click('[data-testid="close-export"]')
  const buf = await readFile(pngPath)
  const size = pngSize(buf)
  const pixel = await page.evaluate(async (bytes) => {
    const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' })
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    const sample = ctx.getImageData(Math.floor(bitmap.width / 2), Math.floor(bitmap.height * 0.2), 1, 1).data
    bitmap.close()
    return { r: sample[0], g: sample[1], b: sample[2], a: sample[3] }
  }, [...buf])
  return { size, pixel, filename: download.suggestedFilename() }
}

async function main() {
  await mkdir(OUT, { recursive: true })
  await mkdir(FIXTURES, { recursive: true })
  await mkdir(MEDIA, { recursive: true })
  makeVideo(path.join(FIXTURES, 'scene.mp4'), 'red', 'blue')
  makeVideo(path.join(FIXTURES, 'scene.webm'), 'lime', 'yellow')

  const browser = await chromium.launch({ headless: true })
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
  await page.waitForSelector('[data-testid="nav-dashboard"]')

  await page.click('[data-testid="nav-templates"]')
  await page.click('[data-testid="use-template-template-channel-toesa"]')
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.waitForTimeout(700)

  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-mainTitle"]')
  await page.waitForSelector('[data-testid="text-content"]')
  await page.fill('[data-testid="text-content"]', '영상 배경 검증')
  await page.fill('[data-testid="project-name"]', '영상장면')
  await page.click('[data-testid="save-project"]')
  await page.waitForTimeout(600)

  let dump = await idbDump(page)
  let project = dump.projects.find((item) => item.name === '영상장면')
  let variant = dump.variants.find((item) => item.id === project?.variantId)
  const beforeLayers = (variant?.canvas.layers ?? [])
    .filter((layer) => layer.role !== 'background')
    .map((layer) => ({ id: layer.id, role: layer.role, left: layer.left, top: layer.top, text: layer.text }))

  await page.click('[data-testid="tool-image"]')
  await page.setInputFiles('[data-testid="video-input"]', path.join(FIXTURES, 'scene.mp4'))
  await page.waitForSelector('[data-testid="video-picker"][data-ready="true"]')
  await page.waitForSelector('[data-testid="video-filmstrip"]')
  await page.waitForFunction(() => {
    const video = document.querySelector('[data-testid="video-preview"]')
    return video instanceof HTMLVideoElement && video.readyState >= 1 && video.duration > 1.5
  })
  record('편집기 영상 첨부·미리보기', true, 'scene.mp4')
  await page.screenshot({ path: path.join(OUT, 'editor-video-picker.png') })
  await page.screenshot({ path: path.join(MEDIA, 'video-editor-picker.png') })

  await setRange(page, 'video-range-start', 1.05)
  await setRange(page, 'video-range-end', 1.9)
  await setRange(page, 'video-seek', 1.5)
  await page.waitForTimeout(400)
  const seekValue = await page.locator('[data-testid="video-seek"]').inputValue()
  record('시점·구간 선택', Number(seekValue) >= 1.4, `seek=${seekValue}`)

  await page.click('[data-testid="video-apply-frame"]')
  await page.waitForSelector('[data-testid="video-applied"]')
  const lastFrame = await page.evaluate(() => window.__HEUMS_LAST_FRAME__)
  record(
    '추출 프레임이 PNG 이미지',
    lastFrame?.mime === 'image/png' && lastFrame?.width === 640 && lastFrame?.height === 360 && lastFrame?.bytes > 100,
    JSON.stringify(lastFrame),
  )
  await page.click('[data-testid="video-cancel"]')
  await page.click('[data-testid="save-project"]')
  await page.waitForTimeout(700)
  await page.screenshot({ path: path.join(OUT, 'editor-video-background.png') })
  await page.screenshot({ path: path.join(MEDIA, 'video-editor-background.png') })

  dump = await idbDump(page)
  project = dump.projects.find((item) => item.name === '영상장면')
  variant = dump.variants.find((item) => item.id === project?.variantId)
  const afterLayers = (variant?.canvas.layers ?? []).filter((layer) => layer.role !== 'background')
  const positionsKept = beforeLayers.every((before) => {
    const next = afterLayers.find((layer) => layer.id === before.id)
    return next && next.left === before.left && next.top === before.top && next.text === before.text
  })
  record('영상 배경 적용 후 텍스트 위치 유지', positionsKept && beforeLayers.length > 0, `${beforeLayers.length} layers`)

  const background = variant?.canvas.layers.find((layer) => layer.role === 'background')
  const bgAsset = dump.assets.find((asset) => asset.id === background?.assetId)
  const canvasHasVideo = (variant?.canvas.layers ?? []).some((layer) => String(layer.type).includes('video'))
  record(
    '캔버스에는 정지 이미지만 저장',
    Boolean(background) && bgAsset?.mime === 'image/png' && !canvasHasVideo,
    `${bgAsset?.mime ?? 'none'} ${bgAsset?.width}x${bgAsset?.height}`,
  )

  const exported = await sampleExportPixel(page, path.join(OUT, 'video-bg.png'))
  const isBlue = exported.pixel.b > 140 && exported.pixel.r < 80 && exported.pixel.g < 80
  record(
    '선택한 파란 장면이 배경 픽셀로 확인',
    isBlue && exported.size.width === 1080 && exported.size.height === 1920,
    `rgb(${exported.pixel.r},${exported.pixel.g},${exported.pixel.b}) ${exported.size.width}x${exported.size.height}`,
  )

  await page.click('[data-testid="tool-image"]')
  await page.setInputFiles('[data-testid="background-input"]', path.join(FIXTURES, 'bg1.png'))
  await page.waitForTimeout(500)
  await page.click('[data-testid="save-project"]')
  await page.waitForTimeout(500)
  dump = await idbDump(page)
  project = dump.projects.find((item) => item.name === '영상장면')
  variant = dump.variants.find((item) => item.id === project?.variantId)
  const imageBg = dump.assets.find((asset) => asset.id === variant?.canvas.layers.find((layer) => layer.role === 'background')?.assetId)
  record('기존 이미지 업로드 유지', imageBg?.mime === 'image/png' || imageBg?.mime === 'image/jpeg', imageBg?.mime)

  await page.click('[data-testid="nav-dashboard"]')
  await page.click('[data-testid="quick-create"]')
  await page.click('[data-testid="quick-channel-channel-nado"]')
  await page.click('[data-testid="quick-next"]')
  await page.click('[data-testid="quick-template-template-channel-nado"]')
  await page.click('[data-testid="quick-next"]')
  await page.waitForTimeout(500)
  await page.setInputFiles('[data-testid="quick-video"]', path.join(FIXTURES, 'scene.webm'))
  await page.waitForSelector('[data-testid="video-picker"][data-ready="true"]')
  await page.waitForSelector('[data-testid="video-filmstrip"]')
  await page.waitForFunction(() => {
    const video = document.querySelector('[data-testid="video-preview"]')
    return video instanceof HTMLVideoElement && video.readyState >= 1 && video.duration > 1.5
  })
  record('빠른 제작 영상 첨부', true, 'scene.webm')
  await setRange(page, 'video-seek', 0.3)
  await page.waitForTimeout(300)
  await page.click('[data-testid="video-apply-frame"]')
  await page.waitForSelector('[data-testid="video-applied"]')
  await page.click('[data-testid="video-cancel"]')
  await page.waitForSelector('[data-testid="quick-background-note"]')
  const quickFrame = await page.evaluate(() => window.__HEUMS_LAST_FRAME__)
  record('빠른 제작 장면 배경 적용', quickFrame?.mime === 'image/png' && quickFrame?.time < 0.6, JSON.stringify(quickFrame))
  await page.screenshot({ path: path.join(OUT, 'quick-video-background.png') })
  await page.screenshot({ path: path.join(MEDIA, 'video-quick-background.png') })

  await page.click('[data-testid="quick-next"]')
  await page.fill('[data-testid="quick-main-title"]', '영상빠른제작')
  await page.click('[data-testid="quick-next"]')
  await page.click('[data-testid="quick-next"]')
  await page.click('[data-testid="quick-next"]')
  await page.click('[data-testid="quick-save"]')
  await page.waitForTimeout(400)
  record('빠른 제작 저장', true)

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
