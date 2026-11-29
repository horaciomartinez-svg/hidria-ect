-- F1-17 task-243 — pgTAP Realtime M-05: policies, publicación y helpers.
begin;
select plan(37);

insert into public.organizations (id,name,org_type) values
  ('aa000000-0000-4000-8000-0000000000a1','Org RT A','srhds'),
  ('aa000000-0000-4000-8000-0000000000b1','Org RT B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('ca000000-0000-4000-8000-000000000001','authenticated','authenticated','rt1@example.invalid',now(),now()),
  ('ca000000-0000-4000-8000-000000000002','authenticated','authenticated','rt2@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('ca000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-0000000000a1','RT Member','rt1@example.invalid','equipo'),
  ('ca000000-0000-4000-8000-000000000002','aa000000-0000-4000-8000-0000000000b1','RT Other','rt2@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('ba000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-0000000000a1','Empresa RT','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,index_version_id) values
  ('da000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-0000000000a1','ba000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('da000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-0000000000a1','equipo');

select is((select count(*) from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_diagnostic_read'),1::bigint,'policy diagnostic existe');
select is((select cmd from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_diagnostic_read'),'SELECT','diagnostic SELECT');
select is((select roles::text from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_diagnostic_read'),'{authenticated}','diagnostic authenticated');
select is((select count(*) from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_org_read'),1::bigint,'policy org existe');
select is((select cmd from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_org_read'),'SELECT','org SELECT');
select is((select count(*) from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_user_read'),1::bigint,'policy user existe');
select is((select cmd from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_user_read'),'SELECT','user SELECT');
select ok((select qual from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_diagnostic_read') like '%diagnostic:%' and (select qual from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_diagnostic_read') like '%is_diagnostic_member%','diagnostic topic/helper');
select ok((select qual from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_org_read') like '%org:%' and (select qual from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_org_read') like '%is_tenant_member%','org topic/helper');
select ok((select qual from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_user_read') like '%user:%' and (select qual from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_user_read') like '%auth.uid%','user topic/auth.uid');
select is((select count(*) from pg_policies where schemaname='realtime' and tablename='messages' and policyname like 'hidria_rt_%' and roles::text like '%anon%'),0::bigint,'sin anon');

select is((select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications'),1::bigint,'publica notifications');
select is((select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='diagnostics'),1::bigint,'publica diagnostics');
select is((select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='document_checklist_items'),1::bigint,'publica checklist');
select is((select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='samples'),1::bigint,'publica samples');
select is((select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='logbook_entries'),1::bigint,'publica bitacoras');

set local role authenticated;
set local request.jwt.claims='{"sub":"ca000000-0000-4000-8000-000000000001","organization_id":"aa000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
select is(public.is_diagnostic_member('da000000-0000-4000-8000-000000000001'),true,'member diagnostico');
select is(public.is_tenant_member('aa000000-0000-4000-8000-0000000000a1'),true,'member tenant');
select is(public.is_tenant_member('aa000000-0000-4000-8000-0000000000b1'),false,'cross-tenant false');
reset role;
reset request.jwt.claims;

select ok(not has_function_privilege('anon','public.is_diagnostic_member(uuid)','EXECUTE'),'anon sin EXECUTE diagnostico');
select ok(not has_function_privilege('anon','public.is_tenant_member(uuid)','EXECUTE'),'anon sin EXECUTE tenant');

select is((select relrowsecurity from pg_class where oid='realtime.messages'::regclass),true,'realtime.messages RLS');

-- B1–B5: no-miembro/cross-tenant, notifications RLS, guest/sin sub, malformados.
insert into public.notifications (id,user_id,organization_id,kind,title,body,payload) values
  ('aa000000-0000-4000-8000-0000000000f1','ca000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-0000000000a1','hito','A','A','{}'::jsonb),
  ('aa000000-0000-4000-8000-0000000000f2','ca000000-0000-4000-8000-000000000002','aa000000-0000-4000-8000-0000000000b1','hito','B','B','{}'::jsonb);

set local role authenticated;
set local request.jwt.claims='{"sub":"ca000000-0000-4000-8000-000000000001","organization_id":"aa000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
select is(public.is_diagnostic_member('da000000-0000-4000-8000-000000000001'),true,'B1 member propio');
select is(public.is_diagnostic_member('da000000-0000-4000-8000-000000000001'),true,'B1 member repetible');
select is((select count(*) from public.notifications where user_id='ca000000-0000-4000-8000-000000000001'),1::bigint,'B2 A ve su notificacion');
select is((select count(*) from public.notifications where user_id='ca000000-0000-4000-8000-000000000002'),0::bigint,'B2 A no ve B');
reset role; reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"ca000000-0000-4000-8000-000000000002","organization_id":"aa000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is(public.is_diagnostic_member('da000000-0000-4000-8000-000000000001'),false,'B1 cross no member');
select is((select count(*) from public.notifications where user_id='ca000000-0000-4000-8000-000000000001'),0::bigint,'B2 B no ve A');
select is((select count(*) from public.notifications where user_id='ca000000-0000-4000-8000-000000000002'),1::bigint,'B2 B ve su notificacion');
reset role; reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{}';
select is(public.is_diagnostic_member('da000000-0000-4000-8000-000000000001'),false,'B4 guest sin sub false');
select is(public.is_tenant_member('aa000000-0000-4000-8000-0000000000a1'),false,'B4 guest tenant false');
reset role; reset request.jwt.claims;

select ok(not has_function_privilege('anon','public.is_diagnostic_member(uuid)','EXECUTE'),'B5 anon sin helper diag');
select ok(not has_function_privilege('anon','public.is_tenant_member(uuid)','EXECUTE'),'B5 anon sin helper org');
select is(pg_input_is_valid('no-uuid','uuid'),false,'B5 topic uuid malformado no castea');
select ok((select qual from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_diagnostic_read') like '%is_diagnostic_member%','B3 qual invoca helper diag');
select ok((select qual from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_org_read') like '%is_tenant_member%','B3 qual invoca helper org');
select ok((select qual from pg_policies where schemaname='realtime' and tablename='messages' and policyname='hidria_rt_user_read') like '%auth.uid%','B3 qual invoca auth.uid');

select * from finish();
rollback;
