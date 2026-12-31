import { useMemo, useState } from 'react'
import { createTemplateFromCanvas, deleteProject, duplicateProject, getProjectBundle } from '../db/repository'
import { blobDimensions, downloadBlob } from '../lib/download'
import { buildExportFilename } from '../lib/filename'
import { formatDate } from '../lib/format'
import { renderSnapshotBlob } from '../lib/render'
import { useAppStore } from '../stores/appStore'

export function ProjectsPage({ onOpen }: { onOpen: (id: string) => void }) {
  const { projects, channels, settings, refresh } = useAppStore()
  const [channelId, setChannelId] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'updated' | 'created'>('updated')
  const [preview, setPreview] = useState<{ name: string; url: string }>()

  const filtered = useMemo(() => {
    return projects
      .filter((project) => (channelId === 'all' ? true : project.channelId === channelId))
      .filter((project) => {
        const q = query.trim().toLowerCase()
        if (!q) return true
        return project.name.toLowerCase().includes(q) || project.episode.toLowerCase().includes(q)
      })
      .sort((a, b) => (sort === 'updated' ? b.updatedAt - a.updatedAt : b.createdAt - a.createdAt))
  }, [projects, channelId, query, sort])

  async function downloadProject(projectId: string) {
    const bundle = await getProjectBundle(projectId)
    const project = projects.find((item) => item.id === projectId)
    const channel = channels.find((item) => item.id === project?.channelId)
    if (!bundle || !project || !channel) return
    const format = settings?.exportFormat ?? 'png'
    const quality = format === 'webp' ? settings?.webpQuality ?? 0.9 : settings?.jpgQuality ?? 0.92
    const blob = await renderSnapshotBlob(bundle.variant.canvas, format, quality)
    const size = await blobDimensions(blob)
    downloadBlob(
      blob,
      buildExportFilename({
        channelName: channel.name,
        episode: project.episode,
        projectName: project.name,
        variantName: bundle.variant.name,
        width: size.width,
        height: size.height,
        ext: format,
      }),
    )
  }

  return (
    <div className="h-full overflow-auto p-8">
      <h1 className="mb-6 text-2xl font-semibold">내 프로젝트</h1>
      <div className="mb-4 flex gap-2">
        <select className="field max-w-48" data-testid="project-channel-filter" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          <option value="all">모든 채널</option>
          {channels.map((channel) => (
            <option key={channel.id} value={channel.id}>
              {channel.name}
            </option>
          ))}
        </select>
        <input className="field max-w-72" data-testid="project-search" placeholder="프로젝트명 또는 회차 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="field max-w-40" data-testid="project-sort" value={sort} onChange={(e) => setSort(e.target.value as 'updated' | 'created')}>
          <option value="updated">수정일</option>
          <option value="created">제작일</option>
        </select>
      </div>
      <div className="grid grid-cols-3 gap-4">
        {filtered.map((project) => {
          const channel = channels.find((item) => item.id === project.channelId)
          return (
            <div key={project.id} className="overflow-hidden rounded-xl border border-line bg-panel" data-testid={`project-${project.name}`}>
              <button type="button" className="block w-full" onClick={() => onOpen(project.id)}>
                <div className="flex h-36 items-center justify-center bg-[#111318]">
                  {project.previewDataUrl ? (
                    <img src={project.previewDataUrl} alt="" className="h-full object-contain" />
                  ) : (
                    <span className="text-xs text-muted">미리보기 없음</span>
                  )}
                </div>
              </button>
              <div className="p-3">
                <div className="font-medium">{project.name}</div>
                <div className="mt-1 text-xs text-muted">
                  {channel?.name} {project.episode ? `· EP${project.episode}` : ''} · 수정 {formatDate(project.updatedAt)}
                </div>
                <div className="mt-1 text-xs text-muted">제작 {formatDate(project.createdAt)}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn text-xs"
                    data-testid={`preview-project-${project.name}`}
                    onClick={() => {
                      if (project.previewDataUrl) setPreview({ name: project.name, url: project.previewDataUrl })
                    }}
                  >
                    미리보기
                  </button>
                  <button type="button" className="btn text-xs" data-testid={`open-project-${project.name}`} onClick={() => onOpen(project.id)}>
                    다시 열기
                  </button>
                  <button
                    type="button"
                    className="btn text-xs"
                    data-testid={`dup-project-${project.name}`}
                    onClick={() => void duplicateProject(project.id).then(() => refresh())}
                  >
                    복제
                  </button>
                  <button
                    type="button"
                    className="btn text-xs"
                    data-testid={`download-project-${project.name}`}
                    onClick={() => void downloadProject(project.id)}
                  >
                    다운로드
                  </button>
                  <button
                    type="button"
                    className="btn text-xs"
                    data-testid={`template-project-${project.name}`}
                    onClick={() => {
                      void getProjectBundle(project.id).then(async (bundle) => {
                        if (!bundle) return
                        await createTemplateFromCanvas({
                          channelId: project.channelId,
                          name: `${project.name} 템플릿`,
                          canvas: bundle.variant.canvas,
                        })
                        await refresh()
                      })
                    }}
                  >
                    템플릿으로 저장
                  </button>
                  <button
                    type="button"
                    className="btn text-xs"
                    data-testid={`delete-project-${project.name}`}
                    onClick={() => {
                      if (confirm('프로젝트를 삭제할까요?')) void deleteProject(project.id).then(() => refresh())
                    }}
                  >
                    삭제
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      {preview && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/70" data-testid="project-preview-modal" onClick={() => setPreview(undefined)}>
          <img src={preview.url} alt={preview.name} className="max-h-[90vh] max-w-[90vw] object-contain" />
        </div>
      )}
    </div>
  )
}
