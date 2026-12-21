import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Globe, Pencil, Plus, Trash2 } from 'lucide-react';
import { FEATURED_SERVICES, SERVICE_CATEGORIES, getDisplayHost } from '../constants/services';
import {
  KAITO_SERVICE_BASE64_ICON,
  SERVICE_BASE64_ICONS,
} from '../constants/serviceIconsBase64';
import type { ActiveService } from '../kaito-service/KaitoServiceRoot';
import type { CustomSiteItem, ServiceCategory, ServiceId } from '../types/browser';
import { PWAInstallButton } from './PWAControls';

const KAITO_SERVICE_ITEMS: Array<{
  id: ActiveService;
  name: string;
  description: string;
}> = [
  { id: 'kaito-tube', name: '海斗tube', description: '動画検索・再生・高画質プレイヤー' },
  { id: 'kaito-nico', name: '海斗ニコ', description: 'ニコニコ動画統合ビュー' },
  { id: 'iptv', name: 'IPTV', description: 'ライブ配信・チャンネル一覧' },
  { id: 'kaito-music', name: '海斗ミュージック', description: '音楽ストリーミング・プレイリスト' },
  { id: 'kaito-abema', name: '海斗ABEMA', description: 'ABEMA番組・チャンネル視聴' },
];

interface AppsPageProps {
  customSites: CustomSiteItem[];
  onBack: () => void;
  onOpenService: (url: string, serviceId?: ServiceId) => void;
  onOpenServiceNewTab: (url: string, serviceId?: ServiceId) => void;
  onLaunchKaitoService: (app: ActiveService) => void;
  onAddCustomSite: () => void;
  onEditCustomSite: (site: CustomSiteItem) => void;
  onDeleteCustomSite: (id: string) => void;
}

export function AppsPage({
  customSites,
  onBack,
  onOpenService,
  onOpenServiceNewTab,
  onLaunchKaitoService,
  onAddCustomSite,
  onEditCustomSite,
  onDeleteCustomSite,
}: AppsPageProps) {
  const [category, setCategory] = useState<'all' | ServiceCategory>('all');

  const visibleServices =
    category === 'all'
      ? FEATURED_SERVICES
      : FEATURED_SERVICES.filter((s) => s.category === category);

  const visibleCustomSites =
    category === 'all'
      ? customSites
      : customSites.filter((s) => s.category === category);

  return (
    <div className="kaito-ambient h-full w-full overflow-y-auto scram-scroll">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 md:py-12">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="kaito-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#93C5FD]" aria-hidden="true" />
              戻る
            </button>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              アプリ
            </h1>
            <span className="text-xs text-[#64748B] tabular-nums">
              全 {FEATURED_SERVICES.length + customSites.length} サービス
            </span>
            <PWAInstallButton compact />
          </div>

          <div
            className="kaito-surface flex items-center gap-1 overflow-x-auto rounded-xl p-1"
            role="tablist"
            aria-label="カテゴリ絞り込み"
          >
            {SERVICE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={category === cat.id}
                onClick={() => setCategory(cat.id)}
                className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  category === cat.id
                    ? 'kaito-btn-primary'
                    : 'text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* All Built-in Services List with Base64 <img> icons & launch buttons */}
        <section className="mt-8" aria-labelledby="all-apps-heading">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="all-apps-heading" className="text-sm font-semibold text-white">
              サイト一覧
            </h2>
            <button
              type="button"
              onClick={onAddCustomSite}
              className="kaito-btn inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium text-[#93C5FD] hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              カスタムサイト追加
            </button>
          </div>

          <ul className="kaito-surface divide-y divide-white/10 overflow-hidden rounded-2xl">
            {visibleServices.map((service) => (
              <li
                key={service.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-[#2563EB]/[0.08]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <img
                    src={SERVICE_BASE64_ICONS[service.id]}
                    alt={service.name}
                    width={44}
                    height={44}
                    className="h-11 w-11 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-sm font-semibold text-white">
                        {service.name}
                      </span>
                      {service.altName && (
                        <span className="text-xs text-[#64748B]">{service.altName}</span>
                      )}
                      <span className="hidden font-mono text-[11px] text-[#60A5FA]/75 sm:inline">
                        {service.displayHost}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#94A3B8]">
                      {service.description}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenService(service.url, service.id)}
                    className="kaito-btn-primary whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    開く
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenServiceNewTab(service.url, service.id)}
                    title={`${service.name} を新しいタブで開く`}
                    aria-label={`${service.name} を新しいタブで開く`}
                    className="kaito-btn inline-flex h-8 w-8 items-center justify-center rounded-xl text-[#93C5FD] hover:text-white"
                  >
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}

            {visibleCustomSites.map((site) => (
              <li
                key={site.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-[#2563EB]/[0.08]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-blue-500/35 bg-[#070D19] text-[#60A5FA]">
                    <Globe className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-sm font-semibold text-white">
                        {site.name}
                      </span>
                      <span className="text-[10px] text-[#60A5FA]/80">カスタム</span>
                      <span className="hidden font-mono text-[11px] text-[#60A5FA]/75 sm:inline">
                        {getDisplayHost(site.url)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#94A3B8]">
                      {site.description || '追加したカスタムサイト'}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onEditCustomSite(site)}
                    aria-label={`${site.name} を編集`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/20 bg-[#05070A] text-[#94A3B8] hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCustomSite(site.id)}
                    aria-label={`${site.name} を削除`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/20 bg-[#05070A] text-rose-400 hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenService(site.url)}
                    className="whitespace-nowrap rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                  >
                    開く
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* 海斗サービス */}
        <section className="mt-10" aria-labelledby="kaito-service-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src={KAITO_SERVICE_BASE64_ICON}
                alt="海斗サービス"
                width={36}
                height={36}
                className="h-9 w-9 shrink-0 rounded-lg"
              />
              <h2 id="kaito-service-heading" className="font-display text-sm font-semibold text-white">
                海斗サービス
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onLaunchKaitoService('kaito-tube')}
              className="kaito-btn-primary whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold"
            >
              海斗サービスを開く
            </button>
          </div>

          <ul className="kaito-surface divide-y divide-white/10 overflow-hidden rounded-2xl">
            {KAITO_SERVICE_ITEMS.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-white/[0.06]"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white">{item.name}</div>
                  <p className="mt-0.5 text-xs text-[#94A3B8]">{item.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchKaitoService(item.id)}
                  className="kaito-btn shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold text-[#93C5FD] hover:text-white"
                >
                  開く
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
