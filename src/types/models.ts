export type AspectRatio = '9:16' | '16:9' | '1:1' | 'custom'
export type TextAlign = 'left' | 'center' | 'right'
export type ExportFormat = 'png' | 'jpg' | 'webp'
export type ImageFitMode = 'none' | 'cover' | 'contain'
export type LayerRole =
  | 'background'
  | 'mainTitle'
  | 'subTitle'
  | 'episode'
  | 'logo'
  | 'character'
  | 'decoration'
  | 'image'
  | 'text'
  | 'shape'

export type PageId =
  | 'dashboard'
  | 'editor'
  | 'projects'
  | 'templates'
  | 'channels'
  | 'settings'
  | 'quick'

export interface Channel {
  id: string
  name: string
  aspectRatio: AspectRatio
  width: number
  height: number
  style: string
  defaultTextColor: string
  accentTextColor: string
  strokeEnabled: boolean
  strokeColor: string
  strokeWidth: number
  shadowEnabled: boolean
  textPositionY: number
  textAlign: TextAlign
  showEpisode: boolean
  textLanguage: 'ko' | 'en'
  fontWeight: number
  logoAssetId?: string
  characterAssetId?: string
  createdAt: number
  updatedAt: number
}

export interface AssetRecord {
  id: string
  name: string
  mime: string
  blob: Blob
  width: number
  height: number
  createdAt: number
  updatedAt: number
}

export interface FontRecord {
  id: string
  family: string
  source: 'builtin' | 'user'
  mime?: string
  fileName?: string
  blob?: Blob
  createdAt: number
  updatedAt: number
}

export interface TextCharStyle {
  fill?: string
  fontWeight?: string | number
  fontSize?: number
}

export interface SafeAreaSettings {
  enabled: boolean
  top: number
  bottom: number
  right: number
  left: number
}

export interface TextLayer {
  id: string
  type: 'text'
  name: string
  role: LayerRole
  locked: boolean
  visible: boolean
  left: number
  top: number
  width: number
  scaleX: number
  scaleY: number
  angle: number
  opacity: number
  originX: 'left' | 'center' | 'right'
  originY: 'top' | 'center' | 'bottom'
  text: string
  fontFamily: string
  fontSize: number
  fontWeight: number
  fill: string
  charSpacing: number
  lineHeight: number
  textAlign: TextAlign
  stroke: string
  strokeWidth: number
  shadowEnabled: boolean
  shadowColor: string
  shadowBlur: number
  shadowOffsetX: number
  shadowOffsetY: number
  backgroundColor: string
  styles: Record<string, Record<string, TextCharStyle>>
}

export interface ImageLayer {
  id: string
  type: 'image'
  name: string
  role: LayerRole
  locked: boolean
  visible: boolean
  left: number
  top: number
  width: number
  height: number
  scaleX: number
  scaleY: number
  angle: number
  opacity: number
  originX: 'left' | 'center' | 'right'
  originY: 'top' | 'center' | 'bottom'
  assetId: string
  originalAssetId?: string
  cropX?: number
  cropY?: number
  sourceWidth?: number
  sourceHeight?: number
  brightness?: number
  contrast?: number
  saturation?: number
  blur?: number
  fitMode?: ImageFitMode
}

export interface ShapeLayer {
  id: string
  type: 'rect' | 'circle' | 'triangle'
  name: string
  role: LayerRole
  locked: boolean
  visible: boolean
  left: number
  top: number
  width: number
  height: number
  scaleX: number
  scaleY: number
  angle: number
  opacity: number
  originX: 'left' | 'center' | 'right'
  originY: 'top' | 'center' | 'bottom'
  fill: string
  stroke: string
  strokeWidth: number
}

export type CanvasLayer = TextLayer | ImageLayer | ShapeLayer

export interface CanvasSnapshot {
  width: number
  height: number
  backgroundColor: string
  layers: CanvasLayer[]
  safeArea?: SafeAreaSettings
}

export interface Template {
  id: string
  channelId: string
  name: string
  width: number
  height: number
  canvas: CanvasSnapshot
  createdAt: number
  updatedAt: number
}

export interface Variant {
  id: string
  projectId: string
  name: string
  canvas: CanvasSnapshot
  isFinal: boolean
  createdAt: number
  updatedAt: number
}

export interface Project {
  id: string
  channelId: string
  name: string
  episode: string
  sourceTemplateId?: string
  variantId: string
  previewDataUrl?: string
  createdAt: number
  updatedAt: number
}

export interface AppSettings {
  id: 'app'
  lastPage: PageId
  lastProjectId?: string
  lastChannelId?: string
  exportFormat: ExportFormat
  jpgQuality: number
  webpQuality: number
  autosaveEnabled: boolean
  seeded: boolean
  createdAt: number
  updatedAt: number
}

export const DEFAULT_SAFE_AREA: SafeAreaSettings = {
  enabled: false,
  top: 0.08,
  bottom: 0.22,
  right: 0.16,
  left: 0.04,
}

export const CUSTOM_PROPS = [
  'heumsId',
  'heumsName',
  'heumsRole',
  'assetId',
  'originalAssetId',
  'heumsLocked',
  'heumsBrightness',
  'heumsContrast',
  'heumsSaturation',
  'heumsBlur',
  'heumsFitMode',
  'heumsSourceWidth',
  'heumsSourceHeight',
] as const

export const VARIANT_NAMES = ['A', 'B', 'C'] as const
