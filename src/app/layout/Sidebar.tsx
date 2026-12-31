import {
  Clapperboard,
  FolderKanban,
  LayoutDashboard,
  LayoutTemplate,
  Settings,
  Tv,
} from 'lucide-react'
import type { PageId } from '../../types/models'

const MENUS: { id: PageId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: '대시보드', icon: LayoutDashboard },
  { id: 'editor', label: '썸네일 제작', icon: Clapperboard },
  { id: 'projects', label: '내 프로젝트', icon: FolderKanban },
  { id: 'templates', label: '마스터 템플릿', icon: LayoutTemplate },
  { id: 'channels', label: '채널 관리', icon: Tv },
  { id: 'settings', label: '설정', icon: Settings },
]

export function Sidebar({
  page,
  onNavigate,
}: {
  page: PageId
  onNavigate: (page: PageId) => void
}) {
  const current = page === 'quick' ? 'editor' : page
  return (
    <aside className="flex w-[220px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="border-b border-line px-5 py-5">
        <div className="text-[11px] tracking-[0.18em] text-accent">HEUMS</div>
        <div className="mt-1 text-lg font-semibold">Thumbnail Studio</div>
      </div>
      <nav className="flex flex-1 flex-col gap-1 p-3">
        {MENUS.map((menu) => {
          const Icon = menu.icon
          const active = current === menu.id
          return (
            <button
              key={menu.id}
              type="button"
              data-testid={`nav-${menu.id}`}
              onClick={() => onNavigate(menu.id)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${
                active ? 'bg-accent text-white' : 'text-muted hover:bg-[#232833] hover:text-text'
              }`}
            >
              <Icon size={18} />
              {menu.label}
            </button>
          )
        })}
      </nav>
    </aside>
  )
}
