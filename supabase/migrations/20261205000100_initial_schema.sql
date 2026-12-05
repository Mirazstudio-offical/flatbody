create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  display_name_lower text not null default '',
  nickname text not null default '',
  nickname_lower text not null default '',
  avatar_url text not null default '',
  bio text not null default '',
  status text not null default 'offline' check (status in ('online', 'offline', 'in_game')),
  current_room_code text,
  stats jsonb not null default '{"gamesPlayed":0,"distanceDriven":0,"moneyEarned":0}'::jsonb,
  last_seen timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.p2p_servers (
  id uuid primary key default gen_random_uuid(),
  host_uid uuid not null references auth.users (id) on delete cascade,
  host_name text not null,
  name text not null,
  peer_id text not null,
  max_players integer not null check (max_players between 1 and 32),
  current_players integer not null check (current_players between 1 and 32),
  map_name text not null default '',
  game_mode text not null default '',
  is_private boolean not null default false,
  status text not null check (status in ('active', 'in_game', 'closed')),
  traffic_enabled boolean,
  vehicle_count integer,
  pedestrian_count integer,
  has_password boolean,
  save_player_data boolean,
  anti_cheat text check (anti_cheat is null or anti_cheat in ('none', 'moderate', 'strict')),
  metadata jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists p2p_servers_status_updated_idx
  on public.p2p_servers (status, updated_at desc);

create table if not exists public.player_saves (
  uid uuid primary key references auth.users (id) on delete cascade,
  money numeric not null default 0,
  health numeric not null default 100,
  position jsonb not null default '{"x":0,"y":0}'::jsonb,
  inventory jsonb not null default '[]'::jsonb,
  needs jsonb,
  equipped_items jsonb,
  version text,
  updated_at timestamptz not null default now()
);

create table if not exists public.friend_requests (
  id text primary key,
  sender_uid uuid not null references auth.users (id) on delete cascade,
  sender_name text not null,
  receiver_uid uuid not null references auth.users (id) on delete cascade,
  receiver_name text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sender_uid <> receiver_uid)
);

create index if not exists friend_requests_receiver_status_idx
  on public.friend_requests (receiver_uid, status);
create index if not exists friend_requests_sender_status_idx
  on public.friend_requests (sender_uid, status);

create table if not exists public.friendships (
  id text primary key,
  user_ids uuid[] not null check (cardinality(user_ids) = 2),
  user1 jsonb not null,
  user2 jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists friendships_user_ids_idx
  on public.friendships using gin (user_ids);

create table if not exists public.world_invites (
  id uuid primary key default gen_random_uuid(),
  sender_uid uuid not null references auth.users (id) on delete cascade,
  sender_name text not null,
  receiver_uid uuid not null references auth.users (id) on delete cascade,
  room_code text not null,
  server_name text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sender_uid <> receiver_uid)
);

create index if not exists world_invites_receiver_status_idx
  on public.world_invites (receiver_uid, status);

create table if not exists public.hosted_servers (
  id text primary key,
  host_uid uuid not null references auth.users (id) on delete cascade,
  host_name text not null default '',
  room_code text not null,
  server_name text not null,
  map_name text not null,
  game_mode text not null,
  access text not null check (access in ('all', 'code')),
  max_players integer not null check (max_players between 1 and 32),
  traffic_enabled boolean not null,
  vehicle_count integer not null check (vehicle_count between 0 and 200),
  pedestrian_count integer not null check (pedestrian_count between 0 and 200),
  password_required boolean not null,
  save_player_data boolean not null,
  anti_cheat text not null check (anti_cheat in ('none', 'moderate', 'strict')),
  accounts jsonb not null default '{}'::jsonb,
  bans jsonb not null default '{}'::jsonb,
  mutes jsonb not null default '{}'::jsonb,
  player_saves jsonb not null default '{}'::jsonb,
  host_world_state jsonb,
  accounts_count integer not null default 0,
  bans_count integer not null default 0,
  saved_players_count integer not null default 0,
  last_saved_at bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (host_uid, room_code)
);

create index if not exists hosted_servers_host_uid_idx
  on public.hosted_servers (host_uid);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  initial_name text;
begin
  initial_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'display_name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Пилот'
  );

  insert into public.profiles (id, display_name, display_name_lower, nickname, nickname_lower, avatar_url)
  values (
    new.id,
    left(initial_name, 64),
    lower(left(initial_name, 64)),
    left(initial_name, 32),
    lower(left(initial_name, 32)),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists auth_user_created_profile on auth.users;
create trigger auth_user_created_profile
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
drop trigger if exists p2p_servers_set_updated_at on public.p2p_servers;
create trigger p2p_servers_set_updated_at before update on public.p2p_servers
  for each row execute function public.set_updated_at();
drop trigger if exists friend_requests_set_updated_at on public.friend_requests;
create trigger friend_requests_set_updated_at before update on public.friend_requests
  for each row execute function public.set_updated_at();
drop trigger if exists world_invites_set_updated_at on public.world_invites;
create trigger world_invites_set_updated_at before update on public.world_invites
  for each row execute function public.set_updated_at();
drop trigger if exists hosted_servers_set_updated_at on public.hosted_servers;
create trigger hosted_servers_set_updated_at before update on public.hosted_servers
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.p2p_servers enable row level security;
alter table public.player_saves enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.world_invites enable row level security;
alter table public.hosted_servers enable row level security;

drop policy if exists "profiles are readable by authenticated users" on public.profiles;
create policy "profiles are readable by authenticated users"
  on public.profiles for select to authenticated using (true);
drop policy if exists "users manage their own profile" on public.profiles;
create policy "users manage their own profile"
  on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "active p2p rooms are visible" on public.p2p_servers;
create policy "active p2p rooms are visible"
  on public.p2p_servers for select to anon, authenticated
  using (status in ('active', 'in_game'));
drop policy if exists "hosts create their own p2p rooms" on public.p2p_servers;
create policy "hosts create their own p2p rooms"
  on public.p2p_servers for insert to authenticated
  with check (host_uid = (select auth.uid()));
drop policy if exists "hosts update their own p2p rooms" on public.p2p_servers;
create policy "hosts update their own p2p rooms"
  on public.p2p_servers for update to authenticated
  using (host_uid = (select auth.uid())) with check (host_uid = (select auth.uid()));
drop policy if exists "hosts delete their own p2p rooms" on public.p2p_servers;
create policy "hosts delete their own p2p rooms"
  on public.p2p_servers for delete to authenticated
  using (host_uid = (select auth.uid()));

drop policy if exists "users manage their own save" on public.player_saves;
create policy "users manage their own save"
  on public.player_saves for all to authenticated
  using (uid = (select auth.uid())) with check (uid = (select auth.uid()));

drop policy if exists "participants read friend requests" on public.friend_requests;
create policy "participants read friend requests"
  on public.friend_requests for select to authenticated
  using (sender_uid = (select auth.uid()) or receiver_uid = (select auth.uid()));
drop policy if exists "users send their own friend requests" on public.friend_requests;
create policy "users send their own friend requests"
  on public.friend_requests for insert to authenticated
  with check (sender_uid = (select auth.uid()) and sender_uid <> receiver_uid and status = 'pending');
drop policy if exists "participants delete friend requests" on public.friend_requests;
create policy "participants delete friend requests"
  on public.friend_requests for delete to authenticated
  using (sender_uid = (select auth.uid()) or receiver_uid = (select auth.uid()));

drop policy if exists "friends can see their friendship" on public.friendships;
create policy "friends can see their friendship"
  on public.friendships for select to authenticated
  using ((select auth.uid()) = any(user_ids));
drop policy if exists "friends can remove their friendship" on public.friendships;
create policy "friends can remove their friendship"
  on public.friendships for delete to authenticated
  using ((select auth.uid()) = any(user_ids));

create or replace function public.send_friend_request(
  p_receiver_uid uuid,
  p_sender_name text,
  p_receiver_name text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_id text;
  actor_uid uuid := (select auth.uid());
begin
  if actor_uid is null or p_receiver_uid = actor_uid then
    raise exception 'Invalid friend request';
  end if;

  if exists (
    select 1 from public.friendships
    where actor_uid = any(user_ids) and p_receiver_uid = any(user_ids)
  ) then
    raise exception 'Players are already friends';
  end if;

  request_id := actor_uid::text || '_' || p_receiver_uid::text;
  insert into public.friend_requests (
    id, sender_uid, sender_name, receiver_uid, receiver_name, status
  )
  values (
    request_id,
    actor_uid,
    left(coalesce(p_sender_name, ''), 64),
    p_receiver_uid,
    left(coalesce(p_receiver_name, ''), 64),
    'pending'
  )
  on conflict (id) do update
  set sender_name = excluded.sender_name,
      receiver_name = excluded.receiver_name,
      status = 'pending',
      updated_at = now()
  where public.friend_requests.sender_uid = actor_uid
    and public.friend_requests.receiver_uid = p_receiver_uid;

  return request_id;
end;
$$;

revoke all on function public.send_friend_request(uuid, text, text) from public;
grant execute on function public.send_friend_request(uuid, text, text) to authenticated;

drop policy if exists "invite participants can read invites" on public.world_invites;
create policy "invite participants can read invites"
  on public.world_invites for select to authenticated
  using (sender_uid = (select auth.uid()) or receiver_uid = (select auth.uid()));
drop policy if exists "users send their own invites" on public.world_invites;
create policy "users send their own invites"
  on public.world_invites for insert to authenticated
  with check (sender_uid = (select auth.uid()) and sender_uid <> receiver_uid and status = 'pending');
drop policy if exists "invite participants delete invites" on public.world_invites;
create policy "invite participants delete invites"
  on public.world_invites for delete to authenticated
  using (sender_uid = (select auth.uid()) or receiver_uid = (select auth.uid()));

drop policy if exists "hosts manage their server backups" on public.hosted_servers;
create policy "hosts manage their server backups"
  on public.hosted_servers for all to authenticated
  using (host_uid = (select auth.uid())) with check (host_uid = (select auth.uid()));

create or replace function public.accept_friend_request(p_request_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.friend_requests%rowtype;
  sender_profile public.profiles%rowtype;
  receiver_profile public.profiles%rowtype;
  friendship_id text;
begin
  select * into request_row
  from public.friend_requests
  where id = p_request_id
    and receiver_uid = (select auth.uid())
    and status = 'pending'
  for update;

  if not found then
    raise exception 'Friend request not found or no longer pending';
  end if;

  select * into sender_profile from public.profiles where id = request_row.sender_uid;
  select * into receiver_profile from public.profiles where id = request_row.receiver_uid;

  friendship_id := least(request_row.sender_uid::text, request_row.receiver_uid::text)
    || '_' || greatest(request_row.sender_uid::text, request_row.receiver_uid::text);

  update public.friend_requests set status = 'accepted' where id = p_request_id;
  insert into public.friendships (id, user_ids, user1, user2)
  values (
    friendship_id,
    array[request_row.sender_uid, request_row.receiver_uid],
    jsonb_build_object(
      'uid', request_row.sender_uid,
      'name', coalesce(nullif(sender_profile.display_name, ''), request_row.sender_name),
      'nickname', sender_profile.nickname,
      'avatarUrl', sender_profile.avatar_url
    ),
    jsonb_build_object(
      'uid', request_row.receiver_uid,
      'name', coalesce(nullif(receiver_profile.display_name, ''), request_row.receiver_name),
      'nickname', receiver_profile.nickname,
      'avatarUrl', receiver_profile.avatar_url
    )
  )
  on conflict (id) do nothing;
end;
$$;

revoke all on function public.accept_friend_request(text) from public;
grant execute on function public.accept_friend_request(text) to authenticated;

create or replace function public.respond_to_world_invite(p_invite_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('accepted', 'declined') then
    raise exception 'Invalid invite response';
  end if;

  update public.world_invites
  set status = p_status
  where id = p_invite_id
    and receiver_uid = (select auth.uid())
    and status = 'pending';

  if not found then
    raise exception 'Invite not found or no longer pending';
  end if;
end;
$$;

revoke all on function public.respond_to_world_invite(uuid, text) from public;
grant execute on function public.respond_to_world_invite(uuid, text) to authenticated;

grant select on public.p2p_servers to anon, authenticated;
grant select, insert, update, delete on
  public.profiles, public.player_saves, public.friend_requests, public.friendships,
  public.world_invites, public.hosted_servers
  to authenticated;
grant select, insert, update, delete on public.p2p_servers to authenticated;

do $$
declare
  target_table text;
begin
  foreach target_table in array array[
    'profiles', 'p2p_servers', 'friend_requests', 'friendships',
    'world_invites', 'hosted_servers'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = target_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', target_table);
    end if;
  end loop;
end;
$$;
