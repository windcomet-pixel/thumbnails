import { useState } from 'react'
import { deleteFont, saveFontAsset } from '../db/assets'
import { patchSettings } from '../db/repository'
import { downloadBlob } from '../lib/download'
import { exportBackupZip, readBackupZip, restoreBackupZip } from '../lib/backup'
import { useAppStore } from '../stores/appStore'
import type { ExportFormat } from '../types/models'

export function SettingsPage() {
  const { settings, fonts, refresh } = useAppStore()
  const [message, setMessage] = useState('')
  const [pendingRestore, setPendingRestore] = useState<File | null>(null)
  const [restoreSummary, setRestoreSummary] = useState('')
  if (!settings) return null

  return (
    <div className="h-full overflow-auto p-8">
      <h1 className="mb-6 text-2xl font-semibold">설정</h1>
      <div className="grid max-w-4xl gap-4">
        <div className="space-y-4 rounded-xl border border-line bg-panel p-5">
          <label className="block text-sm">
            기본 내보내기 형식
            <select
              className="field mt-1"
              data-testid="settings-export-format"
              value={settings.exportFormat}
              onChange={(e) => void patchSettings({ exportFormat: e.target.value as ExportFormat }).then(() => refresh())}
            >
              <option value="png">PNG</option>
              <option value="jpg">JPG</option>
              <option value="webp">WEBP</option>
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
          <label className="block text-sm">
            WEBP 품질 ({Math.round((settings.webpQuality ?? 0.9) * 100)}%)
            <input
              className="mt-2 w-full"
              type="range"
              min={0.5}
              max={1}
              step={0.01}
              data-testid="settings-webp-quality"
              value={settings.webpQuality ?? 0.9}
              onChange={(e) => void patchSettings({ webpQuality: Number(e.target.value) }).then(() => refresh())}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              data-testid="settings-autosave"
              checked={settings.autosaveEnabled ?? true}
              onChange={(e) => void patchSettings({ autosaveEnabled: e.target.checked }).then(() => refresh())}
            />
            편집이 멈추면 자동 저장
          </label>
          <p className="text-sm text-muted">
            데이터는 이 브라우저의 IndexedDB에만 저장됩니다. 클라우드, AI, 유튜브 연동은 이후 단계에서 다룹니다.
          </p>
        </div>

        <div className="space-y-3 rounded-xl border border-line bg-panel p-5">
          <h2 className="font-medium">사용자 폰트</h2>
          <p className="text-sm text-muted">
            기본 제공 폰트는 SIL Open Font License 등으로 재배포가 허용된 글꼴입니다. TTF, OTF, WOFF2 파일을 등록하면 텍스트 속성에서 선택할 수 있습니다.
          </p>
          <label className="btn" data-testid="upload-font">
            폰트 업로드
            <input
              type="file"
              accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2"
              hidden
              data-testid="font-input"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (!file) return
                void saveFontAsset(file)
                  .then(() => refresh())
                  .then(() => setMessage(`${file.name} 폰트를 등록했습니다.`))
                  .catch((error: unknown) => setMessage(error instanceof Error ? error.message : '폰트 등록에 실패했습니다.'))
              }}
            />
          </label>
          <div className="space-y-2">
            {fonts.map((font) => (
              <div key={font.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-sm" data-testid={`font-${font.family}`}>
                <span>
                  {font.family} · {font.source === 'builtin' ? '기본' : font.fileName ?? '사용자'}
                </span>
                {font.source === 'user' && (
                  <button type="button" className="btn text-xs" onClick={() => void deleteFont(font.id).then(() => refresh())}>
                    삭제
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-line bg-panel p-5">
          <h2 className="font-medium">전체 백업 및 복원</h2>
          <p className="text-sm text-muted">채널, 프로젝트, 템플릿, 이미지, 폰트, 설정을 버전 정보가 있는 ZIP으로 저장합니다.</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary"
              data-testid="export-backup"
              onClick={() => {
                void exportBackupZip()
                  .then((blob) => {
                    downloadBlob(blob, `heums-backup-${new Date().toISOString().slice(0, 10)}.zip`)
                    setMessage('백업 ZIP을 저장했습니다.')
                  })
                  .catch((error: unknown) => setMessage(error instanceof Error ? error.message : '백업에 실패했습니다.'))
              }}
            >
              백업 내보내기
            </button>
            <label className="btn" data-testid="import-backup">
              백업 가져오기
              <input
                type="file"
                accept=".zip,application/zip"
                hidden
                data-testid="backup-input"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  void readBackupZip(file)
                    .then(({ preview }) => {
                      setPendingRestore(file)
                      setRestoreSummary(
                        `채널 ${preview.manifest.counts.channels} · 프로젝트 ${preview.manifest.counts.projects} · 템플릿 ${preview.manifest.counts.templates} · 이미지 ${preview.manifest.counts.assets} · 폰트 ${preview.manifest.counts.fonts}`,
                      )
                    })
                    .catch((error: unknown) => {
                      setPendingRestore(null)
                      setMessage(error instanceof Error ? error.message : '백업 파일을 확인할 수 없습니다.')
                    })
                }}
              />
            </label>
          </div>
          {message && <p className="text-sm text-muted" data-testid="settings-message">{message}</p>}
        </div>
      </div>

      {pendingRestore && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/70">
          <div className="w-[460px] rounded-xl border border-line bg-panel p-5" data-testid="restore-confirm">
            <h3 className="text-lg font-medium">백업을 복원할까요?</h3>
            <p className="mt-2 text-sm text-muted">현재 브라우저 데이터는 백업 내용으로 덮어씁니다.</p>
            <p className="mt-2 text-sm">{restoreSummary}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn" data-testid="restore-cancel" onClick={() => setPendingRestore(null)}>
                취소
              </button>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="restore-confirm-button"
                onClick={() => {
                  void restoreBackupZip(pendingRestore)
                    .then(() => {
                      setPendingRestore(null)
                      window.location.reload()
                    })
                    .catch((error: unknown) => {
                      setPendingRestore(null)
                      setMessage(error instanceof Error ? error.message : '복원에 실패했습니다.')
                    })
                }}
              >
                덮어쓰고 복원
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
