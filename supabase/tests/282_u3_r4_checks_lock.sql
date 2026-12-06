-- U3 — pgTAP migracion 59: candado post-R4 y RPC de checks.
begin;
select plan(14);

insert into public.organizations (id,name,org_type) values
  ('a9000000-0000-4000-8000-0000000000a1','Org U3 A','srhds'),
  ('a9000000-0000-4000-8000-0000000000b1','Org U3 B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('c9000000-0000-4000-8000-000000000001','authenticated','authenticated','u3a@example.invalid',now(),now()),
  ('c9000000-0000-4000-8000-000000000002','authenticated','authenticated','u3b@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('c9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','Coord U3 A','u3a@example.invalid','coordinador_srhds'),
  ('c9000000-0000-4000-8000-000000000002','a9000000-0000-4000-8000-0000000000b1','Empresa U3 B','u3b@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('b9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','Empresa U3 A','Planta U3 A','maquiladora','Calle','Parque','87000','Victoria','COMAPA');
insert into public.ivoh_index_versions (id,version,vigente) values
  ('00000000-0000-4000-8000-0000000000a1',1,true) on conflict (version) do nothing;
insert into public.diagnostics (id,organization_id,company_id,tipo,estado,fecha_inicio,fecha_fin,index_version_id) values
  ('d9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','b9000000-0000-4000-8000-000000000001','inicial','activo','2026-01-01','2026-02-10','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('d9000000-0000-4000-8000-000000000001','c9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','coordinador');

set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","tenant_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is(public.fn_mark_ivoh_check('d9000000-0000-4000-8000-000000000001','coherencia_puntaje_rubrica',null)->>'ok','true','RPC mark check ok');
select is((select count(*) from public.ivoh_r4_checks where diagnostic_id='d9000000-0000-4000-8000-000000000001'),1::bigint,'un check registrado');
select is(public.fn_mark_ivoh_check('d9000000-0000-4000-8000-000000000001','datos_generales',null)->'data'->>'checked_by','c9000000-0000-4000-8000-000000000001','autoría auth.uid');
select is(public.fn_mark_ivoh_check('d9000000-0000-4000-8000-000000000001','no_existe',null)->>'code','VALIDATION_PARAMETRO_REQUERIDO','check inválido');
select is(public.fn_mark_ivoh_check('d9000000-0000-4000-8000-000000000001','contradicciones_entre_preguntas',null)->>'ok','true','segundo check');
select is(public.fn_mark_ivoh_check('d9000000-0000-4000-8000-000000000001','coincidencia_traslado',null)->>'ok','true','tercer check');
select is(public.fn_mark_ivoh_check('d9000000-0000-4000-8000-000000000001','consistencia_ivoh_perfil',null)->>'ok','true','cuarto check');
select is((select count(*) from public.ivoh_r4_checks where diagnostic_id='d9000000-0000-4000-8000-000000000001'),5::bigint,'cinco checks');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000002","organization_id":"a9000000-0000-4000-8000-0000000000b1","tenant_id":"a9000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.ivoh_r4_checks where diagnostic_id='d9000000-0000-4000-8000-000000000001'),0::bigint,'B no ve checks A');
select is(public.fn_mark_ivoh_check('d9000000-0000-4000-8000-000000000001','datos_generales',null)->>'code','FORBIDDEN_ROLE','empresa no marca checks');
reset role;
reset request.jwt.claims;

set local session_replication_role = replica;
insert into public.ivoh_evaluations (diagnostic_id,version_id,factor_code,puntaje,estado)
values
  ('d9000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-0000000000a1','F1',6,'validado_r4'),
  ('d9000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-0000000000a1','F2',6,'validado_r4'),
  ('d9000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-0000000000a1','F3',6,'validado_r4'),
  ('d9000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-0000000000a1','F4',6,'validado_r4'),
  ('d9000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-0000000000a1','F5',6,'validado_r4'),
  ('d9000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-0000000000a1','F6',6,'validado_r4');
reset session_replication_role;

set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","tenant_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is(public.fn_mark_ivoh_check('d9000000-0000-4000-8000-000000000001','datos_generales',null)->>'code','CONFLICT_STATE','RPC bloqueado post-R4');
select throws_ok($sql$ insert into public.ivoh_r4_checks(diagnostic_id,check_code,checked_by) values ('d9000000-0000-4000-8000-000000000001','datos_generales','c9000000-0000-4000-8000-000000000001') $sql$, '42501', NULL, 'INSERT bloqueado post-R4');
select throws_ok($sql$ update public.ivoh_r4_checks set note='x' where diagnostic_id='d9000000-0000-4000-8000-000000000001' $sql$, '42501', NULL, 'UPDATE bloqueado post-R4');
select throws_ok($sql$ delete from public.ivoh_r4_checks where diagnostic_id='d9000000-0000-4000-8000-000000000001' $sql$, '42501', NULL, 'DELETE bloqueado post-R4');
reset role;
reset request.jwt.claims;

select * from finish();
rollback;
