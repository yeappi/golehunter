-- 権限と制約の確認。使い捨てのPostgreSQLで実行する: npm run test:db
\set ON_ERROR_STOP 1
insert into golehunter.users select ('00000000-0000-0000-0000-00000000000'||i)::uuid, 'u'||i, '#fff' from generate_series(1,3) i;
insert into golehunter.groups values ('10000000-0000-0000-0000-000000000001','g1'),('10000000-0000-0000-0000-000000000002','g2');
insert into golehunter.members(group_id,user_id) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002'),('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003');
insert into golehunter.records(id,user_id,day,kind,public_text,shared) values ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','2026-12-24','weight','前回から −0.3kg',true),('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','2026-12-24','meal','秘密',false);
insert into golehunter.record_private values ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','{"kg":71.3}');
insert into golehunter.messages(group_id,user_id,channel,body) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','talk','やあ');
create function pg_temp.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create function pg_temp.ok(name text, pass boolean) returns void language plpgsql as $$ begin if pass is not true then raise exception 'NG: %', name; end if; raise notice 'OK: %', name; end $$;
insert into golehunter.records(user_id,day,at,kind,public_text) values ('00000000-0000-0000-0000-000000000001','2026-12-01',now() - interval '20 days','meal','参加前');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select pg_temp.ok('仲間には、参加後の共有した記録だけ見える', (select count(*) = 1 from golehunter.records));
select pg_temp.ok('仲間には実体重が見えない', (select count(*) = 0 from golehunter.record_private));
select pg_temp.ok('仲間には会話が見える', (select count(*) = 1 from golehunter.messages));
select pg_temp.ok('APを直接書き換えられない', pg_temp.fails('update golehunter.members set ap = 99'));
select pg_temp.ok('記録を直接追加できない', pg_temp.fails($$insert into golehunter.records(user_id,day,kind,public_text) values (auth.uid(),'2026-12-24','meal','x')$$));
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
select pg_temp.ok('別グループの人には何も見えない', (select count(*) = 0 from golehunter.records) and (select count(*) = 0 from golehunter.messages) and (select count(*) = 1 from golehunter.users));
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select pg_temp.ok('本人には全部見える', (select count(*) = 3 from golehunter.records) and (select count(*) = 1 from golehunter.record_private));
reset role;
insert into golehunter.grants values ('00000000-0000-0000-0000-000000000001','2026-12-24','meal');
select pg_temp.ok('同じ日の同じ行動でAPは2回付かない', pg_temp.fails($$insert into golehunter.grants values ('00000000-0000-0000-0000-000000000001','2026-12-24','meal')$$));
insert into golehunter.quests(group_id,enemy_id,members,start_day,days,max_hp,hp) values ('10000000-0000-0000-0000-000000000001','moth',2,'2026-12-24',3,222,222);
select pg_temp.ok('1グループに戦闘中の敵は1体だけ', pg_temp.fails($$insert into golehunter.quests(group_id,enemy_id,members,start_day,days,max_hp,hp) values ('10000000-0000-0000-0000-000000000001','moth',2,'2026-12-24',3,222,222)$$));
select pg_temp.ok('APはマイナスにならない', pg_temp.fails('update golehunter.members set ap = -1'));
