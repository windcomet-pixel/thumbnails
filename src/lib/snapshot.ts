import {
  Circle,
  FabricImage,
  FabricObject,
  Rect,
  Shadow,
  Textbox,
  Triangle,
  type Canvas,
} from 'fabric'
import { getAssetUrl } from '../db/assets'
import type {
  CanvasLayer,
  CanvasSnapshot,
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
  heumsLocked?: boolean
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
  meta: { id: string; name: string; role: CanvasLayer['role']; locked: boolean; assetId?: string },
) {
  const tagged = obj as HeumsFabricObject
  tagged.heumsId = meta.id
  tagged.heumsName = meta.name
  tagged.heumsRole = meta.role
  tagged.heumsLocked = meta.locked
  if (meta.assetId) tagged.assetId = meta.assetId
  applyLock(obj, meta.locked)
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
    })
    tagObject(image, layer)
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
    const layer: ImageLayer = {
      ...base,
      type: 'image',
      width: image.width ?? 0,
      height: image.height ?? 0,
      assetId: tagged.assetId,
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

export function serializeCanvas(canvas: Canvas, size: { width: number; height: number }): CanvasSnapshot {
  const layers = canvas
    .getObjects()
    .map((obj) => objectToLayer(obj))
    .filter((layer): layer is CanvasLayer => Boolean(layer))
  return {
    width: size.width,
    height: size.height,
    backgroundColor: String(canvas.backgroundColor ?? '#111318'),
    layers,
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
      const cloned = await clone(layer.assetId)
      if (cloned) layer.assetId = cloned
    }
  }
  return next
}

export function findLayer(snapshot: CanvasSnapshot, role: CanvasLayer['role']): CanvasLayer | undefined {
  return snapshot.layers.find((layer) => layer.role === role)
}
