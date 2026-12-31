import Dexie, { type EntityTable } from 'dexie'
import type {
  AppSettings,
  AssetRecord,
  Channel,
  FontRecord,
  Project,
  Template,
  Variant,
} from '../types/models'

export class HeumsDatabase extends Dexie {
  channels!: EntityTable<Channel, 'id'>
  templates!: EntityTable<Template, 'id'>
  projects!: EntityTable<Project, 'id'>
  variants!: EntityTable<Variant, 'id'>
  assets!: EntityTable<AssetRecord, 'id'>
  fonts!: EntityTable<FontRecord, 'id'>
  settings!: EntityTable<AppSettings, 'id'>

  constructor() {
    super('heums-thumbnail-studio')
    this.version(1).stores({
      channels: 'id, name, updatedAt',
      templates: 'id, channelId, name, updatedAt',
      projects: 'id, channelId, name, episode, createdAt, updatedAt',
      variants: 'id, projectId, updatedAt',
      assets: 'id, name, updatedAt',
      fonts: 'id, family, updatedAt',
      settings: 'id',
    })
    this.version(2)
      .stores({
        channels: 'id, name, updatedAt',
        templates: 'id, channelId, name, updatedAt',
        projects: 'id, channelId, name, episode, createdAt, updatedAt',
        variants: 'id, projectId, name, updatedAt',
        assets: 'id, name, updatedAt',
        fonts: 'id, family, source, updatedAt',
        settings: 'id',
      })
      .upgrade(async (tx) => {
        const settings = await tx.table('settings').get('app')
        if (!settings) return
        await tx.table('settings').put({
          ...settings,
          webpQuality: settings.webpQuality ?? 0.9,
          autosaveEnabled: settings.autosaveEnabled ?? true,
          exportFormat: settings.exportFormat ?? 'png',
        })
      })
  }
}

export const db = new HeumsDatabase()

export const SCHEMA_VERSION = 2
