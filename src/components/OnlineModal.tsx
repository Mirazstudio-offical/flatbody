import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Wifi,
  WifiOff,
  Copy,
  Check,
  Car,
  User,
  Shuffle,
  LogOut,
  Server,
  Plus,
  Search,
  Play,
  Crown,
  Hash,
  ShieldCheck,
  Globe,
  Lock,
  Ban,
  UserX,
  Save,
  RotateCcw
} from 'lucide-react';
import { onlineManager, OnlineStatus } from '../onlineSystem';
import { serverPinger, pingTone } from '../serverPing';
import { sound } from '../audio';
import { ModalShell, Tabs } from './gameUi';
import { CAR_CONFIGS } from '../vehicleHelpers';
import { openHostSession, closeHostSession, type HostAccess } from '../hostSession';
import { 
  auth, 
  subscribeToP2PServers, 
  updateUserProfile,
  P2PServerRoom 
} from '../supabase';

interface OnlineModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentVehicleId?: string | null;
  onOpenFriends?: () => void;
  onJoinServer?: (options: {
    roomCode: string;
    nickname: string;
    serverName?: string;
    gameMode?: string;
  }) => Promise<void> | void;
  onCreateServer?: (options: {
    access: HostAccess;
    roomCode: string;
    serverName: string;
    nickname: string;
    gameMode: string;
    maxPlayers: number;
    trafficEnabled: boolean;
    vehicleCount: number;
    pedestrianCount: number;
    passwordRequired: boolean;
    savePlayerData: boolean;
    antiCheat: 'none' | 'moderate' | 'strict';
  }) => Promise<void> | void;
  onSaveHostedServer?: () => Promise<boolean> | void;
}

const GAME_MODES = [
  { id: 'free_roam', name: 'Свободная Езда' },
  { id: 'street_race', name: 'Стрит-Рейсинг' },
  { id: 'delivery', name: 'Грузоперевозки' },
  { id: 'drift', name: 'Дрифт Движ' }
];

const MAP_NAMES = [
  { id: 'flatbody', name: 'flatbody' },
  { id: 'steppe_highway', name: 'Степное Шоссе' },
  { id: 'industrial', name: 'Промзона' }
];

export const OnlineModal: React.FC<OnlineModalProps> = ({
  isOpen,
  onClose,
  onOpenFriends,
  onJoinServer,
  onCreateServer,
  onSaveHostedServer
}) => {
  const [status, setStatus] = useState<OnlineStatus>(onlineManager.status);
  const [errorMessage, setErrorMessage] = useState<string | null>(onlineManager.errorMessage);
  const [roomCode, setRoomCode] = useState<string>(onlineManager.roomCode || 'flatbody-1');
  const [nickname, setNickname] = useState<string>(onlineManager.localPlayerName);
  const [copied, setCopied] = useState<boolean>(false);
  const [savingServer, setSavingServer] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [, setTick] = useState<number>(0);

  // Supabase P2P Server List States
  const [viewMode, setViewMode] = useState<'server_browser' | 'create_server' | 'direct_code'>('server_browser');
  const [servers, setServers] = useState<P2PServerRoom[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterMode, setFilterMode] = useState<string>('all');
  
  // Host Server Form States
  const [serverAccess, setServerAccess] = useState<HostAccess>('all');
  const [serverName, setServerName] = useState<string>('Сервер ' + (auth.currentUser?.displayName || 'Пилота'));
  const [maxPlayers, setMaxPlayers] = useState<number>(8);
  const [selectedMap, setSelectedMap] = useState<string>('flatbody');
  const [selectedGameMode, setSelectedGameMode] = useState<string>('free_roam');
  const [passwordRequired, setPasswordRequired] = useState<boolean>(false);

  useEffect(() => {
    const unsubOnline = onlineManager.subscribe(() => {
      setStatus(onlineManager.status);
      setErrorMessage(onlineManager.errorMessage);
      setTick((t) => t + 1);
    });

    const unsubServers = subscribeToP2PServers((fetchedServers) => {
      setServers(fetchedServers);
    });

    return () => {
      unsubOnline();
      unsubServers();
    };
  }, []);

  const filteredServers = servers.filter(srv => {
    const matchQuery = srv.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                       srv.hostName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchMode = filterMode === 'all' || srv.gameMode === filterMode;
    return matchQuery && matchMode;
  });

  // Latency of the listed servers. Only hosts that announce probe support are measured (see serverPing.ts).
  const [pings, setPings] = useState<Record<string, number | null>>({});
  const probeCodes = (isOpen && status !== 'connected' && viewMode === 'server_browser')
    ? filteredServers.filter(srv => srv.metadata?.probe && srv.peerId).slice(0, 12).map(srv => srv.peerId)
    : [];
  const probeKey = probeCodes.join('|');
  const [pingRound, setPingRound] = useState(0);

  useEffect(() => {
    if (!probeKey) return;
    let cancelled = false;
    for (const code of probeKey.split('|')) {
      const known = serverPinger.peek(code);
      if (known !== undefined) setPings(prev => (prev[code] === known ? prev : { ...prev, [code]: known }));
      void serverPinger.ping(code).then(ms => {
        if (!cancelled) setPings(prev => (prev[code] === ms ? prev : { ...prev, [code]: ms }));
      });
    }
    // Re-measure while the list stays open; results are cached so this stays cheap
    const timer = window.setTimeout(() => setPingRound(r => r + 1), 30000);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [probeKey, pingRound]);

  // Drop the probe connection to the broker when the browser is left or the modal closes
  useEffect(() => {
    if (!probeKey) serverPinger.dispose();
  }, [probeKey]);
  useEffect(() => () => serverPinger.dispose(), []);

  if (!isOpen) return null;

  const handleRandomizeNick = () => {
    sound.playButtonPress();
    const prefixes = ['Гонщик', 'Пилот', 'Дрифтер', 'Механик', 'Шофер', 'Шериф', 'Сталкер', 'Турбо'];
    const randP = prefixes[Math.floor(Math.random() * prefixes.length)];
    const randN = Math.floor(100 + Math.random() * 900);
    const newNick = `${randP}_${randN}`;
    setNickname(newNick);
    onlineManager.setPlayerName(newNick);
    if (auth.currentUser) void updateUserProfile(auth.currentUser.uid, { nickname: newNick, displayName: newNick });
  };

  const handleSaveNick = (name: string) => {
    setNickname(name);
    onlineManager.setPlayerName(name);
    const clean = name.trim().slice(0, 20);
    if (auth.currentUser && clean) void updateUserProfile(auth.currentUser.uid, { nickname: clean, displayName: clean });
  };

  const handleCreateServerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    sound.playButtonPress();
    handleSaveNick(nickname);

    const generatedCode = `room-${Math.floor(1000 + Math.random() * 9000)}`;
    setRoomCode(generatedCode);
    const trimmedName = serverName.trim() || 'P2P Сервер';

    if (onCreateServer) {
      onClose();
      await onCreateServer({
        access: serverAccess,
        roomCode: generatedCode,
        serverName: trimmedName,
        nickname,
        gameMode: selectedGameMode,
        maxPlayers,
        trafficEnabled: true,
        vehicleCount: 15,
        pedestrianCount: 10,
        passwordRequired,
        savePlayerData: true,
        antiCheat: 'moderate'
      });
      return;
    }

    await openHostSession({
      access: serverAccess,
      roomCode: generatedCode,
      serverName: trimmedName,
      mapName: selectedMap === 'flatbody' ? 'flatbody' : selectedMap,
      gameMode: selectedGameMode,
      maxPlayers,
      nickname,
      passwordRequired
    });
  };

  const handleJoinServerFromList = (server: P2PServerRoom) => {
    sound.playButtonPress();
    handleSaveNick(nickname);
    const targetCode = server.peerId || server.name;
    setRoomCode(targetCode);
    if (onJoinServer) {
      onClose();
      void onJoinServer({
        roomCode: targetCode,
        nickname,
        serverName: server.name,
        gameMode: server.gameMode
      });
      return;
    }
    onlineManager.joinOrCreateRoom(targetCode, nickname, false, server.name);
  };

  const handleLeaveRoom = () => {
    sound.playButtonPress();
    void closeHostSession();
  };

  const handleCopyCode = () => {
    sound.playButtonPress();
    try {
      navigator.clipboard.writeText(onlineManager.roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const remotePlayers = onlineManager.getRemotePlayersArray();
  const totalPlayers = remotePlayers.length + (status === 'connected' ? 1 : 0);

  const modeName = (id: string) => GAME_MODES.find(g => g.id === id)?.name || id;
  const mapName = (id: string) => MAP_NAMES.find(m => m.id === id)?.name || id;
  const fillClass = (cur: number, max: number) => {
    const r = cur / Math.max(1, max);
    return r < 0.6 ? '#9ac985' : r < 0.9 ? '#e0ab45' : '#d9745a';
  };

  const connected = status === 'connected';
  const subtitle = connected
    ? `Комната ${onlineManager.roomCode} · игроков: ${totalPlayers}`
    : 'Серверы P2P, создание комнаты и вход по коду';

  const NickRow = (
    <div className="gu-panel gu-pad gu-row2 gu-wrap" style={{ justifyContent: 'space-between', gap: 14 }}>
      <div className="gu-row2" style={{ flex: '1 1 320px', minWidth: 0 }}>
        <span className="gu-av">{(nickname || '?').charAt(0).toUpperCase()}</span>
        <div className="gu-grow">
          <div className="gu-lbl" style={{ marginBottom: 4 }}>
            {auth.currentUser ? `Аккаунт: ${auth.currentUser.displayName || nickname}` : 'Локальный профиль'}
          </div>
          <div className="gu-row2" style={{ gap: 8 }}>
            <input
              type="text"
              className="gu-inp"
              style={{ height: 40, fontSize: 15 }}
              value={nickname}
              maxLength={20}
              onChange={e => handleSaveNick(e.target.value)}
              onKeyDown={e => e.stopPropagation()}
              placeholder="Ваш позывной"
              aria-label="Позывной"
            />
            <button type="button" className="gu-btn gu-btn-s gu-btn-sm gu-btn-sq" style={{ height: 40, width: 40 }} onClick={handleRandomizeNick} title="Случайный никнейм" aria-label="Случайный никнейм">
              <Shuffle width={17} height={17} />
            </button>
          </div>
        </div>
      </div>
      {onOpenFriends && (
        <button type="button" className="gu-btn gu-btn-s" onClick={() => { sound.playButtonPress(); onOpenFriends(); }}>
          <Users width={18} height={18} color="#e0ab45" />Друзья
        </button>
      )}
    </div>
  );

  return (
    <ModalShell
      id="online-modal"
      title="Онлайн"
      subtitle={subtitle}
      width={920}
      tall={!connected && viewMode === 'server_browser'}
      onClose={() => { sound.playButtonPress(); onClose(); }}
      wipeKey={connected ? 'connected' : viewMode}
      bodyKey={connected ? 'connected' : viewMode}
      headRight={
        <div className="gu-pill gu-hide-s" style={{ height: 44, borderRadius: 10 }}>
          <span className={'gu-dot' + (connected ? ' gu-on' : '')} />
          {connected ? 'В сети' : 'Не в сети'}
        </div>
      }
      tabs={
        !connected ? (
          <Tabs
            value={viewMode}
            onChange={m => { sound.playButtonPress(); setViewMode(m); }}
            items={[
              { id: 'server_browser', label: 'Серверы', icon: <Server width={18} height={18} />, badge: servers.length || undefined },
              { id: 'create_server', label: 'Создать', icon: <Plus width={18} height={18} /> },
              { id: 'direct_code', label: 'По коду', icon: <Hash width={18} height={18} /> }
            ]}
          />
        ) : undefined
      }
      footerHints={[['Esc', 'Закрыть'], ['O', 'Открыть и закрыть']]}
      footerRight={<button type="button" className="gu-btn gu-btn-s gu-btn-sm" onClick={() => { sound.playButtonPress(); onClose(); }}>Готово</button>}
    >
      <div className="gu-stagger">
        {NickRow}

        {errorMessage && (
          <div className="gu-note gu-err gu-row2">
            <WifiOff width={18} height={18} />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* ======================= CONNECTED ======================= */}
        {connected && (
          <>
            <div className="gu-panel gu-pad gu-row2 gu-wrap" style={{ justifyContent: 'space-between', gap: 16 }}>
              <div>
                <div className="gu-lbl" style={{ marginBottom: 6 }}>Код комнаты</div>
                <div className="gu-row2" style={{ gap: 12 }}>
                  <span className="gu-num" style={{ fontSize: 32, color: '#fff', fontFamily: 'ui-monospace, monospace', fontWeight: 600 }}>{onlineManager.roomCode}</span>
                  {onlineManager.isHost && (
                    <span className="gu-pill on" style={{ height: 28, fontSize: 13 }}><Crown width={14} height={14} />Хост</span>
                  )}
                </div>
              </div>
              <div className="gu-row2 gu-wrap">
                {onlineManager.isHost && onSaveHostedServer && (
                  <button
                    type="button"
                    className="gu-btn gu-btn-s"
                    disabled={savingServer}
                    onClick={async () => {
                      sound.playButtonPress();
                      setSavingServer(true);
                      setSaveNotice(null);
                      try {
                        const ok = await onSaveHostedServer();
                        setSaveNotice(ok ? 'Сервер сохранён в облачную БД' : 'Сервер сохранён локально');
                        setTimeout(() => setSaveNotice(null), 3000);
                      } finally {
                        setSavingServer(false);
                      }
                    }}
                  >
                    <Save width={18} height={18} color="#e0ab45" />
                    {savingServer ? 'Сохранение...' : 'Сохранить в БД'}
                  </button>
                )}
                <button type="button" className="gu-btn gu-btn-s" onClick={handleCopyCode}>
                  {copied ? <Check width={18} height={18} color="#9ac985" /> : <Copy width={18} height={18} />}
                  {copied ? 'Скопировано' : 'Скопировать код'}
                </button>
                <button type="button" className="gu-btn gu-btn-d" onClick={handleLeaveRoom}>
                  <LogOut width={18} height={18} />Покинуть
                </button>
              </div>
            </div>

            {saveNotice && (
              <div className="gu-note gu-row2" style={{ color: '#9ac985', borderColor: 'rgba(154,201,133,.3)', background: 'rgba(154,201,133,.08)' }}>
                <Check width={16} height={16} />
                <span>{saveNotice}</span>
              </div>
            )}

            <div>
              <div className="gu-row2" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <span className="gu-grp">Игроки в комнате</span>
                <span className="gu-mut" style={{ fontSize: 13 }}>{totalPlayers}</span>
              </div>
              <div className="gu-list">
                <div className="gu-rw on">
                  <span className="gu-av">{(onlineManager.localPlayerName || '?').charAt(0).toUpperCase()}</span>
                  <div className="gu-grow">
                    <div className="gu-rw-t">{onlineManager.localPlayerName}</div>
                    <div className="gu-rw-d">Вы{onlineManager.isHost ? ' · хост' : ''}</div>
                  </div>
                  <div className="gu-rw-end"><span className="gu-dot gu-on" /></div>
                </div>
                {remotePlayers.map(player => {
                  const carCfg = player.vehicleState ? CAR_CONFIGS[player.vehicleState.type] : null;
                  return (
                    <div key={player.peerId} className="gu-rw">
                      <span className="gu-ico gu-off" style={{ width: 40, height: 40, borderRadius: '50%' }}>
                        {player.isInVehicle ? <Car width={18} height={18} /> : <User width={18} height={18} />}
                      </span>
                      <div className="gu-grow">
                        <div className="gu-rw-t">{player.name}</div>
                        <div className="gu-rw-d">{player.isInVehicle ? (carCfg?.name || 'В автомобиле') : 'Пешком'}</div>
                      </div>
                      <div className="gu-rw-end" style={{ gap: 8 }}>
                        {onlineManager.isHost && (
                          <>
                            <button
                              type="button"
                              className="gu-btn gu-btn-s gu-btn-sm"
                              title="Кикнуть игрока"
                              onClick={() => {
                                sound.playButtonPress();
                                onlineManager.kickPlayer(player.name, 'Кикнут хостом');
                              }}
                            >
                              <UserX width={14} height={14} />Кик
                            </button>
                            <button
                              type="button"
                              className="gu-btn gu-btn-d gu-btn-sm"
                              title="Забанить игрока на сервере"
                              onClick={() => {
                                sound.playButtonPress();
                                onlineManager.banPlayer(player.name, 'Забанен хостом');
                              }}
                            >
                              <Ban width={14} height={14} />Бан
                            </button>
                          </>
                        )}
                        <span className="gu-dot gu-on" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {onlineManager.isHost && (() => {
              const bans = onlineManager.getServerBans();
              return (
                <div>
                  <div className="gu-row2" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="gu-grp">Забаненные игроки ({bans.length})</span>
                    <span className="gu-mut" style={{ fontSize: 12 }}>Команды в чате: /kick, /ban, /unban, /mute, /tp, /save, /help</span>
                  </div>
                  {bans.length > 0 && (
                    <div className="gu-list">
                      {bans.map((b) => (
                        <div key={b.normNick} className="gu-rw">
                          <span className="gu-ico gu-off" style={{ width: 34, height: 34, borderRadius: '50%', color: '#e08a70' }}>
                            <Ban width={15} height={15} />
                          </span>
                          <div className="gu-grow">
                            <div className="gu-rw-t">{b.nickname}</div>
                            <div className="gu-rw-d">Причина: {b.reason}</div>
                          </div>
                          <div className="gu-rw-end">
                            <button
                              type="button"
                              className="gu-btn gu-btn-s gu-btn-sm"
                              onClick={() => {
                                sound.playButtonPress();
                                onlineManager.unbanPlayer(b.nickname);
                              }}
                            >
                              <RotateCcw width={13} height={13} />Разбанить
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        )}

        {/* ======================= SERVER BROWSER ======================= */}
        {!connected && viewMode === 'server_browser' && (
          <>
            <div className="gu-row2 gu-wrap" style={{ justifyContent: 'space-between' }}>
              <div className="gu-pills">
                <button type="button" className={'gu-pill' + (filterMode === 'all' ? ' on' : '')} onClick={() => setFilterMode('all')}>Все режимы</button>
                {GAME_MODES.map(m => (
                  <button type="button" key={m.id} className={'gu-pill' + (filterMode === m.id ? ' on' : '')} onClick={() => setFilterMode(m.id)}>{m.name}</button>
                ))}
              </div>
              <label className="gu-search" style={{ flex: '1 1 240px', maxWidth: 320 }}>
                <Search width={18} height={18} color="#a29e93" />
                <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={e => e.stopPropagation()} placeholder="Название или хост" />
              </label>
            </div>

            <div className="gu-list">
              {filteredServers.length === 0 ? (
                <div className="gu-empty">
                  <div className="gu-cn" style={{ fontSize: 22, fontWeight: 700, color: '#fff' }}>Нет открытых серверов</div>
                  <div style={{ fontSize: 14, maxWidth: 380 }}>Создайте свой сервер или подключитесь к другу по коду комнаты.</div>
                  <button type="button" className="gu-btn gu-btn-p" onClick={() => setViewMode('create_server')}>
                    <Plus width={18} height={18} />Создать сервер
                  </button>
                </div>
              ) : (
                filteredServers.map(srv => {
                  const cp = srv.currentPlayers || 1;
                  const mp = srv.maxPlayers || 8;
                  return (
                    <div key={srv.id} className="gu-rw">
                      <span className="gu-dot gu-on" />
                      <div className="gu-grow">
                        <div className="gu-rw-t" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span>{srv.name}</span>
                          {srv.hasPassword && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: '#e0ab45', background: 'rgba(224,171,69,.14)', border: '1px solid rgba(224,171,69,.28)', borderRadius: 6, padding: '1px 6px' }}>
                              <ShieldCheck width={12} height={12} />Защита ников
                            </span>
                          )}
                        </div>
                        <div className="gu-rw-d">Хост: {srv.hostName} · {mapName(srv.mapName)} · {modeName(srv.gameMode)}</div>
                      </div>
                      <div className="gu-rw-end">
                        {(() => {
                          const supported = !!srv.metadata?.probe;
                          const ms = supported ? pings[srv.peerId] : null;
                          const tone = pingTone(ms);
                          const color = tone === 'good' ? '#9ac985' : tone === 'mid' ? '#e0ab45' : tone === 'bad' ? '#d9745a' : '#a29e93';
                          const label = !supported ? '—' : ms === undefined ? '…' : ms === null ? '—' : `${ms} мс`;
                          const hint = !supported
                            ? 'Хост работает на старой версии: пинг недоступен'
                            : ms === null ? 'Хост не ответил на проверку связи' : 'Задержка до хоста сервера';
                          return (
                            <span title={hint} style={{ minWidth: 56, textAlign: 'right', fontWeight: 600, color, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{label}</span>
                          );
                        })()}
                        <span style={{ fontWeight: 600, color: fillClass(cp, mp), fontVariantNumeric: 'tabular-nums' }}>{cp} / {mp}</span>
                        <button type="button" className="gu-btn gu-btn-p gu-btn-sm" onClick={() => handleJoinServerFromList(srv)} disabled={cp >= mp}>
                          <Play width={14} height={14} fill="#1a1409" />Войти
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* ======================= CREATE SERVER ======================= */}
        {!connected && viewMode === 'create_server' && (
          <form onSubmit={handleCreateServerSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="gu-panel gu-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <div className="gu-lbl">Доступ к серверу</div>
                <div className="gu-row2" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className={'gu-pill' + (serverAccess === 'all' ? ' on' : '')}
                    style={{ flex: 1, justifyContent: 'center', height: 40 }}
                    onClick={() => setServerAccess('all')}
                  >
                    <Globe width={15} height={15} />Публичный (в списке)
                  </button>
                  <button
                    type="button"
                    className={'gu-pill' + (serverAccess === 'code' ? ' on' : '')}
                    style={{ flex: 1, justifyContent: 'center', height: 40 }}
                    onClick={() => setServerAccess('code')}
                  >
                    <Lock width={15} height={15} />Приватный (только по коду)
                  </button>
                </div>
                {serverAccess === 'all' && !auth.currentUser && (
                  <div style={{ marginTop: 8, fontSize: 12, color: '#e6c278', background: 'rgba(224,171,69,.1)', border: '1px solid rgba(224,171,69,.28)', borderRadius: 8, padding: '8px 10px' }}>
                    Без входа в Google-аккаунт сервер не попадёт в публичный список — подключиться можно будет только по коду комнаты.
                  </div>
                )}
              </div>

              <div className="gu-grid gu-g2" style={{ gap: 16 }}>
                <div>
                  <div className="gu-lbl">Название сервера</div>
                  <input type="text" className="gu-inp" value={serverName} onChange={e => setServerName(e.target.value)} onKeyDown={e => e.stopPropagation()} required placeholder="Например: Ночной дрифт" />
                </div>
                <div>
                  <div className="gu-lbl">Максимум игроков</div>
                  <select className="gu-inp" value={maxPlayers} onChange={e => setMaxPlayers(parseInt(e.target.value))}>
                    {[2, 4, 8, 12, 16].map(num => <option key={num} value={num}>{num} игроков</option>)}
                  </select>
                </div>
                <div>
                  <div className="gu-lbl">Игровой режим</div>
                  <select className="gu-inp" value={selectedGameMode} onChange={e => setSelectedGameMode(e.target.value)}>
                    {GAME_MODES.map(gm => <option key={gm.id} value={gm.id}>{gm.name}</option>)}
                  </select>
                </div>
                <div>
                  <div className="gu-lbl">Карта</div>
                  <select className="gu-inp" value={selectedMap} onChange={e => setSelectedMap(e.target.value)}>
                    {MAP_NAMES.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,.03)',
                  border: '1px solid rgba(255,255,255,.08)',
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={passwordRequired}
                  onChange={e => setPasswordRequired(e.target.checked)}
                  style={{ marginTop: 3, accentColor: '#e0ab45' }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ShieldCheck width={15} height={15} color="#e0ab45" />Защита ников паролем (регистрация / вход)
                  </div>
                  <div className="gu-mut" style={{ fontSize: 12, marginTop: 3, lineHeight: 1.45 }}>
                    Каждый игрок при первом входе задаст личный пароль для своего ника, чтобы защитить аккаунт и серверное сохранение.
                  </div>
                </div>
              </label>
            </div>
            <button type="submit" className="gu-btn gu-btn-p gu-btn-block">
              <Plus width={18} height={18} />
              {serverAccess === 'all' ? 'Создать и опубликовать сервер' : 'Создать приватный сервер'}
            </button>
          </form>
        )}

        {/* ======================= DIRECT CODE ======================= */}
        {!connected && viewMode === 'direct_code' && (
          <div className="gu-panel gu-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div className="gu-lbl">Код комнаты или адрес сервера (ws:// / wss://)</div>
              <input
                type="text"
                className="gu-inp gu-mono"
                value={roomCode}
                maxLength={128}
                onChange={e => setRoomCode(e.target.value)}
                onKeyDown={e => e.stopPropagation()}
                placeholder="Код комнаты или ws://localhost:3001"
              />
            </div>
            <button
              type="button"
              className="gu-btn gu-btn-p gu-btn-block"
              disabled={!roomCode.trim()}
              onClick={() => {
                sound.playButtonPress();
                handleSaveNick(nickname);
                if (onJoinServer) {
                  onClose();
                  void onJoinServer({ roomCode, nickname });
                  return;
                }
                onlineManager.joinOrCreateRoom(roomCode, nickname, false);
              }}
            >
              <Wifi width={18} height={18} />Присоединиться
            </button>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
