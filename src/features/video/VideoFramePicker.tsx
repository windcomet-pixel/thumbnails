import { useEffect, useRef, useState } from 'react'
import {
  captureVideoFrame,
  captureVideoThumbnail,
  drawCoverFrame,
  formatVideoTime,
  frameTimesInRange,
  loadVideoElement,
  seekVideo,
} from '../../lib/video'

export interface AppliedVideoFrame {
  file: File
  time: number
  width: number
  height: number
}

const PREVIEW_MAX_SIDE = 720

function previewSize(canvasWidth?: number, canvasHeight?: number, videoWidth = 0, videoHeight = 0) {
  const width = canvasWidth && canvasWidth > 0 ? canvasWidth : videoWidth
  const height = canvasHeight && canvasHeight > 0 ? canvasHeight : videoHeight
  if (width < 1 || height < 1) return { width: 0, height: 0 }
  const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export function VideoFramePicker({
  file,
  canvasWidth,
  canvasHeight,
  onApply,
  onCancel,
}: {
  file: File
  canvasWidth?: number
  canvasHeight?: number
  onApply: (frame: AppliedVideoFrame) => Promise<void> | void
  onCancel: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const stripVideoRef = useRef<HTMLVideoElement>(null)
  const stillCanvasRef = useRef<HTMLCanvasElement>(null)
  const canvasSizeRef = useRef({ width: canvasWidth, height: canvasHeight })
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [rangeStart, setRangeStart] = useState(0)
  const [rangeEnd, setRangeEnd] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [filmstrip, setFilmstrip] = useState<{ time: number; url: string }[]>([])
  const [previewReady, setPreviewReady] = useState(false)
  const [videoSize, setVideoSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    canvasSizeRef.current = { width: canvasWidth, height: canvasHeight }
  }, [canvasWidth, canvasHeight])

  function drawAppliedPreview() {
    const video = videoRef.current
    const canvas = stillCanvasRef.current
    if (!video || !canvas) return
    const size = previewSize(
      canvasSizeRef.current.width,
      canvasSizeRef.current.height,
      video.videoWidth,
      video.videoHeight,
    )
    const drawn = drawCoverFrame(video, canvas, size.width, size.height)
    if (drawn) setPreviewReady((current) => current || true)
  }

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let disposed = false
    const url = URL.createObjectURL(file)
    const strip = stripVideoRef.current
    setReady(false)
    setPreviewReady(false)
    setError('')
    setStatus('')
    setFilmstrip([])
    void Promise.all([loadVideoElement(video, url), strip ? loadVideoElement(strip, url) : Promise.resolve()])
      .then(async () => {
        if (disposed) return
        const nextDuration = Number.isFinite(video.duration) ? video.duration : 0
        setDuration(nextDuration)
        setRangeStart(0)
        setRangeEnd(nextDuration)
        setCurrentTime(0)
        setVideoSize({ width: video.videoWidth, height: video.videoHeight })
        await seekVideo(video, 0)
        if (disposed) return
        setReady(true)
        drawAppliedPreview()
      })
      .catch((reason: unknown) => {
        if (!disposed) setError(reason instanceof Error ? reason.message : '영상을 열 수 없습니다.')
      })
    return () => {
      disposed = true
      video.pause()
      video.removeAttribute('src')
      video.load()
      if (strip) {
        strip.pause()
        strip.removeAttribute('src')
        strip.load()
      }
      URL.revokeObjectURL(url)
    }
  }, [file])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !ready) return
    let frameId = 0
    let disposed = false
    const onTime = () => {
      setCurrentTime(video.currentTime)
      drawAppliedPreview()
    }
    const onPlay = () => {
      setPlaying(true)
      const tick = () => {
        if (disposed) return
        setCurrentTime(video.currentTime)
        drawAppliedPreview()
        if (!video.paused && !video.ended) frameId = requestAnimationFrame(tick)
      }
      frameId = requestAnimationFrame(tick)
    }
    const onPause = () => {
      setPlaying(false)
      setCurrentTime(video.currentTime)
      drawAppliedPreview()
    }
    const onSeeked = () => {
      setCurrentTime(video.currentTime)
      drawAppliedPreview()
    }
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('seeked', onSeeked)
    video.addEventListener('loadeddata', onSeeked)
    drawAppliedPreview()
    return () => {
      disposed = true
      cancelAnimationFrame(frameId)
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('loadeddata', onSeeked)
    }
  }, [ready, canvasWidth, canvasHeight])

  useEffect(() => {
    const video = stripVideoRef.current
    if (!video || !ready) return
    let disposed = false
    async function buildStrip() {
      const times = frameTimesInRange(rangeStart, rangeEnd, 8)
      const frames: { time: number; url: string }[] = []
      for (const time of times) {
        if (disposed) return
        await seekVideo(video!, time)
        frames.push({ time, url: await captureVideoThumbnail(video!) })
      }
      if (disposed) return
      setFilmstrip(frames)
    }
    void buildStrip().catch(() => {
      if (!disposed) setFilmstrip([])
    })
    return () => {
      disposed = true
    }
  }, [ready, rangeStart, rangeEnd])

  async function seekTo(time: number) {
    const video = videoRef.current
    if (!video || !ready) return
    const next = Math.min(Math.max(time, rangeStart), rangeEnd)
    video.pause()
    await seekVideo(video, next)
    setCurrentTime(video.currentTime)
    drawAppliedPreview()
  }

  function updateRange(nextStart: number, nextEnd: number) {
    const start = Math.min(Math.max(nextStart, 0), duration)
    const end = Math.min(Math.max(nextEnd, 0), duration)
    const from = Math.min(start, end)
    const to = Math.max(start, end)
    setRangeStart(from)
    setRangeEnd(to)
    if (currentTime < from || currentTime > to) void seekTo(Math.min(Math.max(currentTime, from), to))
  }

  async function applyCurrentFrame() {
    const video = videoRef.current
    if (!video || !ready) return
    setBusy(true)
    setError('')
    try {
      video.pause()
      await seekVideo(video, currentTime)
      if (video.readyState < 2) {
        await new Promise<void>((resolve, reject) => {
          video.addEventListener('loadeddata', () => resolve(), { once: true })
          video.addEventListener('error', () => reject(new Error('장면을 읽을 수 없습니다.')), { once: true })
        })
      }
      drawAppliedPreview()
      const blob = await captureVideoFrame(video, 'image/png')
      const stamp = formatVideoTime(video.currentTime).replace(':', '-')
      const base = file.name.replace(/\.[^.]+$/, '') || 'video'
      const frameFile = new File([blob], `${base}_${stamp}.png`, { type: 'image/png' })
      const applied = {
        file: frameFile,
        time: video.currentTime,
        width: video.videoWidth,
        height: video.videoHeight,
      }
      await onApply(applied)
      ;(window as unknown as { __HEUMS_LAST_FRAME__?: unknown }).__HEUMS_LAST_FRAME__ = {
        name: frameFile.name,
        mime: frameFile.type,
        bytes: frameFile.size,
        time: applied.time,
        width: applied.width,
        height: applied.height,
      }
      setStatus(`${formatVideoTime(applied.time)} 장면을 배경 이미지로 적용했습니다.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '장면을 적용하지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }

  const appliedWidth = canvasWidth && canvasWidth > 0 ? canvasWidth : videoSize.width
  const appliedHeight = canvasHeight && canvasHeight > 0 ? canvasHeight : videoSize.height
  const previewAspect = appliedWidth > 0 && appliedHeight > 0 ? `${appliedWidth} / ${appliedHeight}` : '9 / 16'

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4" data-testid="video-picker" data-ready={ready ? 'true' : 'false'}>
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-line bg-panel">
        <div className="min-h-0 flex-1 overflow-auto p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-medium">영상에서 장면 고르기</h3>
            <p className="mt-1 text-xs text-muted">
              {file.name} · 선택한 순간의 정지 이미지만 배경으로 씁니다. 영상 파일은 서버로 올리지 않습니다.
            </p>
          </div>
          <button type="button" className="btn text-xs" data-testid="video-cancel" onClick={onCancel}>
            닫기
          </button>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1.15fr)_minmax(180px,0.85fr)]">
          <div className="order-2 md:order-1">
            <div className="mb-2 text-xs text-muted">재생 화면</div>
            <video
              ref={videoRef}
              className="max-h-[32vh] w-full rounded-lg bg-black object-contain"
              controls
              playsInline
              data-testid="video-preview"
            />
            <p className="mt-2 text-[11px] text-muted">재생하거나 시점을 옮기면 적용될 장면이 함께 바뀝니다.</p>
          </div>
          <div className="order-1 md:order-2">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <div className="text-xs text-muted">배경에 적용될 장면</div>
              <div className="text-[11px] text-muted" data-testid="video-applied-preview-time">
                {formatVideoTime(currentTime)}
                {appliedWidth > 0 && appliedHeight > 0 ? ` · ${appliedWidth}×${appliedHeight}` : ''}
              </div>
            </div>
            <div
              className={`mx-auto flex items-center justify-center overflow-hidden rounded-lg border border-line bg-black ${
                appliedHeight >= appliedWidth
                  ? 'h-[min(28vh,280px)] w-auto max-w-full md:h-[min(36vh,420px)]'
                  : 'max-h-[28vh] w-full md:max-h-[36vh]'
              }`}
              style={{ aspectRatio: previewAspect }}
              data-testid="video-applied-preview"
              data-preview-ready={previewReady ? 'true' : 'false'}
            >
              <canvas
                ref={stillCanvasRef}
                className="h-full w-full object-cover"
                aria-label="배경에 적용될 장면 미리보기"
              />
            </div>
            <p className="mt-2 text-[11px] text-muted">
              재생 버튼과 플레이어 표시 없이, 배경에 들어가는 비율로 보여 줍니다.
            </p>
          </div>
        </div>
        <video ref={stripVideoRef} className="hidden" muted playsInline preload="auto" />

        {error && (
          <p className="mt-3 text-sm text-amber-300" data-testid="video-error">
            {error}
          </p>
        )}

        <div className="mt-4 space-y-3 text-sm">
          <label className="block text-xs">
            재생 위치 {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
            <input
              className="mt-1 w-full"
              type="range"
              min={rangeStart}
              max={Math.max(rangeEnd, rangeStart)}
              step={0.01}
              value={Math.min(Math.max(currentTime, rangeStart), rangeEnd || 0)}
              disabled={!ready}
              data-testid="video-seek"
              onChange={(event) => void seekTo(Number(event.target.value))}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs">
              구간 시작 {formatVideoTime(rangeStart)}
              <input
                className="mt-1 w-full"
                type="range"
                min={0}
                max={duration || 0}
                step={0.01}
                value={rangeStart}
                disabled={!ready}
                data-testid="video-range-start"
                onChange={(event) => updateRange(Number(event.target.value), rangeEnd)}
              />
            </label>
            <label className="block text-xs">
              구간 끝 {formatVideoTime(rangeEnd)}
              <input
                className="mt-1 w-full"
                type="range"
                min={0}
                max={duration || 0}
                step={0.01}
                value={rangeEnd}
                disabled={!ready}
                data-testid="video-range-end"
                onChange={(event) => updateRange(rangeStart, Number(event.target.value))}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn text-xs"
              data-testid="video-play"
              disabled={!ready}
              onClick={() => {
                const video = videoRef.current
                if (!video) return
                if (video.paused) void video.play()
                else video.pause()
              }}
            >
              {playing ? '일시정지' : '재생'}
            </button>
            <button type="button" className="btn text-xs" disabled={!ready} onClick={() => void seekTo(rangeStart)}>
              구간 시작으로
            </button>
            <button type="button" className="btn text-xs" disabled={!ready} onClick={() => void seekTo(rangeEnd)}>
              구간 끝으로
            </button>
          </div>
          {filmstrip.length > 0 && (
            <div>
              <div className="mb-2 text-xs text-muted">선택한 구간의 장면</div>
              <div className="grid grid-cols-4 gap-2" data-testid="video-filmstrip">
                {filmstrip.map((frame, index) => (
                  <button
                    key={`${frame.time}-${index}`}
                    type="button"
                    className={`overflow-hidden rounded-md border ${Math.abs(frame.time - currentTime) < 0.08 ? 'border-accent' : 'border-line'}`}
                    data-testid={`video-frame-${index}`}
                    onClick={() => void seekTo(frame.time)}
                  >
                    <img src={frame.url} alt={`${formatVideoTime(frame.time)} 장면`} className="h-12 w-full object-cover" />
                    <div className="px-1 py-0.5 text-[10px] text-muted">{formatVideoTime(frame.time)}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {status && (
          <p className="mt-3 text-sm text-accent" data-testid="video-applied">
            {status}
          </p>
        )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line p-4">
          <button type="button" className="btn" onClick={onCancel}>
            취소
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="video-apply-frame"
            disabled={!ready || busy}
            onClick={() => void applyCurrentFrame()}
          >
            이 장면을 배경으로 적용
          </button>
        </div>
      </div>
    </div>
  )
}
