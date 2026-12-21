import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { resolveInputToUrl, validateExternalHttpUrl } from '../constants/services';
import type { CustomSiteItem, SearchEngineId, ServiceCategory } from '../types/browser';

interface CustomSiteModalProps {
  open: boolean;
  editingSite: CustomSiteItem | null;
  searchEngine: SearchEngineId;
  onClose: () => void;
  onSave: (site: {
    id?: string;
    name: string;
    url: string;
    description: string;
    category: ServiceCategory;
    pinned: boolean;
  }) => void;
}

export function CustomSiteModal({
  open,
  editingSite,
  searchEngine,
  onClose,
  onSave,
}: CustomSiteModalProps) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ServiceCategory>('info');
  const [pinned, setPinned] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (editingSite) {
        setName(editingSite.name);
        setUrl(editingSite.url);
        setDescription(editingSite.description);
        setCategory(editingSite.category);
        setPinned(editingSite.pinned);
      } else {
        setName('');
        setUrl('');
        setDescription('');
        setCategory('info');
        setPinned(true);
      }
      setError(null);
    }
  }, [open, editingSite]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('サイト名を入力してください。');
      return;
    }

    const resolved = resolveInputToUrl(url, searchEngine);
    const safeUrl = resolved ? validateExternalHttpUrl(resolved) : null;
    if (!safeUrl || (!/^https?:\/\//i.test(url.trim()) && !url.includes('.'))) {
      setError('https:// から始まるURLまたは有効なドメインを入力してください。');
      return;
    }

    onSave({
      id: editingSite?.id,
      name: trimmedName.slice(0, 40),
      url: safeUrl,
      description: description.trim().slice(0, 120),
      category,
      pinned,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingSite ? 'カスタムサイトを編集' : 'カスタムサイトを追加'}
    >
      <div className="kaito-surface-strong w-full max-w-md rounded-2xl border p-5 text-white">
        <div className="flex items-center justify-between border-b border-blue-500/15 pb-3">
          <h2 className="font-display text-base font-semibold">
            {editingSite ? 'サイトを編集' : 'サイトを追加'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-lg p-1 text-[#94A3B8] hover:bg-[#2563EB]/20 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label htmlFor="cs-name" className="block text-xs font-medium text-[#CBD5E1]">
              サイト名
            </label>
            <input
              id="cs-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例: NHKニュース"
              maxLength={40}
              className="mt-1 w-full rounded-lg border border-blue-500/25 bg-[#05070A] px-3 py-2 text-xs text-white placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="cs-url" className="block text-xs font-medium text-[#CBD5E1]">
              URL
            </label>
            <input
              id="cs-url"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="mt-1 w-full rounded-lg border border-blue-500/25 bg-[#05070A] px-3 py-2 font-mono text-xs text-white placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="cs-desc" className="block text-xs font-medium text-[#CBD5E1]">
              メモ（任意）
            </label>
            <input
              id="cs-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="例: 毎日チェックするニュース"
              maxLength={120}
              className="mt-1 w-full rounded-lg border border-blue-500/25 bg-[#05070A] px-3 py-2 text-xs text-white placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#CBD5E1]">カテゴリ</span>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-lg border border-blue-500/20 bg-[#05070A] p-1">
              {([
                { id: 'sns', label: 'SNS・チャット' },
                { id: 'media', label: '動画・音楽' },
                { id: 'info', label: '情報・漫画' },
              ] as Array<{ id: ServiceCategory; label: string }>).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategory(opt.id)}
                  className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
                    category === opt.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs text-[#CBD5E1]">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="accent-[#2563EB]"
            />
            上部クイックバーにピン留めする
          </label>

          {error && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="kaito-btn rounded-lg px-3.5 py-2 text-xs font-medium text-[#CBD5E1]"
            >
              キャンセル
            </button>
            <button
              type="submit"
              className="kaito-btn-primary rounded-lg px-4 py-2 text-xs font-semibold"
            >
              保存
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
