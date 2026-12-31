import { useEffect, useRef, useState } from 'react'
import {
  captureVideoFrame,
  captureVideoThumbnail,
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

export function VideoFramePicker({
  file,
  onApply,
  onCancel,
}: {
  file: File
  onApply: (frame: AppliedVideoFrame) => Promise<void> | void
  onCancel: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const stripVideoRef = useRef<HTMLVideoElement>(null)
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

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let disposed = false
    const url = URL.createObjectURL(file)
    const strip = stripVideoRef.current
    setReady(false)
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
        await seekVideo(video, 0)
        if (disposed) return
        setReady(true)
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
    const onTime = () => setCurrentTime(video.currentTime)
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    return () => {
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
    }
  }, [ready])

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

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4" data-testid="video-picker" data-ready={ready ? 'true' : 'false'}>
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-line bg-panel">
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

        <video
          ref={videoRef}
          className="mt-4 max-h-[32vh] w-full rounded-lg bg-black object-contain"
          controls
          playsInline
          data-testid="video-preview"
        />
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
