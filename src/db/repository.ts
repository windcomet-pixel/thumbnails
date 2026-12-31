import { db } from './database'
import { cloneAsset } from './assets'
import { cloneSnapshot, remapSnapshotAssets } from '../lib/snapshot'
import { createId, now } from '../lib/ids'
import type {
  AppSettings,
  CanvasSnapshot,
  Channel,
  Project,
  Template,
  Variant,
} from '../types/models'

export async function getSettings(): Promise<AppSettings> {
  const settings = await db.settings.get('app')
  if (!settings) {
    throw new Error('설정이 초기화되지 않았습니다.')
  }
  return settings
}

export async function patchSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings()
  const next = { ...current, ...patch, id: 'app' as const, updatedAt: now() }
  await db.settings.put(next)
  return next
}

export async function listChannels(): Promise<Channel[]> {
  return db.channels.orderBy('updatedAt').reverse().toArray()
}

export async function saveChannel(channel: Channel): Promise<void> {
  await db.channels.put({ ...channel, updatedAt: now() })
}

export async function createChannel(input: Omit<Channel, 'id' | 'createdAt' | 'updatedAt'>): Promise<Channel> {
  const t = now()
  const channel: Channel = { ...input, id: createId('channel'), createdAt: t, updatedAt: t }
  await db.channels.put(channel)
  return channel
}

export async function deleteChannel(id: string): Promise<void> {
  await db.channels.delete(id)
}

export async function listTemplates(): Promise<Template[]> {
  return db.templates.orderBy('updatedAt').reverse().toArray()
}

export async function saveTemplate(template: Template): Promise<void> {
  await db.templates.put({ ...template, canvas: cloneSnapshot(template.canvas), updatedAt: now() })
}

export async function createTemplateFromCanvas(input: {
  channelId: string
  name: string
  canvas: CanvasSnapshot
}): Promise<Template> {
  const t = now()
  const canvas = await remapSnapshotAssets(input.canvas, cloneAsset)
  const template: Template = {
    id: createId('template'),
    channelId: input.channelId,
    name: input.name,
    width: canvas.width,
    height: canvas.height,
    canvas,
    createdAt: t,
    updatedAt: t,
  }
  await db.templates.put(template)
  return template
}

export async function deleteTemplate(id: string): Promise<void> {
  await db.templates.delete(id)
}

export async function listProjects(): Promise<Project[]> {
  return db.projects.orderBy('updatedAt').reverse().toArray()
}

export async function getProjectBundle(projectId: string): Promise<{ project: Project; variant: Variant } | undefined> {
  const project = await db.projects.get(projectId)
  if (!project) return undefined
  const variant = await db.variants.get(project.variantId)
  if (!variant) return undefined
  return { project, variant }
}

export async function createProject(input: {
  channelId: string
  name: string
  episode?: string
  canvas: CanvasSnapshot
  sourceTemplateId?: string
}): Promise<Project> {
  const t = now()
  const projectId = createId('project')
  const variantId = createId('variant')
  const canvas = await remapSnapshotAssets(input.canvas, cloneAsset)
  const variant: Variant = {
    id: variantId,
    projectId,
    name: 'A',
    canvas,
    isFinal: true,
    createdAt: t,
    updatedAt: t,
  }
  const project: Project = {
    id: projectId,
    channelId: input.channelId,
    name: input.name,
    episode: input.episode ?? '',
    sourceTemplateId: input.sourceTemplateId,
    variantId,
    createdAt: t,
    updatedAt: t,
  }
  await db.transaction('rw', db.projects, db.variants, async () => {
    await db.variants.put(variant)
    await db.projects.put(project)
  })
  return project
}

export async function createProjectFromTemplate(input: {
  templateId: string
  name: string
  episode?: string
}): Promise<Project> {
  const template = await db.templates.get(input.templateId)
  if (!template) throw new Error('템플릿을 찾을 수 없습니다.')
  return createProject({
    channelId: template.channelId,
    name: input.name,
    episode: input.episode,
    canvas: template.canvas,
    sourceTemplateId: template.id,
  })
}

export async function saveProjectCanvas(input: {
  projectId: string
  canvas: CanvasSnapshot
  previewDataUrl?: string
  name?: string
  episode?: string
  channelId?: string
}): Promise<void> {
  const bundle = await getProjectBundle(input.projectId)
  if (!bundle) throw new Error('프로젝트를 찾을 수 없습니다.')
  const t = now()
  await db.transaction('rw', db.projects, db.variants, async () => {
    await db.variants.put({
      ...bundle.variant,
      canvas: cloneSnapshot(input.canvas),
      updatedAt: t,
    })
    await db.projects.put({
      ...bundle.project,
      name: input.name ?? bundle.project.name,
      episode: input.episode ?? bundle.project.episode,
      channelId: input.channelId ?? bundle.project.channelId,
      previewDataUrl: input.previewDataUrl ?? bundle.project.previewDataUrl,
      updatedAt: t,
    })
  })
}

export async function duplicateProject(projectId: string): Promise<Project> {
  const bundle = await getProjectBundle(projectId)
  if (!bundle) throw new Error('프로젝트를 찾을 수 없습니다.')
  const episodeNum = Number(bundle.project.episode)
  const nextEpisode = Number.isFinite(episodeNum) && bundle.project.episode.trim() !== ''
    ? String(episodeNum + 1).padStart(bundle.project.episode.length, '0')
    : bundle.project.episode
  return createProject({
    channelId: bundle.project.channelId,
    name: `${bundle.project.name} 복사`,
    episode: nextEpisode,
    canvas: bundle.variant.canvas,
    sourceTemplateId: bundle.project.sourceTemplateId,
  })
}

export async function deleteProject(projectId: string): Promise<void> {
  const project = await db.projects.get(projectId)
  await db.transaction('rw', db.projects, db.variants, async () => {
    if (project) await db.variants.delete(project.variantId)
    await db.projects.delete(projectId)
  })
}

export function emptyCanvas(width: number, height: number, backgroundColor = '#1A1D24'): CanvasSnapshot {
  return { width, height, backgroundColor, layers: [] }
}
