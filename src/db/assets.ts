import { db } from './database'
import { createId, now } from '../lib/ids'
import { BUILTIN_FONTS } from '../lib/builtinFonts'
import { familyFromFileName, isAcceptedFont, registerFontRecord } from '../lib/fonts'
import type { AssetRecord, FontRecord } from '../types/models'

const urlCache = new Map<string, string>()

export async function saveImageAsset(file: File | Blob, name?: string): Promise<AssetRecord> {
  const blob = file instanceof File ? file : file
  const bitmap = await createImageBitmap(blob)
  const record: AssetRecord = {
    id: createId('asset'),
    name: name ?? (file instanceof File ? file.name : 'image'),
    mime: blob.type || 'image/png',
    blob,
    width: bitmap.width,
    height: bitmap.height,
    createdAt: now(),
    updatedAt: now(),
  }
  bitmap.close()
  await db.assets.put(record)
  return record
}

export async function getAssetUrl(assetId: string): Promise<string | undefined> {
  const cached = urlCache.get(assetId)
  if (cached) return cached
  const asset = await db.assets.get(assetId)
  if (!asset) return undefined
  const url = URL.createObjectURL(asset.blob)
  urlCache.set(assetId, url)
  return url
}

export function forgetAssetUrl(assetId: string) {
  const cached = urlCache.get(assetId)
  if (cached) URL.revokeObjectURL(cached)
  urlCache.delete(assetId)
}

export function clearAssetUrlCache() {
  for (const url of urlCache.values()) URL.revokeObjectURL(url)
  urlCache.clear()
}

export async function cloneAsset(assetId: string): Promise<string | undefined> {
  const asset = await db.assets.get(assetId)
  if (!asset) return undefined
  const copy: AssetRecord = {
    ...asset,
    id: createId('asset'),
    blob: asset.blob.slice(0, asset.blob.size, asset.mime),
    createdAt: now(),
    updatedAt: now(),
  }
  await db.assets.put(copy)
  return copy.id
}

export function isAcceptedImage(file: File): boolean {
  return ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
}

export async function saveFontAsset(file: File): Promise<FontRecord> {
  if (!isAcceptedFont(file)) {
    throw new Error('TTF, OTF, WOFF2 폰트만 등록할 수 있습니다.')
  }
  const family = familyFromFileName(file.name)
  const existing = await db.fonts.where('family').equals(family).first()
  if (existing?.source === 'user') {
    const next: FontRecord = {
      ...existing,
      mime: file.type || mimeFromName(file.name),
      fileName: file.name,
      blob: file,
      updatedAt: now(),
    }
    await db.fonts.put(next)
    await registerFontRecord(next)
    return next
  }
  const record: FontRecord = {
    id: createId('font'),
    family,
    source: 'user',
    mime: file.type || mimeFromName(file.name),
    fileName: file.name,
    blob: file,
    createdAt: now(),
    updatedAt: now(),
  }
  await db.fonts.put(record)
  await registerFontRecord(record)
  return record
}

export async function listFonts(): Promise<FontRecord[]> {
  const fonts = await db.fonts.toArray()
  const rank = (font: FontRecord) => {
    if (font.family === 'Pretendard') return 0
    const builtin = BUILTIN_FONTS.find((item) => item.family === font.family)
    if (builtin?.korean) return 1
    if (builtin) return 2
    return 3
  }
  return fonts.sort((a, b) => rank(a) - rank(b) || a.family.localeCompare(b.family, 'ko'))
}

export async function deleteFont(id: string): Promise<void> {
  const font = await db.fonts.get(id)
  if (!font || font.source === 'builtin') return
  await db.fonts.delete(id)
}

function mimeFromName(name: string): string {
  const lower = name.toLowerCase()
  if (lower.endsWith('.otf')) return 'font/otf'
  if (lower.endsWith('.woff2')) return 'font/woff2'
  return 'font/ttf'
}
