import {
  Circle,
  FabricImage,
  FabricObject,
  Rect,
  Shadow,
  Textbox,
  Triangle,
  filters,
  type Canvas,
} from 'fabric'
import { getAssetUrl } from '../db/assets'
import type {
  CanvasLayer,
  CanvasSnapshot,
  ImageFitMode,
  ImageLayer,
  ShapeLayer,
  TextLayer,
} from '../types/models'
import { CUSTOM_PROPS } from '../types/models'

FabricObject.customProperties = [...CUSTOM_PROPS]

export type HeumsFabricObject = FabricObject & {
  heumsId?: string
  heumsName?: string
  heumsRole?: CanvasLayer['role']
  assetId?: string
  originalAssetId?: string
  heumsLocked?: boolean
  heumsBrightness?: number
  heumsContrast?: number
  heumsSaturation?: number
  heumsBlur?: number
  heumsFitMode?: ImageFitMode
  heumsSourceWidth?: number
  heumsSourceHeight?: number
}

function applyLock(obj: FabricObject, locked: boolean) {
  obj.set({
    lockMovementX: locked,
    lockMovementY: locked,
    lockScalingX: locked,
    lockScalingY: locked,
    lockRotation: locked,
    selectable: !locked,
    evented: !locked,
    hasControls: !locked,
  })
}

function readLock(obj: FabricObject): boolean {
  const tagged = obj as HeumsFabricObject
  if (typeof tagged.heumsLocked === 'boolean') return tagged.heumsLocked
  return Boolean(obj.lockMovementX && obj.lockMovementY)
}

export function tagObject(
  obj: FabricObject,
  meta: {
    id: string
    name: string
    role: CanvasLayer['role']
    locked: boolean
    assetId?: string
    originalAssetId?: string
  },
) {
  const tagged = obj as HeumsFabricObject
  tagged.heumsId = meta.id
  tagged.heumsName = meta.name
  tagged.heumsRole = meta.role
  tagged.heumsLocked = meta.locked
  if (meta.assetId) tagged.assetId = meta.assetId
  if (meta.originalAssetId) tagged.originalAssetId = meta.originalAssetId
  applyLock(obj, meta.locked)
}

export function applyImageFilters(
  image: FabricImage,
  values: { brightness?: number; contrast?: number; saturation?: number; blur?: number },
) {
  const next: FabricImage['filters'] = []
  if (values.brightness) next.push(new filters.Brightness({ brightness: values.brightness }))
  if (values.contrast) next.push(new filters.Contrast({ contrast: values.contrast }))
  if (values.saturation) next.push(new filters.Saturation({ saturation: values.saturation }))
  if (values.blur) next.push(new filters.Blur({ blur: values.blur }))
  image.filters = next
  image.applyFilters()
}

export async function layerToObject(layer: CanvasLayer): Promise<FabricObject | null> {
  if (layer.type === 'text') {
    const text = new Textbox(layer.text, {
      left: layer.left,
      top: layer.top,
      width: layer.width,
      scaleX: layer.scaleX,
      scaleY: layer.scaleY,
      angle: layer.angle,
      opacity: layer.opacity,
      originX: layer.originX,
      originY: layer.originY,
      fontFamily: layer.fontFamily,
      fontSize: layer.fontSize,
      fontWeight: layer.fontWeight,
      fill: layer.fill,
      charSpacing: layer.charSpacing,
      lineHeight: layer.lineHeight,
      textAlign: layer.textAlign,
      stroke: layer.strokeWidth > 0 ? layer.stroke : undefined,
      strokeWidth: layer.strokeWidth,
      paintFirst: 'stroke',
      backgroundColor: layer.backgroundColor || '',
      visible: layer.visible,
      objectCaching: false,
      splitByGrapheme: true,
      styles: layer.styles,
    })
    if (layer.shadowEnabled) {
      text.set(
        'shadow',
        new Shadow({
          color: layer.shadowColor,
          blur: layer.shadowBlur,
          offsetX: layer.shadowOffsetX,
          offsetY: layer.shadowOffsetY,
        }),
      )
    }
    tagObject(text, layer)
    return text
  }

  if (layer.type === 'image') {
    const url = await getAssetUrl(layer.assetId)
    if (!url) return null
    const image = await FabricImage.fromURL(url)
    const source = image.getOriginalSize()
    image.set({
      left: layer.left,
      top: layer.top,
      scaleX: layer.scaleX,
      scaleY: layer.scaleY,
      angle: layer.angle,
      opacity: layer.opacity,
      originX: layer.originX,
      originY: layer.originY,
      visible: layer.visible,
      cropX: layer.cropX ?? 0,
      cropY: layer.cropY ?? 0,
      width: layer.width || source.width,
      height: layer.height || source.height,
    })
    const tagged = image as HeumsFabricObject
    tagged.heumsBrightness = layer.brightness ?? 0
    tagged.heumsContrast = layer.contrast ?? 0
    tagged.heumsSaturation = layer.saturation ?? 0
    tagged.heumsBlur = layer.blur ?? 0
    tagged.heumsFitMode = layer.fitMode ?? 'none'
    tagged.heumsSourceWidth = layer.sourceWidth ?? source.width
    tagged.heumsSourceHeight = layer.sourceHeight ?? source.height
    applyImageFilters(image, layer)
    tagObject(image, {
      ...layer,
      originalAssetId: layer.originalAssetId ?? layer.assetId,
    })
    return image
  }

  const common = {
    left: layer.left,
    top: layer.top,
    scaleX: layer.scaleX,
    scaleY: layer.scaleY,
    angle: layer.angle,
    opacity: layer.opacity,
    originX: layer.originX,
    originY: layer.originY,
    fill: layer.fill,
    stroke: layer.stroke,
    strokeWidth: layer.strokeWidth,
    visible: layer.visible,
  }

  let shape: FabricObject
  if (layer.type === 'circle') {
    shape = new Circle({ ...common, radius: Math.max(layer.width, layer.height) / 2 })
  } else if (layer.type === 'triangle') {
    shape = new Triangle({ ...common, width: layer.width, height: layer.height })
  } else {
    shape = new Rect({ ...common, width: layer.width, height: layer.height })
  }
  tagObject(shape, layer)
  return shape
}

export async function loadSnapshot(canvas: Canvas, snapshot: CanvasSnapshot): Promise<void> {
  canvas.clear()
  canvas.backgroundColor = snapshot.backgroundColor
  for (const layer of snapshot.layers) {
    const obj = await layerToObject(layer)
    if (obj) canvas.add(obj)
  }
  canvas.requestRenderAll()
}

function shadowOf(obj: FabricObject) {
  const shadow = obj.shadow
  if (!shadow || typeof shadow === 'string') {
    return {
      shadowEnabled: false,
      shadowColor: 'rgba(0,0,0,0.65)',
      shadowBlur: 8,
      shadowOffsetX: 2,
      shadowOffsetY: 2,
    }
  }
  return {
    shadowEnabled: true,
    shadowColor: shadow.color ?? 'rgba(0,0,0,0.65)',
    shadowBlur: shadow.blur ?? 8,
    shadowOffsetX: shadow.offsetX ?? 2,
    shadowOffsetY: shadow.offsetY ?? 2,
  }
}

export function objectToLayer(obj: FabricObject): CanvasLayer | null {
  const tagged = obj as HeumsFabricObject
  const base = {
    id: tagged.heumsId ?? crypto.randomUUID(),
    name: tagged.heumsName ?? '레이어',
    role: tagged.heumsRole ?? 'decoration',
    locked: readLock(obj),
    visible: obj.visible !== false,
    left: obj.left ?? 0,
    top: obj.top ?? 0,
    scaleX: obj.scaleX ?? 1,
    scaleY: obj.scaleY ?? 1,
    angle: obj.angle ?? 0,
    opacity: obj.opacity ?? 1,
    originX: (obj.originX ?? 'left') as TextLayer['originX'],
    originY: (obj.originY ?? 'top') as TextLayer['originY'],
  }

  if (obj instanceof Textbox || obj.type === 'textbox' || obj.type === 'i-text' || obj.type === 'text') {
    const text = obj as Textbox
    const layer: TextLayer = {
      ...base,
      type: 'text',
      width: text.width ?? 400,
      text: text.text ?? '',
      fontFamily: String(text.fontFamily ?? 'Pretendard'),
      fontSize: text.fontSize ?? 48,
      fontWeight: Number(text.fontWeight ?? 700),
      fill: String(text.fill ?? '#FFFFFF'),
      charSpacing: text.charSpacing ?? 0,
      lineHeight: text.lineHeight ?? 1.16,
      textAlign: (text.textAlign as TextLayer['textAlign']) ?? 'center',
      stroke: String(text.stroke ?? '#000000'),
      strokeWidth: text.strokeWidth ?? 0,
      backgroundColor: String(text.backgroundColor ?? ''),
      styles: (text.styles ?? {}) as TextLayer['styles'],
      ...shadowOf(text),
    }
    return layer
  }

  if (obj instanceof FabricImage || obj.type === 'image') {
    const image = obj as FabricImage
    if (!tagged.assetId) return null
    const source = image.getOriginalSize()
    const layer: ImageLayer = {
      ...base,
      type: 'image',
      width: image.width ?? 0,
      height: image.height ?? 0,
      assetId: tagged.assetId,
      originalAssetId: tagged.originalAssetId ?? tagged.assetId,
      cropX: image.cropX ?? 0,
      cropY: image.cropY ?? 0,
      sourceWidth: tagged.heumsSourceWidth ?? source.width,
      sourceHeight: tagged.heumsSourceHeight ?? source.height,
      brightness: tagged.heumsBrightness ?? 0,
      contrast: tagged.heumsContrast ?? 0,
      saturation: tagged.heumsSaturation ?? 0,
      blur: tagged.heumsBlur ?? 0,
      fitMode: tagged.heumsFitMode ?? 'none',
    }
    return layer
  }

  const shapeType = obj.type === 'circle' ? 'circle' : obj.type === 'triangle' ? 'triangle' : 'rect'
  const layer: ShapeLayer = {
    ...base,
    type: shapeType,
    width: obj.width ?? 100,
    height: obj.height ?? 100,
    fill: String(obj.fill ?? '#7C6CFF'),
    stroke: String(obj.stroke ?? ''),
    strokeWidth: obj.strokeWidth ?? 0,
  }
  return layer
}

export function serializeCanvas(
  canvas: Canvas,
  size: { width: number; height: number },
  safeArea?: CanvasSnapshot['safeArea'],
): CanvasSnapshot {
  const layers = canvas
    .getObjects()
    .filter((obj) => !obj.excludeFromExport)
    .map((obj) => objectToLayer(obj))
    .filter((layer): layer is CanvasLayer => Boolean(layer))
  return {
    width: size.width,
    height: size.height,
    backgroundColor: String(canvas.backgroundColor ?? '#111318'),
    layers,
    safeArea,
  }
}

export function cloneSnapshot(snapshot: CanvasSnapshot): CanvasSnapshot {
  return structuredClone(snapshot)
}

export async function remapSnapshotAssets(
  snapshot: CanvasSnapshot,
  clone: (assetId: string) => Promise<string | undefined>,
): Promise<CanvasSnapshot> {
  const next = cloneSnapshot(snapshot)
  for (const layer of next.layers) {
    if (layer.type === 'image') {
      const previousAsset = layer.assetId
      const previousOriginal = layer.originalAssetId
      const cloned = await clone(previousAsset)
      if (cloned) layer.assetId = cloned
      if (previousOriginal) {
        if (previousOriginal === previousAsset) {
          layer.originalAssetId = layer.assetId
        } else {
          const original = await clone(previousOriginal)
          if (original) layer.originalAssetId = original
        }
      }
    }
  }
  return next
}

export function findLayer(snapshot: CanvasSnapshot, role: CanvasLayer['role']): CanvasLayer | undefined {
  return snapshot.layers.find((layer) => layer.role === role)
}
