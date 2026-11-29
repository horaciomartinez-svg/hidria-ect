-- F1-14 task-214 — pgTAP laboratorio/dictamen.
begin;
select plan(24);

insert into public.organizations (id,name,org_type) values
  ('a7000000-0000-4000-8000-0000000000a1','Org LAB A','srhds'),
  ('a7000000-0000-4000-8000-0000000000b1','Org LAB B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('c7000000-0000-4000-8000-000000000001','authenticated','authenticated','lab1@example.invalid',now(),now()),
  ('c7000000-0000-4000-8000-000000000002','authenticated','authenticated','lab2@example.invalid',now(),now()),
  ('c7000000-0000-4000-8000-000000000003','authenticated','authenticated','lab3@example.invalid',now(),now()),
  ('c7000000-0000-4000-8000-000000000004','authenticated','authenticated','lab4@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('c7000000-0000-4000-8000-000000000001','a7000000-0000-4000-8000-0000000000a1','Coord Lab','lab1@example.invalid','coordinador_srhds'),
  ('c7000000-0000-4000-8000-000000000002','a7000000-0000-4000-8000-0000000000a1','Equipo Lab','lab2@example.invalid','equipo'),
  ('c7000000-0000-4000-8000-000000000003','a7000000-0000-4000-8000-0000000000a1','Obs Lab','lab3@example.invalid','observador'),
  ('c7000000-0000-4000-8000-000000000004','a7000000-0000-4000-8000-0000000000b1','Otro Lab','lab4@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('b7000000-0000-4000-8000-000000000001','a7000000-0000-4000-8000-0000000000a1','Empresa Lab','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,index_version_id) values
  ('d7000000-0000-4000-8000-000000000001','a7000000-0000-4000-8000-0000000000a1','b7000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('d7000000-0000-4000-8000-000000000001','c7000000-0000-4000-8000-000000000001','a7000000-0000-4000-8000-0000000000a1','coordinador'),
  ('d7000000-0000-4000-8000-000000000001','c7000000-0000-4000-8000-000000000002','a7000000-0000-4000-8000-0000000000a1','equipo'),
  ('d7000000-0000-4000-8000-000000000001','c7000000-0000-4000-8000-000000000003','a7000000-0000-4000-8000-0000000000a1','observador');
insert into public.water_balances (id,organization_id,diagnostic_id,periodo_anio,mes_inicio,estado,version) values ('e7000000-0000-4000-8000-000000000009','a7000000-0000-4000-8000-0000000000a1','d7000000-0000-4000-8000-000000000001',2026,1,'validado_r3',1);
insert into public.quality_parameters(balance_id,param_code) values ('e7000000-0000-4000-8000-000000000009','DQO');
insert into public.samples (id,diagnostic_id,punto,tipo_muestra,params_solicitados) values
  ('e7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000001','descarga_final','simple','["DQO"]'::jsonb),
  ('e7000000-0000-4000-8000-000000000002','d7000000-0000-4000-8000-000000000001','descarga_final','simple','["DQO"]'::jsonb),
  ('e7000000-0000-4000-8000-000000000003','d7000000-0000-4000-8000-000000000001','descarga_final','simple','["DQO"]'::jsonb);
insert into public.custody_transfers (sample_id,secuencia,person_name,person_role,person_org,ts,firma,temperatura_recepcion,integridad_recipiente,recorded_by) values
  ('e7000000-0000-4000-8000-000000000001',1,'A','T','O',now(),repeat('a',64),null,true,'c7000000-0000-4000-8000-000000000001'),
  ('e7000000-0000-4000-8000-000000000001',2,'B','T','O',now(),repeat('b',64),null,true,'c7000000-0000-4000-8000-000000000002'),
  ('e7000000-0000-4000-8000-000000000001',3,'C','T','O',now(),repeat('c',64),4.5,true,'c7000000-0000-4000-8000-000000000003'),
  ('e7000000-0000-4000-8000-000000000002',1,'A','T','O',now(),repeat('a',64),null,true,'c7000000-0000-4000-8000-000000000001'),
  ('e7000000-0000-4000-8000-000000000002',2,'B','T','O',now(),repeat('b',64),null,true,'c7000000-0000-4000-8000-000000000002');

select is((select p6_lab from public.v_diagnostic_completeness where diagnostic_id='d7000000-0000-4000-8000-000000000001'),false,'p6 false sin resultados');
set local role service_role;
set local request.jwt.claims='{}';

select is((public.fn_register_lab_results('c7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000002','[{"param_code":"DQO","valor":10,"unidad":"mg/L","dictamen":true}]'))->>'code','GATE_CUSTODIA','gate 2/3');
select is((public.fn_register_lab_results('c7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000001','[{"param_code":"SST","valor":10,"unidad":"mg/L","dictamen":true}]'))->>'code','VALIDATION_RESULTADOS','params no solicitados');
select is((public.fn_register_lab_results('c7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000001','[{"param_code":"DQO","valor":10,"unidad":"","dictamen":true}]'))->>'code','VALIDATION_RESULTADOS','unidad vacía');
select is((public.fn_register_lab_results('c7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000001','[{"param_code":"DQO","valor":10,"unidad":"mg/L","dictamen":true}]',null,'h1','h1'))->>'ok','true','dictamen OK');
select is((select estado from public.samples where id='e7000000-0000-4000-8000-000000000001'),'resultados_recibidos','estado resultados');
select is((select dictamen_manual from public.samples where id='e7000000-0000-4000-8000-000000000001'),'cumple','dictamen cumple');
select is((select count(*) from public.lab_results where sample_id='e7000000-0000-4000-8000-000000000001'),1::bigint,'lab row');
select ok((select created_by='c7000000-0000-4000-8000-000000000001' and created_at is not null from public.lab_results where sample_id='e7000000-0000-4000-8000-000000000001'),'created_by/at');
select is((select p6_lab from public.v_diagnostic_completeness where diagnostic_id='d7000000-0000-4000-8000-000000000001'),true,'p6 true');
select is((public.fn_register_lab_results('c7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000001','[{"param_code":"DQO","valor":10,"unidad":"mg/L","dictamen":true}]'))->>'code','CONFLICT_STATE','segundo dictamen 409');
select is((public.fn_register_lab_results('c7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000001','[{"param_code":"DQO","valor":11,"unidad":"mg/L","dictamen":true}]',null,'h1','h1'))->>'replayed','true','idempotencia replay');
select ok((select count(*) from public.audit_log where entity='samples' and action='approve')>0,'audit approve');
select is((select count(*) from public.lab_results where id is null),0::bigint,'lab_results.id NOT NULL');
select is((select count(*) from public.quality_parameters where lab_result_id is not null),1::bigint,'upsert quality_parameters');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c7000000-0000-4000-8000-000000000001","organization_id":"a7000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is((select count(*) from public.lab_results where sample_id='e7000000-0000-4000-8000-000000000001'),1::bigint,'RLS select coord');
select throws_ok($sql$ insert into public.lab_results(sample_id,param_code,valor,unidad,dictamen) values ('e7000000-0000-4000-8000-000000000001','DQO',1,'mg/L',true) $sql$,'42501',NULL,'append-only INSERT auth');
select throws_ok($sql$ update public.lab_results set valor=2 where sample_id='e7000000-0000-4000-8000-000000000001' $sql$,'42501',NULL,'append-only UPDATE auth');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c7000000-0000-4000-8000-000000000004","organization_id":"a7000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.lab_results),0::bigint,'cross-tenant 0');
reset role;
reset request.jwt.claims;

select ok(not has_function_privilege('authenticated','public.fn_register_lab_results(uuid,uuid,jsonb,uuid,text,text)','EXECUTE'),'ACL authenticated');
select ok((select proacl::text from pg_proc where proname='fn_register_lab_results') like '%service_role=X%','proacl service');
select is((select count(*) from public.quality_parameters where lab_result_id is not null),1::bigint,'quality_parameters upsert');
select is((select count(*) from public.samples where dictaminado_por is not null),1::bigint,'dictaminado_por');
select is((select count(*) from public.samples where dictamen_manual='cumple'),1::bigint,'dictamen cumple count');
select * from finish();
rollback;
