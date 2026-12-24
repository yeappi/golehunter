-- テスト期間の保存場所。ゲーム全体を1つのまとまりで持つ。読み書きできるのはサーバー（service_role）だけ
create schema if not exists golehunter;
create table golehunter.state (id int primary key check (id = 1), version bigint not null, world jsonb not null, updated_at timestamptz not null default now());
alter table golehunter.state enable row level security;

create function public.golehunter_load() returns jsonb language sql stable security definer set search_path = '' as
  $$ select jsonb_build_object('version', version, 'world', world) from golehunter.state where id = 1 $$;
-- 読んだ時の版と同じ時だけ書く。違えば false で、呼び出し側が読み直す
create function public.golehunter_save(expected bigint, next jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if expected = 0 then insert into golehunter.state (id, version, world) values (1, 1, next) on conflict do nothing;
  else update golehunter.state set version = version + 1, world = next, updated_at = now() where id = 1 and version = expected;
  end if;
  return found;
end $$;
revoke all on function public.golehunter_load(), public.golehunter_save(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.golehunter_load(), public.golehunter_save(bigint, jsonb) to service_role;
