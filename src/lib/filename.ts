import type { ExportFormat } from '../types/models'

const INVALID = /[\\/:*?"<>|]/g

export function sanitizeFilenamePart(value: string): string {
  return value.replace(INVALID, '').replace(/\s+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')
}

export function buildExportFilename(input: {
  channelName: string
  episode?: string
  projectName: string
  variantName: string
  width: number
  height: number
  ext: ExportFormat
}): string {
  const parts = [sanitizeFilenamePart(input.channelName)]
  const episode = input.episode?.trim()
  if (episode) {
    const digits = episode.replace(/^EP/i, '')
    parts.push(`EP${sanitizeFilenamePart(digits)}`)
  }
  const project = sanitizeFilenamePart(input.projectName)
  if (project) parts.push(project)
  const variant = sanitizeFilenamePart(input.variantName)
  if (variant) parts.push(variant)
  parts.push(`${input.width}x${input.height}`)
  return `${parts.filter(Boolean).join('_')}.${input.ext}`
}
