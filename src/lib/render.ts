import { Canvas } from 'fabric'
import { ensureExportFonts, familiesInSnapshot, sampleTextInSnapshot } from './fonts'
import { loadSnapshot } from './snapshot'
import type { CanvasSnapshot, ExportFormat } from '../types/models'

export async function renderSnapshotBlob(
  snapshot: CanvasSnapshot,
  format: ExportFormat,
  quality: number,
): Promise<Blob> {
  await ensureExportFonts(familiesInSnapshot(snapshot), sampleTextInSnapshot(snapshot))
  const element = document.createElement('canvas')
  const canvas = new Canvas(element, {
    width: snapshot.width,
    height: snapshot.height,
    backgroundColor: snapshot.backgroundColor,
    enableRetinaScaling: false,
    renderOnAddRemove: false,
  })
  try {
    await loadSnapshot(canvas, snapshot)
    canvas.setDimensions({ width: snapshot.width, height: snapshot.height })
    canvas.setZoom(1)
    canvas.requestRenderAll()
    const blob = await canvas.toBlob({
      format: format === 'jpg' ? 'jpeg' : format,
      quality,
      multiplier: 1,
      enableRetinaScaling: false,
    })
    if (!blob) throw new Error('이미지를 만들지 못했습니다.')
    return blob
  } finally {
    canvas.dispose()
  }
}
