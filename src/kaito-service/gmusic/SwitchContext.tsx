import React, { createContext, useContext } from 'react';
import type { ActiveService } from '../App';

interface GmusicSwitchCtx {
  activeApp: ActiveService;
  onSwitchApp: (app: ActiveService) => void;
}

export const GmusicSwitchContext = createContext<GmusicSwitchCtx>({
  activeApp: 'kaito-music',
  onSwitchApp: () => {},
});

export const GmusicServiceSelect: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { activeApp, onSwitchApp } = useContext(GmusicSwitchContext);
  return (
    <select
      aria-label="サービス切り替え"
      value={activeApp}
      onChange={(e) => onSwitchApp(e.target.value as ActiveService)}
      className={`${
        compact ? 'h-7 px-1.5 text-[11px]' : 'h-8 px-2 text-xs'
      } rounded-lg bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-700/80 font-bold text-neutral-100 outline-none cursor-pointer shrink-0 transition-colors`}
    >
      <option value="kaito-tube" className="bg-neutral-900">海斗tube</option>
      <option value="kaito-nico" className="bg-neutral-900">kaito-nico</option>
      <option value="iptv" className="bg-neutral-900">IPTV</option>
      <option value="kaito-music" className="bg-neutral-900">kaito-music</option>
      <option value="kaito-abema" className="bg-neutral-900">kaito-abema</option>
    </select>
  );
};
