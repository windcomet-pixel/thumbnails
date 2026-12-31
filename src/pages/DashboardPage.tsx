import { Plus, Zap } from 'lucide-react'
import { formatDate } from '../lib/format'
import { useAppStore } from '../stores/appStore'

export function DashboardPage({
  onCreate,
  onQuick,
  onOpenProject,
}: {
  onCreate: () => void
  onQuick: () => void
  onOpenProject: (id: string) => void
}) {
  const { channels, projects, templates } = useAppStore()
  const recent = projects.slice(0, 6)
  const recentTemplates = templates.slice(0, 4)

  return (
    <div className="h-full overflow-auto p-8">
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">대시보드</h1>
          <p className="mt-1 text-sm text-muted">채널 템플릿으로 썸네일을 이어서 만듭니다.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn" data-testid="quick-create" onClick={onQuick}>
            <Zap size={16} />
            빠른 제작
          </button>
          <button type="button" className="btn btn-primary" data-testid="new-thumbnail" onClick={onCreate}>
            <Plus size={16} />
            새 썸네일 만들기
          </button>
        </div>
      </div>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-medium text-muted">등록된 채널</h2>
        <div className="grid grid-cols-4 gap-3">
          {channels.map((channel) => (
            <div key={channel.id} className="rounded-xl border border-line bg-panel p-4" data-testid={`channel-card-${channel.id}`}>
              <div className="text-base font-medium">{channel.name}</div>
              <div className="mt-2 text-xs text-muted">
                {channel.aspectRatio} · {channel.width}×{channel.height}
              </div>
              <div className="mt-1 text-xs text-muted">{channel.style}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-medium text-muted">최근 편집 프로젝트</h2>
        {recent.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-8 text-sm text-muted">아직 프로젝트가 없습니다.</div>
        ) : (
          <div className="grid grid-cols-3 gap-4">
            {recent.map((project) => {
              const channel = channels.find((item) => item.id === project.channelId)
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="overflow-hidden rounded-xl border border-line bg-panel text-left"
                >
                  <div className="flex h-36 items-center justify-center bg-[#111318]">
                    {project.previewDataUrl ? (
                      <img src={project.previewDataUrl} alt="" className="h-full w-full object-contain" />
                    ) : (
                      <span className="text-xs text-muted">미리보기 없음</span>
                    )}
                  </div>
                  <div className="p-3">
                    <div className="font-medium">{project.name}</div>
                    <div className="mt-1 text-xs text-muted">
                      {channel?.name ?? '채널 없음'}
                      {project.episode ? ` · EP${project.episode}` : ''} · {formatDate(project.updatedAt)}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-6">
        <section>
          <h2 className="mb-3 text-sm font-medium text-muted">채널별 썸네일</h2>
          <div className="space-y-2">
            {channels.map((channel) => {
              const count = projects.filter((project) => project.channelId === channel.id).length
              return (
                <div key={channel.id} className="flex items-center justify-between rounded-lg border border-line bg-panel px-4 py-3 text-sm">
                  <span>{channel.name}</span>
                  <span className="text-muted">{count}개</span>
                </div>
              )
            })}
          </div>
        </section>
        <section>
          <h2 className="mb-3 text-sm font-medium text-muted">최근 사용한 템플릿</h2>
          <div className="space-y-2">
            {recentTemplates.map((template) => (
              <div key={template.id} className="rounded-lg border border-line bg-panel px-4 py-3 text-sm">
                <div>{template.name}</div>
                <div className="text-xs text-muted">
                  {template.width}×{template.height}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
