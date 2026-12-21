import { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`kaito-btn-primary inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl font-semibold ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        アプリを追加
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`kaito-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl font-medium text-[#93C5FD] hover:text-white ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
          }`}
        >
          <Share className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ホーム画面に追加
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="ホーム画面に追加する方法"
          >
            <div className="kaito-surface-strong w-full max-w-sm rounded-2xl border p-5 text-white">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold">ホーム画面に追加</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="閉じる"
                  className="rounded-lg p-1 text-[#94A3B8] hover:bg-[#2563EB]/20 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-[#CBD5E1]">
                <li>1. Safari 下部の「共有」ボタンをタップします。</li>
                <li>2. 一覧から「ホーム画面に追加」を選択します。</li>
                <li>3. 右上の「追加」を押すとアプリ風に起動できます。</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
              >
                閉じる
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 left-3 z-40 flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-950/95 px-3 py-1.5 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md md:bottom-4 md:left-4"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
      オフラインです — キャッシュのみ利用可能
    </div>
  );
}
