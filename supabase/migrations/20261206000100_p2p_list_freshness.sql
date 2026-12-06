-- Server catalogue freshness.
--
-- Row-level security alone cannot keep dead rooms out of the browser: hosts must be able to read their own
-- stale rows (to update and delete them), so the host of a dead room kept seeing it in the public list.
-- The list is now read through a function that applies the freshness window itself, using database time.
create or replace function public.list_active_p2p_servers()
returns setof public.p2p_servers
language sql
stable
security invoker
set search_path = public
as $$
  select *
  from public.p2p_servers
  where status in ('active', 'in_game')
    and updated_at > now() - interval '90 seconds'
  order by updated_at desc
  limit 200;
$$;

revoke all on function public.list_active_p2p_servers() from public;
grant execute on function public.list_active_p2p_servers() to anon, authenticated;

-- Catalogue rows are ephemeral: a room that has not sent a heartbeat for ten minutes is gone for good.
-- Hosts call this when they open a room, so dead rows do not pile up. It removes nothing a live host owns.
create or replace function public.purge_stale_p2p_servers()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from public.p2p_servers
  where updated_at < now() - interval '10 minutes';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.purge_stale_p2p_servers() from public, anon;
grant execute on function public.purge_stale_p2p_servers() to authenticated;

-- One-off cleanup of rows left behind by hosts that closed the tab without removing their room.
delete from public.p2p_servers where updated_at < now() - interval '10 minutes';
