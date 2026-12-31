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
import { VARIANT_NAMES } from '../types/models'

export async function getSettings(): Promise<AppSettings> {
  const settings = await db.settings.get('app')
  if (!settings) {
    throw new Error('설정이 초기화되지 않았습니다.')
  }
  return {
    ...settings,
    webpQuality: settings.webpQuality ?? 0.9,
    autosaveEnabled: settings.autosaveEnabled ?? true,
    exportFormat: settings.exportFormat ?? 'png',
  }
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

export async function listVariants(projectId: string): Promise<Variant[]> {
  const variants = await db.variants.where('projectId').equals(projectId).toArray()
  return variants.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
}

export async function getProjectBundle(projectId: string): Promise<{ project: Project; variant: Variant } | undefined> {
  const project = await db.projects.get(projectId)
  if (!project) return undefined
  const variant = await db.variants.get(project.variantId)
  if (!variant) {
    const fallback = (await listVariants(projectId))[0]
    if (!fallback) return undefined
    return { project: { ...project, variantId: fallback.id }, variant: fallback }
  }
  return { project, variant }
}

export async function getProjectWithVariants(
  projectId: string,
): Promise<{ project: Project; variants: Variant[]; active: Variant } | undefined> {
  const bundle = await getProjectBundle(projectId)
  if (!bundle) return undefined
  const variants = await listVariants(projectId)
  return { project: bundle.project, variants, active: bundle.variant }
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
  variantId?: string
}): Promise<void> {
  const bundle = await getProjectBundle(input.projectId)
  if (!bundle) throw new Error('프로젝트를 찾을 수 없습니다.')
  const variantId = input.variantId ?? bundle.project.variantId
  const variant = (await db.variants.get(variantId)) ?? bundle.variant
  const t = now()
  await db.transaction('rw', db.projects, db.variants, async () => {
    await db.variants.put({
      ...variant,
      canvas: cloneSnapshot(input.canvas),
      updatedAt: t,
    })
    await db.projects.put({
      ...bundle.project,
      name: input.name ?? bundle.project.name,
      episode: input.episode ?? bundle.project.episode,
      channelId: input.channelId ?? bundle.project.channelId,
      previewDataUrl: input.previewDataUrl ?? bundle.project.previewDataUrl,
      variantId,
      updatedAt: t,
    })
  })
}

export async function setActiveVariant(projectId: string, variantId: string): Promise<void> {
  const project = await db.projects.get(projectId)
  const variant = await db.variants.get(variantId)
  if (!project || !variant || variant.projectId !== projectId) {
    throw new Error('시안을 찾을 수 없습니다.')
  }
  await db.projects.put({ ...project, variantId, updatedAt: now() })
}

export async function createVariantFromCanvas(input: {
  projectId: string
  canvas: CanvasSnapshot
  name?: string
}): Promise<Variant> {
  const variants = await listVariants(input.projectId)
  const used = new Set(variants.map((item) => item.name))
  const name = input.name ?? VARIANT_NAMES.find((item) => !used.has(item))
  if (!name) throw new Error('A/B/C 시안은 최대 3개까지 만들 수 있습니다.')
  if (used.has(name)) throw new Error(`${name}안이 이미 있습니다.`)
  const t = now()
  const canvas = await remapSnapshotAssets(input.canvas, cloneAsset)
  const variant: Variant = {
    id: createId('variant'),
    projectId: input.projectId,
    name,
    canvas,
    isFinal: false,
    createdAt: t,
    updatedAt: t,
  }
  await db.variants.put(variant)
  await db.projects.update(input.projectId, { variantId: variant.id, updatedAt: t })
  return variant
}

export async function duplicateVariant(variantId: string): Promise<Variant> {
  const source = await db.variants.get(variantId)
  if (!source) throw new Error('시안을 찾을 수 없습니다.')
  return createVariantFromCanvas({
    projectId: source.projectId,
    canvas: source.canvas,
  })
}

export async function markFinalVariant(projectId: string, variantId: string): Promise<void> {
  const variants = await listVariants(projectId)
  const t = now()
  await db.transaction('rw', db.variants, db.projects, async () => {
    for (const variant of variants) {
      await db.variants.put({ ...variant, isFinal: variant.id === variantId, updatedAt: t })
    }
    const project = await db.projects.get(projectId)
    if (project) await db.projects.put({ ...project, variantId, updatedAt: t })
  })
}

export async function deleteVariant(variantId: string): Promise<void> {
  const variant = await db.variants.get(variantId)
  if (!variant) return
  const siblings = await listVariants(variant.projectId)
  if (siblings.length <= 1) throw new Error('마지막 시안은 삭제할 수 없습니다.')
  await db.variants.delete(variantId)
  const project = await db.projects.get(variant.projectId)
  if (project?.variantId === variantId) {
    const next = siblings.find((item) => item.id !== variantId)
    if (next) {
      await db.projects.put({ ...project, variantId: next.id, updatedAt: now() })
      if (variant.isFinal) await markFinalVariant(project.id, next.id)
    }
  }
}

export async function duplicateProject(projectId: string): Promise<Project> {
  const bundle = await getProjectWithVariants(projectId)
  if (!bundle) throw new Error('프로젝트를 찾을 수 없습니다.')
  const episodeNum = Number(bundle.project.episode)
  const nextEpisode = Number.isFinite(episodeNum) && bundle.project.episode.trim() !== ''
    ? String(episodeNum + 1).padStart(bundle.project.episode.length, '0')
    : bundle.project.episode
  const t = now()
  const nextProjectId = createId('project')
  let activeCopyId = ''
  const copies: Variant[] = []
  for (const variant of bundle.variants) {
    const canvas = await remapSnapshotAssets(variant.canvas, cloneAsset)
    const copy: Variant = {
      id: createId('variant'),
      projectId: nextProjectId,
      name: variant.name,
      canvas,
      isFinal: variant.isFinal,
      createdAt: t,
      updatedAt: t,
    }
    copies.push(copy)
    if (variant.id === bundle.active.id) activeCopyId = copy.id
  }
  const project: Project = {
    id: nextProjectId,
    channelId: bundle.project.channelId,
    name: `${bundle.project.name} 복사`,
    episode: nextEpisode,
    sourceTemplateId: bundle.project.sourceTemplateId,
    variantId: activeCopyId || copies[0]?.id || '',
    previewDataUrl: bundle.project.previewDataUrl,
    createdAt: t,
    updatedAt: t,
  }
  await db.transaction('rw', db.projects, db.variants, async () => {
    await db.variants.bulkPut(copies)
    await db.projects.put(project)
  })
  return project
}

export async function deleteProject(projectId: string): Promise<void> {
  const variants = await listVariants(projectId)
  await db.transaction('rw', db.projects, db.variants, async () => {
    await db.variants.bulkDelete(variants.map((item) => item.id))
    await db.projects.delete(projectId)
  })
}

export function emptyCanvas(width: number, height: number, backgroundColor = '#1A1D24'): CanvasSnapshot {
  return { width, height, backgroundColor, layers: [] }
}
