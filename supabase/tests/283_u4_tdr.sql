-- U4 — pgTAP migracion 60: ficha, aceptación, fuentes y gate adicional.
begin;
select plan(13);
insert into public.organizations (id,name,org_type) values
  ('a8000000-0000-4000-8000-0000000000a1','Org U4 A','srhds'),
  ('a8000000-0000-4000-8000-0000000000b1','Org U4 B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('c8000000-0000-4000-8000-000000000001','authenticated','authenticated','u4a@example.invalid',now(),now()),
  ('c8000000-0000-4000-8000-000000000002','authenticated','authenticated','u4b@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('c8000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-0000000000a1','Equipo U4','u4a@example.invalid','equipo'),
  ('c8000000-0000-4000-8000-000000000002','a8000000-0000-4000-8000-0000000000b1','Empresa U4','u4b@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('b8000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-0000000000a1','Empresa U4','Planta U4','maquiladora','Calle','Parque','87000','Victoria','COMAPA');
insert into public.ivoh_index_versions (id,version,vigente) values
  ('00000000-0000-4000-8000-0000000000a1',1,true) on conflict (version) do nothing;
insert into public.diagnostics (id,organization_id,company_id,tipo,estado,fecha_inicio,fecha_fin,index_version_id) values
  ('d8000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-0000000000a1','b8000000-0000-4000-8000-000000000001','inicial','activo','2026-01-01','2026-02-10','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('d8000000-0000-4000-8000-000000000001','c8000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-0000000000a1','equipo');

select is((select count(*) from public.report_acceptance_items),13::bigint,'13 criterios TdR');
select is((select count(*) from public.reference_sources),13::bigint,'13 fuentes TdR');
select is((select count(*) from information_schema.columns where table_schema='public' and table_name='action_plan_items' and column_name in ('prioridad','indicador','meta','responsable_rol')),4::bigint,'columnas ficha acción');
select is((select count(*) from information_schema.columns where table_schema='public' and table_name='v_action_plan_gantt' and column_name in ('prioridad','indicador','meta','responsable_rol')),4::bigint,'columnas en vista Gantt');

set local role authenticated;
set local request.jwt.claims='{"sub":"c8000000-0000-4000-8000-000000000001","organization_id":"a8000000-0000-4000-8000-0000000000a1","tenant_id":"a8000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
select is((select count(*) from public.reference_sources),13::bigint,'equipo lee fuentes');
insert into public.report_acceptance_checks(diagnostic_id,check_code,label)
select 'd8000000-0000-4000-8000-000000000001', check_code, label from public.report_acceptance_items;
select throws_ok($sql$ insert into public.report_acceptance_checks(diagnostic_id,check_code,label) values ('d8000000-0000-4000-8000-000000000001','portada_firmas','Duplicado') $sql$, '23505', NULL, 'UNIQUE aceptación');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c8000000-0000-4000-8000-000000000002","organization_id":"a8000000-0000-4000-8000-0000000000b1","tenant_id":"a8000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.reference_sources),0::bigint,'empresa sin fuentes');
select is((select count(*) from public.report_acceptance_checks where diagnostic_id='d8000000-0000-4000-8000-000000000001'),0::bigint,'B no ve checks A');
reset role;
reset request.jwt.claims;

select is(public.fn_reporte_emitible('d8000000-0000-4000-8000-000000000001'),false,'gate sigue falso sin matriz 10/10');
select throws_ok($sql$ insert into public.ivoh_r4_checks(diagnostic_id,check_code,checked_by,note) values ('d8000000-0000-4000-8000-000000000001','datos_generales','c8000000-0000-4000-8000-000000000001',repeat('x',501)) $sql$, '23514', NULL, 'tope note 500');
select is((select count(*) from public.report_acceptance_checks where diagnostic_id='d8000000-0000-4000-8000-000000000001'),13::bigint,'13 marcas por diagnóstico');
select throws_ok($sql$ update public.report_acceptance_checks set check_code='anexos' where diagnostic_id='d8000000-0000-4000-8000-000000000001' and check_code='portada_firmas' $sql$, '42501', NULL, 'claves inmutables');
update public.diagnostics set estado='reportado' where id='d8000000-0000-4000-8000-000000000001';
select throws_ok($sql$ update public.report_acceptance_checks set note='post-emisión' where diagnostic_id='d8000000-0000-4000-8000-000000000001' and check_code='portada_firmas' $sql$, '42501', NULL, 'post-emisión inmutable');

select * from finish();
rollback;
