import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Copy,
  Download,
  Eye,
  Film,
  ImagePlus,
  Layers,
  Redo2,
  Save,
  Shapes,
  Type,
  Undo2,
} from 'lucide-react'
import { isAcceptedImage } from '../db/assets'
import { VideoFramePicker } from '../features/video/VideoFramePicker'
import { isAcceptedVideo } from '../lib/video'
import {
  createProject,
  createTemplateFromCanvas,
  createVariantFromCanvas,
  duplicateVariant,
  getProjectWithVariants,
  listVariants,
  markFinalVariant,
  saveProjectCanvas,
  setActiveVariant,
} from '../db/repository'
import { CanvasEngine, fitScale } from '../features/canvas/CanvasEngine'
import { blobDimensions, downloadBlob } from '../lib/download'
import { buildExportFilename } from '../lib/filename'
import { formatBytes } from '../lib/format'
import { isTypingTarget, loadFontFamily } from '../lib/fonts'
import { renderSnapshotBlob } from '../lib/render'
import { isPortraitShorts, normalizeSafeArea, overlappingTextLayers } from '../lib/safeArea'
import { emptyCanvas } from '../db/repository'
import { useAppStore } from '../stores/appStore'
import type {
  CanvasLayer,
  ExportFormat,
  ImageLayer,
  SafeAreaSettings,
  TextLayer,
  Variant,
} from '../types/models'
import { DEFAULT_SAFE_AREA } from '../types/models'

type ToolTab = 'template' | 'image' | 'text' | 'logo' | 'shape' | 'layer' | 'safe'

export function EditorPage() {
  const { activeProjectId, channels, templates, fonts, settings, refresh, openProject } = useAppStore()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<CanvasEngine | null>(null)
  const skipReloadRef = useRef(false)
  const saveTimer = useRef<number>(0)
  const [tick, setTick] = useState(0)
  const [tool, setTool] = useState<ToolTab>('image')
  const [projectName, setProjectName] = useState('')
  const [episode, setEpisode] = useState('')
  const [channelId, setChannelId] = useState('')
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'autosaved'>('saved')
  const [previewUrl, setPreviewUrl] = useState<string>()
  const [exportOpen, setExportOpen] = useState(false)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png')
  const [jpgQuality, setJpgQuality] = useState(0.92)
  const [webpQuality, setWebpQuality] = useState(0.9)
  const [exportPreview, setExportPreview] = useState<string>()
  const [exportBytes, setExportBytes] = useState(0)
  const [exportError, setExportError] = useState('')
  const [partialStart, setPartialStart] = useState(0)
  const [partialEnd, setPartialEnd] = useState(0)
  const [partialColor, setPartialColor] = useState('#FFE14A')
  const [ready, setReady] = useState(false)
  const exportPrimed = useRef(false)
  const [variants, setVariants] = useState<Variant[]>([])
  const [activeVariantId, setActiveVariantId] = useState('')
  const [safeArea, setSafeArea] = useState<SafeAreaSettings>(DEFAULT_SAFE_AREA)
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareMobile, setCompareMobile] = useState(false)
  const [compareUrls, setCompareUrls] = useState<{ id: string; name: string; url: string; isFinal: boolean }[]>([])
  const [crop, setCrop] = useState({ left: 0, top: 0, right: 0, bottom: 0 })
  const [videoFile, setVideoFile] = useState<File>()

  const channel = channels.find((item) => item.id === channelId)
  const engine = engineRef.current
  const selection = engine?.getSelection()
  const layers = engine?.getLayers() ?? []
  const selected = selection?.layer ?? null
  const activeVariant = variants.find((item) => item.id === activeVariantId)
  const quality = exportFormat === 'webp' ? webpQuality : jpgQuality
  const shorts = engine ? isPortraitShorts(engine.exportSize.width, engine.exportSize.height) : false
  const warnings = engine ? overlappingTextLayers(engine.serialize(), safeArea) : []

  useEffect(() => {
    if (settings && !exportPrimed.current) {
      exportPrimed.current = true
      setExportFormat(settings.exportFormat)
      setJpgQuality(settings.jpgQuality)
      setWebpQuality(settings.webpQuality ?? 0.9)
    }
  }, [settings])

  useEffect(() => {
    let disposed = false
    async function boot() {
      if (!canvasRef.current) return
      if (skipReloadRef.current) {
        skipReloadRef.current = false
        return
      }
      let snapshot = emptyCanvas(1080, 1920)
      if (activeProjectId) {
        const bundle = await getProjectWithVariants(activeProjectId)
        if (bundle) {
          snapshot = bundle.active.canvas
          setProjectName(bundle.project.name)
          setEpisode(bundle.project.episode)
          setChannelId(bundle.project.channelId)
          setVariants(bundle.variants)
          setActiveVariantId(bundle.active.id)
          setSafeArea(normalizeSafeArea(bundle.active.canvas.safeArea))
        }
      } else if (channels[0]) {
        setChannelId(channels[0].id)
        snapshot = emptyCanvas(channels[0].width, channels[0].height)
        setProjectName('새 썸네일')
        setVariants([])
        setActiveVariantId('')
        setSafeArea(DEFAULT_SAFE_AREA)
      }
      if (disposed || !canvasRef.current) return
      engineRef.current?.dispose()
      const next = new CanvasEngine(canvasRef.current, { width: snapshot.width, height: snapshot.height })
      engineRef.current = next
      ;(window as unknown as { __HEUMS_ENGINE__?: CanvasEngine }).__HEUMS_ENGINE__ = next
      next.subscribe(() => {
        setTick((value) => value + 1)
        setSaveState('dirty')
      })
      await next.load(snapshot)
      next.setSafeArea(normalizeSafeArea(snapshot.safeArea))
      setReady(true)
      setSaveState('saved')
      fit()
    }
    void boot()
    return () => {
      disposed = true
      if (skipReloadRef.current) return
      engineRef.current?.dispose()
      engineRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId])

  function fit() {
    const stage = stageRef.current
    const current = engineRef.current
    if (!stage || !current) return
    const scale = fitScale(stage.clientWidth, stage.clientHeight, current.exportSize.width, current.exportSize.height)
    current.setDisplayScale(scale)
  }

  useEffect(() => {
    const onResize = () => fit()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const current = engineRef.current
      if (!current) return
      if (isTypingTarget(event.target)) return
      const meta = event.ctrlKey || event.metaKey
      if (meta && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) current.redo()
        else current.undo()
      } else if (meta && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      } else if (meta && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        void current.duplicateSelected()
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        current.deleteSelected()
      } else if (event.key.startsWith('Arrow')) {
        event.preventDefault()
        const step = event.shiftKey ? 10 : 1
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
        current.nudge(dx, dy)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (!settings?.autosaveEnabled || saveState !== 'dirty' || !ready) return
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      void save(true)
    }, 900)
    return () => window.clearTimeout(saveTimer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveState, settings?.autosaveEnabled, ready, projectName, episode, channelId, safeArea, tick])

  async function ensureProject(): Promise<string> {
    if (activeProjectId) return activeProjectId
    const current = engineRef.current
    if (!current || !channelId) throw new Error('채널을 선택하세요.')
    const project = await createProject({
      channelId,
      name: projectName || '새 썸네일',
      episode,
      canvas: { ...current.serialize(), safeArea },
    })
    skipReloadRef.current = true
    await refresh()
    await openProject(project.id)
    const created = await getProjectWithVariants(project.id)
    if (created) {
      setVariants(created.variants)
      setActiveVariantId(created.active.id)
    }
    return project.id
  }

  async function save(auto = false) {
    const current = engineRef.current
    if (!current) return
    setSaveState('saving')
    const projectId = await ensureProject()
    const previewDataUrl = await current.previewDataUrl()
    await saveProjectCanvas({
      projectId,
      canvas: { ...current.serialize(), safeArea },
      previewDataUrl,
      name: projectName,
      episode,
      channelId,
      variantId: activeVariantId || undefined,
    })
    const nextVariants = await listVariants(projectId)
    setVariants(nextVariants)
    await refresh()
    setSaveState(auto ? 'autosaved' : 'saved')
  }

  async function switchVariant(variantId: string) {
    const current = engineRef.current
    if (!current || !activeProjectId || variantId === activeVariantId) return
    await saveProjectCanvas({
      projectId: activeProjectId,
      canvas: { ...current.serialize(), safeArea },
      name: projectName,
      episode,
      channelId,
      variantId: activeVariantId,
    })
    await setActiveVariant(activeProjectId, variantId)
    const bundle = await getProjectWithVariants(activeProjectId)
    if (!bundle) return
    setVariants(bundle.variants)
    setActiveVariantId(bundle.active.id)
    setSafeArea(normalizeSafeArea(bundle.active.canvas.safeArea))
    await current.load(bundle.active.canvas)
    current.setSafeArea(normalizeSafeArea(bundle.active.canvas.safeArea))
    fit()
    setSaveState('saved')
  }

  async function addVariant() {
    if (!activeProjectId) await save()
    const projectId = activeProjectId ?? (await ensureProject())
    const current = engineRef.current
    if (!current) return
    await saveProjectCanvas({
      projectId,
      canvas: { ...current.serialize(), safeArea },
      variantId: activeVariantId || undefined,
    })
    const created = await createVariantFromCanvas({
      projectId,
      canvas: { ...current.serialize(), safeArea },
    })
    await refresh()
    await switchVariant(created.id)
  }

  async function copyVariant() {
    if (!activeVariantId) return
    const created = await duplicateVariant(activeVariantId)
    await refresh()
    await switchVariant(created.id)
  }

  async function openCompare() {
    if (activeProjectId) await save()
    const projectId = activeProjectId
    if (!projectId) return
    const items = await listVariants(projectId)
    const urls = []
    for (const variant of items) {
      const blob = await renderSnapshotBlob(variant.canvas, 'png', 1)
      urls.push({
        id: variant.id,
        name: variant.name,
        url: URL.createObjectURL(blob),
        isFinal: variant.isFinal,
      })
    }
    setCompareUrls(urls)
    setCompareOpen(true)
  }

  async function downloadVariant(variant: Variant) {
    if (!channel) return
    const blob = await renderSnapshotBlob(variant.canvas, exportFormat, quality)
    const size = await blobDimensions(blob)
    downloadBlob(
      blob,
      buildExportFilename({
        channelName: channel.name,
        episode,
        projectName,
        variantName: variant.name,
        width: size.width,
        height: size.height,
        ext: exportFormat,
      }),
    )
  }

  async function openExport() {
    const current = engineRef.current
    if (!current) return
    setExportError('')
    try {
      const blob = await current.exportBlob(exportFormat, quality)
      setExportBytes(blob.size)
      setExportPreview(URL.createObjectURL(blob))
      setExportOpen(true)
    } catch (error) {
      setExportError(error instanceof Error ? error.message : '내보내기 준비에 실패했습니다.')
      setExportOpen(true)
    }
  }

  async function downloadExport() {
    const current = engineRef.current
    if (!current || !channel) return
    try {
      const blob = await current.exportBlob(exportFormat, quality)
      const size = await blobDimensions(blob)
      const filename = buildExportFilename({
        channelName: channel.name,
        episode,
        projectName,
        variantName: activeVariant?.name ?? 'A',
        width: size.width,
        height: size.height,
        ext: exportFormat,
      })
      downloadBlob(blob, filename)
      ;(window as unknown as { __HEUMS_LAST_EXPORT__?: unknown }).__HEUMS_LAST_EXPORT__ = {
        filename,
        width: size.width,
        height: size.height,
        bytes: blob.size,
        format: exportFormat,
      }
    } catch (error) {
      setExportError(error instanceof Error ? error.message : '내보내기에 실패했습니다.')
    }
  }

  async function onFiles(files: FileList | File[], role: CanvasLayer['role'] = 'image') {
    const current = engineRef.current
    if (!current) return
    const list = [...files]
    if (role === 'background') {
      const video = list.find(isAcceptedVideo)
      if (video) {
        setVideoFile(video)
        return
      }
    }
    const file = list.find(isAcceptedImage)
    if (!file) return
    if (role === 'background') await current.replaceBackground(file)
    else await current.addImageFile(file, role)
  }

  async function applyVideoFrame(frame: File) {
    const current = engineRef.current
    if (!current) return
    await current.replaceBackground(frame)
  }

  function updateSafeArea(patch: Partial<SafeAreaSettings>) {
    const next = normalizeSafeArea({ ...safeArea, ...patch })
    setSafeArea(next)
    engineRef.current?.setSafeArea(next)
    setSaveState('dirty')
  }

  const channelTemplates = useMemo(
    () => templates.filter((item) => item.channelId === channelId),
    [templates, channelId],
  )

  void tick

  const displayScale = engine?.getDisplayScale() ?? 1
  const canvasWidth = (engine?.exportSize.width ?? 0) * displayScale
  const canvasHeight = (engine?.exportSize.height ?? 0) * displayScale

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-col gap-2 border-b border-line bg-panel px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
        <input className="field max-w-52" data-testid="project-name" value={projectName} onChange={(e) => { setProjectName(e.target.value); setSaveState('dirty') }} />
        <input className="field max-w-24" data-testid="project-episode" placeholder="회차" value={episode} onChange={(e) => { setEpisode(e.target.value); setSaveState('dirty') }} />
        <select
          className="field max-w-44"
          data-testid="project-channel"
          value={channelId}
          onChange={(e) => {
            const next = channels.find((item) => item.id === e.target.value)
            setChannelId(e.target.value)
            if (next && engineRef.current) {
              engineRef.current.setExportSize(next.width, next.height)
              fit()
            }
            setSaveState('dirty')
          }}
        >
          {channels.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          className="field max-w-40"
          value={`${engine?.exportSize.width ?? 1080}x${engine?.exportSize.height ?? 1920}`}
          onChange={(e) => {
            const [width, height] = e.target.value.split('x').map(Number)
            engineRef.current?.setExportSize(width, height)
            fit()
          }}
        >
          <option value="1280x720">16:9 1280×720</option>
          <option value="1920x1080">16:9 1920×1080</option>
          <option value="1080x1920">9:16 1080×1920</option>
          <option value="1080x1080">1:1 1080×1080</option>
        </select>
        <span className="ml-auto text-xs text-muted" data-testid="save-state">
          {saveState === 'saving' ? '저장 중' : saveState === 'dirty' ? '저장되지 않음' : saveState === 'autosaved' ? '자동 저장됨' : '저장됨'}
        </span>
        <button
          type="button"
          className="btn"
          onClick={() => {
            void engineRef.current?.previewDataUrl().then(setPreviewUrl)
          }}
        >
          <Eye size={16} />
          미리보기
        </button>
        <button type="button" className="btn" data-testid="save-project" onClick={() => void save()}>
          <Save size={16} />
          저장
        </button>
        <button type="button" className="btn btn-primary" data-testid="open-export" onClick={() => void openExport()}>
          <Download size={16} />
          내보내기
        </button>
        </div>
        <div className="flex flex-wrap items-center gap-1" data-testid="variant-bar">
          {variants.map((variant) => (
            <button
              key={variant.id}
              type="button"
              data-testid={`variant-${variant.name}`}
              className={`btn px-2 py-1 text-xs ${variant.id === activeVariantId ? 'border-accent' : ''}`}
              onClick={() => void switchVariant(variant.id)}
            >
              {variant.name}안{variant.isFinal ? ' · 최종' : ''}
            </button>
          ))}
          <button type="button" className="btn px-2 py-1 text-xs" data-testid="add-variant" onClick={() => void addVariant()} disabled={variants.length >= 3}>
            시안 추가
          </button>
          <button type="button" className="btn px-2 py-1 text-xs" data-testid="dup-variant" onClick={() => void copyVariant()} disabled={!activeVariantId || variants.length >= 3}>
            시안 복제
          </button>
          <button
            type="button"
            className="btn px-2 py-1 text-xs"
            data-testid="mark-final"
            onClick={() => {
              if (!activeProjectId || !activeVariantId) return
              void markFinalVariant(activeProjectId, activeVariantId).then(async () => {
                setVariants(await listVariants(activeProjectId))
                await refresh()
              })
            }}
          >
            최종 지정
          </button>
          <button type="button" className="btn px-2 py-1 text-xs" data-testid="compare-variants" onClick={() => void openCompare()}>
            비교
          </button>
          <button type="button" className="btn" data-testid="undo" onClick={() => engineRef.current?.undo()} disabled={!engine?.canUndo()}>
            <Undo2 size={16} />
          </button>
          <button type="button" className="btn" data-testid="redo" onClick={() => engineRef.current?.redo()} disabled={!engine?.canRedo()}>
            <Redo2 size={16} />
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[240px_1fr_280px]">
        <aside className="flex min-h-0 flex-col border-r border-line bg-panel">
          <div className="grid grid-cols-3 gap-1 border-b border-line p-2">
            {(
              [
                ['template', '템플릿'],
                ['image', '이미지'],
                ['text', '텍스트'],
                ['logo', '로고'],
                ['shape', '도형'],
                ['layer', '레이어'],
                ['safe', '안전'],
              ] as [ToolTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-testid={`tool-${id}`}
                className={`rounded-md px-2 py-1.5 text-xs ${tool === id ? 'bg-accent text-white' : 'text-muted hover:bg-[#232833]'}`}
                onClick={() => setTool(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-3 text-sm">
            {tool === 'template' && (
              <div className="space-y-2">
                <button
                  type="button"
                  className="btn w-full"
                  data-testid="save-template"
                  onClick={() => {
                    const current = engineRef.current
                    if (!current || !channelId) return
                    const name = prompt('템플릿 이름', `${channel?.name ?? ''} 템플릿`)
                    if (!name) return
                    void createTemplateFromCanvas({
                      channelId,
                      name,
                      canvas: { ...current.serialize(), safeArea },
                    }).then(() => refresh())
                  }}
                >
                  현재 작업을 템플릿으로 저장
                </button>
                {channelTemplates.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    className="btn w-full justify-start"
                    onClick={() => {
                      void import('../db/repository').then(({ createProjectFromTemplate }) =>
                        createProjectFromTemplate({ templateId: template.id, name: `${template.name} 프로젝트` }).then((project) => {
                          void refresh()
                          void openProject(project.id)
                        }),
                      )
                    }}
                  >
                    {template.name}
                  </button>
                ))}
              </div>
            )}
            {tool === 'image' && (
              <div className="space-y-2">
                <label className="btn w-full" data-testid="upload-background">
                  <ImagePlus size={16} />
                  배경 이미지
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    data-testid="background-input"
                    onChange={(e) => e.target.files && void onFiles(e.target.files, 'background')}
                  />
                </label>
                <label className="btn w-full" data-testid="upload-video">
                  <Film size={16} />
                  배경 영상
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/ogg,video/quicktime,video/*"
                    hidden
                    data-testid="video-input"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file && isAcceptedVideo(file)) setVideoFile(file)
                      e.target.value = ''
                    }}
                  />
                </label>
                <label className="btn w-full">
                  이미지 추가
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={(e) => e.target.files && void onFiles(e.target.files, 'image')}
                  />
                </label>
                <label className="btn w-full">
                  선택 이미지 교체
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    data-testid="replace-image-input"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) void engineRef.current?.replaceSelectedImage(file)
                    }}
                  />
                </label>
                <p className="text-xs text-muted">배경을 바꿔도 텍스트와 로고 위치는 유지됩니다. 교체한 이미지는 원본을 남겨 둡니다. 영상은 브라우저에서 장면을 골라 정지 이미지로 적용합니다.</p>
              </div>
            )}
            {tool === 'text' && (
              <div className="space-y-2">
                <button type="button" className="btn w-full" data-testid="add-text" onClick={() => engineRef.current?.addText(channel, 'text')}>
                  <Type size={16} />
                  텍스트 추가
                </button>
                <button type="button" className="btn w-full" onClick={() => engineRef.current?.addText(channel, 'mainTitle')}>
                  메인 제목
                </button>
                <button type="button" className="btn w-full" onClick={() => engineRef.current?.addText(channel, 'subTitle')}>
                  보조 제목
                </button>
                <button type="button" className="btn w-full" onClick={() => engineRef.current?.addText(channel, 'episode')}>
                  회차
                </button>
              </div>
            )}
            {tool === 'logo' && (
              <div className="space-y-2">
                <label className="btn w-full">
                  로고 업로드
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={(e) => e.target.files && void onFiles(e.target.files, 'logo')}
                  />
                </label>
                <p className="text-xs text-muted">로고와 캐릭터는 업로드한 이미지만 사용합니다. 기본 이미지는 만들지 않습니다.</p>
              </div>
            )}
            {tool === 'shape' && (
              <div className="space-y-2">
                <button type="button" className="btn w-full" onClick={() => engineRef.current?.addShape('rect')}>
                  <Shapes size={16} />
                  사각형
                </button>
                <button type="button" className="btn w-full" onClick={() => engineRef.current?.addShape('circle')}>
                  원
                </button>
                <button type="button" className="btn w-full" onClick={() => engineRef.current?.addShape('triangle')}>
                  삼각형
                </button>
              </div>
            )}
            {tool === 'layer' && (
              <div className="space-y-1">
                {[...layers].reverse().map((layer) => (
                  <div key={layer.id} className={`rounded-md border px-2 py-2 ${selection?.ids.includes(layer.id) ? 'border-accent' : 'border-line'}`}>
                    <button type="button" className="w-full text-left" data-testid={`layer-${layer.role}`} onClick={() => engineRef.current?.selectById(layer.id)}>
                      <div className="flex items-center gap-2">
                        <Layers size={14} />
                        <span>{layer.name}</span>
                      </div>
                    </button>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <button type="button" className="btn px-2 py-1 text-[11px]" onClick={() => engineRef.current?.setLayerFlag(layer.id, { visible: !layer.visible })}>
                        {layer.visible ? '숨기기' : '보이기'}
                      </button>
                      <button type="button" className="btn px-2 py-1 text-[11px]" data-testid={`lock-${layer.role}`} onClick={() => engineRef.current?.setLayerFlag(layer.id, { locked: !layer.locked })}>
                        {layer.locked ? '잠금 해제' : '잠금'}
                      </button>
                      <button type="button" className="btn px-2 py-1 text-[11px]" onClick={() => engineRef.current?.moveLayer(layer.id, 'up')}>
                        위
                      </button>
                      <button type="button" className="btn px-2 py-1 text-[11px]" onClick={() => engineRef.current?.moveLayer(layer.id, 'down')}>
                        아래
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {tool === 'safe' && (
              <div className="space-y-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    data-testid="safe-area-toggle"
                    checked={safeArea.enabled}
                    onChange={(e) => updateSafeArea({ enabled: e.target.checked })}
                  />
                  안전 영역 표시
                </label>
                <p className="text-xs text-muted">9:16 쇼츠에서 우측 인터페이스와 하단 정보 영역을 표시합니다. 가이드는 내보내기에 포함되지 않습니다.</p>
                {!shorts && <p className="text-xs text-muted">현재 해상도는 9:16이 아닙니다. 가이드는 9:16에서만 표시됩니다.</p>}
                {(
                  [
                    ['top', '상단 여백'],
                    ['bottom', '하단 정보'],
                    ['right', '우측 인터페이스'],
                    ['left', '좌측 여백'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block text-xs">
                    {label} ({Math.round(safeArea[key] * 100)}%)
                    <input
                      className="mt-1 w-full"
                      type="range"
                      min={0}
                      max={0.4}
                      step={0.01}
                      data-testid={`safe-${key}`}
                      value={safeArea[key]}
                      onChange={(e) => updateSafeArea({ [key]: Number(e.target.value) })}
                    />
                  </label>
                ))}
                {warnings.length > 0 && (
                  <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs text-amber-200" data-testid="safe-warning">
                    위험 영역과 겹친 텍스트: {warnings.map((item) => item.name).join(', ')}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        <div
          ref={stageRef}
          className="relative flex min-h-0 items-center justify-center overflow-hidden bg-[#0c0e12]"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void onFiles(e.dataTransfer.files, 'background')
          }}
        >
          <div className="relative">
            <canvas ref={canvasRef} data-testid="editor-canvas" />
            {safeArea.enabled && shorts && canvasWidth > 0 && (
              <div className="pointer-events-none absolute inset-0" data-testid="safe-overlay">
                <div className="absolute inset-x-0 top-0 bg-red-500/20" style={{ height: canvasHeight * safeArea.top }} />
                <div className="absolute inset-x-0 bottom-0 bg-red-500/20" style={{ height: canvasHeight * safeArea.bottom }} />
                <div className="absolute bottom-0 right-0 top-0 bg-red-500/25" style={{ width: canvasWidth * safeArea.right }} />
                <div className="absolute bottom-0 left-0 top-0 bg-red-500/15" style={{ width: canvasWidth * safeArea.left }} />
              </div>
            )}
          </div>
          {!ready && <div className="absolute text-sm text-muted">캔버스를 준비하는 중</div>}
          <div className="absolute bottom-3 left-3 rounded bg-panel/90 px-2 py-1 text-[11px] text-muted">
            표시 {Math.round((engine?.getDisplayScale() ?? 1) * 100)}% · 출력 {engine?.exportSize.width}×{engine?.exportSize.height}
          </div>
          {warnings.length > 0 && safeArea.enabled && (
            <div className="absolute left-3 top-3 rounded bg-amber-500/90 px-2 py-1 text-[11px] text-black" data-testid="safe-warning-banner">
              안전 영역 겹침 {warnings.length}개
            </div>
          )}
          <button type="button" className="btn absolute bottom-3 right-3 text-xs" onClick={fit}>
            화면 맞춤
          </button>
        </div>

        <aside className="overflow-auto border-l border-line bg-panel p-4 text-sm">
          <h2 className="mb-3 font-medium">속성</h2>
          {exportError && !exportOpen && <p className="mb-3 text-sm text-amber-300">{exportError}</p>}
          {!selected && <p className="text-muted">객체를 선택하면 속성을 편집할 수 있습니다.</p>}
          {selected?.type === 'text' && (
            <TextProperties
              layer={selected}
              fonts={fonts.map((item) => item.family)}
              partialStart={partialStart}
              partialEnd={partialEnd}
              partialColor={partialColor}
              onPartialStart={setPartialStart}
              onPartialEnd={setPartialEnd}
              onPartialColor={setPartialColor}
              onChange={(patch) => {
                if (typeof patch.fontFamily === 'string') {
                  void loadFontFamily(patch.fontFamily)
                    .then(() => engineRef.current?.updateActive(patch))
                    .catch((error: unknown) => setExportError(error instanceof Error ? error.message : '폰트를 불러오지 못했습니다.'))
                  return
                }
                engineRef.current?.updateActive(patch)
              }}
              onPartial={() => engineRef.current?.applyPartialFill(partialStart, partialEnd, partialColor)}
            />
          )}
          {selected?.type === 'image' && (
            <ImageProperties
              layer={selected}
              crop={crop}
              onCrop={setCrop}
              onApplyCrop={() => engineRef.current?.applyCropInsets(crop)}
              onFit={(mode) => engineRef.current?.applyFit(mode)}
              onFilter={(patch) => engineRef.current?.applySelectedFilters(patch)}
              onOpacity={(opacity) => engineRef.current?.updateActive({ opacity })}
              onAngle={(angle) => engineRef.current?.updateActive({ angle })}
              onRestore={() => void engineRef.current?.restoreOriginalImage()}
            />
          )}
          {selected && selected.type !== 'text' && selected.type !== 'image' && (
            <label className="block">
              채우기
              <input className="field mt-1" type="color" value={selected.fill} onChange={(e) => engineRef.current?.updateActive({ fill: e.target.value })} />
            </label>
          )}
          {selected && (
            <button type="button" className="btn mt-4 w-full" onClick={() => void engineRef.current?.duplicateSelected()}>
              <Copy size={16} />
              복제
            </button>
          )}
        </aside>
      </div>

      {videoFile && (
        <VideoFramePicker
          file={videoFile}
          canvasWidth={engine?.exportSize.width}
          canvasHeight={engine?.exportSize.height}
          onCancel={() => setVideoFile(undefined)}
          onApply={async (frame) => {
            await applyVideoFrame(frame.file)
          }}
        />
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/70" onClick={() => setPreviewUrl(undefined)}>
          <img src={previewUrl} alt="미리보기" className="max-h-[90vh] max-w-[90vw] object-contain" />
        </div>
      )}

      {exportOpen && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/70">
          <div className="w-[520px] rounded-xl border border-line bg-panel p-5">
            <h3 className="text-lg font-medium">내보내기</h3>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <label>
                형식
                <select
                  className="field mt-1"
                  data-testid="export-format"
                  value={exportFormat}
                  onChange={(e) => {
                    const next = e.target.value as ExportFormat
                    setExportFormat(next)
                    void engineRef.current?.exportBlob(next, next === 'webp' ? webpQuality : jpgQuality).then((blob) => {
                      setExportBytes(blob.size)
                      setExportPreview(URL.createObjectURL(blob))
                    }).catch((error: unknown) => setExportError(error instanceof Error ? error.message : '미리보기에 실패했습니다.'))
                  }}
                >
                  <option value="png">PNG</option>
                  <option value="jpg">JPG</option>
                  <option value="webp">WEBP</option>
                </select>
              </label>
              <label>
                {exportFormat === 'png' ? 'PNG는 무손실입니다' : `${exportFormat.toUpperCase()} 품질`}
                <input
                  className="mt-3 w-full"
                  type="range"
                  min={0.5}
                  max={1}
                  step={0.01}
                  data-testid="export-quality"
                  disabled={exportFormat === 'png'}
                  value={quality}
                  onChange={(e) => {
                    const value = Number(e.target.value)
                    if (exportFormat === 'webp') setWebpQuality(value)
                    else setJpgQuality(value)
                  }}
                />
              </label>
            </div>
            <p className="mt-3 text-sm text-muted">
              해상도 {engine?.exportSize.width}×{engine?.exportSize.height} · 예상 용량 {formatBytes(exportBytes)}
            </p>
            {exportError && <p className="mt-2 text-sm text-amber-300" data-testid="export-error">{exportError}</p>}
            {exportPreview && <img src={exportPreview} alt="내보내기 미리보기" className="mt-3 max-h-64 w-full object-contain" />}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn" data-testid="close-export" onClick={() => setExportOpen(false)}>
                닫기
              </button>
              <button type="button" className="btn btn-primary" data-testid="download-export" onClick={() => void downloadExport()}>
                다운로드
              </button>
            </div>
          </div>
        </div>
      )}

      {compareOpen && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/70 p-6">
          <div className="max-h-[90vh] w-full max-w-6xl overflow-auto rounded-xl border border-line bg-panel p-5" data-testid="compare-modal">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-medium">시안 비교</h3>
              <div className="flex gap-2">
                <button type="button" className={`btn text-xs ${compareMobile ? 'border-accent' : ''}`} data-testid="compare-mobile" onClick={() => setCompareMobile((value) => !value)}>
                  모바일 크기
                </button>
                <button type="button" className="btn text-xs" onClick={() => setCompareOpen(false)}>
                  닫기
                </button>
              </div>
            </div>
            <div className={`grid gap-4 ${compareMobile ? 'grid-cols-3' : 'grid-cols-3'}`}>
              {compareUrls.map((item) => (
                <div key={item.id} className="rounded-lg border border-line p-3">
                  <div className="mb-2 text-sm">
                    {item.name}안{item.isFinal ? ' · 최종' : ''}
                  </div>
                  <img
                    src={item.url}
                    alt={`${item.name}안`}
                    className="mx-auto object-contain"
                    style={{ width: compareMobile ? 180 : '100%', maxHeight: compareMobile ? 320 : 420 }}
                  />
                  <button
                    type="button"
                    className="btn mt-3 w-full text-xs"
                    data-testid={`download-variant-${item.name}`}
                    onClick={() => {
                      const variant = variants.find((entry) => entry.id === item.id)
                      if (variant) void downloadVariant(variant)
                    }}
                  >
                    이 시안 다운로드
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function ImageProperties({
  layer,
  crop,
  onCrop,
  onApplyCrop,
  onFit,
  onFilter,
  onOpacity,
  onAngle,
  onRestore,
}: {
  layer: ImageLayer
  crop: { left: number; top: number; right: number; bottom: number }
  onCrop: (value: { left: number; top: number; right: number; bottom: number }) => void
  onApplyCrop: () => void
  onFit: (mode: 'cover' | 'contain') => void
  onFilter: (patch: { brightness?: number; contrast?: number; saturation?: number; blur?: number }) => void
  onOpacity: (value: number) => void
  onAngle: (value: number) => void
  onRestore: () => void
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn" data-testid="fit-cover" onClick={() => onFit('cover')}>
          Cover
        </button>
        <button type="button" className="btn" data-testid="fit-contain" onClick={() => onFit('contain')}>
          Contain
        </button>
      </div>
      <div className="rounded-lg border border-line p-3">
        <div className="mb-2 font-medium">자르기</div>
        {(
          [
            ['left', '왼쪽'],
            ['top', '위'],
            ['right', '오른쪽'],
            ['bottom', '아래'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="mb-2 block text-xs">
            {label} {Math.round(crop[key] * 100)}%
            <input
              className="mt-1 w-full"
              type="range"
              min={0}
              max={0.4}
              step={0.01}
              data-testid={`crop-${key}`}
              value={crop[key]}
              onChange={(e) => onCrop({ ...crop, [key]: Number(e.target.value) })}
            />
          </label>
        ))}
        <button type="button" className="btn w-full" data-testid="apply-crop" onClick={onApplyCrop}>
          자르기 적용
        </button>
      </div>
      {(
        [
          ['brightness', '밝기', layer.brightness ?? 0, -0.6, 0.6],
          ['contrast', '대비', layer.contrast ?? 0, -0.6, 0.6],
          ['saturation', '채도', layer.saturation ?? 0, -1, 1],
          ['blur', '흐림', layer.blur ?? 0, 0, 0.6],
        ] as const
      ).map(([key, label, value, min, max]) => (
        <label key={key} className="block text-xs">
          {label}
          <input
            className="mt-1 w-full"
            type="range"
            min={min}
            max={max}
            step={0.02}
            data-testid={`filter-${key}`}
            value={value}
            onChange={(e) => onFilter({ [key]: Number(e.target.value) })}
          />
        </label>
      ))}
      <label className="block">
        투명도
        <input className="mt-1 w-full" type="range" min={0} max={1} step={0.01} value={layer.opacity} onChange={(e) => onOpacity(Number(e.target.value))} />
      </label>
      <label className="block">
        회전
        <input className="field mt-1" type="number" value={Math.round(layer.angle)} onChange={(e) => onAngle(Number(e.target.value))} />
      </label>
      <button type="button" className="btn w-full" data-testid="restore-original" onClick={onRestore}>
        원본 이미지로 되돌리기
      </button>
    </div>
  )
}

function TextProperties({
  layer,
  fonts,
  partialStart,
  partialEnd,
  partialColor,
  onPartialStart,
  onPartialEnd,
  onPartialColor,
  onChange,
  onPartial,
}: {
  layer: TextLayer
  fonts: string[]
  partialStart: number
  partialEnd: number
  partialColor: string
  onPartialStart: (value: number) => void
  onPartialEnd: (value: number) => void
  onPartialColor: (value: string) => void
  onChange: (patch: Record<string, unknown>) => void
  onPartial: () => void
}) {
  const families = fonts.includes(layer.fontFamily) ? fonts : [layer.fontFamily, ...fonts]
  return (
    <div className="space-y-3">
      <label className="block">
        내용
        <textarea
          className="field mt-1 min-h-24"
          data-testid="text-content"
          value={layer.text}
          onChange={(e) => onChange({ text: e.target.value })}
          onSelect={(e) => {
            const target = e.currentTarget
            onPartialStart(target.selectionStart)
            onPartialEnd(target.selectionEnd)
          }}
        />
      </label>
      <label className="block">
        폰트
        <select className="field mt-1" data-testid="font-family" value={layer.fontFamily} onChange={(e) => onChange({ fontFamily: e.target.value })}>
          {families.map((family) => (
            <option key={family} value={family}>
              {family}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label>
          크기
          <input className="field mt-1" type="number" value={layer.fontSize} onChange={(e) => onChange({ fontSize: Number(e.target.value) })} />
        </label>
        <label>
          굵기
          <input className="field mt-1" type="number" value={layer.fontWeight} onChange={(e) => onChange({ fontWeight: Number(e.target.value) })} />
        </label>
      </div>
      <label className="block">
        색상
        <input className="field mt-1" type="color" value={layer.fill} onChange={(e) => onChange({ fill: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label>
          자간
          <input className="field mt-1" type="number" value={layer.charSpacing} onChange={(e) => onChange({ charSpacing: Number(e.target.value) })} />
        </label>
        <label>
          행간
          <input className="field mt-1" type="number" step={0.05} value={layer.lineHeight} onChange={(e) => onChange({ lineHeight: Number(e.target.value) })} />
        </label>
      </div>
      <label className="block">
        정렬
        <select className="field mt-1" value={layer.textAlign} onChange={(e) => onChange({ textAlign: e.target.value })}>
          <option value="left">왼쪽</option>
          <option value="center">가운데</option>
          <option value="right">오른쪽</option>
        </select>
      </label>
      <label className="block">
        외곽선 두께
        <input className="field mt-1" type="number" value={layer.strokeWidth} onChange={(e) => onChange({ strokeWidth: Number(e.target.value), stroke: layer.stroke || '#000000', paintFirst: 'stroke' })} />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={layer.shadowEnabled} onChange={(e) => onChange({ shadowEnabled: e.target.checked, shadowColor: layer.shadowColor, shadowBlur: layer.shadowBlur, shadowOffsetX: layer.shadowOffsetX, shadowOffsetY: layer.shadowOffsetY })} />
        그림자
      </label>
      <label className="block">
        투명도
        <input className="mt-1 w-full" type="range" min={0} max={1} step={0.01} value={layer.opacity} onChange={(e) => onChange({ opacity: Number(e.target.value) })} />
      </label>
      <div className="rounded-lg border border-line p-3">
        <div className="mb-2 font-medium">부분 색상</div>
        <p className="mb-2 text-xs text-muted">텍스트에서 구간을 선택한 뒤 색을 적용합니다. 예: 주말에 출근</p>
        <div className="grid grid-cols-2 gap-2">
          <input className="field" type="number" data-testid="partial-start" value={partialStart} onChange={(e) => onPartialStart(Number(e.target.value))} />
          <input className="field" type="number" data-testid="partial-end" value={partialEnd} onChange={(e) => onPartialEnd(Number(e.target.value))} />
        </div>
        <input className="field mt-2" type="color" data-testid="partial-color" value={partialColor} onChange={(e) => onPartialColor(e.target.value)} />
        <button type="button" className="btn mt-2 w-full" data-testid="apply-partial-color" onClick={onPartial}>
          선택 구간 색상 적용
        </button>
      </div>
    </div>
  )
}
