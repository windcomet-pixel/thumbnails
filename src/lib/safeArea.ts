import { DEFAULT_SAFE_AREA, type CanvasLayer, type CanvasSnapshot, type SafeAreaSettings } from '../types/models'

export function normalizeSafeArea(value?: SafeAreaSettings | null): SafeAreaSettings {
  return {
    enabled: Boolean(value?.enabled),
    top: clampFraction(value?.top ?? DEFAULT_SAFE_AREA.top),
    bottom: clampFraction(value?.bottom ?? DEFAULT_SAFE_AREA.bottom),
    right: clampFraction(value?.right ?? DEFAULT_SAFE_AREA.right),
    left: clampFraction(value?.left ?? DEFAULT_SAFE_AREA.left),
  }
}

export function isPortraitShorts(width: number, height: number): boolean {
  return height > width && Math.abs(width / height - 9 / 16) < 0.08
}

export function overlappingTextLayers(
  snapshot: CanvasSnapshot,
  safeArea: SafeAreaSettings,
): CanvasLayer[] {
  if (!safeArea.enabled || !isPortraitShorts(snapshot.width, snapshot.height)) return []
  const top = snapshot.height * safeArea.top
  const bottom = snapshot.height * (1 - safeArea.bottom)
  const right = snapshot.width * (1 - safeArea.right)
  const left = snapshot.width * safeArea.left
  return snapshot.layers.filter((layer) => {
    if (layer.type !== 'text' || layer.visible === false) return false
    const width = layer.width * layer.scaleX
    const height = estimateTextHeight(layer) * layer.scaleY
    const x = layer.originX === 'center' ? layer.left - width / 2 : layer.originX === 'right' ? layer.left - width : layer.left
    const y = layer.originY === 'center' ? layer.top - height / 2 : layer.originY === 'bottom' ? layer.top - height : layer.top
    return x < left || y < top || x + width > right || y + height > bottom
  })
}

function estimateTextHeight(layer: Extract<CanvasLayer, { type: 'text' }>): number {
  const lines = Math.max(1, layer.text.split('\n').length)
  return layer.fontSize * layer.lineHeight * lines
}

function clampFraction(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(0.45, Math.max(0, value))
}
