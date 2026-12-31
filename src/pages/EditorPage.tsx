import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Copy,
  Download,
  Eye,
  ImagePlus,
  Layers,
  Redo2,
  Save,
  Shapes,
  Type,
  Undo2,
} from 'lucide-react'
import { isAcceptedImage } from '../db/assets'
import {
  createProject,
  createTemplateFromCanvas,
  getProjectBundle,
  saveProjectCanvas,
} from '../db/repository'
import { CanvasEngine, fitScale } from '../features/canvas/CanvasEngine'
import { blobDimensions, downloadBlob } from '../lib/download'
import { buildExportFilename } from '../lib/filename'
import { formatBytes } from '../lib/format'
import { isTypingTarget } from '../lib/fonts'
import { emptyCanvas } from '../db/repository'
import { useAppStore } from '../stores/appStore'
import type { CanvasLayer, TextLayer } from '../types/models'

type ToolTab = 'template' | 'image' | 'text' | 'logo' | 'shape' | 'layer'

export function EditorPage() {
  const { activeProjectId, channels, templates, settings, refresh, openProject } = useAppStore()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<CanvasEngine | null>(null)
  const [tick, setTick] = useState(0)
  const [tool, setTool] = useState<ToolTab>('image')
  const [projectName, setProjectName] = useState('')
  const [episode, setEpisode] = useState('')
  const [channelId, setChannelId] = useState('')
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving'>('saved')
  const [previewUrl, setPreviewUrl] = useState<string>()
  const [exportOpen, setExportOpen] = useState(false)
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg'>('png')
  const [jpgQuality, setJpgQuality] = useState(0.92)
  const [exportPreview, setExportPreview] = useState<string>()
  const [exportBytes, setExportBytes] = useState(0)
  const [partialStart, setPartialStart] = useState(0)
  const [partialEnd, setPartialEnd] = useState(0)
  const [partialColor, setPartialColor] = useState('#FFE14A')
  const [ready, setReady] = useState(false)

  const channel = channels.find((item) => item.id === channelId)
  const engine = engineRef.current
  const selection = engine?.getSelection()
  const layers = engine?.getLayers() ?? []
  const selected = selection?.layer ?? null

  useEffect(() => {
    if (settings) {
      setExportFormat(settings.exportFormat)
      setJpgQuality(settings.jpgQuality)
    }
  }, [settings])

  useEffect(() => {
    let disposed = false
    async function boot() {
      if (!canvasRef.current) return
      let snapshot = emptyCanvas(1080, 1920)
      if (activeProjectId) {
        const bundle = await getProjectBundle(activeProjectId)
        if (bundle) {
          snapshot = bundle.variant.canvas
          setProjectName(bundle.project.name)
          setEpisode(bundle.project.episode)
          setChannelId(bundle.project.channelId)
        }
      } else if (channels[0]) {
        setChannelId(channels[0].id)
        snapshot = emptyCanvas(channels[0].width, channels[0].height)
        setProjectName('새 썸네일')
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
      setReady(true)
      setSaveState('saved')
      fit()
    }
    void boot()
    return () => {
      disposed = true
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

  async function ensureProject(): Promise<string> {
    if (activeProjectId) return activeProjectId
    const current = engineRef.current
    if (!current || !channelId) throw new Error('채널을 선택하세요.')
    const project = await createProject({
      channelId,
      name: projectName || '새 썸네일',
      episode,
      canvas: current.serialize(),
    })
    await refresh()
    await openProject(project.id)
    return project.id
  }

  async function save() {
    const current = engineRef.current
    if (!current) return
    setSaveState('saving')
    const projectId = await ensureProject()
    const previewDataUrl = await current.previewDataUrl()
    await saveProjectCanvas({
      projectId,
      canvas: current.serialize(),
      previewDataUrl,
      name: projectName,
      episode,
      channelId,
    })
    await refresh()
    setSaveState('saved')
  }

  async function openExport() {
    const current = engineRef.current
    if (!current) return
    const blob = await current.exportBlob(exportFormat, jpgQuality)
    setExportBytes(blob.size)
    setExportPreview(URL.createObjectURL(blob))
    setExportOpen(true)
  }

  async function downloadExport() {
    const current = engineRef.current
    if (!current || !channel) return
    const blob = await current.exportBlob(exportFormat, jpgQuality)
    const size = await blobDimensions(blob)
    const filename = buildExportFilename({
      channelName: channel.name,
      episode,
      projectName,
      variantName: 'A',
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
  }

  async function onFiles(files: FileList | File[], role: CanvasLayer['role'] = 'image') {
    const current = engineRef.current
    if (!current) return
    const file = [...files].find(isAcceptedImage)
    if (!file) return
    if (role === 'background') await current.replaceBackground(file)
    else await current.addImageFile(file, role)
  }

  const channelTemplates = useMemo(
    () => templates.filter((item) => item.channelId === channelId),
    [templates, channelId],
  )

  void tick

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 border-b border-line bg-panel px-4 py-2">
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
        <button type="button" className="btn" data-testid="undo" onClick={() => engineRef.current?.undo()} disabled={!engine?.canUndo()}>
          <Undo2 size={16} />
        </button>
        <button type="button" className="btn" data-testid="redo" onClick={() => engineRef.current?.redo()} disabled={!engine?.canRedo()}>
          <Redo2 size={16} />
        </button>
        <span className="ml-auto text-xs text-muted" data-testid="save-state">
          {saveState === 'saving' ? '저장 중' : saveState === 'dirty' ? '저장되지 않음' : '저장됨'}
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
                    void createTemplateFromCanvas({ channelId, name, canvas: current.serialize() }).then(() => refresh())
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
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) void engineRef.current?.replaceSelectedImage(file)
                    }}
                  />
                </label>
                <p className="text-xs text-muted">배경을 바꿔도 텍스트와 로고 위치는 유지됩니다.</p>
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
          <canvas ref={canvasRef} data-testid="editor-canvas" />
          {!ready && <div className="absolute text-sm text-muted">캔버스를 준비하는 중</div>}
          <div className="absolute bottom-3 left-3 rounded bg-panel/90 px-2 py-1 text-[11px] text-muted">
            표시 {Math.round((engine?.getDisplayScale() ?? 1) * 100)}% · 출력 {engine?.exportSize.width}×{engine?.exportSize.height}
          </div>
          <button type="button" className="btn absolute bottom-3 right-3 text-xs" onClick={fit}>
            화면 맞춤
          </button>
        </div>

        <aside className="overflow-auto border-l border-line bg-panel p-4 text-sm">
          <h2 className="mb-3 font-medium">속성</h2>
          {!selected && <p className="text-muted">객체를 선택하면 속성을 편집할 수 있습니다.</p>}
          {selected?.type === 'text' && (
            <TextProperties
              layer={selected}
              partialStart={partialStart}
              partialEnd={partialEnd}
              partialColor={partialColor}
              onPartialStart={setPartialStart}
              onPartialEnd={setPartialEnd}
              onPartialColor={setPartialColor}
              onChange={(patch) => engineRef.current?.updateActive(patch)}
              onPartial={() => engineRef.current?.applyPartialFill(partialStart, partialEnd, partialColor)}
            />
          )}
          {selected?.type === 'image' && (
            <div className="space-y-3">
              <label className="block">
                투명도
                <input className="mt-1 w-full" type="range" min={0} max={1} step={0.01} value={selected.opacity} onChange={(e) => engineRef.current?.updateActive({ opacity: Number(e.target.value) })} />
              </label>
              <label className="block">
                회전
                <input className="field mt-1" type="number" value={Math.round(selected.angle)} onChange={(e) => engineRef.current?.updateActive({ angle: Number(e.target.value) })} />
              </label>
            </div>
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
                <select className="field mt-1" data-testid="export-format" value={exportFormat} onChange={(e) => setExportFormat(e.target.value as 'png' | 'jpg')}>
                  <option value="png">PNG</option>
                  <option value="jpg">JPG</option>
                </select>
              </label>
              <label>
                JPG 품질
                <input className="mt-3 w-full" type="range" min={0.5} max={1} step={0.01} value={jpgQuality} onChange={(e) => setJpgQuality(Number(e.target.value))} />
              </label>
            </div>
            <p className="mt-3 text-sm text-muted">
              해상도 {engine?.exportSize.width}×{engine?.exportSize.height} · 예상 용량 {formatBytes(exportBytes)}
            </p>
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
    </div>
  )
}

function TextProperties({
  layer,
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
  partialStart: number
  partialEnd: number
  partialColor: string
  onPartialStart: (value: number) => void
  onPartialEnd: (value: number) => void
  onPartialColor: (value: string) => void
  onChange: (patch: Record<string, unknown>) => void
  onPartial: () => void
}) {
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
