import { createProjectFromTemplate, deleteTemplate } from '../db/repository'
import { formatDate } from '../lib/format'
import { useAppStore } from '../stores/appStore'

export function TemplatesPage({ onOpenProject }: { onOpenProject: (id: string) => void }) {
  const { templates, channels, refresh } = useAppStore()

  return (
    <div className="h-full overflow-auto p-8">
      <h1 className="mb-2 text-2xl font-semibold">마스터 템플릿</h1>
      <p className="mb-6 text-sm text-muted">템플릿을 수정해도 이미 만든 프로젝트는 바뀌지 않습니다. 새 프로젝트에는 복사본이 들어갑니다.</p>
      <div className="grid grid-cols-2 gap-4">
        {templates.map((template) => {
          const channel = channels.find((item) => item.id === template.channelId)
          return (
            <div key={template.id} className="rounded-xl border border-line bg-panel p-4" data-testid={`template-${template.id}`}>
              <div className="text-lg font-medium">{template.name}</div>
              <div className="mt-1 text-sm text-muted">
                {channel?.name} · {template.width}×{template.height} · {formatDate(template.updatedAt)}
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid={`use-template-${template.id}`}
                  onClick={() => {
                    void createProjectFromTemplate({
                      templateId: template.id,
                      name: `${channel?.name ?? '썸네일'} 새 프로젝트`,
                    }).then((project) => {
                      void refresh()
                      onOpenProject(project.id)
                    })
                  }}
                >
                  이 템플릿으로 제작
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    if (confirm('템플릿을 삭제할까요?')) void deleteTemplate(template.id).then(() => refresh())
                  }}
                >
                  삭제
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
