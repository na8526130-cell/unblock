import { useState } from 'react';
import KaitoTubeApp from './KaitoTubeApp';
import KaitoNicoApp from './nico/KaitoNicoApp';
import IptvApp from './IptvApp';
import KaitoMusicApp from './gmusic/App';
import KaitoAbemaApp from './abema/App';

export type ActiveService = 'kaito-tube' | 'kaito-nico' | 'iptv' | 'kaito-music' | 'kaito-abema';

interface KaitoServiceRootProps {
  initialApp?: ActiveService;
}

export default function KaitoServiceRoot({ initialApp = 'kaito-tube' }: KaitoServiceRootProps) {
  const [activeApp, setActiveApp] = useState<ActiveService>(initialApp);

  if (activeApp === 'kaito-nico') {
    return <KaitoNicoApp activeApp={activeApp} onSwitchApp={setActiveApp} />;
  }
  if (activeApp === 'iptv') {
    return <IptvApp activeApp={activeApp} onSwitchApp={setActiveApp} />;
  }
  if (activeApp === 'kaito-music') {
    return <KaitoMusicApp activeApp={activeApp} onSwitchApp={setActiveApp} />;
  }
  if (activeApp === 'kaito-abema') {
    return <KaitoAbemaApp activeApp={activeApp} onSwitchApp={setActiveApp} />;
  }
  return <KaitoTubeApp activeApp={activeApp} onSwitchApp={setActiveApp} />;
}
