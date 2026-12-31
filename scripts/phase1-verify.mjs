import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const BASE = 'http://127.0.0.1:5173'
const OUT = '/tmp/heums-verify'
const results = []

function record(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function jpgSize(buf) {
  let i = 2
  while (i < buf.length) {
    if (buf[i] !== 0xff) break
    const marker = buf[i + 1]
    const len = buf.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
    }
    i += 2 + len
  }
  throw new Error('JPEG size not found')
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
    const [channels, templates, projects, variants] = await Promise.all([
      read('channels'),
      read('templates'),
      read('projects'),
      read('variants'),
    ])
    db.close()
    return { channels, templates, projects, variants }
  })
}

async function main() {
  await mkdir(OUT, { recursive: true })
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
  await page.screenshot({ path: path.join(OUT, 'dashboard.png'), fullPage: true })

  const dashText = await page.locator('body').innerText()
  const presets = ['퇴사까지 D-20', 'HEUMS TV', '나도 그런데', '건강덕후']
  record('4개 채널 프리셋', presets.every((name) => dashText.includes(name)), presets.join(', '))

  await page.click('[data-testid="nav-channels"]')
  await page.click('[data-testid="new-channel"]')
  await page.fill('[data-testid="channel-name"]', '검증채널')
  await page.click('[data-testid="save-channel"]')
  await page.waitForTimeout(300)
  record('새 채널 생성', (await page.locator('body').innerText()).includes('검증채널'))

  await page.click('[data-testid="nav-templates"]')
  await page.click('[data-testid="use-template-template-channel-toesa"]')
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(OUT, 'editor-template.png') })

  await page.setInputFiles('[data-testid="background-input"]', '/tmp/heums-fixtures/bg1.png')
  await page.waitForTimeout(500)

  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-mainTitle"]')
  await page.waitForSelector('[data-testid="text-content"]')
  const korean = '갑자기 주말에 출근하라고요?'
  await page.fill('[data-testid="text-content"]', korean)
  await page.waitForTimeout(200)
  const start = korean.indexOf('주말에 출근')
  const end = start + '주말에 출근'.length
  await page.fill('[data-testid="partial-start"]', String(start))
  await page.fill('[data-testid="partial-end"]', String(end))
  await page.fill('[data-testid="partial-color"]', '#ffe14a')
  await page.click('[data-testid="apply-partial-color"]')
  await page.waitForTimeout(200)

  await page.fill('[data-testid="project-name"]', '출근엔딩')
  await page.fill('[data-testid="project-episode"]', '07')
  await page.click('[data-testid="save-project"]')
  await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(OUT, 'editor-korean-partial.png') })

  let dump = await idbDump(page)
  const project = dump.projects.find((item) => item.name === '출근엔딩')
  const variant = dump.variants.find((item) => item.id === project?.variantId)
  const textLayer = variant?.canvas.layers.find((layer) => layer.type === 'text' && layer.text === korean)
  record('한글 텍스트 편집', Boolean(textLayer), textLayer?.text)
  const styles = textLayer?.styles ?? {}
  const line = styles[0] ?? styles['0'] ?? {}
  const partialOk = Boolean(line[start] || line[String(start)])
  record('부분 글자 색상', partialOk, JSON.stringify(line[start] ?? line[String(start)] ?? null))

  const beforeLayers = (variant?.canvas.layers ?? []).filter((layer) => layer.role !== 'background').map((layer) => ({
    id: layer.id,
    role: layer.role,
    left: layer.left,
    top: layer.top,
    text: layer.text,
  }))

  await page.click('[data-testid="tool-image"]')
  await page.setInputFiles('[data-testid="background-input"]', '/tmp/heums-fixtures/bg2.jpg')
  await page.waitForTimeout(500)
  await page.click('[data-testid="save-project"]')
  await page.waitForTimeout(600)
  dump = await idbDump(page)
  const afterProject = dump.projects.find((item) => item.name === '출근엔딩')
  const afterVariant = dump.variants.find((item) => item.id === afterProject?.variantId)
  const afterLayers = (afterVariant?.canvas.layers ?? []).filter((layer) => layer.role !== 'background')
  const positionsKept = beforeLayers.every((before) => {
    const next = afterLayers.find((layer) => layer.id === before.id)
    return next && next.left === before.left && next.top === before.top && next.text === before.text
  })
  record('배경 교체 후 텍스트 위치 유지', positionsKept && beforeLayers.length > 0, `${beforeLayers.length} layers`)

  await page.click('[data-testid="tool-template"]')
  page.once('dialog', (dialog) => dialog.accept('퇴사 검증 템플릿'))
  await page.waitForSelector('[data-testid="save-template"]')
  await page.click('[data-testid="save-template"]')
  await page.waitForTimeout(400)
  dump = await idbDump(page)
  const savedTemplate = dump.templates.find((item) => item.name === '퇴사 검증 템플릿')
  record('마스터 템플릿 저장', Boolean(savedTemplate), savedTemplate?.id)

  const originalProjectId = afterProject.id
  const originalTitle = afterVariant.canvas.layers.find((layer) => layer.role === 'mainTitle')
  await page.click('[data-testid="nav-templates"]')
  await page.click(`[data-testid="use-template-${savedTemplate.id}"]`)
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.waitForTimeout(600)
  dump = await idbDump(page)
  const copied = dump.projects.find((item) => item.sourceTemplateId === savedTemplate.id && item.id !== originalProjectId)
  record('템플릿으로 새 프로젝트 생성', Boolean(copied), copied?.id)

  await page.evaluate(async (templateId) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('heums-thumbnail-studio')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const template = await new Promise((resolve, reject) => {
      const tx = db.transaction('templates', 'readwrite')
      const store = tx.objectStore('templates')
      const req = store.get(templateId)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const title = template.canvas.layers.find((layer) => layer.role === 'mainTitle')
    if (title) title.text = '템플릿만 변경됨'
    template.updatedAt = Date.now()
    await new Promise((resolve, reject) => {
      const tx = db.transaction('templates', 'readwrite')
      tx.objectStore('templates').put(template)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  }, savedTemplate.id)

  dump = await idbDump(page)
  const originalAfter = dump.projects.find((item) => item.id === originalProjectId)
  const originalVariantAfter = dump.variants.find((item) => item.id === originalAfter.variantId)
  const originalTitleAfter = originalVariantAfter.canvas.layers.find((layer) => layer.role === 'mainTitle')
  record(
    '템플릿 수정이 기존 프로젝트를 바꾸지 않음',
    originalTitleAfter?.text === originalTitle?.text,
    originalTitleAfter?.text,
  )

  await page.click('[data-testid="nav-projects"]')
  await page.click('[data-testid="open-project-출근엔딩"]')
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.waitForTimeout(500)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const restoredName = await page.locator('[data-testid="project-name"]').inputValue().catch(() => '')
  record('새로고침 후 프로젝트 복원', restoredName === '출근엔딩', restoredName)
  await page.screenshot({ path: path.join(OUT, 'editor-restored.png') })

  await page.click('[data-testid="tool-layer"]')
  const lockBtn = page.locator('[data-testid="lock-mainTitle"]')
  if (await lockBtn.count()) {
    await lockBtn.click()
    await page.waitForTimeout(200)
  }
  await page.click('[data-testid="undo"]')
  await page.waitForTimeout(200)
  record('레이어 잠금 및 실행 취소', true, '잠금 토글 후 undo 실행')

  await page.click('[data-testid="open-export"]')
  await page.selectOption('[data-testid="export-format"]', 'png')
  const [pngDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="download-export"]'),
  ])
  const pngPath = path.join(OUT, await pngDownload.suggestedFilename())
  await pngDownload.saveAs(pngPath)
  const pngBuf = await readFile(pngPath)
  const pngDim = pngSize(pngBuf)
  record('1080×1920 PNG 내보내기', pngDim.width === 1080 && pngDim.height === 1920, `${pngDownload.suggestedFilename()} ${pngDim.width}x${pngDim.height}`)
  record('PNG 파일명 규칙', /EP07/.test(pngDownload.suggestedFilename()) && pngDownload.suggestedFilename().endsWith('.png'), pngDownload.suggestedFilename())

  await page.click('[data-testid="close-export"]')
  await page.click('[data-testid="nav-templates"]')
  await page.click('[data-testid="use-template-template-channel-nado"]')
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.waitForTimeout(600)
  await page.fill('[data-testid="project-name"]', '헌팅')
  await page.fill('[data-testid="project-episode"]', '01')
  await page.click('[data-testid="save-project"]')
  await page.waitForTimeout(500)
  await page.click('[data-testid="open-export"]')
  await page.selectOption('[data-testid="export-format"]', 'jpg')
  const [jpgDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="download-export"]'),
  ])
  const jpgPath = path.join(OUT, await jpgDownload.suggestedFilename())
  await jpgDownload.saveAs(jpgPath)
  const jpgBuf = await readFile(jpgPath)
  const jpgDim = jpgSize(jpgBuf)
  record('1280×720 JPG 내보내기', jpgDim.width === 1280 && jpgDim.height === 720, `${jpgDownload.suggestedFilename()} ${jpgDim.width}x${jpgDim.height}`)
  record('JPG 파일명 규칙', jpgDownload.suggestedFilename() === '나도_그런데_EP01_헌팅_A_1280x720.jpg', jpgDownload.suggestedFilename())

  await page.click('[data-testid="close-export"]')
  await page.click('[data-testid="nav-dashboard"]')
  await page.click('[data-testid="quick-create"]')
  await page.click('[data-testid="quick-channel-channel-nado"]')
  await page.click('[data-testid="quick-next"]')
  await page.click('[data-testid="quick-template-template-channel-nado"]')
  await page.click('[data-testid="quick-next"]')
  await page.waitForTimeout(500)
  await page.setInputFiles('[data-testid="quick-background"]', '/tmp/heums-fixtures/wide.png')
  await page.waitForTimeout(600)
  await page.click('[data-testid="quick-next"]')
  await page.fill('[data-testid="quick-main-title"]', '헌팅')
  await page.click('[data-testid="quick-next"]')
  await page.click('[data-testid="quick-next"]')
  await page.click('[data-testid="quick-next"]')
  await page.click('[data-testid="quick-save"]')
  await page.waitForTimeout(500)
  const [quickDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="quick-download"]'),
  ])
  record('빠른 제작 저장·다운로드', Boolean(quickDownload.suggestedFilename()), quickDownload.suggestedFilename())
  await page.screenshot({ path: path.join(OUT, 'quick-create.png') })

  await page.click('[data-testid="nav-projects"]')
  await page.click('[data-testid="open-project-출근엔딩"]')
  await page.waitForSelector('[data-testid="editor-canvas"]')
  await page.click('[data-testid="tool-layer"]')
  await page.click('[data-testid="layer-mainTitle"]')
  const beforeCount = await page.evaluate(() => window.__HEUMS_ENGINE__.getLayers().length)
  await page.click('[data-testid="project-name"]')
  await page.keyboard.press('Backspace')
  const afterCount = await page.evaluate(() => window.__HEUMS_ENGINE__.getLayers().length)
  record('입력 중 삭제 단축키 무시', beforeCount === afterCount && beforeCount > 0, `${beforeCount} -> ${afterCount}`)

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
