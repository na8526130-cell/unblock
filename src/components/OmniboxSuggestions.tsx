import { Bookmark, Clock, Compass, Globe, Search } from 'lucide-react';
import { getDisplayHost } from '../constants/services';
import type { ServiceId } from '../types/browser';

export interface OmniboxSuggestionItem {
  id: string;
  kind: 'service' | 'custom' | 'bookmark' | 'history' | 'search';
  title: string;
  subtitle: string;
  url: string;
  serviceId?: ServiceId;
}

interface OmniboxSuggestionsProps {
  items: OmniboxSuggestionItem[];
  activeIndex: number;
  onSelect: (item: OmniboxSuggestionItem) => void;
  onHover: (index: number) => void;
}

const KIND_LABELS: Record<OmniboxSuggestionItem['kind'], string> = {
  service: 'サービス',
  custom: 'カスタム',
  bookmark: 'ブックマーク',
  history: '履歴',
  search: '検索',
};

export function OmniboxSuggestions({
  items,
  activeIndex,
  onSelect,
  onHover,
}: OmniboxSuggestionsProps) {
  if (items.length === 0) return null;

  return (
    <ul
      role="listbox"
      aria-label="候補一覧"
      className="kaito-surface-strong absolute top-[calc(100%+6px)] right-0 left-0 z-50 max-h-72 overflow-y-auto rounded-xl border py-1.5 scram-scroll"
    >
      {items.map((item, idx) => {
        const isActive = idx === activeIndex;
        return (
          <li key={item.id} role="option" aria-selected={isActive}>
            <button
              type="button"
              onMouseDown={(e) => {
                // Use onMouseDown so selection fires before input onBlur
                e.preventDefault();
                onSelect(item);
              }}
              onMouseEnter={() => onHover(idx)}
              className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors ${
                isActive ? 'bg-[#2563EB]/25 text-white' : 'text-[#CBD5E1] hover:bg-[#2563EB]/15'
              }`}
            >
              <span className="shrink-0 text-[#60A5FA]">
                {item.kind === 'bookmark' && <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />}
                {item.kind === 'history' && <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                {item.kind === 'service' && <Compass className="h-3.5 w-3.5" aria-hidden="true" />}
                {item.kind === 'custom' && <Globe className="h-3.5 w-3.5" aria-hidden="true" />}
                {item.kind === 'search' && <Search className="h-3.5 w-3.5" aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-white">{item.title}</div>
                <div className="truncate font-mono text-[11px] text-[#60A5FA]/75">
                  {item.kind === 'search' ? item.subtitle : getDisplayHost(item.url)}
                </div>
              </div>
              <span className="shrink-0 text-[10px] text-[#64748B]">
                {KIND_LABELS[item.kind]}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
