import JSZip from 'jszip'
import { SCHEMA_VERSION, db } from '../db/database'
import { clearAssetUrlCache } from '../db/assets'
import type {
  AppSettings,
  AssetRecord,
  Channel,
  FontRecord,
  Project,
  Template,
  Variant,
} from '../types/models'

export const BACKUP_FORMAT = 'heums-thumbnail-studio-backup'
export const BACKUP_VERSION = 1

export interface BackupManifest {
  format: typeof BACKUP_FORMAT
  version: number
  schemaVersion: number
  exportedAt: string
  counts: {
    channels: number
    templates: number
    projects: number
    variants: number
    assets: number
    fonts: number
  }
}

export interface BackupPreview {
  manifest: BackupManifest
  channels: Channel[]
  templates: Template[]
  projects: Project[]
  variants: Variant[]
  settings: AppSettings
  assets: Array<Omit<AssetRecord, 'blob'> & { file: string }>
  fonts: Array<Omit<FontRecord, 'blob'> & { file?: string }>
}

export async function exportBackupZip(): Promise<Blob> {
  const [channels, templates, projects, variants, assets, fonts, settings] = await Promise.all([
    db.channels.toArray(),
    db.templates.toArray(),
    db.projects.toArray(),
    db.variants.toArray(),
    db.assets.toArray(),
    db.fonts.toArray(),
    db.settings.get('app'),
  ])
  if (!settings) throw new Error('설정을 찾을 수 없습니다.')

  const zip = new JSZip()
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    counts: {
      channels: channels.length,
      templates: templates.length,
      projects: projects.length,
      variants: variants.length,
      assets: assets.length,
      fonts: fonts.length,
    },
  }
  zip.file('manifest.json', JSON.stringify(manifest, null, 2))
  zip.file('channels.json', JSON.stringify(channels))
  zip.file('templates.json', JSON.stringify(templates))
  zip.file('projects.json', JSON.stringify(projects))
  zip.file('variants.json', JSON.stringify(variants))
  zip.file('settings.json', JSON.stringify(settings))

  const assetMeta = []
  for (const asset of assets) {
    const file = `assets/${asset.id}`
    zip.file(file, asset.blob)
    const { blob: _blob, ...rest } = asset
    assetMeta.push({ ...rest, file })
  }
  zip.file('assets.json', JSON.stringify(assetMeta))

  const fontMeta = []
  for (const font of fonts) {
    const file = font.blob ? `fonts/${font.id}` : undefined
    if (font.blob && file) zip.file(file, font.blob)
    const { blob: _blob, ...rest } = font
    fontMeta.push({ ...rest, file })
  }
  zip.file('fonts.json', JSON.stringify(fontMeta))

  return zip.generateAsync({ type: 'blob' })
}

export async function readBackupZip(file: Blob): Promise<{ preview: BackupPreview; zip: JSZip }> {
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    throw new Error('ZIP 파일을 열 수 없습니다.')
  }

  const manifest = await readJson<BackupManifest>(zip, 'manifest.json')
  if (manifest.format !== BACKUP_FORMAT) {
    throw new Error('HEUMS 백업 파일이 아닙니다.')
  }
  if (manifest.version !== BACKUP_VERSION) {
    throw new Error(`지원하지 않는 백업 버전입니다: ${manifest.version}`)
  }

  const preview: BackupPreview = {
    manifest,
    channels: await readJson(zip, 'channels.json'),
    templates: await readJson(zip, 'templates.json'),
    projects: await readJson(zip, 'projects.json'),
    variants: await readJson(zip, 'variants.json'),
    settings: await readJson(zip, 'settings.json'),
    assets: await readJson(zip, 'assets.json'),
    fonts: await readJson(zip, 'fonts.json'),
  }
  validatePreview(preview, zip)
  return { preview, zip }
}

export async function restoreBackupZip(file: Blob): Promise<BackupPreview> {
  const { preview, zip } = await readBackupZip(file)
  const assets: AssetRecord[] = []
  for (const meta of preview.assets) {
    const blob = await zip.file(meta.file)?.async('blob')
    if (!blob) throw new Error(`이미지 파일이 없습니다: ${meta.file}`)
    const { file: _file, ...rest } = meta
    assets.push({ ...rest, blob: blob.slice(0, blob.size, rest.mime) })
  }
  const fonts: FontRecord[] = []
  for (const meta of preview.fonts) {
    const { file: fontFile, ...rest } = meta
    if (fontFile) {
      const blob = await zip.file(fontFile)?.async('blob')
      if (!blob) throw new Error(`폰트 파일이 없습니다: ${fontFile}`)
      fonts.push({ ...rest, blob })
    } else {
      fonts.push(rest)
    }
  }

  await db.transaction(
    'rw',
    [db.channels, db.templates, db.projects, db.variants, db.assets, db.fonts, db.settings],
    async () => {
      await Promise.all([
        db.channels.clear(),
        db.templates.clear(),
        db.projects.clear(),
        db.variants.clear(),
        db.assets.clear(),
        db.fonts.clear(),
        db.settings.clear(),
      ])
      await db.channels.bulkPut(preview.channels)
      await db.templates.bulkPut(preview.templates)
      await db.projects.bulkPut(preview.projects)
      await db.variants.bulkPut(preview.variants)
      await db.assets.bulkPut(assets)
      await db.fonts.bulkPut(fonts)
      await db.settings.put({
        ...preview.settings,
        id: 'app',
        webpQuality: preview.settings.webpQuality ?? 0.9,
        autosaveEnabled: preview.settings.autosaveEnabled ?? true,
        seeded: true,
      })
    },
  )
  clearAssetUrlCache()
  return preview
}

function validatePreview(preview: BackupPreview, zip: JSZip) {
  if (!Array.isArray(preview.channels) || !Array.isArray(preview.templates) || !Array.isArray(preview.projects)) {
    throw new Error('백업 데이터 형식이 올바르지 않습니다.')
  }
  if (!Array.isArray(preview.variants) || !Array.isArray(preview.assets) || !Array.isArray(preview.fonts)) {
    throw new Error('백업 데이터 형식이 올바르지 않습니다.')
  }
  if (!preview.settings || preview.settings.id !== 'app') {
    throw new Error('설정 데이터가 없습니다.')
  }
  for (const channel of preview.channels) {
    if (!channel.id || !channel.name) throw new Error('채널 데이터가 올바르지 않습니다.')
  }
  for (const project of preview.projects) {
    if (!project.id || !project.variantId) throw new Error('프로젝트 데이터가 올바르지 않습니다.')
  }
  for (const asset of preview.assets) {
    if (!asset.id || !asset.file || !zip.file(asset.file)) {
      throw new Error(`이미지 원본이 빠졌습니다: ${asset.name ?? asset.id}`)
    }
  }
  for (const font of preview.fonts) {
    if (font.source === 'user' && (!font.file || !zip.file(font.file))) {
      throw new Error(`폰트 파일이 빠졌습니다: ${font.family}`)
    }
  }
}

async function readJson<T>(zip: JSZip, path: string): Promise<T> {
  const file = zip.file(path)
  if (!file) throw new Error(`백업에 ${path}가 없습니다.`)
  try {
    return JSON.parse(await file.async('string')) as T
  } catch {
    throw new Error(`${path}를 읽을 수 없습니다.`)
  }
}
