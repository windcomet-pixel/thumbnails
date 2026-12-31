import { useMemo, useState } from 'react'
import { createTemplateFromCanvas, deleteProject, duplicateProject, getProjectBundle } from '../db/repository'
import { formatDate } from '../lib/format'
import { useAppStore } from '../stores/appStore'

export function ProjectsPage({ onOpen }: { onOpen: (id: string) => void }) {
  const { projects, channels, refresh } = useAppStore()
  const [channelId, setChannelId] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'updated' | 'created'>('updated')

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

  return (
    <div className="h-full overflow-auto p-8">
      <h1 className="mb-6 text-2xl font-semibold">내 프로젝트</h1>
      <div className="mb-4 flex gap-2">
        <select className="field max-w-48" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          <option value="all">모든 채널</option>
          {channels.map((channel) => (
            <option key={channel.id} value={channel.id}>
              {channel.name}
            </option>
          ))}
        </select>
        <input className="field max-w-72" placeholder="프로젝트명 또는 회차 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="field max-w-40" value={sort} onChange={(e) => setSort(e.target.value as 'updated' | 'created')}>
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
                  {channel?.name} {project.episode ? `· EP${project.episode}` : ''} · {formatDate(project.updatedAt)}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="btn text-xs" data-testid={`open-project-${project.name}`} onClick={() => onOpen(project.id)}>
                    다시 열기
                  </button>
                  <button
                    type="button"
                    className="btn text-xs"
                    onClick={() => void duplicateProject(project.id).then(() => refresh())}
                  >
                    복제
                  </button>
                  <button
                    type="button"
                    className="btn text-xs"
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
    </div>
  )
}
