import { useEffect, useMemo, useRef, useState } from 'react'
import { isAcceptedImage } from '../db/assets'
import { createProjectFromTemplate, getProjectBundle, saveProjectCanvas } from '../db/repository'
import { CanvasEngine, fitScale } from '../features/canvas/CanvasEngine'
import { VideoFramePicker } from '../features/video/VideoFramePicker'
import { blobDimensions, downloadBlob } from '../lib/download'
import { buildExportFilename } from '../lib/filename'
import { isAcceptedVideo } from '../lib/video'
import { useAppStore } from '../stores/appStore'

export function QuickCreatePage({
  onOpenEditor,
}: {
  onOpenEditor: (projectId: string) => void
}) {
  const { channels, templates, refresh } = useAppStore()
  const [step, setStep] = useState(1)
  const [channelId, setChannelId] = useState(channels[0]?.id ?? '')
  const [templateId, setTemplateId] = useState('')
  const [mainTitle, setMainTitle] = useState('')
  const [subTitle, setSubTitle] = useState('')
  const [episode, setEpisode] = useState('')
  const [projectId, setProjectId] = useState<string>()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<CanvasEngine | null>(null)
  const previewReadyRef = useRef(false)
  const [videoFile, setVideoFile] = useState<File>()
  const [backgroundNote, setBackgroundNote] = useState('')

  const channel = channels.find((item) => item.id === channelId)
  const channelTemplates = useMemo(() => templates.filter((item) => item.channelId === channelId), [templates, channelId])

  useEffect(() => {
    if (!templateId && channelTemplates[0]) setTemplateId(channelTemplates[0].id)
  }, [channelTemplates, templateId])

  async function ensurePreviewProject() {
    if (projectId) return projectId
    if (!templateId) throw new Error('템플릿을 선택하세요.')
    const project = await createProjectFromTemplate({
      templateId,
      name: mainTitle || `${channel?.name ?? '썸네일'} 빠른 제작`,
      episode,
    })
    previewReadyRef.current = false
    setProjectId(project.id)
    await refresh()
    return project.id
  }

  async function waitForEngine() {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (engineRef.current && previewReadyRef.current) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (engineRef.current) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }

  useEffect(() => {
    let disposed = false
    async function mount() {
      if (!projectId || !canvasRef.current) return
      previewReadyRef.current = false
      const bundle = await getProjectBundle(projectId)
      if (!bundle || disposed || !canvasRef.current) return
      engineRef.current?.dispose()
      const engine = new CanvasEngine(canvasRef.current, {
        width: bundle.variant.canvas.width,
        height: bundle.variant.canvas.height,
      })
      engineRef.current = engine
      await engine.load(bundle.variant.canvas)
      if (!disposed) previewReadyRef.current = true
      const stage = stageRef.current
      if (stage) {
        engine.setDisplayScale(fitScale(stage.clientWidth, stage.clientHeight, engine.exportSize.width, engine.exportSize.height))
      }
    }
    void mount()
    return () => {
      disposed = true
    }
  }, [projectId])

  async function applyTexts() {
    const engine = engineRef.current
    if (!engine) return
    if (mainTitle) engine.updateTextByRole('mainTitle', mainTitle)
    if (subTitle) engine.updateTextByRole('subTitle', subTitle)
    if (episode) engine.updateTextByRole('episode', episode.startsWith('EP') ? episode : `EP.${episode}`)
    if (projectId) {
      await saveProjectCanvas({
        projectId,
        canvas: engine.serialize(),
        name: mainTitle || undefined,
        episode,
        previewDataUrl: await engine.previewDataUrl(),
      })
      await refresh()
    }
  }

  return (
    <div className="grid h-full grid-cols-[360px_1fr] overflow-hidden">
      <aside className="overflow-auto border-r border-line bg-panel p-5">
        <h1 className="text-xl font-semibold">빠른 제작</h1>
        <p className="mt-1 text-sm text-muted">템플릿 위치와 스타일을 유지한 채 배경과 문구만 바꿉니다.</p>
        <ol className="mt-4 space-y-1 text-xs text-muted">
          {['채널', '템플릿', '배경', '메인 제목', '보조 제목·회차', '미리보기', '저장·다운로드'].map((label, index) => (
            <li key={label} className={step === index + 1 ? 'text-accent' : ''}>
              {index + 1}. {label}
            </li>
          ))}
        </ol>

        {step === 1 && (
          <div className="mt-4 space-y-2">
            {channels.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`quick-channel-${item.id}`}
                className={`btn w-full justify-start ${channelId === item.id ? 'border-accent' : ''}`}
                onClick={() => {
                  setChannelId(item.id)
                  setTemplateId('')
                  setProjectId(undefined)
                }}
              >
                {item.name}
              </button>
            ))}
          </div>
        )}
        {step === 2 && (
          <div className="mt-4 space-y-2">
            {channelTemplates.map((template) => (
              <button
                key={template.id}
                type="button"
                className={`btn w-full justify-start ${templateId === template.id ? 'border-accent' : ''}`}
                data-testid={`quick-template-${template.id}`}
                onClick={() => {
                  setTemplateId(template.id)
                  setProjectId(undefined)
                }}
              >
                {template.name}
              </button>
            ))}
          </div>
        )}
        {step === 3 && (
          <div className="mt-4 space-y-2">
            <label className="btn w-full">
              배경 이미지 업로드
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                data-testid="quick-background"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (!file || !isAcceptedImage(file)) return
                  void ensurePreviewProject().then(async () => {
                    await waitForEngine()
                    await engineRef.current?.replaceBackground(file)
                    setBackgroundNote('배경 이미지를 적용했습니다.')
                  })
                }}
              />
            </label>
            <label className="btn w-full" data-testid="quick-upload-video">
              배경 영상 업로드
              <input
                type="file"
                accept="video/mp4,video/webm,video/ogg,video/quicktime,video/*"
                hidden
                data-testid="quick-video"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file && isAcceptedVideo(file)) setVideoFile(file)
                  e.target.value = ''
                }}
              />
            </label>
            <p className="text-xs text-muted">영상은 브라우저에서 재생하며, 고른 장면만 배경 이미지로 적용합니다.</p>
            {backgroundNote && <p className="text-xs text-accent" data-testid="quick-background-note">{backgroundNote}</p>}
          </div>
        )}
        {step === 4 && (
          <input className="field mt-4" data-testid="quick-main-title" placeholder="메인 제목" value={mainTitle} onChange={(e) => setMainTitle(e.target.value)} />
        )}
        {step === 5 && (
          <div className="mt-4 space-y-2">
            <input className="field" placeholder="보조 제목" value={subTitle} onChange={(e) => setSubTitle(e.target.value)} />
            <input className="field" placeholder="회차" value={episode} onChange={(e) => setEpisode(e.target.value)} />
          </div>
        )}
        {step >= 6 && <p className="mt-4 text-sm text-muted">미리보기를 확인한 뒤 저장하거나 다운로드하세요.</p>}

        <div className="mt-6 flex gap-2">
          <button type="button" className="btn" disabled={step === 1} onClick={() => setStep((value) => value - 1)}>
            이전
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="quick-next"
            onClick={() => {
              void (async () => {
                if (step === 2) await ensurePreviewProject()
                if (step >= 4) await applyTexts()
                setStep((value) => Math.min(7, value + 1))
              })()
            }}
          >
            다음
          </button>
        </div>
        {step === 7 && projectId && (
          <div className="mt-4 space-y-2">
            <button
              type="button"
              className="btn w-full"
              data-testid="quick-save"
              onClick={() => void applyTexts()}
            >
              프로젝트 저장
            </button>
            <button
              type="button"
              className="btn btn-primary w-full"
              data-testid="quick-download"
              onClick={() => {
                void (async () => {
                  await applyTexts()
                  const engine = engineRef.current
                  if (!engine || !channel) return
                  const blob = await engine.exportBlob('png', 1)
                  const size = await blobDimensions(blob)
                  downloadBlob(
                    blob,
                    buildExportFilename({
                      channelName: channel.name,
                      episode,
                      projectName: mainTitle || '빠른제작',
                      variantName: 'A',
                      width: size.width,
                      height: size.height,
                      ext: 'png',
                    }),
                  )
                })()
              }}
            >
              PNG 다운로드
            </button>
            <button type="button" className="btn w-full" onClick={() => onOpenEditor(projectId)}>
              전체 편집기로 이동
            </button>
          </div>
        )}
      </aside>
      <div ref={stageRef} className="flex items-center justify-center bg-[#0c0e12]">
        {projectId ? <canvas ref={canvasRef} data-testid="quick-canvas" /> : <div className="text-sm text-muted">템플릿을 선택하면 미리보기가 나타납니다.</div>}
      </div>
      {videoFile && (
        <VideoFramePicker
          file={videoFile}
          canvasWidth={channel?.width}
          canvasHeight={channel?.height}
          onCancel={() => setVideoFile(undefined)}
          onApply={async (frame) => {
            await ensurePreviewProject()
            await waitForEngine()
            await engineRef.current?.replaceBackground(frame.file)
            setBackgroundNote(`${frame.file.name} 장면을 배경으로 적용했습니다.`)
          }}
        />
      )}
    </div>
  )
}
