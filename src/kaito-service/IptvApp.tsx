import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertCircle,
  Globe,
  Loader2,
  Radio,
  RefreshCw,
  Search,
  Tv,
} from 'lucide-react';

interface IptvCountry {
  id: string;
  label: string;
  flag: string;
  group: string;
  priority: number;
}

interface IptvChannel {
  id: string;
  name: string;
  logo: string;
  tvgId: string;
  chno: string;
  country: string;
  groupTitle: string;
  geoBlocked: boolean;
  url: string;
  proxyUrl: string;
  preferProxy?: boolean;
  format: 'hls' | 'dash' | 'stream';
}

interface IptvAppProps {
  activeApp: 'kaito-tube' | 'kaito-nico' | 'iptv' | 'kaito-music' | 'kaito-abema';
  onSwitchApp: (app: 'kaito-tube' | 'kaito-nico' | 'iptv' | 'kaito-music' | 'kaito-abema') => void;
}

const logoDataUrlCache = new Map<string, string>();
const logoInFlight = new Map<string, Promise<string>>();

function fetchLogoBase64(rawUrl: string): Promise<string> {
  if (!rawUrl) return Promise.resolve('');
  const cached = logoDataUrlCache.get(rawUrl);
  if (cached !== undefined) return Promise.resolve(cached);
  const existing = logoInFlight.get(rawUrl);
  if (existing) return existing;

  const task = fetch(`/api/thumb-base64?url=${encodeURIComponent(rawUrl)}`)
    .then(async (r) => {
      if (!r.ok) return '';
      const json = await r.json();
      const dataUrl = typeof json?.dataUrl === 'string' && json.dataUrl.startsWith('data:image/')
        ? json.dataUrl
        : '';
      if (dataUrl) logoDataUrlCache.set(rawUrl, dataUrl);
      else logoDataUrlCache.set(rawUrl, '');
      return dataUrl;
    })
    .catch(() => {
      logoDataUrlCache.set(rawUrl, '');
      return '';
    })
    .finally(() => {
      logoInFlight.delete(rawUrl);
    });

  logoInFlight.set(rawUrl, task);
  return task;
}

const LogoBase64Img: React.FC<{ url: string; name: string; className?: string }> = ({
  url,
  name,
  className = 'w-10 h-10',
}) => {
  const [dataUrl, setDataUrl] = useState<string>(() => (url ? logoDataUrlCache.get(url) || '' : ''));

  useEffect(() => {
    if (!url) {
      setDataUrl('');
      return;
    }
    const cached = logoDataUrlCache.get(url);
    if (cached !== undefined) {
      setDataUrl(cached);
      return;
    }
    let alive = true;
    fetchLogoBase64(url).then((res) => {
      if (alive) setDataUrl(res);
    });
    return () => {
      alive = false;
    };
  }, [url]);

  if (!dataUrl) {
    return (
      <div
        className={`${className} rounded-lg bg-[#131a24] border border-white/[0.08] inline-flex items-center justify-center shrink-0 text-[#64748b]`}
        aria-hidden="true"
      >
        <Tv className="w-4 h-4" />
      </div>
    );
  }

  return (
    <div
      className={`${className} rounded-lg bg-white/95 p-1 inline-flex items-center justify-center shrink-0 overflow-hidden`}
    >
      <img
        src={dataUrl}
        alt={name}
        className="w-full h-full object-contain"
        draggable={false}
      />
    </div>
  );
};

export default function IptvApp({ activeApp, onSwitchApp }: IptvAppProps) {
  const [countries, setCountries] = useState<IptvCountry[]>([
    { id: 'japan', label: '日本 (Japan)', flag: '🇯🇵', group: 'アジア', priority: 1 },
  ]);
  const [selectedCountry, setSelectedCountry] = useState<string>('japan');
  const [channels, setChannels] = useState<IptvChannel[]>([]);
  const [unavailableCount, setUnavailableCount] = useState<number>(0);
  const [loadingChannels, setLoadingChannels] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');
  const [filterText, setFilterText] = useState<string>('');

  const [activeChannel, setActiveChannel] = useState<IptvChannel | null>(null);
  const [playbackMode, setPlaybackMode] = useState<'direct' | 'proxy'>('direct');
  const [playerStatus, setPlayerStatus] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle');
  const [playerError, setPlayerError] = useState<string>('');
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const autoFallbackRef = useRef<boolean>(false);
  const playerSectionRef = useRef<HTMLDivElement | null>(null);

  // Set page title while IPTV tab is active
  useEffect(() => {
    document.title = 'IPTV';
  }, []);

  // Load country list (default strictly stays 'japan')
  useEffect(() => {
    let alive = true;
    fetch('/api/iptv/countries')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!alive || !json?.ok || !Array.isArray(json.countries) || json.countries.length === 0) return;
        setCountries(json.countries);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const loadCountryChannels = useCallback(async (countryId: string, refresh = false) => {
    setLoadingChannels(true);
    setLoadError('');
    setChannels([]);
    setUnavailableCount(0);
    setActiveChannel(null);
    setPlayerStatus('idle');
    setPlayerError('');

    try {
      const url = `/api/iptv/channels?country=${encodeURIComponent(countryId)}${refresh ? '&refresh=1' : ''}`;
      const resp = await fetch(url);
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.ok) {
        throw new Error(json?.error || `読み込みに失敗しました (${resp.status})`);
      }
      const list: IptvChannel[] = Array.isArray(json.channels) ? json.channels : [];
      setChannels(list);
      setUnavailableCount(Number(json.unavailableCount || 0));

      if (list.length > 0) {
        const preferred =
          list.find((ch) => ch.format === 'hls' && !ch.geoBlocked) ||
          list.find((ch) => ch.format === 'hls') ||
          list[0];
        autoFallbackRef.current = Boolean(preferred.preferProxy && preferred.proxyUrl);
        setPlaybackMode(preferred.preferProxy && preferred.proxyUrl ? 'proxy' : 'direct');
        setActiveChannel(preferred);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'チャンネル一覧の取得に失敗しました');
    } finally {
      setLoadingChannels(false);
    }
  }, []);

  // Initial load: Japan only. Reload whenever user explicitly changes country.
  useEffect(() => {
    loadCountryChannels(selectedCountry);
  }, [selectedCountry, loadCountryChannels]);

  // Attach HLS / video stream whenever activeChannel, playbackMode, or reloadNonce changes
  useEffect(() => {
    const video = videoRef.current;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (!video || !activeChannel) {
      return;
    }

    video.pause();
    video.removeAttribute('src');
    video.load();

    if (activeChannel.format === 'dash') {
      setPlayerStatus('error');
      setPlayerError('このチャンネルはMPEG-DASH/Smooth Streaming形式のため、ブラウザ標準再生に対応していません。');
      return;
    }

    const srcUrl =
      playbackMode === 'proxy' && activeChannel.proxyUrl
        ? activeChannel.proxyUrl
        : activeChannel.url;

    setPlayerStatus('loading');
    setPlayerError('');

    const tryFallbackToProxy = (reason: string) => {
      if (playbackMode === 'direct' && activeChannel.proxyUrl && !autoFallbackRef.current) {
        autoFallbackRef.current = true;
        setPlaybackMode('proxy');
        return true;
      }
      setPlayerStatus('error');
      setPlayerError(
        activeChannel.geoBlocked
          ? `${reason}（このチャンネルは日本国内IP限定 Ⓖ または配信側の制限により視聴できない場合があります）`
          : reason
      );
      return false;
    };

    const canUseHlsJs = Hls.isSupported() && activeChannel.format !== 'stream';

    if (canUseHlsJs) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        manifestLoadingTimeOut: 12000,
        levelLoadingTimeOut: 12000,
        fragLoadingTimeOut: 15000,
      });
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video
          .play()
          .then(() => setPlayerStatus('playing'))
          .catch(() => setPlayerStatus('playing'));
      });

      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (!data.fatal) return;
        hls.destroy();
        hlsRef.current = null;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          tryFallbackToProxy('ストリームに接続できませんでした。配信元がオフラインまたはアクセス制限中の可能性があります。');
        } else {
          tryFallbackToProxy('映像ストリームのデコードに失敗しました。別のチャンネルをお試しください。');
        }
      });

      hls.loadSource(srcUrl);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl') || activeChannel.format === 'stream') {
      const onLoaded = () => {
        video
          .play()
          .then(() => setPlayerStatus('playing'))
          .catch(() => setPlayerStatus('playing'));
      };
      const onError = () => {
        tryFallbackToProxy('ストリームを再生できませんでした。配信元がオフラインまたはアクセス制限中の可能性があります。');
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
      video.src = srcUrl;
      return () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
      };
    } else {
      setPlayerStatus('error');
      setPlayerError('お使いのブラウザはHLS再生に対応していません。');
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [activeChannel, playbackMode, reloadNonce]);

  const handleSelectChannel = (ch: IptvChannel) => {
    const startProxy = Boolean(ch.preferProxy && ch.proxyUrl);
    autoFallbackRef.current = startProxy;
    setPlaybackMode(startProxy ? 'proxy' : 'direct');
    setActiveChannel(ch);
    setReloadNonce((n) => n + 1);
    if (window.innerWidth < 1024) {
      playerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const currentCountryMeta = useMemo(
    () => countries.find((c) => c.id === selectedCountry) || countries[0],
    [countries, selectedCountry]
  );

  const groupedCountries = useMemo(() => {
    const groups = new Map<string, IptvCountry[]>();
    for (const c of countries) {
      const g = c.group || 'その他';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(c);
    }
    return Array.from(groups.entries());
  }, [countries]);

  const filteredChannels = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        ch.chno.toLowerCase().includes(q) ||
        ch.groupTitle.toLowerCase().includes(q)
    );
  }, [channels, filterText]);

  return (
    <div className="min-h-screen bg-[#0f141b] text-[#f1f5f9] flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 h-14 bg-[#0f141b]/95 backdrop-blur border-b border-white/[0.08] px-3 sm:px-5 flex items-center gap-2.5 sm:gap-3">
        <div className="inline-flex items-center gap-2 shrink-0">
          <span className="w-8 h-8 rounded-lg bg-[#ff7b1c] text-[#111827] inline-flex items-center justify-center shadow-sm">
            <Tv className="w-4.5 h-4.5" />
          </span>
          <span className="text-[18px] font-extrabold tracking-tight text-[#f1f5f9] whitespace-nowrap">
            IPTV
          </span>
        </div>

        <select
          aria-label="サービス切り替え"
          value={activeApp}
          onChange={(e) => onSwitchApp(e.target.value as 'kaito-tube' | 'kaito-nico' | 'iptv' | 'kaito-music' | 'kaito-abema')}
          className="h-9 px-2.5 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.12] text-xs sm:text-[13px] font-bold text-[#f1f5f9] outline-none cursor-pointer shrink-0 transition-colors"
        >
          <option value="kaito-tube" className="bg-[#18202c]">海斗tube</option>
          <option value="kaito-nico" className="bg-[#18202c]">kaito-nico</option>
          <option value="iptv" className="bg-[#18202c]">IPTV</option>
          <option value="kaito-music" className="bg-[#18202c]">kaito-music</option>
          <option value="kaito-abema" className="bg-[#18202c]">kaito-abema</option>
        </select>

        {/* Country Selector (Defaults to Japan) */}
        <div className="flex items-center gap-1.5 ml-auto min-w-0">
          <Globe className="w-4 h-4 text-[#94a3b8] shrink-0 hidden sm:block" />
          <select
            aria-label="国・地域を選択"
            value={selectedCountry}
            onChange={(e) => {
              setFilterText('');
              setSelectedCountry(e.target.value);
            }}
            className="h-9 max-w-[180px] sm:max-w-[240px] px-2.5 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.12] text-xs sm:text-[13px] font-semibold text-[#f1f5f9] outline-none cursor-pointer transition-colors"
          >
            {groupedCountries.map(([groupName, items]) => (
              <optgroup key={groupName} label={groupName} className="bg-[#18202c] text-[#94a3b8]">
                {items.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#18202c] text-[#f1f5f9]">
                    {c.flag} {c.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadCountryChannels(selectedCountry, true)}
            title="チャンネル一覧を更新"
            aria-label="チャンネル一覧を更新"
            className="w-9 h-9 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loadingChannels ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-5 py-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
        {/* Player Column */}
        <section ref={playerSectionRef} className="space-y-3 min-w-0">
          <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/[0.08] shadow-xl">
            <video
              ref={videoRef}
              controls
              playsInline
              autoPlay
              onPlaying={() => setPlayerStatus('playing')}
              onWaiting={() => {
                if (playerStatus === 'playing') setPlayerStatus('loading');
              }}
              className="w-full h-full object-contain bg-black"
            />

            {!activeChannel && !loadingChannels && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[#94a3b8] bg-[#0a0e14]">
                <Tv className="w-10 h-10 text-[#475569]" />
                <p className="text-sm font-medium">チャンネルを選択して視聴を開始</p>
              </div>
            )}

            {(loadingChannels || playerStatus === 'loading') && activeChannel && (
              <div className="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/75 border border-white/[0.12] text-xs font-semibold text-[#f1f5f9]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff7b1c]" />
                <span>{playbackMode === 'proxy' ? '中継モードで接続中...' : '読み込み中...'}</span>
              </div>
            )}

            {playerStatus === 'error' && playerError && (
              <div className="absolute inset-0 bg-[#0a0e14]/92 flex flex-col items-center justify-center p-6 text-center gap-3">
                <AlertCircle className="w-9 h-9 text-[#f87171]" />
                <p className="text-sm font-semibold text-[#f1f5f9] max-w-md leading-relaxed">
                  {playerError}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  {activeChannel?.proxyUrl && playbackMode === 'direct' && (
                    <button
                      type="button"
                      onClick={() => {
                        autoFallbackRef.current = true;
                        setPlaybackMode('proxy');
                        setReloadNonce((n) => n + 1);
                      }}
                      className="h-9 px-3.5 rounded-lg bg-[#ff7b1c] hover:bg-[#ff8c38] text-xs font-bold text-[#111827] cursor-pointer"
                    >
                      中継モードで試す
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    className="h-9 px-3.5 rounded-lg bg-[#1e2736] hover:bg-[#273245] border border-white/[0.1] text-xs font-semibold text-[#f1f5f9] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>再接続</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Active Channel Bar */}
          {activeChannel && (
            <div className="bg-[#18202c] border border-white/[0.08] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <LogoBase64Img url={activeChannel.logo} name={activeChannel.name} className="w-12 h-12" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="text-base font-bold text-[#f1f5f9] truncate">
                      {activeChannel.name}
                    </h1>
                    {activeChannel.geoBlocked && (
                      <span
                        title="地域制限あり (Geo-blocked)"
                        className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#ff7b1c]/15 text-[#ff7b1c] border border-[#ff7b1c]/30 shrink-0"
                      >
                        Ⓖ
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#94a3b8] mt-0.5">
                    <span className="inline-flex items-center gap-1 text-[#2dd4bf] font-semibold">
                      <Radio className="w-3 h-3" />
                      LIVE
                    </span>
                    <span>
                      {currentCountryMeta?.flag} {currentCountryMeta?.label}
                    </span>
                    {activeChannel.chno && <span>• {activeChannel.chno}</span>}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    autoFallbackRef.current = true;
                    setPlaybackMode('direct');
                    setReloadNonce((n) => n + 1);
                  }}
                  className={`h-8 px-2.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    playbackMode === 'direct'
                      ? 'bg-[#ff7b1c] text-[#111827] border-[#ff7b1c]'
                      : 'bg-[#131a24] text-[#94a3b8] border-white/[0.08] hover:text-[#f1f5f9]'
                  }`}
                >
                  直接
                </button>
                <button
                  type="button"
                  disabled={!activeChannel.proxyUrl}
                  onClick={() => {
                    autoFallbackRef.current = true;
                    setPlaybackMode('proxy');
                    setReloadNonce((n) => n + 1);
                  }}
                  className={`h-8 px-2.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors disabled:opacity-40 ${
                    playbackMode === 'proxy'
                      ? 'bg-[#ff7b1c] text-[#111827] border-[#ff7b1c]'
                      : 'bg-[#131a24] text-[#94a3b8] border-white/[0.08] hover:text-[#f1f5f9]'
                  }`}
                >
                  中継
                </button>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  title="ストリームを再読み込み"
                  aria-label="ストリームを再読み込み"
                  className="w-8 h-8 rounded-lg bg-[#131a24] hover:bg-[#273245] border border-white/[0.08] text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Channel List Sidebar */}
        <aside className="bg-[#18202c] border border-white/[0.08] rounded-xl flex flex-col max-h-[calc(100vh-5.5rem)] overflow-hidden">
          <div className="p-3 border-b border-white/[0.08] space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#f1f5f9] truncate">
                {currentCountryMeta?.flag} {currentCountryMeta?.label}
              </h2>
              <span className="text-xs font-semibold text-[#94a3b8] tabular-nums shrink-0">
                {filteredChannels.length}ch
              </span>
            </div>

            <div className="flex items-center bg-[#131a24] border border-white/[0.08] focus-within:border-[#ff7b1c] rounded-lg h-9 px-2.5 gap-2 transition-colors">
              <Search className="w-3.5 h-3.5 text-[#64748b] shrink-0" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="チャンネルを検索"
                aria-label="チャンネルを検索"
                className="flex-1 bg-transparent border-0 outline-none text-xs text-[#f1f5f9] placeholder-[#64748b] min-w-0"
              />
            </div>

            {selectedCountry === 'japan' && (
              <p className="text-[11px] text-[#94a3b8]">
                他の国は右上の国・地域メニューから変更できます。
              </p>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {loadingChannels ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#94a3b8]">
                <Loader2 className="w-6 h-6 animate-spin text-[#ff7b1c]" />
                <span className="text-xs">チャンネルを読み込み中...</span>
              </div>
            ) : loadError ? (
              <div className="p-4 text-center space-y-2">
                <p className="text-xs text-[#f87171]">{loadError}</p>
                <button
                  type="button"
                  onClick={() => loadCountryChannels(selectedCountry, true)}
                  className="h-8 px-3 rounded-lg bg-[#1e2736] hover:bg-[#273245] border border-white/[0.1] text-xs font-semibold text-[#f1f5f9] cursor-pointer"
                >
                  再試行
                </button>
              </div>
            ) : filteredChannels.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#94a3b8]">
                該当するチャンネルがありません
              </div>
            ) : (
              filteredChannels.map((ch) => {
                const isActive = activeChannel?.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleSelectChannel(ch)}
                    className={`w-full flex items-center gap-2.5 p-2 rounded-lg text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#ff7b1c]/15 border border-[#ff7b1c]/45'
                        : 'border border-transparent hover:bg-[#273245]/60'
                    }`}
                  >
                    <LogoBase64Img url={ch.logo} name={ch.name} className="w-10 h-10" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-xs sm:text-[13px] font-semibold truncate ${
                            isActive ? 'text-[#ff7b1c]' : 'text-[#f1f5f9]'
                          }`}
                        >
                          {ch.name}
                        </span>
                        {ch.geoBlocked && (
                          <span className="text-[10px] font-bold text-[#ff7b1c] shrink-0">Ⓖ</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#94a3b8] mt-0.5 truncate">
                        {ch.chno && <span>{ch.chno}</span>}
                        {ch.format === 'dash' && (
                          <span className="text-[#f87171]">DASH</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {unavailableCount > 0 && !loadingChannels && (
            <div className="px-3 py-2 border-t border-white/[0.08] text-[11px] text-[#64748b] shrink-0">
              公開ストリームなし: {unavailableCount}ch 非表示
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}
