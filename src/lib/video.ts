const VIDEO_EXTENSIONS = /\.(mp4|m4v|webm|ogg|ogv|mov|mkv)$/i

export function isAcceptedVideo(file: File): boolean {
  if (file.type.startsWith('image/')) return false
  if (file.type.startsWith('video/')) return true
  return VIDEO_EXTENSIONS.test(file.name)
}

export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.00'
  const whole = Math.floor(seconds)
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  const hundredths = Math.round((seconds - whole) * 100)
  return `${minutes}:${String(rest).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`
}

function waitForEvent(target: HTMLVideoElement, event: string, timeoutMs = 12000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('영상을 불러오는 데 시간이 너무 오래 걸립니다.'))
    }, timeoutMs)
    const onOk = () => {
      cleanup()
      resolve()
    }
    const onErr = () => {
      cleanup()
      reject(new Error('이 영상은 브라우저에서 재생할 수 없습니다.'))
    }
    const cleanup = () => {
      window.clearTimeout(timer)
      target.removeEventListener(event, onOk)
      target.removeEventListener('error', onErr)
    }
    target.addEventListener(event, onOk, { once: true })
    target.addEventListener('error', onErr, { once: true })
  })
}

export async function loadVideoElement(video: HTMLVideoElement, src: string): Promise<void> {
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = src
  if (video.readyState < 1) await waitForEvent(video, 'loadedmetadata')
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    throw new Error('영상 길이를 확인할 수 없습니다.')
  }
  if (video.videoWidth < 1 || video.videoHeight < 1) {
    throw new Error('영상 화면 크기를 확인할 수 없습니다.')
  }
}

export async function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  const duration = Number.isFinite(video.duration) ? video.duration : 0
  const next = Math.min(Math.max(time, 0), Math.max(duration - 0.001, 0))
  if (Math.abs(video.currentTime - next) < 0.0005 && video.readyState >= 2) return
  const pending = waitForEvent(video, 'seeked')
  video.currentTime = next
  await pending
}

export function captureVideoFrame(video: HTMLVideoElement, mime: 'image/png' | 'image/jpeg' = 'image/png'): Promise<Blob> {
  const width = video.videoWidth
  const height = video.videoHeight
  if (width < 1 || height < 1) {
    return Promise.reject(new Error('선택한 장면을 이미지로 추출하지 못했습니다.'))
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('캔버스를 만들 수 없습니다.'))
  context.drawImage(video, 0, 0, width, height)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('선택한 장면을 이미지로 추출하지 못했습니다.'))
        else resolve(blob)
      },
      mime,
      mime === 'image/jpeg' ? 0.92 : undefined,
    )
  })
}

export function drawCoverFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  destWidth: number,
  destHeight: number,
): boolean {
  const sourceWidth = video.videoWidth
  const sourceHeight = video.videoHeight
  if (sourceWidth < 1 || sourceHeight < 1 || destWidth < 1 || destHeight < 1) return false
  if (video.readyState < 2) return false
  const width = Math.max(1, Math.round(destWidth))
  const height = Math.max(1, Math.round(destHeight))
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return false
  const cover = Math.max(width / sourceWidth, height / sourceHeight)
  const drawWidth = sourceWidth * cover
  const drawHeight = sourceHeight * cover
  context.fillStyle = '#000'
  context.fillRect(0, 0, width, height)
  context.drawImage(video, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight)
  return true
}

export async function captureVideoThumbnail(video: HTMLVideoElement, maxWidth = 120): Promise<string> {
  const scale = Math.min(1, maxWidth / Math.max(video.videoWidth, 1))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('미리보기 장면을 만들 수 없습니다.')
  context.drawImage(video, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.72)
}

export async function extractVideoFrameFile(file: File, time: number): Promise<{ file: File; width: number; height: number; time: number }> {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  try {
    await loadVideoElement(video, url)
    await seekVideo(video, time)
    if (video.readyState < 2) await waitForEvent(video, 'loadeddata')
    const blob = await captureVideoFrame(video, 'image/png')
    const stamp = formatVideoTime(time).replace(':', '-')
    const base = file.name.replace(/\.[^.]+$/, '') || 'video'
    const frame = new File([blob], `${base}_${stamp}.png`, { type: 'image/png' })
    return { file: frame, width: video.videoWidth, height: video.videoHeight, time }
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

export function frameTimesInRange(start: number, end: number, count: number): number[] {
  const from = Math.min(start, end)
  const to = Math.max(start, end)
  if (count <= 1 || to - from < 0.001) return [from]
  return Array.from({ length: count }, (_, index) => from + ((to - from) * index) / (count - 1))
}
