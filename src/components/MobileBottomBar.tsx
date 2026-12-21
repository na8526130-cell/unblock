import { ArrowLeft, Home, Layers, LayoutGrid, Settings } from 'lucide-react';

interface MobileBottomBarProps {
  canGoBack: boolean;
  tabCount: number;
  appsActive: boolean;
  onBack: () => void;
  onHome: () => void;
  onToggleApps: () => void;
  onOpenTabs: () => void;
  onOpenSettings: () => void;
}

export function MobileBottomBar({
  canGoBack,
  tabCount,
  appsActive,
  onBack,
  onHome,
  onToggleApps,
  onOpenTabs,
  onOpenSettings,
}: MobileBottomBarProps) {
  return (
    <nav
      aria-label="モバイルナビゲーション"
      className="kaito-chrome flex shrink-0 items-center justify-around border-t px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <button
        type="button"
        onClick={onBack}
        disabled={!canGoBack}
        aria-label="戻る"
        className="flex h-11 w-14 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] text-[#94A3B8] transition-colors active:bg-[#2563EB]/20 disabled:opacity-35"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        戻る
      </button>

      <button
        type="button"
        onClick={onHome}
        aria-label="ホーム"
        className="flex h-11 w-14 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] text-[#94A3B8] transition-colors active:bg-[#2563EB]/20"
      >
        <Home className="h-4 w-4" aria-hidden="true" />
        ホーム
      </button>

      <button
        type="button"
        onClick={onToggleApps}
        aria-label="アプリ"
        className={`flex h-11 w-14 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] transition-colors active:bg-[#2563EB]/20 ${
          appsActive ? 'text-[#60A5FA]' : 'text-[#94A3B8]'
        }`}
      >
        <LayoutGrid className="h-4 w-4" aria-hidden="true" />
        アプリ
      </button>

      <button
        type="button"
        onClick={onOpenTabs}
        aria-label="タブ一覧"
        className="relative flex h-11 w-14 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] text-[#94A3B8] transition-colors active:bg-[#2563EB]/20"
      >
        <span className="relative">
          <Layers className="h-4 w-4" aria-hidden="true" />
          <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#2563EB] px-1 font-mono text-[9px] font-bold text-white tabular-nums">
            {tabCount}
          </span>
        </span>
        タブ
      </button>

      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="設定"
        className="flex h-11 w-14 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] text-[#94A3B8] transition-colors active:bg-[#2563EB]/20"
      >
        <Settings className="h-4 w-4" aria-hidden="true" />
        設定
      </button>
    </nav>
  );
}
