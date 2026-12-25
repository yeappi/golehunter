-- golehunter の土台。まだどの本番にも適用していない。
-- 未反映: 1人の攻撃力（quests.power）、追放投票（votes）、抜けた記録（exits）。適用する前に足す。
-- 方針: 画面からは「読む」だけ。書き込みはすべてサーバー側の関数が行う（AP・HPの改ざんと二重処理を防ぐ）。
create schema if not exists golehunter;
set search_path = golehunter;

create table users (id uuid primary key, name text not null check (char_length(name) between 1 and 12), color text not null, created_at timestamptz not null default now());
create table groups (id uuid primary key default gen_random_uuid(), name text not null check (char_length(name) between 1 and 16), created_at timestamptz not null default now());
create table members (
  group_id uuid not null references groups on delete cascade, user_id uuid not null references users on delete cascade,
  spirit boolean not null default false, pillow jsonb,   -- 前がミス（次は必ず当たる）、寝ている間に置かれた力と日付
  ap int not null default 0 check (ap >= 0), joined_at timestamptz not null default now(), primary key (group_id, user_id));
create index on members (user_id);

-- 記録本体は1件だけ。グループごとのコピーは作らない
create table records (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users on delete cascade,
  day date not null, at timestamptz not null default now(),
  kind text not null check (kind in ('meal', 'activity', 'exercise', 'weight')),
  public_text text not null, shared boolean not null default true);
create index on records (user_id, at desc);
-- 仲間に見せない値（実体重など）は、行ごと別の表に分ける
create table record_private (record_id uuid primary key references records on delete cascade, user_id uuid not null references users on delete cascade, input jsonb not null);
-- 同じ人・同じ日・同じ行動のAPは1回だけ
create table grants (user_id uuid not null references users on delete cascade, day date not null, source text not null, ap int not null default 0 check (ap >= 0), primary key (user_id, day, source));

create table messages (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references groups on delete cascade, user_id uuid references users on delete set null,
  body text not null check (char_length(body) between 1 and 500), at timestamptz not null default now(),
  to_user uuid references users on delete set null, re_record uuid references records on delete set null);   -- メンションした相手、返事をした記録
create index on messages (group_id, at desc);
create table reactions (message_id uuid references messages on delete cascade, user_id uuid references users on delete cascade, reaction text not null, primary key (message_id, user_id, reaction));
create table likes (group_id uuid references groups on delete cascade, record_id uuid references records on delete cascade, user_id uuid references users on delete cascade, day date not null, primary key (group_id, record_id, user_id));

create table quests (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references groups on delete cascade,
  enemy_id text not null, members int not null check (members > 0), start_day date not null, days int not null check (days > 0),
  max_hp int not null, hp int not null check (hp between 0 and max_hp), status text not null default 'active' check (status in ('active', 'won', 'lost')),
  ended_day date, processed_days int not null default 0, guard_until int not null default 0, day_cuts int not null default 0,
  sleep_day date, whet uuid[] not null default '{}', place text not null default 'alley',
  gifts jsonb not null default '[]');                -- 置き土産。次の攻撃が必ず強以上になる人と、くれた人   -- 眠り薬が効く日、次の攻撃が会心になる人
create unique index one_active_quest on quests (group_id) where status = 'active';
create table attacks (
  id uuid primary key default gen_random_uuid(), quest_id uuid not null references quests on delete cascade, group_id uuid not null references groups on delete cascade,
  user_id uuid references users on delete set null, day date not null, at timestamptz not null default now(),
  tier int not null, hits int[] not null, total int not null check (total >= 0), foe_heal int, guarded boolean not null, auto boolean not null default false, strong boolean not null default false,
  dice int[], level int check (level between 0 and 5), kind text, extra text check (extra in ('rush', 'double', 'relay', 'gift', 'heal')),
  from_attack uuid references attacks on delete cascade,   -- 連チャンやリレーで続いた時の、最初の攻撃
  gifted boolean not null default false, ended jsonb, gift_to uuid, heal jsonb, bet int);
-- 倍プッシュの途中。次の目が入っているので、画面からは読めない。進める関数が、色だけを本人に返す
create table bets (
  group_id uuid not null references groups on delete cascade, user_id uuid not null references users on delete cascade, quest_id uuid not null references quests on delete cascade,
  day date not null, at timestamptz not null default now(), result jsonb not null, now int not null check (now >= 0), won int not null default 0, next_die int not null check (next_die between 1 and 6), hint int not null,
  primary key (group_id, user_id));
create index on attacks (quest_id, day);
-- 承認攻撃。偶然出て、仲間の承認がそろうと発動する
create table strongs (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references groups on delete cascade, quest_id uuid not null references quests on delete cascade,
  user_id uuid not null references users on delete cascade, day date not null, at timestamptz not null default now(), need int not null check (need > 0),
  status text not null default 'wait' check (status in ('wait', 'fired', 'missed', 'gone')), end_at timestamptz, total int not null default 0, waited uuid[] not null default '{}');
create unique index one_waiting_strong on strongs (group_id) where status = 'wait';
create table approvals (strong_id uuid references strongs on delete cascade, user_id uuid references users on delete cascade, at timestamptz not null default now(), primary key (strong_id, user_id));
create table reports (
  id uuid primary key default gen_random_uuid(), quest_id uuid not null references quests on delete cascade, group_id uuid not null references groups on delete cascade,
  day date not null, at timestamptz not null default now(), kind text not null check (kind in ('day', 'won', 'lost')), turn jsonb, damage jsonb not null, mvp uuid[] not null,
  asleep uuid[] not null default '{}', slept jsonb, culprit uuid[] not null default '{}',   -- 記録しなかった人、その日数、戦犯
  unique (quest_id, kind, day));                      -- 同じ日を二度締めない
create table reads (user_id uuid references users on delete cascade, group_id uuid references groups on delete cascade, tab text check (tab in ('battle', 'chat', 'log')), at timestamptz not null, primary key (user_id, group_id, tab));
-- 本人だけに届くお知らせ（いいね・リアクション）。敵の行動と決着は reports から出す
create table notices (
  id uuid primary key default gen_random_uuid(), to_user uuid not null references users on delete cascade, from_user uuid not null references users on delete cascade,
  group_id uuid not null references groups on delete cascade, record_id uuid references records on delete cascade, message_id uuid references messages on delete cascade,
  reaction text, at timestamptz not null default now(), check (num_nonnulls(record_id, message_id) = 1));
create index on notices (to_user, at desc);
create table notice_reads (user_id uuid primary key references users on delete cascade, at timestamptz not null);
-- まだ記録していない仲間への煽り。同じ言葉は1日1回
create table pokes (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references groups on delete cascade, from_user uuid not null references users on delete cascade,
  to_user uuid not null references users on delete cascade, line int not null, day date not null, at timestamptz not null default now(),
  check (from_user <> to_user), unique (group_id, from_user, to_user, day, line));
-- 本人だけが見る目標
create table goals (user_id uuid primary key references users on delete cascade, kg numeric(4,1) check (kg between 20 and 300), body text not null default '' check (char_length(body) <= 40), from_kg numeric(4,1));
-- 1人×1グループの通算成績
create table tallies (
  group_id uuid not null references groups on delete cascade, user_id uuid not null references users on delete cascade,
  damage int not null default 0, hits int not null default 0, best int not null default 0, mvp int not null default 0, lost int not null default 0, guilty int not null default 0, slept int not null default 0,
  kills jsonb not null default '{}', primary key (group_id, user_id));
-- コインと券、アイテム、シール。本人だけに見える
create table wallets (user_id uuid primary key references users on delete cascade, coins int not null default 0 check (coins >= 0), tickets int not null default 0 check (tickets >= 0));
create table items (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users on delete cascade, kind text not null check (kind in ('stop', 'sleep', 'whet', 'brk', 'swap')),
  grade int check (grade between 0 and 2), until date not null, check ((grade is null) = (kind in ('brk', 'swap'))));
create index on items (user_id, until);
create table seals (user_id uuid references users on delete cascade, enemy_id text not null, count int not null check (count > 0), primary key (user_id, enemy_id));
-- サブクエスト。coins はもらった額で、まだなら空。みんな用は1日1回だけ
create table sub_quests (user_id uuid references users on delete cascade, group_id uuid references groups on delete cascade, day date not null, sub text not null, coins int, primary key (user_id, group_id, day, sub));
create table team_subs (group_id uuid references groups on delete cascade, day date not null, at timestamptz not null default now(), primary key (group_id, day));
create table item_uses (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references groups on delete cascade, user_id uuid references users on delete set null, quest_id uuid not null references quests on delete cascade,
  kind text not null, grade int, ok boolean not null, at timestamptz not null default now());
-- 二重送信の検出。同じ id が来たら、保存済みの結果を返す
create table commands (id uuid primary key, user_id uuid not null references users on delete cascade, result jsonb not null, at timestamptz not null default now());

-- 権限。RLSの再帰を避けるため、所属の確認だけ関数にする
create function in_group(g uuid) returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select 1 from golehunter.members where group_id = g and user_id = (select auth.uid())) $$;
create function shares_group(u uuid) returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select 1 from golehunter.members a join golehunter.members b using (group_id) where a.user_id = (select auth.uid()) and b.user_id = u) $$;
-- 参加する前の記録は、後から入ったグループの人には見せない
create function reaches_me(u uuid, recorded timestamptz) returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select 1 from golehunter.members a join golehunter.members b using (group_id) where a.user_id = (select auth.uid()) and b.user_id = u and recorded >= b.joined_at) $$;
create function can_see_record(r uuid) returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select 1 from golehunter.records x where x.id = r and (x.user_id = (select auth.uid()) or (x.shared and golehunter.reaches_me(x.user_id, x.at)))) $$;
revoke all on function in_group(uuid), shares_group(uuid), reaches_me(uuid, timestamptz), can_see_record(uuid) from public;
grant execute on function in_group(uuid), shares_group(uuid), reaches_me(uuid, timestamptz), can_see_record(uuid) to authenticated;

do $$ declare t text; begin
  foreach t in array array['users','groups','members','records','record_private','grants','messages','reactions','likes','quests','attacks','strongs','approvals','bets','reports','reads','notices','notice_reads','goals','pokes','tallies','commands','wallets','items','seals','sub_quests','team_subs','item_uses'] loop
    execute format('alter table golehunter.%I enable row level security', t);
  end loop;
end $$;
create policy see on users for select to authenticated using (id = (select auth.uid()) or shares_group(id));
create policy see on groups for select to authenticated using (in_group(id));
create policy see on members for select to authenticated using (in_group(group_id));
create policy see on records for select to authenticated using (user_id = (select auth.uid()) or (shared and reaches_me(user_id, at)));
create policy own on record_private for select to authenticated using (user_id = (select auth.uid()));
create policy see on grants for select to authenticated using (user_id = (select auth.uid()));
create policy see on messages for select to authenticated using (in_group(group_id));
create policy see on reactions for select to authenticated using (exists (select 1 from messages m where m.id = message_id));
create policy see on likes for select to authenticated using (in_group(group_id) and can_see_record(record_id));
create policy see on quests for select to authenticated using (in_group(group_id));
create policy see on attacks for select to authenticated using (in_group(group_id));
create policy see on strongs for select to authenticated using (in_group(group_id));
create policy see on approvals for select to authenticated using (exists (select 1 from strongs s where s.id = strong_id));
create policy see on reports for select to authenticated using (in_group(group_id));
create policy own on reads for select to authenticated using (user_id = (select auth.uid()));
create policy own on notices for select to authenticated using (to_user = (select auth.uid()));
create policy own on notice_reads for select to authenticated using (user_id = (select auth.uid()));
create policy own on goals for select to authenticated using (user_id = (select auth.uid()));
create policy see on pokes for select to authenticated using (in_group(group_id));
create policy see on tallies for select to authenticated using (in_group(group_id));
create policy own on wallets for select to authenticated using (user_id = (select auth.uid()));
create policy own on items for select to authenticated using (user_id = (select auth.uid()));
create policy own on seals for select to authenticated using (user_id = (select auth.uid()));
create policy own on sub_quests for select to authenticated using (user_id = (select auth.uid()));
create policy see on team_subs for select to authenticated using (in_group(group_id));
create policy see on item_uses for select to authenticated using (in_group(group_id));
-- commands には閲覧の許可を作らない（サーバー専用）

grant usage on schema golehunter to authenticated, service_role;
grant select on all tables in schema golehunter to authenticated;
grant all on all tables in schema golehunter to service_role;
