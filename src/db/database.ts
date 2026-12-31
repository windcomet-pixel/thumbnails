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
  }
}

export const db = new HeumsDatabase()
