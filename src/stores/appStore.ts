import { create } from 'zustand'
import { ensureSeeded } from '../db/seed'
import { listFonts } from '../db/assets'
import {
  getSettings,
  listChannels,
  listProjects,
  listTemplates,
  patchSettings,
} from '../db/repository'
import { registerStoredFonts } from '../lib/fonts'
import type { AppSettings, Channel, FontRecord, PageId, Project, Template } from '../types/models'

interface AppState {
  ready: boolean
  page: PageId
  channels: Channel[]
  templates: Template[]
  projects: Project[]
  fonts: FontRecord[]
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
  fonts: [],
  settings: null,
  editorMode: 'full',
  boot: async () => {
    await ensureSeeded()
    await registerStoredFonts()
    const [channels, templates, projects, fonts, settings] = await Promise.all([
      listChannels(),
      listTemplates(),
      listProjects(),
      listFonts(),
      getSettings(),
    ])
    set({
      ready: true,
      channels,
      templates,
      projects,
      fonts,
      settings,
      page: settings.lastPage === 'editor' && settings.lastProjectId ? 'editor' : settings.lastPage,
      activeProjectId: settings.lastProjectId,
    })
  },
  refresh: async () => {
    await registerStoredFonts()
    const [channels, templates, projects, fonts, settings] = await Promise.all([
      listChannels(),
      listTemplates(),
      listProjects(),
      listFonts(),
      getSettings(),
    ])
    set({ channels, templates, projects, fonts, settings })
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
