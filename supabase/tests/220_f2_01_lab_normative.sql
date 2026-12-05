-- F2-01 â€” pgTAP dictamen automatizado NOM-001/002/003, custodia y RLS.
begin;
select plan(22);

insert into public.organizations (id,name,org_type) values
  ('a9000000-0000-4000-8000-0000000000a1','Org F201 A','srhds'),
  ('a9000000-0000-4000-8000-0000000000b1','Org F201 B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('c9000000-0000-4000-8000-000000000001','authenticated','authenticated','f201a@example.invalid',now(),now()),
  ('c9000000-0000-4000-8000-000000000002','authenticated','authenticated','f201b@example.invalid',now(),now()),
  ('c9000000-0000-4000-8000-000000000003','authenticated','authenticated','f201c@example.invalid',now(),now()),
  ('c9000000-0000-4000-8000-000000000004','authenticated','authenticated','f201d@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('c9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','Coord F201','f201a@example.invalid','coordinador_srhds'),
  ('c9000000-0000-4000-8000-000000000002','a9000000-0000-4000-8000-0000000000a1','Equipo F201','f201b@example.invalid','equipo'),
  ('c9000000-0000-4000-8000-000000000003','a9000000-0000-4000-8000-0000000000a1','Obs F201','f201c@example.invalid','observador'),
  ('c9000000-0000-4000-8000-000000000004','a9000000-0000-4000-8000-0000000000b1','Otro F201','f201d@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('b9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','Empresa F201','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,index_version_id) values
  ('d9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','b9000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('d9000000-0000-4000-8000-000000000001','c9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','coordinador'),
  ('d9000000-0000-4000-8000-000000000001','c9000000-0000-4000-8000-000000000002','a9000000-0000-4000-8000-0000000000a1','equipo'),
  ('d9000000-0000-4000-8000-000000000001','c9000000-0000-4000-8000-000000000003','a9000000-0000-4000-8000-0000000000a1','observador');
insert into public.samples (id,diagnostic_id,punto,tipo_muestra,params_solicitados,norma_ref,acreditacion_ema) values
  ('e9000000-0000-4000-8000-000000000001','d9000000-0000-4000-8000-000000000001','descarga_final','simple','["SST","DQO"]'::jsonb,'NOM-003',true),
  ('e9000000-0000-4000-8000-000000000002','d9000000-0000-4000-8000-000000000001','descarga_final','simple','["SST"]'::jsonb,'NOM-003',true),
  ('e9000000-0000-4000-8000-000000000003','d9000000-0000-4000-8000-000000000001','descarga_final','simple','["SST"]'::jsonb,'NOM-002',false),
  ('e9000000-0000-4000-8000-000000000004','d9000000-0000-4000-8000-000000000001','descarga_final','simple','["COND"]'::jsonb,'NOM-003',true),
  ('e9000000-0000-4000-8000-000000000005','d9000000-0000-4000-8000-000000000001','descarga_final','simple','["SST"]'::jsonb,'NOM-003',true);

insert into public.custody_transfers (sample_id,secuencia,person_name,person_role,person_org,ts,firma,temperatura_recepcion,integridad_recipiente,recorded_by) values
  ('e9000000-0000-4000-8000-000000000001',1,'A','T','O',now(),repeat('a',64),null,true,'c9000000-0000-4000-8000-000000000001'),
  ('e9000000-0000-4000-8000-000000000001',2,'B','T','O',now(),repeat('b',64),null,true,'c9000000-0000-4000-8000-000000000002'),
  ('e9000000-0000-4000-8000-000000000001',3,'C','T','O',now(),repeat('c',64),4.5,true,'c9000000-0000-4000-8000-000000000003'),
  ('e9000000-0000-4000-8000-000000000002',1,'A','T','O',now(),repeat('a',64),null,true,'c9000000-0000-4000-8000-000000000001'),
  ('e9000000-0000-4000-8000-000000000002',2,'B','T','O',now(),repeat('b',64),null,true,'c9000000-0000-4000-8000-000000000002'),
  ('e9000000-0000-4000-8000-000000000003',1,'A','T','O',now(),repeat('a',64),null,true,'c9000000-0000-4000-8000-000000000001'),
  ('e9000000-0000-4000-8000-000000000003',2,'B','T','O',now(),repeat('b',64),null,true,'c9000000-0000-4000-8000-000000000002'),
  ('e9000000-0000-4000-8000-000000000003',3,'C','T','O',now(),repeat('c',64),4.5,true,'c9000000-0000-4000-8000-000000000003'),
  ('e9000000-0000-4000-8000-000000000004',1,'A','T','O',now(),repeat('a',64),null,true,'c9000000-0000-4000-8000-000000000001'),
  ('e9000000-0000-4000-8000-000000000004',2,'B','T','O',now(),repeat('b',64),null,true,'c9000000-0000-4000-8000-000000000002'),
  ('e9000000-0000-4000-8000-000000000004',3,'C','T','O',now(),repeat('c',64),4.5,true,'c9000000-0000-4000-8000-000000000003'),
  ('e9000000-0000-4000-8000-000000000005',1,'A','T','O',now(),repeat('a',64),null,true,'c9000000-0000-4000-8000-000000000001'),
  ('e9000000-0000-4000-8000-000000000005',2,'B','T','O',now(),repeat('b',64),null,true,'c9000000-0000-4000-8000-000000000002'),
  ('e9000000-0000-4000-8000-000000000005',3,'C','T','O',now(),repeat('c',64),4.5,true,'c9000000-0000-4000-8000-000000000003');

select ok((select count(*) from public.normative_limits where norma_ref='NOM-003') >= 5,'lÃ­mites NOM-003 sembrados');
select ok((select count(*) from public.normative_limits where norma_ref='NOM-001') >= 5,'lÃ­mites NOM-001 sembrados');
select ok((select count(*) from public.normative_limits where norma_ref='NOM-002') >= 4,'lÃ­mites NOM-002 sembrados');
select ok(exists (select 1 from information_schema.columns where table_name='lab_results' and column_name='dictamen_estado'),'lab_results.dictamen_estado');
select ok(has_table_privilege('authenticated','public.normative_limits','SELECT'),'RLS select normative_limits');
select ok(not has_table_privilege('anon','public.normative_limits','SELECT'),'anon sin normative_limits');

set local role service_role;
set local request.jwt.claims='{}';

select is((public.fn_register_lab_results('c9000000-0000-4000-8000-000000000001','e9000000-0000-4000-8000-000000000002','[{"param_code":"SST","valor":20,"unidad":"mg/L"}]'))->>'code','GATE_CUSTODIA','sin 3 custodias bloquea');
select is((public.fn_register_lab_results('c9000000-0000-4000-8000-000000000001','e9000000-0000-4000-8000-000000000003','[{"param_code":"SST","valor":20,"unidad":"mg/L"}]'))->>'code','VALIDATION_LAB_NO_ACREDITADO','EMA obligatoria NOM');

select is((public.fn_register_lab_results('c9000000-0000-4000-8000-000000000001','e9000000-0000-4000-8000-000000000001','[{"param_code":"SST","valor":20,"unidad":"mg/L"},{"param_code":"DQO","valor":500,"unidad":"mg/L"}]'))->'data'->>'dictamen_manual','parcial','dictamen global parcial');
select is((select dictamen_estado from public.lab_results where sample_id='e9000000-0000-4000-8000-000000000001' and param_code='SST'),'cumple','SST dentro de NOM-003');
select is((select dictamen_estado from public.lab_results where sample_id='e9000000-0000-4000-8000-000000000001' and param_code='DQO'),'fuera_de_norma','DQO fuera de NOM-003');
select is((select limite_aplicable from public.lab_results where sample_id='e9000000-0000-4000-8000-000000000001' and param_code='DQO'),60::numeric,'lÃ­mite NOM-003 aplicado');
select is((select norma_ref from public.lab_results where sample_id='e9000000-0000-4000-8000-000000000001' and param_code='SST'),'NOM-003','norma persistida');
select is((public.fn_register_lab_results('c9000000-0000-4000-8000-000000000001','e9000000-0000-4000-8000-000000000004','[{"param_code":"COND","valor":1,"unidad":"uS/cm","dictamen":true}]'))->'data'->>'dictamen_manual','parcial','dictamen cliente ignorado en NOM sin límite');
select is((select dictamen_estado from public.lab_results where sample_id='e9000000-0000-4000-8000-000000000004' and param_code='COND'),'no_aplica','sin límite NOM => no_aplica, no cumple cliente');
select is((public.fn_register_lab_results('c9000000-0000-4000-8000-000000000001','e9000000-0000-4000-8000-000000000005','[{"param_code":"SST","valor":20,"unidad":"uS/cm"}]'))->>'code','VALIDATION_RESULTADOS','unidad incompatible con límite NOM');
select ok((select count(*) from public.audit_log where entity='samples' and action='approve')>0,'audit approve');
select ok((select count(*) from public.api_idempotency where endpoint='EF-10.dictamen')=0,'sin idempotencia si no se envÃ­a key');
select is((public.fn_register_lab_results('c9000000-0000-4000-8000-000000000001','e9000000-0000-4000-8000-000000000001','[{"param_code":"SST","valor":20,"unidad":"mg/L"},{"param_code":"DQO","valor":500,"unidad":"mg/L"}]'))->>'code','CONFLICT_STATE','segundo dictamen 409');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is((select count(*) from public.lab_results where sample_id='e9000000-0000-4000-8000-000000000001'),2::bigint,'RLS coordinador ve resultados');
select throws_ok($sql$ update public.lab_results set dictamen_estado='cumple' where sample_id='e9000000-0000-4000-8000-000000000001' $sql$,'42501',NULL,'cliente no edita dictamen');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000004","organization_id":"a9000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.lab_results where sample_id='e9000000-0000-4000-8000-000000000001'),0::bigint,'cross-tenant 0');
reset role;
reset request.jwt.claims;

select * from finish();

