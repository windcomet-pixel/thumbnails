import { db } from '../db/database'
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

const registered = new Set<string>()

export async function ensureFontsLoaded(): Promise<void> {
  if (!document.fonts) return
  await Promise.all(FONT_SPECS.map((spec) => document.fonts.load(spec)))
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

export async function ensureExportFonts(families: string[]): Promise<void> {
  await ensureFontsLoaded()
  await registerStoredFonts()
  if (!document.fonts) return
  for (const family of families) {
    const quoted = family.includes(' ') ? `"${family}"` : family
    const specs = [`400 16px ${quoted}`, `700 48px ${quoted}`, `800 72px ${quoted}`]
    await Promise.all(specs.map((spec) => document.fonts.load(spec)))
    const loaded = specs.some((spec) => document.fonts.check(spec))
    if (!loaded && family !== 'Pretendard') {
      throw new Error(`폰트 로딩을 확인하지 못했습니다: ${family}`)
    }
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
