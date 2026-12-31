const FONT_SPECS = [
  '400 16px Pretendard',
  '500 16px Pretendard',
  '600 16px Pretendard',
  '700 16px Pretendard',
  '800 16px Pretendard',
  '700 64px Pretendard',
  '800 72px Pretendard',
]

export async function ensureFontsLoaded(): Promise<void> {
  if (!document.fonts) return
  await Promise.all(FONT_SPECS.map((spec) => document.fonts.load(spec)))
  await document.fonts.ready
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  return Boolean(target.closest('[contenteditable="true"]'))
}
