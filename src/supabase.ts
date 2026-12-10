/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { createClient, type User as SupabaseAuthUser } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

// Read before createClient: the client consumes and rewrites the URL after an auth redirect.
const initialAuthParams = typeof window === 'undefined'
  ? new URLSearchParams()
  : new URLSearchParams(window.location.hash.replace(/^#/, '') || window.location.search);
let redirectError = initialAuthParams.get('error_description') || initialAuthParams.get('error');
let recoveryPending = initialAuthParams.get('type') === 'recovery' && !redirectError;
const recoveryListeners = new Set<() => void>();

export const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true
      }
    })
  : null;

supabase?.auth.onAuthStateChange((event) => {
  if (event !== 'PASSWORD_RECOVERY') return;
  recoveryPending = true;
  recoveryListeners.forEach((listener) => listener());
});

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  provider: string | null;
  isAnonymous: boolean;
}

let currentUser: AuthUser | null = null;

const toAuthUser = (user: SupabaseAuthUser | null): AuthUser | null => {
  if (!user) return null;
  const metadata = user.user_metadata || {};
  const provider = typeof user.app_metadata?.provider === 'string'
    ? user.app_metadata.provider
    : user.identities?.[0]?.provider || null;
  return {
    uid: user.id,
    email: user.email || null,
    displayName: String(metadata.display_name || metadata.full_name || metadata.name || '').trim() || null,
    photoURL: typeof metadata.avatar_url === 'string' ? metadata.avatar_url : null,
    provider,
    isAnonymous: Boolean(user.is_anonymous)
  };
};

export const auth = {
  get currentUser(): AuthUser | null {
    return currentUser;
  }
};

const requireSupabase = () => {
  if (!supabase) {
    throw new Error('Supabase не настроен. Добавьте VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY в .env.local.');
  }
  return supabase;
};

export const onAuthStateChanged = (
  _auth: typeof auth,
  callback: (user: AuthUser | null) => void
): (() => void) => {
  if (!supabase) {
    queueMicrotask(() => callback(null));
    return () => {};
  }

  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = toAuthUser(session?.user || null);
    const user = currentUser;
    queueMicrotask(() => callback(user));
  });
  return () => subscription.unsubscribe();
};

export interface UserProfileData {
  uid: string;
  displayName: string;
  displayNameLower?: string;
  nickname: string;
  nicknameLower?: string;
  avatarUrl: string;
  bio: string;
  status?: 'online' | 'offline' | 'in_game';
  currentRoomCode?: string | null;
  lastSeen?: string | number | null;
  createdAt?: string | number;
  updatedAt?: string | number;
  stats: {
    gamesPlayed: number;
    distanceDriven: number;
    moneyEarned: number;
  };
}

export type AntiCheatLevel = 'none' | 'moderate' | 'strict';

export interface P2PServerRoom {
  id?: string;
  hostUid: string;
  hostName: string;
  name: string;
  peerId: string;
  maxPlayers: number;
  currentPlayers: number;
  mapName: string;
  gameMode: string;
  isPrivate: boolean;
  status: 'active' | 'in_game' | 'closed';
  createdAt?: string | number;
  updatedAt?: string | number;
  trafficEnabled?: boolean;
  vehicleCount?: number;
  pedestrianCount?: number;
  hasPassword?: boolean;
  savePlayerData?: boolean;
  antiCheat?: AntiCheatLevel;
  metadata?: Record<string, unknown>;
}

export interface PlayerCloudSave {
  uid: string;
  money: number;
  health: number;
  position: { x: number; y: number };
  inventory: any[];
  needs?: any;
  equippedItems?: any;
  version?: string;
  updatedAt?: string | number;
}

const normalize = (value: string | undefined | null, maxLength: number): string =>
  (value || '').trim().slice(0, maxLength).toLowerCase();

const logSupabaseError = (operation: string, error: unknown) => {
  console.error(`[Supabase] ${operation} failed`, error);
};

const sanitizeJson = (value: any): any => {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(sanitizeJson);
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) result[key] = sanitizeJson(item);
    }
    return result;
  }
  return value;
};

const profileFromRow = (row: any): UserProfileData => ({
  uid: row.id,
  displayName: row.display_name || '',
  displayNameLower: row.display_name_lower || '',
  nickname: row.nickname || '',
  nicknameLower: row.nickname_lower || '',
  avatarUrl: row.avatar_url || '',
  bio: row.bio || '',
  status: row.status || 'offline',
  currentRoomCode: row.current_room_code ?? null,
  lastSeen: row.last_seen,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  stats: row.stats || { gamesPlayed: 0, distanceDriven: 0, moneyEarned: 0 }
});

// Auth redirects must match the allow list in Supabase, so drop any query string or hash.
const authRedirectUrl = (): string | undefined =>
  typeof window === 'undefined' ? undefined : window.location.origin + window.location.pathname;

export type OAuthProviderId = 'google' | 'github' | 'discord';

export interface AuthProviders {
  /** null means the project settings could not be loaded. */
  oauth: Record<OAuthProviderId, boolean> | null;
  signupDisabled: boolean;
}

export const fetchAuthProviders = async (): Promise<AuthProviders> => {
  const unknown: AuthProviders = { oauth: null, signupDisabled: false };
  if (!supabaseUrl || !supabaseKey) return unknown;
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseKey } });
    if (!response.ok) return unknown;
    const settings = await response.json();
    return {
      oauth: {
        google: Boolean(settings.external?.google),
        github: Boolean(settings.external?.github),
        discord: Boolean(settings.external?.discord)
      },
      signupDisabled: Boolean(settings.disable_signup)
    };
  } catch (error) {
    logSupabaseError('load auth providers', error);
    return unknown;
  }
};

export const loginWithProvider = async (provider: OAuthProviderId): Promise<void> => {
  const { error } = await requireSupabase().auth.signInWithOAuth({
    provider,
    options: { redirectTo: authRedirectUrl() }
  });
  if (error) throw error;
};

export const requestPasswordReset = async (email: string): Promise<void> => {
  const { error } = await requireSupabase().auth.resetPasswordForEmail(email.trim(), {
    redirectTo: authRedirectUrl()
  });
  if (error) throw error;
};

export const updatePassword = async (password: string): Promise<void> => {
  const { error } = await requireSupabase().auth.updateUser({ password });
  if (error) throw error;
  recoveryPending = false;
};

export const resendSignupEmail = async (email: string): Promise<void> => {
  const { error } = await requireSupabase().auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: authRedirectUrl() }
  });
  if (error) throw error;
};

export const isPasswordRecoveryPending = (): boolean => recoveryPending;
export const dismissPasswordRecovery = (): void => { recoveryPending = false; };

export const onPasswordRecovery = (listener: () => void): (() => void) => {
  recoveryListeners.add(listener);
  return () => { recoveryListeners.delete(listener); };
};

/** Error returned by the last auth redirect (expired email link, cancelled provider login). */
export const getAuthRedirectError = (): string | null => redirectError;
export const clearAuthRedirectError = (): void => { redirectError = null; };

const authErrorTexts: [RegExp, string][] = [
  [/invalid login credentials/i, 'Неверная почта или пароль.'],
  [/email not confirmed/i, 'Почта ещё не подтверждена. Откройте ссылку из письма.'],
  [/already registered|already been registered/i, 'Аккаунт с этой почтой уже есть. Войдите или восстановите пароль.'],
  [/email address .*not authorized/i, 'На этот адрес письма пока не отправляются. Сообщите владельцу игры.'],
  [/rate limit|security purposes|too many/i, 'Слишком много попыток. Подождите немного и повторите.'],
  [/password should be|weak password/i, 'Пароль слишком простой. Нужно не меньше 6 символов.'],
  [/different from the old/i, 'Новый пароль должен отличаться от старого.'],
  [/invalid or has expired|otp_expired/i, 'Ссылка из письма уже использована или устарела. Запросите новую.'],
  [/provider is not enabled|unsupported provider/i, 'Этот способ входа ещё не подключён.'],
  [/signups? not allowed|signup is disabled/i, 'Регистрация сейчас закрыта.'],
  [/invalid.*email|unable to validate email/i, 'Проверьте адрес почты.'],
  [/access_denied|access denied/i, 'Вход отменён.'],
  [/failed to fetch|network/i, 'Нет связи с сервером. Проверьте интернет.']
];

export const describeAuthError = (error: unknown): string => {
  const message = typeof error === 'string' ? error : (error as { message?: string })?.message || '';
  const match = authErrorTexts.find(([pattern]) => pattern.test(message));
  return match ? match[1] : message || 'Не удалось выполнить вход.';
};

export const loginWithEmail = async (email: string, password: string): Promise<AuthUser> => {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password
  });
  if (error) throw error;
  const user = toAuthUser(data.user);
  if (!user) throw new Error('Supabase не вернул пользователя после входа.');
  currentUser = user;
  await ensureUserProfileExists(user);
  return user;
};

export const registerWithEmail = async (
  email: string,
  password: string,
  displayName?: string
): Promise<{ needsEmailConfirmation: boolean }> => {
  const client = requireSupabase();
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: authRedirectUrl(),
      data: displayName?.trim() ? { display_name: displayName.trim().slice(0, 20) } : undefined
    }
  });
  if (error) throw error;
  const user = toAuthUser(data.user);
  if (user && data.session) {
    currentUser = user;
    await ensureUserProfileExists(user);
  }
  return { needsEmailConfirmation: !data.session };
};

export const logoutUser = async (): Promise<void> => {
  const client = requireSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw error;
  currentUser = null;
};

export const ensureUserProfileExists = async (user: AuthUser, fallbackName?: string): Promise<void> => {
  const client = requireSupabase();
  const displayName = (fallbackName || user.displayName || `Racer #${user.uid.slice(0, 5)}`).trim().slice(0, 64);
  const nickname = (fallbackName || user.displayName || `Racer #${user.uid.slice(0, 5)}`).trim().slice(0, 32);
  const { error } = await client.from('profiles').upsert({
    id: user.uid,
    display_name: displayName,
    display_name_lower: normalize(displayName, 64),
    nickname,
    nickname_lower: normalize(nickname, 32),
    avatar_url: user.photoURL || '',
    bio: 'Пилот flatbody'
  }, { onConflict: 'id', ignoreDuplicates: true });
  if (error) {
    logSupabaseError('create profile', error);
    throw error;
  }
};

export const fetchUserProfile = async (uid: string): Promise<UserProfileData | null> => {
  const client = requireSupabase();
  const { data, error } = await client.from('profiles').select('*').eq('id', uid).maybeSingle();
  if (error) {
    logSupabaseError('fetch profile', error);
    throw error;
  }
  return data ? profileFromRow(data) : null;
};

export const updateUserProfile = async (uid: string, updates: Partial<UserProfileData>): Promise<boolean> => {
  const client = requireSupabase();
  const sanitized = sanitizeJson(updates) as Record<string, any>;
  const row: Record<string, unknown> = {};
  if (typeof sanitized.displayName === 'string') {
    const name = sanitized.displayName.trim().slice(0, 64);
    row.display_name = name;
    row.display_name_lower = normalize(name, 64);
  }
  if (typeof sanitized.nickname === 'string') {
    const nickname = sanitized.nickname.trim().slice(0, 32);
    row.nickname = nickname;
    row.nickname_lower = normalize(nickname, 32);
  }
  if (typeof sanitized.avatarUrl === 'string') row.avatar_url = sanitized.avatarUrl.trim().slice(0, 512);
  if (typeof sanitized.bio === 'string') row.bio = sanitized.bio.trim().slice(0, 300);
  if (sanitized.stats && typeof sanitized.stats === 'object') row.stats = sanitized.stats;
  if (!Object.keys(row).length) return true;

  const { error } = await client.from('profiles').update(row).eq('id', uid);
  if (error) {
    logSupabaseError('update profile', error);
    return false;
  }
  return true;
};

const p2pRoomFromRow = (row: any): P2PServerRoom => ({
  id: row.id,
  hostUid: row.host_uid,
  hostName: row.host_name,
  name: row.name,
  peerId: row.peer_id,
  maxPlayers: row.max_players,
  currentPlayers: row.current_players,
  mapName: row.map_name,
  gameMode: row.game_mode,
  isPrivate: row.is_private,
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  trafficEnabled: row.traffic_enabled,
  vehicleCount: row.vehicle_count,
  pedestrianCount: row.pedestrian_count,
  hasPassword: row.has_password,
  savePlayerData: row.save_player_data,
  antiCheat: row.anti_cheat,
  metadata: row.metadata
});

const p2pRoomToRow = (room: Partial<P2PServerRoom>): Record<string, unknown> => {
  const values: [keyof P2PServerRoom, string][] = [
    ['hostUid', 'host_uid'], ['hostName', 'host_name'], ['name', 'name'],
    ['peerId', 'peer_id'], ['maxPlayers', 'max_players'], ['currentPlayers', 'current_players'],
    ['mapName', 'map_name'], ['gameMode', 'game_mode'], ['isPrivate', 'is_private'],
    ['status', 'status'], ['trafficEnabled', 'traffic_enabled'], ['vehicleCount', 'vehicle_count'],
    ['pedestrianCount', 'pedestrian_count'], ['hasPassword', 'has_password'],
    ['savePlayerData', 'save_player_data'], ['antiCheat', 'anti_cheat'], ['metadata', 'metadata']
  ];
  const row: Record<string, unknown> = {};
  for (const [source, target] of values) {
    if (room[source] !== undefined) row[target] = room[source];
  }
  return row;
};

export const createP2PServerDoc = async (roomData: Omit<P2PServerRoom, 'id'>): Promise<string> => {
  const client = requireSupabase();
  const { data, error } = await client.from('p2p_servers').insert(p2pRoomToRow(roomData)).select('id').single();
  if (error) {
    logSupabaseError('create server listing', error);
    throw error;
  }
  return data.id;
};

export const updateP2PServerHeartbeat = async (
  serverId: string,
  currentPlayers: number,
  status: P2PServerRoom['status'] = 'active'
): Promise<void> => {
  const client = requireSupabase();
  const { error } = await client.from('p2p_servers').update({
    current_players: currentPlayers,
    status
  }).eq('id', serverId);
  if (error) {
    logSupabaseError('update server heartbeat', error);
    throw error;
  }
};

export const updateP2PServerSettings = async (
  serverId: string,
  settings: Partial<P2PServerRoom>
): Promise<void> => {
  const client = requireSupabase();
  const { error } = await client.from('p2p_servers').update(p2pRoomToRow(settings)).eq('id', serverId);
  if (error) {
    logSupabaseError('update server listing', error);
    throw error;
  }
};

export const removeP2PServerDoc = async (serverId: string): Promise<void> => {
  const client = requireSupabase();
  const { error } = await client.from('p2p_servers').delete().eq('id', serverId);
  if (error) {
    logSupabaseError('remove server listing', error);
    throw error;
  }
};

/** Deletes catalogue rows nobody has heartbeated for ten minutes. Best effort: a failure never blocks hosting. */
export const purgeStaleP2PServers = async (): Promise<void> => {
  if (!supabase) return;
  const { error } = await supabase.rpc('purge_stale_p2p_servers');
  if (error && error.code !== 'PGRST202' && error.code !== '42883') {
    logSupabaseError('purge stale server listings', error);
  }
};

let latestAccessToken: string | null = null;
if (supabase) {
  void supabase.auth.getSession().then(({ data }) => { latestAccessToken = data.session?.access_token ?? null; });
  supabase.auth.onAuthStateChange((_event, session) => { latestAccessToken = session?.access_token ?? null; });
}

/**
 * Removes a listing while the page is closing. An ordinary supabase-js request is cancelled by the browser at
 * that point and the room stayed in the list for up to 90 seconds, so this sends a keepalive request directly.
 */
export const removeP2PServerDocOnUnload = (serverId: string): void => {
  if (!supabaseUrl || !supabaseKey || !latestAccessToken || typeof fetch === 'undefined') return;
  try {
    void fetch(`${supabaseUrl}/rest/v1/p2p_servers?id=eq.${encodeURIComponent(serverId)}`, {
      method: 'DELETE',
      keepalive: true,
      headers: { apikey: supabaseKey, Authorization: `Bearer ${latestAccessToken}` }
    }).catch(() => {});
  } catch {
    // Nothing else can be done while unloading; the freshness window removes the row.
  }
};

export const subscribeToP2PServers = (callback: (servers: P2PServerRoom[]) => void): (() => void) => {
  if (!supabase) {
    console.error('[Supabase] Cannot subscribe to server listings: project environment is missing.');
    callback([]);
    return () => {};
  }
  let active = true;
  // Rooms older than this are dead. Must match the window in list_active_p2p_servers().
  const FRESH_WINDOW_MS = 90_000;
  let rpcMissing = false;
  const refresh = async () => {
    // Freshness is judged by database time inside list_active_p2p_servers(). Row-level security alone is not
    // enough: hosts may read their own stale rows, so the host of a dead room kept seeing it in the list.
    let rows: any[] | null = null;
    if (!rpcMissing) {
      const { data, error } = await supabase.rpc('list_active_p2p_servers');
      if (!error) {
        rows = data || [];
      } else if (error.code === 'PGRST202' || error.code === '42883') {
        // Project without the 20261206000100 migration: fall back to the plain query below.
        rpcMissing = true;
        console.warn('[Supabase] list_active_p2p_servers() is missing; apply supabase/migrations/20261206000100_p2p_list_freshness.sql.');
      } else {
        logSupabaseError('load server listings', error);
        return;
      }
    }
    if (rows === null) {
      const { data, error } = await supabase.from('p2p_servers').select('*')
        .in('status', ['active', 'in_game'])
        .order('updated_at', { ascending: false });
      if (error) {
        logSupabaseError('load server listings', error);
        return;
      }
      // Without the function, drop rows the owner can still read after they went stale (client clock).
      const now = Date.now();
      rows = (data || []).filter((row: any) => {
        const t = Date.parse(row.updated_at);
        return Number.isFinite(t) && now - t < FRESH_WINDOW_MS;
      });
    }
    if (active) callback(rows.map(p2pRoomFromRow));
  };
  void refresh();
  const channel = supabase.channel(`p2p-server-listings-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'p2p_servers' }, () => { void refresh(); })
    .subscribe((status, error) => {
      if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && error) {
        logSupabaseError('subscribe to server listings', error);
      }
    });
  const sweepTimer = typeof window !== 'undefined' ? window.setInterval(() => { void refresh(); }, 10_000) : undefined;
  return () => {
    active = false;
    if (sweepTimer !== undefined) window.clearInterval(sweepTimer);
    void supabase?.removeChannel(channel);
  };
};

export const savePlayerDataToCloud = async (
  uid: string,
  saveData: Omit<PlayerCloudSave, 'uid'>
): Promise<void> => {
  const client = requireSupabase();
  const { error } = await client.from('player_saves').upsert({
    uid,
    money: saveData.money,
    health: saveData.health,
    position: sanitizeJson(saveData.position),
    inventory: sanitizeJson(saveData.inventory),
    needs: sanitizeJson(saveData.needs),
    equipped_items: sanitizeJson(saveData.equippedItems),
    version: saveData.version
  }, { onConflict: 'uid' });
  if (error) {
    logSupabaseError('save cloud progress', error);
    throw error;
  }
};

export const loadPlayerDataFromCloud = async (uid: string): Promise<PlayerCloudSave | null> => {
  const client = requireSupabase();
  const { data, error } = await client.from('player_saves').select('*').eq('uid', uid).maybeSingle();
  if (error) {
    logSupabaseError('load cloud progress', error);
    throw error;
  }
  if (!data) return null;
  return {
    uid: data.uid,
    money: Number(data.money),
    health: Number(data.health),
    position: data.position,
    inventory: data.inventory || [],
    needs: data.needs,
    equippedItems: data.equipped_items,
    version: data.version,
    updatedAt: data.updated_at
  };
};

export interface FriendRequestData {
  id?: string;
  senderUid: string;
  senderName: string;
  receiverUid: string;
  receiverName: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt?: string;
  updatedAt?: string;
}

export interface FriendshipData {
  id?: string;
  users: [string, string];
  user1: { uid: string; name: string; nickname?: string; avatarUrl?: string };
  user2: { uid: string; name: string; nickname?: string; avatarUrl?: string };
  createdAt?: string;
}

export interface WorldInviteData {
  id?: string;
  senderUid: string;
  senderName: string;
  receiverUid: string;
  roomCode: string;
  serverName: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt?: string;
  updatedAt?: string;
}

export const updateUserOnlineStatus = async (
  uid: string,
  status: 'online' | 'offline' | 'in_game',
  currentRoomCode: string | null = null
): Promise<void> => {
  if (!supabase) return;
  const { error } = await supabase.from('profiles').update({
    status,
    current_room_code: currentRoomCode ? currentRoomCode.slice(0, 64) : null,
    last_seen: new Date().toISOString()
  }).eq('id', uid);
  if (error) logSupabaseError('update online status', error);
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const searchUsers = async (searchTerm: string): Promise<UserProfileData[]> => {
  const client = requireSupabase();
  const raw = searchTerm.trim();
  if (!raw) return [];
  const term = raw.replace(/[,%()]/g, '').slice(0, 64);
  if (!term) return [];

  const [byNickname, byDisplayName] = await Promise.all([
    client.from('profiles').select('*').ilike('nickname_lower', `${term.toLowerCase()}%`).limit(20),
    client.from('profiles').select('*').ilike('display_name_lower', `${term.toLowerCase()}%`).limit(20)
  ]);
  if (byNickname.error) {
    logSupabaseError('search profiles by nickname', byNickname.error);
    throw byNickname.error;
  }
  if (byDisplayName.error) {
    logSupabaseError('search profiles by display name', byDisplayName.error);
    throw byDisplayName.error;
  }
  const rows = [...(byNickname.data || []), ...(byDisplayName.data || [])];
  if (uuidPattern.test(raw)) {
    const { data, error } = await client.from('profiles').select('*').eq('id', raw).maybeSingle();
    if (error) {
      logSupabaseError('search profile by id', error);
      throw error;
    }
    if (data) rows.push(data);
  }
  return Array.from(new Map(rows.map((row) => [row.id, profileFromRow(row)])).values()).slice(0, 25);
};

export const sendFriendRequest = async (
  senderUid: string,
  senderName: string,
  receiverUid: string,
  receiverName: string
): Promise<string> => {
  const client = requireSupabase();
  const { data, error } = await client.rpc('send_friend_request', {
    p_receiver_uid: receiverUid,
    p_sender_name: senderName.slice(0, 64),
    p_receiver_name: receiverName.slice(0, 64)
  });
  if (error) {
    logSupabaseError('send friend request', error);
    throw error;
  }
  if (typeof data !== 'string') throw new Error('Supabase did not return the friend request id.');
  return data;
};

export const acceptFriendRequest = async (
  request: FriendRequestData,
  _currentUserProfile?: UserProfileData | null
): Promise<void> => {
  if (!request.id) throw new Error('Friend request is missing its id.');
  const { error } = await requireSupabase().rpc('accept_friend_request', { p_request_id: request.id });
  if (error) {
    logSupabaseError('accept friend request', error);
    throw error;
  }
};

export const rejectFriendRequest = async (requestId: string): Promise<void> => {
  const { error } = await requireSupabase().from('friend_requests').delete().eq('id', requestId);
  if (error) {
    logSupabaseError('remove friend request', error);
    throw error;
  }
};

export const removeFriend = async (friendshipId: string): Promise<void> => {
  const { error } = await requireSupabase().from('friendships').delete().eq('id', friendshipId);
  if (error) {
    logSupabaseError('remove friend', error);
    throw error;
  }
};

const subscribeToTable = <T,>(
  table: string,
  loadRows: () => Promise<T[]>,
  callback: (rows: T[]) => void,
  operation: string
): (() => void) => {
  if (!supabase) {
    console.error(`[Supabase] Cannot subscribe to ${operation}: project environment is missing.`);
    callback([]);
    return () => {};
  }
  let active = true;
  const refresh = async () => {
    try {
      const rows = await loadRows();
      if (active) callback(rows);
    } catch (error) {
      logSupabaseError(`load ${operation}`, error);
    }
  };
  void refresh();
  const channel = supabase.channel(`live-${table}-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table }, () => { void refresh(); })
    .subscribe((status, error) => {
      if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && error) {
        logSupabaseError(`subscribe to ${operation}`, error);
      }
    });
  return () => {
    active = false;
    void supabase?.removeChannel(channel);
  };
};

const friendRequestFromRow = (row: any): FriendRequestData => ({
  id: row.id,
  senderUid: row.sender_uid,
  senderName: row.sender_name,
  receiverUid: row.receiver_uid,
  receiverName: row.receiver_name,
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});

const friendshipFromRow = (row: any): FriendshipData => ({
  id: row.id,
  users: row.user_ids,
  user1: row.user1,
  user2: row.user2,
  createdAt: row.created_at
});

export const subscribeToFriends = (uid: string, callback: (friends: FriendshipData[]) => void) =>
  subscribeToTable('friendships', async () => {
    const { data, error } = await requireSupabase().from('friendships').select('*').contains('user_ids', [uid]);
    if (error) throw error;
    return (data || []).map(friendshipFromRow);
  }, callback, 'friends');

export const subscribeToIncomingRequests = (uid: string, callback: (requests: FriendRequestData[]) => void) =>
  subscribeToTable('friend_requests', async () => {
    const { data, error } = await requireSupabase().from('friend_requests')
      .select('*').eq('receiver_uid', uid).eq('status', 'pending');
    if (error) throw error;
    return (data || []).map(friendRequestFromRow);
  }, callback, 'incoming friend requests');

export const subscribeToOutgoingRequests = (uid: string, callback: (requests: FriendRequestData[]) => void) =>
  subscribeToTable('friend_requests', async () => {
    const { data, error } = await requireSupabase().from('friend_requests')
      .select('*').eq('sender_uid', uid).eq('status', 'pending');
    if (error) throw error;
    return (data || []).map(friendRequestFromRow);
  }, callback, 'outgoing friend requests');

export const sendWorldInvite = async (
  senderUid: string,
  senderName: string,
  receiverUid: string,
  roomCode: string,
  serverName: string
): Promise<void> => {
  const { error } = await requireSupabase().from('world_invites').insert({
    sender_uid: senderUid,
    sender_name: senderName.slice(0, 64),
    receiver_uid: receiverUid,
    room_code: roomCode.slice(0, 64),
    server_name: serverName.slice(0, 80),
    status: 'pending'
  });
  if (error) {
    logSupabaseError('send world invite', error);
    throw error;
  }
};

export const subscribeToWorldInvites = (uid: string, callback: (invites: WorldInviteData[]) => void) =>
  subscribeToTable('world_invites', async () => {
    const { data, error } = await requireSupabase().from('world_invites')
      .select('*').eq('receiver_uid', uid).eq('status', 'pending');
    if (error) throw error;
    return (data || []).map((row): WorldInviteData => ({
      id: row.id,
      senderUid: row.sender_uid,
      senderName: row.sender_name,
      receiverUid: row.receiver_uid,
      roomCode: row.room_code,
      serverName: row.server_name,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }));
  }, callback, 'world invites');

export const respondToWorldInvite = async (
  inviteId: string,
  status: 'accepted' | 'declined'
): Promise<void> => {
  const { error } = await requireSupabase().rpc('respond_to_world_invite', {
    p_invite_id: inviteId,
    p_status: status
  });
  if (error) {
    logSupabaseError('respond to world invite', error);
    throw error;
  }
};

export interface HostedServerBackup {
  id?: string;
  hostUid: string;
  hostName?: string;
  roomCode: string;
  serverName: string;
  mapName: string;
  gameMode: string;
  access: 'all' | 'code';
  maxPlayers: number;
  trafficEnabled: boolean;
  vehicleCount: number;
  pedestrianCount: number;
  passwordRequired: boolean;
  savePlayerData: boolean;
  antiCheat: AntiCheatLevel;
  accounts?: Record<string, any>;
  bans?: Record<string, any>;
  mutes?: Record<string, any>;
  playerSaves?: Record<string, any>;
  hostWorldState?: Record<string, any> | null;
  accountsCount?: number;
  bansCount?: number;
  savedPlayersCount?: number;
  lastSavedAt?: number;
  createdAt?: string;
  updatedAt?: string;
  storageSource?: 'cloud' | 'local';
}

const LOCAL_HOSTED_SERVERS_KEY = 'flatbody_hosted_servers_local_v1';
const localHostedListeners = new Set<() => void>();

const notifyLocalHostedListeners = () => {
  localHostedListeners.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.error('[HostedServers] Local backup listener failed:', error);
    }
  });
};

export const buildHostedServerDocId = (hostUid: string, roomCode: string): string => {
  const cleanUid = (hostUid || 'local').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) || 'local';
  const cleanRoom = (roomCode || 'room').toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60) || 'room';
  return `${cleanUid}_${cleanRoom}`.slice(0, 128);
};

export const loadLocalHostedServers = (): HostedServerBackup[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_HOSTED_SERVERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return [];
    return Object.values(parsed)
      .filter((value): value is HostedServerBackup => Boolean(value && typeof value === 'object' && (value as any).roomCode))
      .map((value) => ({ ...value, storageSource: value.storageSource || 'local' }))
      .sort((a, b) => (b.lastSavedAt || 0) - (a.lastSavedAt || 0));
  } catch (error) {
    console.warn('[HostedServers] Failed to read local backups:', error);
    return [];
  }
};

const writeLocalHostedServer = (backup: HostedServerBackup) => {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(LOCAL_HOSTED_SERVERS_KEY);
    const backups: Record<string, HostedServerBackup> = raw ? JSON.parse(raw) : {};
    backups[backup.roomCode.toLowerCase()] = backup;
    localStorage.setItem(LOCAL_HOSTED_SERVERS_KEY, JSON.stringify(backups));
    notifyLocalHostedListeners();
    return true;
  } catch (error) {
    console.warn('[HostedServers] Failed to write local backup:', error);
    return false;
  }
};

const removeLocalHostedServer = (roomCode: string) => {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(LOCAL_HOSTED_SERVERS_KEY);
    if (!raw) return;
    const backups: Record<string, HostedServerBackup> = JSON.parse(raw);
    delete backups[roomCode.toLowerCase()];
    localStorage.setItem(LOCAL_HOSTED_SERVERS_KEY, JSON.stringify(backups));
    notifyLocalHostedListeners();
  } catch (error) {
    console.warn('[HostedServers] Failed to remove local backup:', error);
  }
};

const hostedServerFromRow = (row: any): HostedServerBackup => ({
  id: row.id,
  hostUid: row.host_uid,
  hostName: row.host_name,
  roomCode: row.room_code,
  serverName: row.server_name,
  mapName: row.map_name,
  gameMode: row.game_mode,
  access: row.access,
  maxPlayers: row.max_players,
  trafficEnabled: row.traffic_enabled,
  vehicleCount: row.vehicle_count,
  pedestrianCount: row.pedestrian_count,
  passwordRequired: row.password_required,
  savePlayerData: row.save_player_data,
  antiCheat: row.anti_cheat,
  accounts: row.accounts,
  bans: row.bans,
  mutes: row.mutes,
  playerSaves: row.player_saves,
  hostWorldState: row.host_world_state,
  accountsCount: row.accounts_count,
  bansCount: row.bans_count,
  savedPlayersCount: row.saved_players_count,
  lastSavedAt: Number(row.last_saved_at || 0),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  storageSource: 'cloud'
});

export const saveHostedServerBackup = async (
  backup: Omit<HostedServerBackup, 'id' | 'createdAt' | 'updatedAt' | 'storageSource'>
): Promise<{ savedToCloud: boolean; savedLocally: boolean; docId: string }> => {
  const now = Date.now();
  const cleanRoom = (backup.roomCode || 'room').trim().slice(0, 64);
  const hostUid = auth.currentUser?.uid || backup.hostUid || 'local';
  const docId = buildHostedServerDocId(hostUid, cleanRoom);
  const accounts = backup.accounts || {};
  const bans = backup.bans || {};
  const playerSaves = backup.playerSaves || {};
  const payload: HostedServerBackup = {
    ...sanitizeJson(backup),
    id: docId,
    hostUid,
    hostName: (backup.hostName || 'Хост').trim().slice(0, 64),
    roomCode: cleanRoom,
    serverName: (backup.serverName || `Сервер ${cleanRoom}`).trim().slice(0, 80),
    mapName: (backup.mapName || 'flatbody').trim().slice(0, 64),
    gameMode: (backup.gameMode || 'free_roam').trim().slice(0, 32),
    access: backup.access === 'code' ? 'code' : 'all',
    maxPlayers: Math.max(1, Math.min(32, Math.round(backup.maxPlayers || 8))),
    trafficEnabled: Boolean(backup.trafficEnabled),
    vehicleCount: Math.max(0, Math.min(200, Math.round(backup.vehicleCount ?? 15))),
    pedestrianCount: Math.max(0, Math.min(200, Math.round(backup.pedestrianCount ?? 10))),
    passwordRequired: Boolean(backup.passwordRequired),
    savePlayerData: backup.savePlayerData !== false,
    antiCheat: backup.antiCheat === 'none' || backup.antiCheat === 'strict' ? backup.antiCheat : 'moderate',
    accounts,
    bans,
    mutes: backup.mutes || {},
    playerSaves,
    hostWorldState: backup.hostWorldState || null,
    accountsCount: Object.keys(accounts).length,
    bansCount: Object.keys(bans).length,
    savedPlayersCount: Object.keys(playerSaves).length,
    lastSavedAt: now,
    storageSource: auth.currentUser ? 'cloud' : 'local'
  };

  const savedLocally = writeLocalHostedServer(payload);
  if (!auth.currentUser || !supabase) {
    return { savedToCloud: false, savedLocally, docId };
  }

  const { error } = await supabase.from('hosted_servers').upsert({
    id: docId,
    host_uid: auth.currentUser.uid,
    host_name: payload.hostName,
    room_code: cleanRoom,
    server_name: payload.serverName,
    map_name: payload.mapName,
    game_mode: payload.gameMode,
    access: payload.access,
    max_players: payload.maxPlayers,
    traffic_enabled: payload.trafficEnabled,
    vehicle_count: payload.vehicleCount,
    pedestrian_count: payload.pedestrianCount,
    password_required: payload.passwordRequired,
    save_player_data: payload.savePlayerData,
    anti_cheat: payload.antiCheat,
    accounts: sanitizeJson(payload.accounts),
    bans: sanitizeJson(payload.bans),
    mutes: sanitizeJson(payload.mutes),
    player_saves: sanitizeJson(payload.playerSaves),
    host_world_state: sanitizeJson(payload.hostWorldState),
    accounts_count: payload.accountsCount,
    bans_count: payload.bansCount,
    saved_players_count: payload.savedPlayersCount,
    last_saved_at: now
  }, { onConflict: 'id' });
  if (error) {
    logSupabaseError('save hosted server backup', error);
    return { savedToCloud: false, savedLocally, docId };
  }
  return { savedToCloud: true, savedLocally, docId };
};

export const deleteHostedServerBackup = async (serverId: string | undefined, roomCode: string): Promise<void> => {
  removeLocalHostedServer(roomCode);
  const hostUid = auth.currentUser?.uid;
  if (!hostUid || !supabase) return;
  const targetId = serverId || buildHostedServerDocId(hostUid, roomCode);
  const { error } = await supabase.from('hosted_servers').delete().eq('id', targetId);
  if (error) {
    logSupabaseError('delete hosted server backup', error);
    throw error;
  }
};

export const subscribeToHostedServers = (
  hostUid: string | null | undefined,
  callback: (servers: HostedServerBackup[]) => void
): (() => void) => {
  let cloudServers: HostedServerBackup[] = [];
  const emitMerged = () => {
    const byRoom = new Map<string, HostedServerBackup>();
    for (const local of loadLocalHostedServers()) {
      if (!hostUid || !local.hostUid || local.hostUid === 'local' || local.hostUid === hostUid) {
        byRoom.set(local.roomCode.toLowerCase(), { ...local, storageSource: 'local' });
      }
    }
    for (const cloud of cloudServers) {
      const key = cloud.roomCode.toLowerCase();
      const local = byRoom.get(key);
      if (!local || (cloud.lastSavedAt || 0) >= (local.lastSavedAt || 0)) {
        byRoom.set(key, cloud);
      } else {
        byRoom.set(key, { ...local, id: cloud.id, storageSource: 'cloud' });
      }
    }
    callback(Array.from(byRoom.values()).sort((a, b) => (b.lastSavedAt || 0) - (a.lastSavedAt || 0)));
  };

  localHostedListeners.add(emitMerged);
  emitMerged();
  if (!hostUid || !supabase) {
    return () => localHostedListeners.delete(emitMerged);
  }

  let active = true;
  const refresh = async () => {
    const { data, error } = await supabase.from('hosted_servers').select('*').eq('host_uid', hostUid);
    if (error) {
      logSupabaseError('load hosted server backups', error);
      return;
    }
    if (!active) return;
    cloudServers = (data || []).map(hostedServerFromRow);
    emitMerged();
  };
  void refresh();
  const channel = supabase.channel(`hosted-servers-${hostUid}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'hosted_servers', filter: `host_uid=eq.${hostUid}` }, () => {
      void refresh();
    })
    .subscribe((status, error) => {
      if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && error) {
        logSupabaseError('subscribe to hosted server backups', error);
      }
    });
  return () => {
    active = false;
    localHostedListeners.delete(emitMerged);
    void supabase?.removeChannel(channel);
  };
};
