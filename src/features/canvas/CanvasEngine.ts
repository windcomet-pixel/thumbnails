import {
  Canvas,
  Circle,
  FabricImage,
  FabricObject,
  Line,
  Rect,
  Shadow,
  Textbox,
  Triangle,
  type TPointerEventInfo,
} from 'fabric'
import { getAssetUrl, saveImageAsset } from '../../db/assets'
import { createId } from '../../lib/ids'
import { ensureFontsLoaded } from '../../lib/fonts'
import {
  loadSnapshot,
  serializeCanvas,
  tagObject,
  type HeumsFabricObject,
} from '../../lib/snapshot'
import type { CanvasLayer, CanvasSnapshot, Channel, TextLayer } from '../../types/models'

export interface SelectionInfo {
  ids: string[]
  layer: CanvasLayer | null
  textSelection?: { start: number; end: number }
}

type Listener = () => void

const GUIDE = '#7C6CFF'

export class CanvasEngine {
  readonly canvas: Canvas
  exportSize: { width: number; height: number }
  private history: string[] = []
  private historyIndex = -1
  private applyingHistory = false
  private listeners = new Set<Listener>()
  private guides: FabricObject[] = []
  private displayScale = 1
  private spacePanning = false
  private imageTask: Promise<void> = Promise.resolve()

  constructor(element: HTMLCanvasElement, size: { width: number; height: number }) {
    this.exportSize = size
    this.canvas = new Canvas(element, {
      width: size.width,
      height: size.height,
      backgroundColor: '#1A1D24',
      preserveObjectStacking: true,
      selection: true,
      enableRetinaScaling: false,
      stopContextMenu: true,
    })
    this.bindEvents()
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }

  private bindEvents() {
    const canvas = this.canvas
    canvas.on('object:modified', () => this.commitHistory())
    canvas.on('object:added', () => {
      if (!this.applyingHistory) this.commitHistory()
    })
    canvas.on('object:removed', () => {
      if (!this.applyingHistory) this.commitHistory()
    })
    canvas.on('text:changed', () => this.commitHistory())
    canvas.on('selection:created', () => this.emit())
    canvas.on('selection:updated', () => this.emit())
    canvas.on('selection:cleared', () => this.emit())
    canvas.on('object:moving', (event) => this.handleMoving(event.target))
    canvas.on('mouse:up', () => this.clearGuides())
    canvas.on('mouse:wheel', (opt) => this.handleWheel(opt))
  }

  async load(snapshot: CanvasSnapshot): Promise<void> {
    await ensureFontsLoaded()
    this.applyingHistory = true
    this.exportSize = { width: snapshot.width, height: snapshot.height }
    await loadSnapshot(this.canvas, snapshot)
    this.applyingHistory = false
    this.history = [JSON.stringify(serializeCanvas(this.canvas, this.exportSize))]
    this.historyIndex = 0
    this.emit()
  }

  serialize(): CanvasSnapshot {
    return serializeCanvas(this.canvas, this.exportSize)
  }

  setDisplayScale(scale: number) {
    this.displayScale = scale
    const width = Math.max(1, Math.round(this.exportSize.width * scale))
    const height = Math.max(1, Math.round(this.exportSize.height * scale))
    this.canvas.setDimensions({ width, height })
    this.canvas.setZoom(scale)
    this.canvas.requestRenderAll()
  }

  getDisplayScale() {
    return this.displayScale
  }

  setExportSize(width: number, height: number) {
    this.exportSize = { width, height }
    this.setDisplayScale(this.displayScale)
    this.commitHistory()
  }

  getSelection(): SelectionInfo {
    const active = this.canvas.getActiveObjects() as HeumsFabricObject[]
    const ids = active.map((obj) => obj.heumsId).filter((id): id is string => Boolean(id))
    const first = this.canvas.getActiveObject()
    const layer = first && active.length === 1 ? serializeCanvas(this.canvas, this.exportSize).layers.find((item) => item.id === (first as HeumsFabricObject).heumsId) ?? null : null
    let textSelection: SelectionInfo['textSelection']
    if (first instanceof Textbox && first.isEditing) {
      textSelection = { start: first.selectionStart ?? 0, end: first.selectionEnd ?? 0 }
    }
    return { ids, layer, textSelection }
  }

  getLayers(): CanvasLayer[] {
    return this.serialize().layers
  }

  findById(id: string): HeumsFabricObject | undefined {
    return this.canvas.getObjects().find((obj) => (obj as HeumsFabricObject).heumsId === id) as
      | HeumsFabricObject
      | undefined
  }

  selectById(id: string) {
    const obj = this.findById(id)
    if (!obj) return
    this.canvas.setActiveObject(obj)
    this.canvas.requestRenderAll()
    this.emit()
  }

  async addImageFile(file: File, role: CanvasLayer['role'] = 'image'): Promise<void> {
    const run = this.imageTask.then(() => this.addImageFileNow(file, role))
    this.imageTask = run.catch(() => undefined)
    return run
  }

  private async addImageFileNow(file: File, role: CanvasLayer['role'] = 'image'): Promise<void> {
    const asset = await saveImageAsset(file)
    const url = await getAssetUrl(asset.id)
    if (!url) return
    const image = await FabricImage.fromURL(url)
    const imgW = image.width || 1
    const imgH = image.height || 1
    const scale =
      role === 'background'
        ? Math.max(this.exportSize.width / imgW, this.exportSize.height / imgH)
        : Math.min((this.exportSize.width * 0.7) / imgW, (this.exportSize.height * 0.7) / imgH)
    image.set({
      left: role === 'background' ? (this.exportSize.width - imgW * scale) / 2 : this.exportSize.width * 0.15,
      top: role === 'background' ? (this.exportSize.height - imgH * scale) / 2 : this.exportSize.height * 0.15,
      scaleX: scale,
      scaleY: scale,
      originX: 'left',
      originY: 'top',
    })
    tagObject(image, {
      id: createId('layer'),
      name: role === 'logo' ? '채널 로고' : role === 'background' ? '배경 이미지' : file.name,
      role,
      locked: role === 'logo',
      assetId: asset.id,
    })
    if (role === 'background') {
      for (const obj of this.canvas.getObjects()) {
        if ((obj as HeumsFabricObject).heumsRole === 'background') this.canvas.remove(obj)
      }
      this.canvas.add(image)
      this.canvas.sendObjectToBack(image)
    } else {
      this.canvas.add(image)
    }
    this.canvas.setActiveObject(image)
    this.canvas.requestRenderAll()
    this.emit()
  }

  async replaceBackground(file: File): Promise<void> {
    const run = this.imageTask.then(() => this.replaceBackgroundNow(file))
    this.imageTask = run.catch(() => undefined)
    return run
  }

  private async replaceBackgroundNow(file: File): Promise<void> {
    const existing = this.canvas.getObjects().find((obj) => (obj as HeumsFabricObject).heumsRole === 'background') as
      | FabricImage
      | undefined
    if (!existing) {
      await this.addImageFileNow(file, 'background')
      return
    }
    const asset = await saveImageAsset(file)
    const url = await getAssetUrl(asset.id)
    if (!url) return
    await existing.setSrc(url)
    const nextWidth = existing.width || 1
    const nextHeight = existing.height || 1
    const cover = Math.max(this.exportSize.width / nextWidth, this.exportSize.height / nextHeight)
    existing.set({
      left: (this.exportSize.width - nextWidth * cover) / 2,
      top: (this.exportSize.height - nextHeight * cover) / 2,
      scaleX: cover,
      scaleY: cover,
      angle: 0,
      originX: 'left',
      originY: 'top',
    })
    ;(existing as HeumsFabricObject).assetId = asset.id
    existing.setCoords()
    this.canvas.requestRenderAll()
    this.commitHistory()
    this.emit()
  }

  async replaceSelectedImage(file: File): Promise<void> {
    const active = this.canvas.getActiveObject()
    if (!(active instanceof FabricImage)) {
      await this.addImageFile(file)
      return
    }
    const asset = await saveImageAsset(file)
    const url = await getAssetUrl(asset.id)
    if (!url) return
    const left = active.left
    const top = active.top
    const scaleX = active.scaleX
    const scaleY = active.scaleY
    const angle = active.angle
    await active.setSrc(url)
    active.set({ left, top, scaleX, scaleY, angle })
    ;(active as HeumsFabricObject).assetId = asset.id
    active.setCoords()
    this.canvas.requestRenderAll()
    this.commitHistory()
    this.emit()
  }

  addText(channel?: Channel, role: TextLayer['role'] = 'text') {
    const width = this.exportSize.width * 0.84
    const text = new Textbox(role === 'episode' ? 'EP.01' : '텍스트를 입력하세요', {
      left: this.exportSize.width * 0.08,
      top: this.exportSize.height * (channel?.textPositionY ?? 0.65),
      width,
      fontFamily: 'Pretendard',
      fontSize: this.exportSize.width > 1200 && this.exportSize.height < 900 ? 56 : 72,
      fontWeight: channel?.fontWeight ?? 800,
      fill: channel?.defaultTextColor ?? '#FFFFFF',
      textAlign: channel?.textAlign ?? 'center',
      stroke: channel?.strokeEnabled ? channel.strokeColor : undefined,
      strokeWidth: channel?.strokeEnabled ? channel.strokeWidth : 0,
      paintFirst: 'stroke',
      objectCaching: false,
      splitByGrapheme: true,
    })
    tagObject(text, {
      id: createId('layer'),
      name: role === 'mainTitle' ? '메인 제목' : role === 'subTitle' ? '보조 제목' : role === 'episode' ? '회차' : '텍스트',
      role,
      locked: false,
    })
    this.canvas.add(text)
    this.canvas.setActiveObject(text)
    this.canvas.requestRenderAll()
    this.emit()
  }

  addShape(type: 'rect' | 'circle' | 'triangle') {
    const size = Math.round(Math.min(this.exportSize.width, this.exportSize.height) * 0.18)
    const common = {
      left: this.exportSize.width / 2 - size / 2,
      top: this.exportSize.height / 2 - size / 2,
      fill: '#7C6CFF',
      opacity: 0.9,
    }
    const obj =
      type === 'circle'
        ? new Circle({ ...common, radius: size / 2 })
        : type === 'triangle'
          ? new Triangle({ ...common, width: size, height: size })
          : new Rect({ ...common, width: size, height: size, rx: 8, ry: 8 })
    tagObject(obj, {
      id: createId('layer'),
      name: type === 'circle' ? '원' : type === 'triangle' ? '삼각형' : '사각형',
      role: 'shape',
      locked: false,
    })
    this.canvas.add(obj)
    this.canvas.setActiveObject(obj)
    this.canvas.requestRenderAll()
    this.emit()
  }

  updateActive(patch: Record<string, unknown>) {
    const active = this.canvas.getActiveObject()
    if (!active) return
    if ('shadowEnabled' in patch || 'shadowColor' in patch) {
      const enabled = Boolean(patch.shadowEnabled ?? Boolean(active.shadow))
      if (enabled) {
        active.set(
          'shadow',
          new Shadow({
            color: String(patch.shadowColor ?? '#000000'),
            blur: Number(patch.shadowBlur ?? 10),
            offsetX: Number(patch.shadowOffsetX ?? 0),
            offsetY: Number(patch.shadowOffsetY ?? 4),
          }),
        )
      } else {
        active.set('shadow', null)
      }
    }
    const next = { ...patch }
    delete next.shadowEnabled
    delete next.shadowColor
    delete next.shadowBlur
    delete next.shadowOffsetX
    delete next.shadowOffsetY
    if (typeof next.strokeWidth === 'number' && next.strokeWidth > 0 && !next.stroke) {
      next.paintFirst = 'stroke'
    }
    active.set(next)
    if (typeof patch.heumsLocked === 'boolean') {
      const locked = patch.heumsLocked
      active.set({
        lockMovementX: locked,
        lockMovementY: locked,
        lockScalingX: locked,
        lockScalingY: locked,
        lockRotation: locked,
        selectable: !locked,
        evented: !locked,
        hasControls: !locked,
      })
      ;(active as HeumsFabricObject).heumsLocked = locked
    }
    active.setCoords()
    this.canvas.requestRenderAll()
    this.commitHistory()
    this.emit()
  }

  applyPartialFill(start: number, end: number, fill: string) {
    const active = this.canvas.getActiveObject()
    if (!(active instanceof Textbox)) return
    const from = Math.max(0, Math.min(start, end))
    const to = Math.max(start, end)
    if (from === to) return
    active.setSelectionStyles({ fill }, from, to)
    this.canvas.requestRenderAll()
    this.commitHistory()
    this.emit()
  }

  setLayerFlag(id: string, patch: { visible?: boolean; locked?: boolean; name?: string }) {
    const obj = this.findById(id)
    if (!obj) return
    if (typeof patch.visible === 'boolean') obj.set('visible', patch.visible)
    if (typeof patch.name === 'string') obj.heumsName = patch.name
    if (typeof patch.locked === 'boolean') {
      obj.heumsLocked = patch.locked
      obj.set({
        lockMovementX: patch.locked,
        lockMovementY: patch.locked,
        lockScalingX: patch.locked,
        lockScalingY: patch.locked,
        lockRotation: patch.locked,
        selectable: !patch.locked,
        evented: !patch.locked,
        hasControls: !patch.locked,
      })
    }
    this.canvas.requestRenderAll()
    this.commitHistory()
    this.emit()
  }

  moveLayer(id: string, direction: 'up' | 'down' | 'front' | 'back') {
    const obj = this.findById(id)
    if (!obj) return
    if (direction === 'up') this.canvas.bringObjectForward(obj)
    if (direction === 'down') this.canvas.sendObjectBackwards(obj)
    if (direction === 'front') this.canvas.bringObjectToFront(obj)
    if (direction === 'back') this.canvas.sendObjectToBack(obj)
    this.canvas.requestRenderAll()
    this.commitHistory()
    this.emit()
  }

  async duplicateSelected() {
    const active = this.canvas.getActiveObject()
    if (!active) return
    const cloned = await active.clone([...CUSTOM_CLONE])
    cloned.set({ left: (active.left ?? 0) + 24, top: (active.top ?? 0) + 24 })
    const tagged = cloned as HeumsFabricObject
    tagged.heumsId = createId('layer')
    tagged.heumsName = `${(active as HeumsFabricObject).heumsName ?? '레이어'} 복사`
    this.canvas.add(cloned)
    this.canvas.setActiveObject(cloned)
    this.canvas.requestRenderAll()
    this.emit()
  }

  deleteSelected() {
    const active = this.canvas.getActiveObjects()
    if (!active.length) return
    for (const obj of active) this.canvas.remove(obj)
    this.canvas.discardActiveObject()
    this.canvas.requestRenderAll()
    this.emit()
  }

  nudge(dx: number, dy: number) {
    const active = this.canvas.getActiveObjects()
    for (const obj of active) {
      if ((obj as HeumsFabricObject).heumsLocked) continue
      obj.set({ left: (obj.left ?? 0) + dx, top: (obj.top ?? 0) + dy })
      obj.setCoords()
    }
    this.canvas.requestRenderAll()
    this.commitHistory()
    this.emit()
  }

  undo() {
    if (this.historyIndex <= 0) return
    this.historyIndex -= 1
    void this.restoreHistory()
  }

  redo() {
    if (this.historyIndex >= this.history.length - 1) return
    this.historyIndex += 1
    void this.restoreHistory()
  }

  canUndo() {
    return this.historyIndex > 0
  }

  canRedo() {
    return this.historyIndex < this.history.length - 1
  }

  private commitHistory() {
    if (this.applyingHistory) return
    const snap = JSON.stringify(this.serialize())
    if (this.history[this.historyIndex] === snap) {
      this.emit()
      return
    }
    this.history = this.history.slice(0, this.historyIndex + 1)
    this.history.push(snap)
    if (this.history.length > 80) this.history.shift()
    this.historyIndex = this.history.length - 1
    this.emit()
  }

  private async restoreHistory() {
    const raw = this.history[this.historyIndex]
    if (!raw) return
    this.applyingHistory = true
    const snapshot = JSON.parse(raw) as CanvasSnapshot
    await loadSnapshot(this.canvas, snapshot)
    this.applyingHistory = false
    this.setDisplayScale(this.displayScale)
    this.emit()
  }

  async exportBlob(format: 'png' | 'jpg', quality: number): Promise<Blob> {
    await ensureFontsLoaded()
    const prevZoom = this.canvas.getZoom()
    const prevWidth = this.canvas.getWidth()
    const prevHeight = this.canvas.getHeight()
    this.canvas.discardActiveObject()
    this.clearGuides()
    this.canvas.setDimensions({ width: this.exportSize.width, height: this.exportSize.height })
    this.canvas.setZoom(1)
    this.canvas.requestRenderAll()
    const blob = await this.canvas.toBlob({
      format: format === 'jpg' ? 'jpeg' : 'png',
      quality,
      multiplier: 1,
      enableRetinaScaling: false,
    })
    this.canvas.setDimensions({ width: prevWidth, height: prevHeight })
    this.canvas.setZoom(prevZoom)
    this.canvas.requestRenderAll()
    if (!blob) throw new Error('이미지를 만들지 못했습니다.')
    return blob
  }

  async previewDataUrl(): Promise<string> {
    const blob = await this.exportBlob('png', 1)
    return await blobToDataUrl(blob)
  }

  updateTextByRole(role: CanvasLayer['role'], text: string) {
    const obj = this.canvas.getObjects().find((item) => (item as HeumsFabricObject).heumsRole === role)
    if (obj instanceof Textbox) {
      obj.set('text', text)
      this.canvas.requestRenderAll()
      this.commitHistory()
      this.emit()
    }
  }

  setSpacePanning(value: boolean) {
    this.spacePanning = value
    this.canvas.defaultCursor = value ? 'grab' : 'default'
  }

  dispose() {
    this.canvas.dispose()
    this.listeners.clear()
  }

  private handleWheel(opt: TPointerEventInfo<WheelEvent>) {
    const event = opt.e
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    event.stopPropagation()
    const next = Math.min(2, Math.max(0.1, this.displayScale * (event.deltaY > 0 ? 0.92 : 1.08)))
    this.setDisplayScale(next)
    this.emit()
  }

  private handleMoving(target?: FabricObject) {
    if (!target || this.spacePanning) return
    this.clearGuides()
    const centerX = this.exportSize.width / 2
    const centerY = this.exportSize.height / 2
    const bound = target.getBoundingRect()
    const objCenterX = bound.left + bound.width / 2
    const objCenterY = bound.top + bound.height / 2
    const threshold = 8
    if (Math.abs(objCenterX - centerX) < threshold) {
      target.set({ left: (target.left ?? 0) + (centerX - objCenterX) })
      this.guides.push(this.makeGuide(centerX, 0, centerX, this.exportSize.height))
    }
    if (Math.abs(objCenterY - centerY) < threshold) {
      target.set({ top: (target.top ?? 0) + (centerY - objCenterY) })
      this.guides.push(this.makeGuide(0, centerY, this.exportSize.width, centerY))
    }
    for (const other of this.canvas.getObjects()) {
      if (other === target || this.guides.includes(other)) continue
      const otherBound = other.getBoundingRect()
      if (Math.abs(bound.left - otherBound.left) < threshold) {
        target.set({ left: (target.left ?? 0) + (otherBound.left - bound.left) })
        this.guides.push(this.makeGuide(otherBound.left, 0, otherBound.left, this.exportSize.height))
      }
    }
    this.canvas.requestRenderAll()
  }

  private makeGuide(x1: number, y1: number, x2: number, y2: number) {
    const line = new Line([x1, y1, x2, y2], {
      stroke: GUIDE,
      strokeWidth: 1 / this.displayScale,
      selectable: false,
      evented: false,
      excludeFromExport: true,
    })
    this.canvas.add(line)
    return line
  }

  private clearGuides() {
    for (const guide of this.guides) this.canvas.remove(guide)
    this.guides = []
    this.canvas.requestRenderAll()
  }
}

const CUSTOM_CLONE = ['heumsId', 'heumsName', 'heumsRole', 'assetId', 'heumsLocked']

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export function fitScale(containerW: number, containerH: number, exportW: number, exportH: number): number {
  if (!containerW || !containerH) return 0.2
  return Math.min((containerW - 48) / exportW, (containerH - 48) / exportH, 1)
}
