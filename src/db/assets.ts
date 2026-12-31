import { db } from './database'
import { createId, now } from '../lib/ids'
import type { AssetRecord } from '../types/models'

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
