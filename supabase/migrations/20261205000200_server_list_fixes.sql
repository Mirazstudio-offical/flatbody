-- Server list freshness is checked with database time, so a wrong clock on a player's device
-- can no longer hide live rooms.
drop policy if exists "active p2p rooms are visible" on public.p2p_servers;
create policy "active p2p rooms are visible"
  on public.p2p_servers for select to anon, authenticated
  using (status in ('active', 'in_game') and updated_at > now() - interval '90 seconds');

-- Hosts must still see their own stale or closed rooms to update and delete them.
drop policy if exists "hosts read their own p2p rooms" on public.p2p_servers;
create policy "hosts read their own p2p rooms"
  on public.p2p_servers for select to authenticated
  using (host_uid = (select auth.uid()));

-- Supabase grants EXECUTE to anon by default; "revoke ... from public" does not remove it.
revoke execute on function public.send_friend_request(uuid, text, text) from anon;
revoke execute on function public.accept_friend_request(text) from anon;
revoke execute on function public.respond_to_world_invite(uuid, text) from anon;
revoke execute on function public.create_profile_for_new_user() from public, anon, authenticated;

-- Profiles for accounts registered before the trigger existed.
insert into public.profiles (id, display_name, display_name_lower, nickname, nickname_lower)
select u.id, n.name, lower(n.name), left(n.name, 32), lower(left(n.name, 32))
from auth.users u
cross join lateral (
  select left(coalesce(nullif(u.raw_user_meta_data ->> 'display_name', ''),
                       nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
                       'Пилот'), 64) as name
) n
on conflict (id) do nothing;
