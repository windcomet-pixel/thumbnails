import { useEffect } from 'react'
import { Sidebar } from './app/layout/Sidebar'
import { ChannelsPage } from './pages/ChannelsPage'
import { DashboardPage } from './pages/DashboardPage'
import { EditorPage } from './pages/EditorPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { QuickCreatePage } from './pages/QuickCreatePage'
import { SettingsPage } from './pages/SettingsPage'
import { TemplatesPage } from './pages/TemplatesPage'
import { createProject, emptyCanvas } from './db/repository'
import { useAppStore } from './stores/appStore'

export default function App() {
  const { ready, page, boot, setPage, openProject, setEditorMode, channels } = useAppStore()

  useEffect(() => {
    void boot()
  }, [boot])

  async function createBlank() {
    const channel = channels[0]
    if (!channel) return
    const project = await createProject({
      channelId: channel.id,
      name: '새 썸네일',
      canvas: emptyCanvas(channel.width, channel.height),
    })
    await useAppStore.getState().refresh()
    await openProject(project.id)
  }

  if (!ready) {
    return <div className="flex h-screen items-center justify-center text-muted">HEUMS Thumbnail Studio를 준비하는 중</div>
  }

  return (
    <div className="flex h-screen overflow-hidden bg-bg text-text">
      <Sidebar
        page={page}
        onNavigate={(next) => {
          if (next === 'editor') setEditorMode('full')
          void setPage(next)
        }}
      />
      <main className="min-w-0 flex-1">
        {page === 'dashboard' && (
          <DashboardPage
            onCreate={() => void createBlank()}
            onQuick={() => {
              setEditorMode('quick')
              void setPage('quick')
            }}
            onOpenProject={(id) => void openProject(id)}
          />
        )}
        {page === 'editor' && <EditorPage />}
        {page === 'quick' && <QuickCreatePage onOpenEditor={(id) => void openProject(id)} />}
        {page === 'projects' && <ProjectsPage onOpen={(id) => void openProject(id)} />}
        {page === 'templates' && <TemplatesPage onOpenProject={(id) => void openProject(id)} />}
        {page === 'channels' && <ChannelsPage />}
        {page === 'settings' && <SettingsPage />}
      </main>
    </div>
  )
}
