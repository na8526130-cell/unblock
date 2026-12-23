import { useRef, useState, useEffect, type ChangeEvent } from 'react';
import {
  Activity,
  Check,
  Download,
  Palette,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CLOAK_PRESETS,
  DEFAULT_SETTINGS,
  DESIGN_THEMES,
  PUBLIC_WISP_URL,
  SEARCH_ENGINES,
  getBuiltinWispUrl,
  normalizeWispUrl,
  resolveActiveWispUrl,
  validateBackupPayload,
} from '../constants/services';
import { testWispConnection } from '../lib/scramjetClient';
import type {
  BackupPayload,
  BrowserSettings,
  CloakPresetId,
  DesignThemeId,
  SearchEngineId,
  TransportKind,
} from '../types/browser';
import { PWAInstallButton } from './PWAControls';

interface SettingsDrawerProps {
  open: boolean;
  settings: BrowserSettings;
  closedTabsCount: number;
  onClose: () => void;
  onSaveSettings: (next: BrowserSettings) => Promise<void> | void;
  onClearCookies: () => Promise<void>;
  onClearHistory: () => void;
  onRestoreClosedTab: () => void;
  onExportBackup: () => void;
  onImportBackup: (payload: BackupPayload) => void;
  onRemoveHostTransport: (host: string) => void;
  onChangeDesignTheme: (theme: DesignThemeId) => void;
}

export function SettingsDrawer({
  open,
  settings,
  closedTabsCount,
  onClose,
  onSaveSettings,
  onClearCookies,
  onClearHistory,
  onRestoreClosedTab,
  onExportBackup,
  onImportBackup,
  onRemoveHostTransport,
  onChangeDesignTheme,
}: SettingsDrawerProps) {
  const [draft, setDraft] = useState<BrowserSettings>(settings);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [cookiesCleared, setCookiesCleared] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [testingWisp, setTestingWisp] = useState(false);
  const [wispTestStatus, setWispTestStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setValidationError(null);
      setSavedNotice(false);
      setCookiesCleared(false);
      setConfirmReset(false);
      setImportNotice(null);
      setWispTestStatus(null);
    }
  }, [open, settings]);

  if (!open) return null;

  const builtinUrl = getBuiltinWispUrl();
  const isVercelHost = window.location.hostname.endsWith('.vercel.app');
  const hostEntries = Object.entries(settings.hostTransports);

  const handleTestWisp = async () => {
    setWispTestStatus(null);
    let targetUrl = resolveActiveWispUrl(draft);
    if (draft.wispMode === 'custom') {
      const normalized = normalizeWispUrl(draft.customWispUrl);
      if (!normalized) {
        setWispTestStatus({
          ok: false,
          message: 'ws:// または wss:// から始まる有効な URL を入力してください。',
        });
        return;
      }
      targetUrl = normalized;
    }

    setTestingWisp(true);
    const res = await testWispConnection(targetUrl, 4500);
    setTestingWisp(false);
    if (res.ok) {
      setWispTestStatus({
        ok: true,
        message: `接続OK（${res.latencyMs ?? 0}ms）— ${targetUrl}`,
      });
    } else {
      setWispTestStatus({
        ok: false,
        message: `${res.error ?? '接続失敗'} — ${targetUrl}`,
      });
    }
  };

  const handleSave = async () => {
    setValidationError(null);
    let nextDraft = draft;
    if (draft.wispMode === 'custom') {
      const normalized = normalizeWispUrl(draft.customWispUrl);
      if (!normalized) {
        setValidationError('ws:// または wss:// から始まる有効な Wisp URL を入力してください。');
        return;
      }
      nextDraft = { ...draft, customWispUrl: normalized };
    }

    setSaving(true);
    try {
      await onSaveSettings(nextDraft);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2200);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : '設定の適用に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const handleClearCookies = async () => {
    await onClearCookies();
    setCookiesCleared(true);
    window.setTimeout(() => setCookiesCleared(false), 2200);
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setDraft(DEFAULT_SETTINGS);
    setConfirmReset(false);
    setValidationError(null);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportNotice(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validated = validateBackupPayload(parsed);
      if (!validated) {
        setValidationError('バックアップファイルの形式が正しくありません。');
        return;
      }
      onImportBackup(validated);
      setDraft(validated.settings);
      setImportNotice(
        `読み込み完了（ブックマーク ${validated.bookmarks.length}件・カスタム ${validated.customSites.length}件）`,
      );
    } catch {
      setValidationError('JSONファイルの読み込みに失敗しました。');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="設定">
      <button
        type="button"
        aria-label="設定を閉じる"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 transition-opacity"
      />
      <aside className="kaito-surface-strong relative z-10 flex h-full w-full max-w-md flex-col border-l">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-white">接続とブラウザ設定</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="kaito-btn rounded-xl p-1.5 text-[#CBD5E1] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6 scram-scroll">
          {/* Design Theme (live switchable) */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[#93C5FD]" aria-hidden="true" />
              <h3 className="text-sm font-medium text-white">デザインテーマ</h3>
            </div>
            <p className="text-xs text-[#94A3B8]">
              タップするだけでアプリ全体の透明感とデザインを切り替えられます。
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(DESIGN_THEMES) as DesignThemeId[]).map((id) => {
                const theme = DESIGN_THEMES[id];
                const isSelected = draft.designTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setDraft((d) => ({ ...d, designTheme: id }));
                      onChangeDesignTheme(id);
                    }}
                    className={`group rounded-xl border p-2.5 text-left transition-all ${
                      isSelected
                        ? 'border-[#60A5FA] bg-[#2563EB]/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                        : 'kaito-btn'
                    }`}
                  >
                    <div
                      className="mb-2 h-8 w-full rounded-lg border border-white/20"
                      style={{ background: theme.preview }}
                      aria-hidden="true"
                    />
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-white">{theme.label}</span>
                      {isSelected && <Check className="h-3.5 w-3.5 text-[#93C5FD]" aria-hidden="true" />}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-snug text-[#94A3B8]">
                      {theme.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Wisp Endpoint */}
          <section className="space-y-3 border-t border-white/10 pt-6">
            <div>
              <h3 className="text-sm font-medium text-white">Wisp サーバー</h3>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Scramjet が通信を中継する WebSocket エンドポイントを選択します。
              </p>
            </div>

            <div className="space-y-2">
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-blue-500/20 bg-[#0B1220] p-3 transition-colors hover:border-[#3B82F6]/50">
                <input
                  type="radio"
                  name="wispMode"
                  checked={draft.wispMode === 'builtin'}
                  onChange={() => setDraft((d) => ({ ...d, wispMode: 'builtin' }))}
                  className="mt-0.5 accent-[#2563EB]"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white">
                    {isVercelHost ? '内蔵サーバー（Vercel では非対応）' : '内蔵サーバー（推奨）'}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-[#60A5FA]/80">
                    {builtinUrl}
                  </div>
                  {isVercelHost ? (
                    <div className="mt-1 text-[11px] text-amber-300/90">
                      Vercel では WebSocket 中継が動かないため、自動切替時は公開 Wisp を優先します。
                    </div>
                  ) : null}
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-blue-500/20 bg-[#0B1220] p-3 transition-colors hover:border-[#3B82F6]/50">
                <input
                  type="radio"
                  name="wispMode"
                  checked={draft.wispMode === 'public'}
                  onChange={() => setDraft((d) => ({ ...d, wispMode: 'public' }))}
                  className="mt-0.5 accent-[#2563EB]"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white">MercuryWorkshop 公開Wisp</div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-[#60A5FA]/80">
                    {PUBLIC_WISP_URL}
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-blue-500/20 bg-[#0B1220] p-3 transition-colors hover:border-[#3B82F6]/50">
                <input
                  type="radio"
                  name="wispMode"
                  checked={draft.wispMode === 'custom'}
                  onChange={() => setDraft((d) => ({ ...d, wispMode: 'custom' }))}
                  className="mt-0.5 accent-[#2563EB]"
                />
                <div className="w-full min-w-0">
                  <div className="text-xs font-medium text-white">カスタム Wisp URL</div>
                  <input
                    type="text"
                    value={draft.customWispUrl}
                    onFocus={() => setDraft((d) => ({ ...d, wispMode: 'custom' }))}
                    onChange={(e) => {
                      setDraft((d) => ({
                        ...d,
                        wispMode: 'custom',
                        customWispUrl: e.target.value,
                      }));
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="wss://example.com/wisp/"
                    className="mt-2 w-full rounded-md border border-blue-500/25 bg-[#05070A] px-3 py-1.5 font-mono text-xs text-white placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
              </label>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void handleTestWisp()}
                disabled={testingWisp}
                className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-blue-500/30 bg-[#0B1220] px-3 py-1.5 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#2563EB]/20 hover:text-white disabled:opacity-50"
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                {testingWisp ? '疎通確認中...' : '選択中の Wisp を接続テスト'}
              </button>
              {wispTestStatus ? (
                <div
                  className={`rounded-lg border px-3 py-2 text-[11px] break-all ${
                    wispTestStatus.ok
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  {wispTestStatus.message}
                </div>
              ) : null}
            </div>
          </section>

          {/* Transport & Auto-Fallback */}
          <section className="space-y-3 border-t border-blue-500/15 pt-6">
            <div>
              <h3 className="text-sm font-medium text-white">トランスポートと自動切替</h3>
              <p className="mt-1 text-xs text-[#94A3B8]">
                サイトとの互換性や速度に応じて切り替えられます。
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-blue-500/20 bg-[#05070A] p-1">
              {([
                { id: 'epoxy', label: 'Epoxy', desc: 'E2E 暗号化 TLS' },
                { id: 'libcurl', label: 'libcurl', desc: '互換性重視' },
              ] as Array<{ id: TransportKind; label: string; desc: string }>).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, transport: opt.id }))}
                  className={`rounded-md px-3 py-2 text-left transition-colors ${
                    draft.transport === opt.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div
                    className={`mt-0.5 text-[11px] ${
                      draft.transport === opt.id ? 'text-blue-100' : 'text-[#64748B]'
                    }`}
                  >
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-blue-500/15 bg-[#0B1220] px-3 py-2.5 text-xs text-[#E2E8F0]">
              <span>失敗時に Wisp / トランスポートを自動切替</span>
              <input
                type="checkbox"
                checked={draft.autoFallback}
                onChange={(e) => setDraft((d) => ({ ...d, autoFallback: e.target.checked }))}
                className="accent-[#2563EB]"
              />
            </label>

            {hostEntries.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-medium text-[#94A3B8]">
                  サイト別トランスポート記憶
                </div>
                <ul className="divide-y divide-blue-500/10 rounded-lg border border-blue-500/15 bg-[#0B1220]">
                  {hostEntries.map(([host, tr]) => (
                    <li key={host} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <span className="truncate font-mono text-[#CBD5E1]">{host}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[11px] text-[#60A5FA]">
                          {tr === 'epoxy' ? 'Epoxy' : 'libcurl'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveHostTransport(host)}
                          aria-label={`${host} の記憶を削除`}
                          className="rounded p-1 text-[#64748B] hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Tabs & Session Restore */}
          <section className="space-y-3 border-t border-blue-500/15 pt-6">
            <h3 className="text-sm font-medium text-white">タブ・セッション</h3>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-blue-500/15 bg-[#0B1220] px-3 py-2.5 text-xs text-[#E2E8F0]">
              <span>次回アクセス時に開いていたタブを復元</span>
              <input
                type="checkbox"
                checked={draft.restoreTabsOnBoot}
                onChange={(e) => setDraft((d) => ({ ...d, restoreTabsOnBoot: e.target.checked }))}
                className="accent-[#2563EB]"
              />
            </label>
            {closedTabsCount > 0 && (
              <button
                type="button"
                onClick={onRestoreClosedTab}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/25 bg-[#0B1220] px-3.5 py-2 text-xs font-medium text-[#60A5FA] hover:bg-[#2563EB]/20 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                閉じたタブを復元（残り {closedTabsCount} 件）
              </button>
            )}
          </section>

          {/* Cloak / Privacy */}
          <section className="space-y-3 border-t border-blue-500/15 pt-6">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
              <h3 className="text-sm font-medium text-white">画面カモフラージュ</h3>
            </div>
            <p className="text-xs text-[#94A3B8]">
              タブのタイトルとアイコンを別サイト風に切り替えます（Alt + X でも即座に切替可能）。
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(CLOAK_PRESETS) as CloakPresetId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, cloakPreset: id }))}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                    draft.cloakPreset === id
                      ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                      : 'border-blue-500/20 bg-[#0B1220] text-[#CBD5E1] hover:border-[#3B82F6]/50'
                  }`}
                >
                  {CLOAK_PRESETS[id].label}
                </button>
              ))}
            </div>
          </section>

          {/* Search Engine */}
          <section className="space-y-3 border-t border-blue-500/15 pt-6">
            <h3 className="text-sm font-medium text-white">検索エンジン</h3>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-blue-500/20 bg-[#05070A] p-1">
              {(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, searchEngine: id }))}
                  className={`whitespace-nowrap rounded-md px-2 py-2 text-xs font-medium transition-colors ${
                    draft.searchEngine === id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {SEARCH_ENGINES[id].label}
                </button>
              ))}
            </div>
          </section>

          {/* PWA Install */}
          <section className="space-y-2.5 border-t border-blue-500/15 pt-6">
            <h3 className="text-sm font-medium text-white">ホーム画面に追加（PWA）</h3>
            <p className="text-xs text-[#94A3B8]">
              アプリのように全画面で素早く起動できます。
            </p>
            <PWAInstallButton />
          </section>

          {/* Backup & Data Management */}
          <section className="space-y-3 border-t border-blue-500/15 pt-6">
            <h3 className="text-sm font-medium text-white">データ管理・バックアップ</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-500/25 bg-[#0B1220] px-3 py-2 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#2563EB]/20 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                設定・ブックマーク書き出し
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-500/25 bg-[#0B1220] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-[#2563EB]/20 hover:text-white"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                読み込み
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportFile(e)}
                className="hidden"
              />
            </div>
            {importNotice && (
              <p className="text-xs text-[#60A5FA]">{importNotice}</p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleClearCookies}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-500/20 bg-[#0B1220] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#2563EB]/20"
              >
                {cookiesCleared ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                    Cookie を消去しました
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                    Cookie を消去
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onClearHistory}
                className="whitespace-nowrap rounded-lg border border-blue-500/20 bg-[#0B1220] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#2563EB]/20"
              >
                閲覧履歴を消去
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-500/15 px-3 py-2 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-[#2563EB]/15 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {confirmReset ? 'もう一度押して初期化' : '設定を初期化'}
              </button>
            </div>
          </section>

          {validationError && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200" role="alert">
              {validationError}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 px-6 py-4">
          <span className="text-xs text-[#94A3B8]">
            {savedNotice ? '設定を適用しました。' : '変更後は即座に接続へ反映されます。'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="kaito-btn rounded-xl px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:text-white"
            >
              閉じる
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="kaito-btn-primary whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {saving ? '適用中…' : '保存して適用'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
