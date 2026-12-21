import { EyeOff, Home, Plus, RotateCcw, Shield, X } from 'lucide-react';
import { getDisplayHost } from '../constants/services';
import type { BrowserTab, ClosedTabItem } from '../types/browser';
import { ScramjetMark, ServiceBrandIcon } from './BrandIcons';

interface MobileTabSheetProps {
  open: boolean;
  tabs: BrowserTab[];
  activeTabId: string;
  panelView: 'browser' | 'apps' | 'kaito-service';
  kaitoServiceMounted: boolean;
  closedTabs: ClosedTabItem[];
  cloaked: boolean;
  onClose: () => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onSelectKaitoService: () => void;
  onCloseKaitoService: () => void;
  onNewTab: (isPrivate?: boolean) => void;
  onRestoreClosedTab: (closedId?: string) => void;
  onToggleCloak: () => void;
}

export function MobileTabSheet({
  open,
  tabs,
  activeTabId,
  panelView,
  kaitoServiceMounted,
  closedTabs,
  cloaked,
  onClose,
  onSelectTab,
  onCloseTab,
  onSelectKaitoService,
  onCloseKaitoService,
  onNewTab,
  onRestoreClosedTab,
  onToggleCloak,
}: MobileTabSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end md:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="タブ一覧"
    >
      <button
        type="button"
        aria-label="タブ一覧を閉じる"
        onClick={onClose}
        className="absolute inset-0 bg-black/75"
      />
      <div className="kaito-surface-strong relative z-10 flex max-h-[82vh] flex-col rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-between border-b border-blue-500/20 px-4 py-3">
          <span className="font-display text-sm font-semibold text-white">
            タブ（{tabs.length + (kaitoServiceMounted ? 1 : 0)}）
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCloak}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                cloaked
                  ? 'border-[#3B82F6] bg-[#2563EB]/25 text-white'
                  : 'border-blue-500/25 bg-[#0A101D] text-[#60A5FA]'
              }`}
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              {cloaked ? '偽装中' : '偽装'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#2563EB]/20 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3 scram-scroll">
          {tabs.map((tab) => {
            const isActive = panelView === 'browser' && tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${
                  isActive
                    ? 'border-[#3B82F6]/60 bg-[#2563EB]/15'
                    : 'border-blue-500/20 bg-[#0A101D]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab(tab.id);
                    onClose();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span className="shrink-0 text-[#60A5FA]">
                    {tab.isPrivate ? (
                      <EyeOff className="h-4 w-4 text-sky-300" aria-hidden="true" />
                    ) : tab.serviceId ? (
                      <ServiceBrandIcon id={tab.serviceId} className="h-4 w-4" />
                    ) : (
                      <Home className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-white">{tab.title}</span>
                      {tab.isPrivate && (
                        <span className="shrink-0 text-[10px] text-sky-300">履歴なし</span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[10px] text-[#60A5FA]/70">
                      {tab.url ? getDisplayHost(tab.url) : 'スタートページ'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onCloseTab(tab.id)}
                  aria-label={`${tab.title} を閉じる`}
                  className="shrink-0 rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#2563EB]/20 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}

          {kaitoServiceMounted && (
            <div
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${
                panelView === 'kaito-service'
                  ? 'border-[#3B82F6]/60 bg-[#2563EB]/15'
                  : 'border-blue-500/20 bg-[#0A101D]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelectKaitoService();
                  onClose();
                }}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <ScramjetMark className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white">海斗サービス</div>
                  <div className="text-[10px] text-[#60A5FA]/75">バックグラウンド動作中</div>
                </div>
              </button>
              <button
                type="button"
                onClick={onCloseKaitoService}
                aria-label="海斗サービスを閉じる"
                className="shrink-0 rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#2563EB]/20 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {closedTabs.length > 0 && (
            <div className="mt-4 border-t border-blue-500/15 pt-3">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-[11px] font-medium text-[#94A3B8]">最近閉じたタブ</span>
                <button
                  type="button"
                  onClick={() => {
                    onRestoreClosedTab();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#60A5FA]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  1件復元
                </button>
              </div>
              <div className="space-y-1">
                {closedTabs.slice(0, 5).map((ct) => (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => {
                      onRestoreClosedTab(ct.id);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg bg-[#0A101D]/70 px-3 py-2 text-left text-xs text-[#CBD5E1] hover:bg-[#2563EB]/15"
                  >
                    <span className="truncate">{ct.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-[#60A5FA]/70">
                      {getDisplayHost(ct.url)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-white/10 px-3 py-3">
          <button
            type="button"
            onClick={() => {
              onNewTab(false);
              onClose();
            }}
            className="kaito-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            新しいタブ
          </button>
          <button
            type="button"
            onClick={() => {
              onNewTab(true);
              onClose();
            }}
            className="kaito-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold text-[#93C5FD]"
          >
            <EyeOff className="h-4 w-4" aria-hidden="true" />
            履歴なしタブ
          </button>
        </div>
      </div>
    </div>
  );
}
