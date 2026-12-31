import { db } from './database'
import { createId, now } from '../lib/ids'
import { BUILTIN_FONTS } from '../lib/builtinFonts'
import type { CanvasSnapshot, Channel, Template, TextLayer } from '../types/models'

function textLayer(partial: Partial<TextLayer> & Pick<TextLayer, 'text' | 'role' | 'name'>): TextLayer {
  return {
    id: createId('layer'),
    type: 'text',
    locked: false,
    visible: true,
    left: 80,
    top: 200,
    width: 920,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    opacity: 1,
    originX: 'left',
    originY: 'top',
    fontFamily: 'Pretendard',
    fontSize: 72,
    fontWeight: 800,
    fill: '#FFFFFF',
    charSpacing: 0,
    lineHeight: 1.16,
    textAlign: 'center',
    stroke: '#000000',
    strokeWidth: 0,
    shadowEnabled: false,
    shadowColor: 'rgba(0,0,0,0.7)',
    shadowBlur: 10,
    shadowOffsetX: 0,
    shadowOffsetY: 4,
    backgroundColor: '',
    styles: {},
    ...partial,
  }
}

function presetChannels(): Channel[] {
  const t = now()
  return [
    {
      id: 'channel-toesa',
      name: '퇴사까지 D-20',
      aspectRatio: '9:16',
      width: 1080,
      height: 1920,
      style: '실사 기반 직장 드라마',
      defaultTextColor: '#FFFFFF',
      accentTextColor: '#FFE14A',
      strokeEnabled: true,
      strokeColor: '#000000',
      strokeWidth: 8,
      shadowEnabled: true,
      textPositionY: 0.65,
      textAlign: 'center',
      showEpisode: false,
      textLanguage: 'ko',
      fontWeight: 800,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'channel-heums-tv',
      name: 'HEUMS TV',
      aspectRatio: '9:16',
      width: 1080,
      height: 1920,
      style: '감성적인 영화 포스터',
      defaultTextColor: '#F4EFE4',
      accentTextColor: '#FFFFFF',
      strokeEnabled: false,
      strokeColor: '#000000',
      strokeWidth: 0,
      shadowEnabled: true,
      textPositionY: 0.72,
      textAlign: 'center',
      showEpisode: false,
      textLanguage: 'en',
      fontWeight: 500,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'channel-nado',
      name: '나도 그런데',
      aspectRatio: '16:9',
      width: 1280,
      height: 720,
      style: '한국 코믹 웹툰',
      defaultTextColor: '#FFFFFF',
      accentTextColor: '#FFE14A',
      strokeEnabled: true,
      strokeColor: '#000000',
      strokeWidth: 6,
      shadowEnabled: true,
      textPositionY: 0.62,
      textAlign: 'center',
      showEpisode: true,
      textLanguage: 'ko',
      fontWeight: 800,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'channel-health',
      name: '건강덕후',
      aspectRatio: '9:16',
      width: 1080,
      height: 1920,
      style: '친근한 건강 정보 콘텐츠',
      defaultTextColor: '#F4EFE4',
      accentTextColor: '#5EEAD4',
      strokeEnabled: false,
      strokeColor: '#134E4A',
      strokeWidth: 0,
      shadowEnabled: true,
      textPositionY: 0.58,
      textAlign: 'center',
      showEpisode: false,
      textLanguage: 'ko',
      fontWeight: 700,
      createdAt: t,
      updatedAt: t,
    },
  ]
}

function templateFor(channel: Channel): Template {
  const t = now()
  const titleY = Math.round(channel.height * channel.textPositionY)
  const margin = Math.round(channel.width * 0.08)
  const width = channel.width - margin * 2
  const layers: CanvasSnapshot['layers'] = [
    textLayer({
      role: 'mainTitle',
      name: '메인 제목',
      text: channel.textLanguage === 'en' ? 'TABLE FOR TWO' : '메인 제목을 입력하세요',
      left: margin,
      top: titleY,
      width,
      fill: channel.defaultTextColor,
      fontWeight: channel.fontWeight,
      fontSize: channel.aspectRatio === '16:9' ? 64 : 78,
      textAlign: channel.textAlign,
      stroke: channel.strokeColor,
      strokeWidth: channel.strokeEnabled ? channel.strokeWidth : 0,
      shadowEnabled: channel.shadowEnabled,
    }),
  ]

  if (channel.showEpisode) {
    layers.unshift(
      textLayer({
        role: 'episode',
        name: '회차',
        text: 'EP.01',
        left: margin,
        top: Math.round(channel.height * 0.08),
        width,
        fill: channel.accentTextColor,
        fontSize: 36,
        fontWeight: 800,
        textAlign: channel.textAlign,
        stroke: channel.strokeColor,
        strokeWidth: channel.strokeEnabled ? 4 : 0,
      }),
    )
    layers.push(
      textLayer({
        role: 'subTitle',
        name: '보조 제목',
        text: '에피소드 제목',
        left: margin,
        top: titleY + 90,
        width,
        fill: channel.defaultTextColor,
        fontSize: 40,
        fontWeight: 700,
        textAlign: channel.textAlign,
        stroke: channel.strokeColor,
        strokeWidth: channel.strokeEnabled ? 4 : 0,
      }),
    )
  } else {
    layers.push(
      textLayer({
        role: 'subTitle',
        name: '보조 제목',
        text: channel.textLanguage === 'en' ? 'A HEUMS FILM' : '보조 제목',
        left: margin,
        top: titleY + 100,
        width,
        fill: channel.accentTextColor,
        fontSize: 36,
        fontWeight: 600,
        textAlign: channel.textAlign,
        stroke: channel.strokeColor,
        strokeWidth: channel.strokeEnabled ? 4 : 0,
      }),
    )
  }

  return {
    id: `template-${channel.id}`,
    channelId: channel.id,
    name: `${channel.name} 기본 템플릿`,
    width: channel.width,
    height: channel.height,
    canvas: {
      width: channel.width,
      height: channel.height,
      backgroundColor: channel.id === 'channel-health' ? '#12332F' : '#1A1D24',
      layers,
    },
    createdAt: t,
    updatedAt: t,
  }
}

async function upsertBuiltinFonts(): Promise<void> {
  const t = now()
  await db.transaction('rw', db.fonts, async () => {
    for (const font of BUILTIN_FONTS) {
      const existing = await db.fonts.get(font.id)
      if (!existing) {
        await db.fonts.put({
          id: font.id,
          family: font.family,
          source: 'builtin',
          createdAt: t,
          updatedAt: t,
        })
        continue
      }
      if (existing.source === 'builtin' && existing.family !== font.family) {
        await db.fonts.put({ ...existing, family: font.family, updatedAt: t })
      }
    }
  })
}

export async function ensureSeeded(): Promise<void> {
  const settings = await db.settings.get('app')
  if (settings?.seeded) {
    if (settings.webpQuality == null || settings.autosaveEnabled == null) {
      await db.settings.put({
        ...settings,
        webpQuality: settings.webpQuality ?? 0.9,
        autosaveEnabled: settings.autosaveEnabled ?? true,
        updatedAt: now(),
      })
    }
    await upsertBuiltinFonts()
    return
  }

  const t = now()
  const channels = presetChannels()
  await db.transaction('rw', db.channels, db.templates, db.fonts, db.settings, async () => {
    if ((await db.channels.count()) === 0) {
      await db.channels.bulkPut(channels)
      await db.templates.bulkPut(channels.map(templateFor))
    }
    await db.settings.put({
      id: 'app',
      lastPage: 'dashboard',
      lastChannelId: channels[0]?.id,
      exportFormat: 'png',
      jpgQuality: 0.92,
      webpQuality: 0.9,
      autosaveEnabled: true,
      seeded: true,
      createdAt: settings?.createdAt ?? t,
      updatedAt: t,
    })
  })
  await upsertBuiltinFonts()
}
