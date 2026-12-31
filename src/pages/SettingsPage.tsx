import { patchSettings } from '../db/repository'
import { useAppStore } from '../stores/appStore'

export function SettingsPage() {
  const { settings, refresh } = useAppStore()
  if (!settings) return null

  return (
    <div className="h-full overflow-auto p-8">
      <h1 className="mb-6 text-2xl font-semibold">설정</h1>
      <div className="max-w-lg space-y-4 rounded-xl border border-line bg-panel p-5">
        <label className="block text-sm">
          기본 내보내기 형식
          <select
            className="field mt-1"
            value={settings.exportFormat}
            onChange={(e) => void patchSettings({ exportFormat: e.target.value as 'png' | 'jpg' }).then(() => refresh())}
          >
            <option value="png">PNG</option>
            <option value="jpg">JPG</option>
          </select>
        </label>
        <label className="block text-sm">
          JPG 품질 ({Math.round(settings.jpgQuality * 100)}%)
          <input
            className="mt-2 w-full"
            type="range"
            min={0.5}
            max={1}
            step={0.01}
            value={settings.jpgQuality}
            onChange={(e) => void patchSettings({ jpgQuality: Number(e.target.value) }).then(() => refresh())}
          />
        </label>
        <p className="text-sm text-muted">
          데이터는 이 브라우저의 IndexedDB에만 저장됩니다. 클라우드, AI, 유튜브 연동은 이후 단계에서 다룹니다.
        </p>
      </div>
    </div>
  )
}
