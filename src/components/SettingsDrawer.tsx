import { useState, useEffect } from 'react';
import { Check, RotateCcw, Trash2, X } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  PUBLIC_WISP_URL,
  SEARCH_ENGINES,
  getBuiltinWispUrl,
  normalizeWispUrl,
} from '../constants/services';
import type { BrowserSettings, SearchEngineId, TransportKind } from '../types/browser';

interface SettingsDrawerProps {
  open: boolean;
  settings: BrowserSettings;
  onClose: () => void;
  onSaveSettings: (next: BrowserSettings) => Promise<void> | void;
  onClearCookies: () => Promise<void>;
  onClearHistory: () => void;
}

export function SettingsDrawer({
  open,
  settings,
  onClose,
  onSaveSettings,
  onClearCookies,
  onClearHistory,
}: SettingsDrawerProps) {
  const [draft, setDraft] = useState<BrowserSettings>(settings);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [cookiesCleared, setCookiesCleared] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setValidationError(null);
      setSavedNotice(false);
      setCookiesCleared(false);
      setConfirmReset(false);
    }
  }, [open, settings]);

  if (!open) return null;

  const builtinUrl = getBuiltinWispUrl();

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

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="設定">
      <button
        type="button"
        aria-label="設定を閉じる"
        onClick={onClose}
        className="absolute inset-0 bg-black/60 transition-opacity"
      />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-white/[0.08] bg-[#12151B] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <h2 className="font-display text-base font-semibold text-[#F0F2F5]">接続とブラウザ設定</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-lg p-1.5 text-[#8F98A8] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6 scram-scroll">
          {/* Wisp Endpoint */}
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-medium text-[#F0F2F5]">Wisp サーバー</h3>
              <p className="mt-1 text-xs text-[#8F98A8]">
                Scramjet が通信を中継する WebSocket エンドポイントを選択します。
              </p>
            </div>

            <div className="space-y-2">
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/[0.08] bg-[#171B23] p-3 transition-colors hover:border-white/[0.16]">
                <input
                  type="radio"
                  name="wispMode"
                  checked={draft.wispMode === 'builtin'}
                  onChange={() => setDraft((d) => ({ ...d, wispMode: 'builtin' }))}
                  className="mt-0.5 accent-[#4F8EF7]"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#F0F2F5]">内蔵サーバー（推奨）</div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-[#7A8394]">
                    {builtinUrl}
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/[0.08] bg-[#171B23] p-3 transition-colors hover:border-white/[0.16]">
                <input
                  type="radio"
                  name="wispMode"
                  checked={draft.wispMode === 'public'}
                  onChange={() => setDraft((d) => ({ ...d, wispMode: 'public' }))}
                  className="mt-0.5 accent-[#4F8EF7]"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#F0F2F5]">MercuryWorkshop 公開Wisp</div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-[#7A8394]">
                    {PUBLIC_WISP_URL}
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/[0.08] bg-[#171B23] p-3 transition-colors hover:border-white/[0.16]">
                <input
                  type="radio"
                  name="wispMode"
                  checked={draft.wispMode === 'custom'}
                  onChange={() => setDraft((d) => ({ ...d, wispMode: 'custom' }))}
                  className="mt-0.5 accent-[#4F8EF7]"
                />
                <div className="w-full min-w-0">
                  <div className="text-xs font-medium text-[#F0F2F5]">カスタム Wisp URL</div>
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
                    className="mt-2 w-full rounded-md border border-white/[0.1] bg-[#0D0F12] px-3 py-1.5 font-mono text-xs text-[#F0F2F5] placeholder-[#6B7484] focus:border-[#4F8EF7] focus:outline-none"
                  />
                </div>
              </label>
            </div>
          </section>

          {/* Transport */}
          <section className="space-y-3 border-t border-white/[0.07] pt-6">
            <div>
              <h3 className="text-sm font-medium text-[#F0F2F5]">トランスポート</h3>
              <p className="mt-1 text-xs text-[#8F98A8]">
                サイトとの互換性や速度に応じて切り替えられます。
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#0D0F12] p-1">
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
                      ? 'bg-[#1D222C] text-[#F0F2F5]'
                      : 'text-[#8F98A8] hover:text-[#D5DAE3]'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="mt-0.5 text-[11px] text-[#7A8394]">{opt.desc}</div>
                </button>
              ))}
            </div>
          </section>

          {/* Search Engine */}
          <section className="space-y-3 border-t border-white/[0.07] pt-6">
            <h3 className="text-sm font-medium text-[#F0F2F5]">検索エンジン</h3>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#0D0F12] p-1">
              {(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, searchEngine: id }))}
                  className={`whitespace-nowrap rounded-md px-2 py-2 text-xs font-medium transition-colors ${
                    draft.searchEngine === id
                      ? 'bg-[#1D222C] text-[#F0F2F5]'
                      : 'text-[#8F98A8] hover:text-[#D5DAE3]'
                  }`}
                >
                  {SEARCH_ENGINES[id].label}
                </button>
              ))}
            </div>
          </section>

          {/* Privacy & Data */}
          <section className="space-y-3 border-t border-white/[0.07] pt-6">
            <h3 className="text-sm font-medium text-[#F0F2F5]">データ管理</h3>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleClearCookies}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.1] bg-[#171B23] px-3.5 py-2 text-xs font-medium text-[#E5E7EB] transition-colors hover:bg-white/[0.08]"
              >
                {cookiesCleared ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    Cookie を消去しました
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5 text-[#8F98A8]" aria-hidden="true" />
                    Cookie を消去
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onClearHistory}
                className="whitespace-nowrap rounded-lg border border-white/[0.1] bg-[#171B23] px-3.5 py-2 text-xs font-medium text-[#E5E7EB] transition-colors hover:bg-white/[0.08]"
              >
                閲覧履歴を消去
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.08] px-3 py-2 text-xs font-medium text-[#8F98A8] transition-colors hover:bg-white/[0.06] hover:text-[#F0F2F5]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {confirmReset ? 'もう一度押して初期化' : '設定を初期化'}
              </button>
            </div>
          </section>

          {validationError && (
            <p className="rounded-lg border border-rose-500/25 bg-rose-500/[0.06] px-3.5 py-2.5 text-xs text-rose-200" role="alert">
              {validationError}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.08] px-6 py-4">
          <span className="text-xs text-[#8F98A8]">
            {savedNotice ? '設定を適用しました。' : '変更後は即座に接続へ反映されます。'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#8F98A8] transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              閉じる
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="whitespace-nowrap rounded-lg bg-[#4F8EF7] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3B7CE8] disabled:opacity-50"
            >
              {saving ? '適用中…' : '保存して適用'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
