import { db } from '../db/database'
import { BUILTIN_FONTS } from './builtinFonts'
import type { CanvasSnapshot, FontRecord } from '../types/models'

const FONT_SPECS = [
  '400 16px Pretendard',
  '500 16px Pretendard',
  '600 16px Pretendard',
  '700 16px Pretendard',
  '800 16px Pretendard',
  '700 64px Pretendard',
  '800 72px Pretendard',
]

const LOAD_SAMPLE = '갑자기 주말에 출근하라고요? HEUMS Thumbnail ABC 123'
const registered = new Set<string>()

function quoteFamily(family: string): string {
  return family.includes(' ') ? `"${family}"` : family
}

function weightsForFamily(family: string): string[] {
  const builtin = BUILTIN_FONTS.find((font) => font.family === family)
  if (!builtin) return ['400', '700']
  const weights = new Set<string>()
  for (const weight of builtin.weights) {
    if (weight.includes(' ')) {
      weights.add('400')
      weights.add('700')
    } else {
      weights.add(weight)
    }
  }
  return [...weights]
}

function sampleForFamily(family: string, sample: string): string {
  const builtin = BUILTIN_FONTS.find((font) => font.family === family)
  if (builtin && !builtin.korean) return 'HEUMS Thumbnail ABC 123'
  return sample
}

export async function loadFontFamily(family: string, sample = LOAD_SAMPLE): Promise<void> {
  if (!document.fonts) return
  const quoted = quoteFamily(family)
  const text = sampleForFamily(family, sample)
  const weights = new Set([...weightsForFamily(family), '400', '700', '800'])
  const specs = [...weights].flatMap((weight) => [
    `${weight} 16px ${quoted}`,
    `${weight} 72px ${quoted}`,
  ])
  await Promise.all(specs.map((spec) => document.fonts.load(spec, text)))
  const loaded = specs.some((spec) => document.fonts.check(spec, text))
  if (!loaded) {
    throw new Error(`폰트 로딩을 확인하지 못했습니다: ${family}`)
  }
}

export async function ensureFontsLoaded(): Promise<void> {
  if (!document.fonts) return
  await Promise.all(FONT_SPECS.map((spec) => document.fonts.load(spec, LOAD_SAMPLE)))
  await document.fonts.ready
}

export function isAcceptedFont(file: File): boolean {
  const name = file.name.toLowerCase()
  return name.endsWith('.ttf') || name.endsWith('.otf') || name.endsWith('.woff2')
}

export function familyFromFileName(fileName: string): string {
  return fileName.replace(/\.(ttf|otf|woff2)$/i, '').replace(/[_-]+/g, ' ').trim() || '사용자 폰트'
}

export async function registerFontRecord(font: FontRecord): Promise<void> {
  if (font.source === 'builtin' || !font.blob) return
  if (registered.has(font.id)) return
  const face = new FontFace(font.family, await font.blob.arrayBuffer())
  await face.load()
  document.fonts.add(face)
  registered.add(font.id)
}

export async function registerStoredFonts(): Promise<void> {
  const fonts = await db.fonts.toArray()
  for (const font of fonts) {
    try {
      await registerFontRecord(font)
    } catch (error) {
      console.warn('폰트 등록 실패', font.family, error)
    }
  }
}

export function familiesInSnapshot(snapshot: CanvasSnapshot): string[] {
  const families = new Set<string>(['Pretendard'])
  for (const layer of snapshot.layers) {
    if (layer.type === 'text' && layer.fontFamily) families.add(layer.fontFamily)
  }
  return [...families]
}

export function sampleTextInSnapshot(snapshot: CanvasSnapshot): string {
  const texts = snapshot.layers
    .filter((layer) => layer.type === 'text')
    .map((layer) => layer.text)
    .join(' ')
  return `${LOAD_SAMPLE} ${texts}`.trim()
}

export async function ensureExportFonts(families: string[], sample = LOAD_SAMPLE): Promise<void> {
  await ensureFontsLoaded()
  await registerStoredFonts()
  if (!document.fonts) return
  for (const family of families) {
    await loadFontFamily(family, sample)
  }
  await document.fonts.ready
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  return Boolean(target.closest('[contenteditable="true"]'))
}
