import { useState } from 'react'
import { saveImageAsset } from '../db/assets'
import { createChannel, deleteChannel, saveChannel } from '../db/repository'
import { useAppStore } from '../stores/appStore'
import type { AspectRatio, Channel } from '../types/models'

const emptyForm = (): Omit<Channel, 'id' | 'createdAt' | 'updatedAt'> => ({
  name: '',
  aspectRatio: '9:16',
  width: 1080,
  height: 1920,
  style: '',
  defaultTextColor: '#FFFFFF',
  accentTextColor: '#FFE14A',
  strokeEnabled: true,
  strokeColor: '#000000',
  strokeWidth: 6,
  shadowEnabled: true,
  textPositionY: 0.65,
  textAlign: 'center',
  showEpisode: false,
  textLanguage: 'ko',
  fontWeight: 800,
})

export function ChannelsPage() {
  const { channels, refresh } = useAppStore()
  const [editing, setEditing] = useState<Channel | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(emptyForm())

  function startCreate() {
    setCreating(true)
    setEditing(null)
    setForm(emptyForm())
  }

  function startEdit(channel: Channel) {
    setCreating(false)
    setEditing(channel)
    setForm(channel)
  }

  async function submit() {
    if (!form.name.trim()) return
    if (editing) {
      await saveChannel({ ...editing, ...form })
    } else {
      await createChannel(form)
    }
    setCreating(false)
    setEditing(null)
    await refresh()
  }

  async function uploadSlot(channel: Channel, kind: 'logo' | 'character', file: File) {
    const asset = await saveImageAsset(file, file.name)
    await saveChannel({
      ...channel,
      logoAssetId: kind === 'logo' ? asset.id : channel.logoAssetId,
      characterAssetId: kind === 'character' ? asset.id : channel.characterAssetId,
    })
    await refresh()
  }

  return (
    <div className="grid h-full grid-cols-[1fr_360px] overflow-hidden">
      <div className="overflow-auto p-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-semibold">채널 관리</h1>
          <button type="button" className="btn btn-primary" data-testid="new-channel" onClick={startCreate}>
            새 채널
          </button>
        </div>
        <div className="space-y-3">
          {channels.map((channel) => (
            <div key={channel.id} className="rounded-xl border border-line bg-panel p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-lg font-medium">{channel.name}</div>
                  <div className="mt-1 text-sm text-muted">
                    {channel.aspectRatio} · {channel.width}×{channel.height} · {channel.style}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <label className="btn text-xs">
                      로고 업로드
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        onChange={(event) => {
                          const file = event.target.files?.[0]
                          if (file) void uploadSlot(channel, 'logo', file)
                        }}
                      />
                    </label>
                    <label className="btn text-xs">
                      캐릭터 업로드
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        onChange={(event) => {
                          const file = event.target.files?.[0]
                          if (file) void uploadSlot(channel, 'character', file)
                        }}
                      />
                    </label>
                    <span className="self-center text-xs text-muted">
                      로고 {channel.logoAssetId ? '등록됨' : '없음'} · 캐릭터 {channel.characterAssetId ? '등록됨' : '없음'}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn" onClick={() => startEdit(channel)}>
                    수정
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      if (confirm(`${channel.name} 채널을 삭제할까요?`)) {
                        void deleteChannel(channel.id).then(() => refresh())
                      }
                    }}
                  >
                    삭제
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <aside className="overflow-auto border-l border-line bg-panel p-5">
        <h2 className="mb-4 font-medium">{editing ? '채널 수정' : creating ? '새 채널' : '채널을 선택하세요'}</h2>
        {(editing || creating) && (
          <div className="space-y-3 text-sm">
            <label className="block">
              채널명
              <input className="field mt-1" data-testid="channel-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="block">
              비율
              <select
                className="field mt-1"
                value={form.aspectRatio}
                onChange={(e) => {
                  const aspectRatio = e.target.value as AspectRatio
                  const size =
                    aspectRatio === '16:9'
                      ? { width: 1280, height: 720 }
                      : aspectRatio === '1:1'
                        ? { width: 1080, height: 1080 }
                        : { width: 1080, height: 1920 }
                  setForm({ ...form, aspectRatio, ...size })
                }}
              >
                <option value="9:16">9:16</option>
                <option value="16:9">16:9</option>
                <option value="1:1">1:1</option>
                <option value="custom">사용자 지정</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label>
                가로
                <input className="field mt-1" type="number" value={form.width} onChange={(e) => setForm({ ...form, width: Number(e.target.value) })} />
              </label>
              <label>
                세로
                <input className="field mt-1" type="number" value={form.height} onChange={(e) => setForm({ ...form, height: Number(e.target.value) })} />
              </label>
            </div>
            <label className="block">
              스타일
              <input className="field mt-1" value={form.style} onChange={(e) => setForm({ ...form, style: e.target.value })} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label>
                기본 텍스트
                <input className="field mt-1" type="color" value={form.defaultTextColor} onChange={(e) => setForm({ ...form, defaultTextColor: e.target.value })} />
              </label>
              <label>
                강조 텍스트
                <input className="field mt-1" type="color" value={form.accentTextColor} onChange={(e) => setForm({ ...form, accentTextColor: e.target.value })} />
              </label>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.strokeEnabled} onChange={(e) => setForm({ ...form, strokeEnabled: e.target.checked })} />
              외곽선
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.shadowEnabled} onChange={(e) => setForm({ ...form, shadowEnabled: e.target.checked })} />
              그림자
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.showEpisode} onChange={(e) => setForm({ ...form, showEpisode: e.target.checked })} />
              회차 표시
            </label>
            <label className="block">
              문구 위치 (상단 기준)
              <input
                className="field mt-1"
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={form.textPositionY}
                onChange={(e) => setForm({ ...form, textPositionY: Number(e.target.value) })}
              />
            </label>
            <button type="button" className="btn btn-primary w-full" data-testid="save-channel" onClick={() => void submit()}>
              저장
            </button>
          </div>
        )}
      </aside>
    </div>
  )
}
