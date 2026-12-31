import { create } from 'zustand'
import { ensureSeeded } from '../db/seed'
import {
  getSettings,
  listChannels,
  listProjects,
  listTemplates,
  patchSettings,
} from '../db/repository'
import type { AppSettings, Channel, PageId, Project, Template } from '../types/models'

interface AppState {
  ready: boolean
  page: PageId
  channels: Channel[]
  templates: Template[]
  projects: Project[]
  settings: AppSettings | null
  activeProjectId?: string
  editorMode: 'full' | 'quick'
  boot: () => Promise<void>
  refresh: () => Promise<void>
  setPage: (page: PageId) => Promise<void>
  openProject: (projectId: string) => Promise<void>
  setEditorMode: (mode: 'full' | 'quick') => void
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  page: 'dashboard',
  channels: [],
  templates: [],
  projects: [],
  settings: null,
  editorMode: 'full',
  boot: async () => {
    await ensureSeeded()
    const [channels, templates, projects, settings] = await Promise.all([
      listChannels(),
      listTemplates(),
      listProjects(),
      getSettings(),
    ])
    set({
      ready: true,
      channels,
      templates,
      projects,
      settings,
      page: settings.lastPage === 'editor' && settings.lastProjectId ? 'editor' : settings.lastPage,
      activeProjectId: settings.lastProjectId,
    })
  },
  refresh: async () => {
    const [channels, templates, projects, settings] = await Promise.all([
      listChannels(),
      listTemplates(),
      listProjects(),
      getSettings(),
    ])
    set({ channels, templates, projects, settings })
  },
  setPage: async (page) => {
    set({ page })
    await patchSettings({ lastPage: page, lastProjectId: get().activeProjectId })
  },
  openProject: async (projectId) => {
    set({ page: 'editor', activeProjectId: projectId, editorMode: 'full' })
    await patchSettings({ lastPage: 'editor', lastProjectId: projectId })
  },
  setEditorMode: (mode) => set({ editorMode: mode }),
}))
