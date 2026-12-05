-- F2-04 — pgTAP semáforo de atraso, vista RLS, historial y autorización EF-12.
begin;
select plan(14);

insert into public.organizations (id,name,org_type) values
  ('ab000000-0000-4000-8000-0000000000a1','Org F204 A','srhds'),
  ('ab000000-0000-4000-8000-0000000000b1','Org F204 B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('cb000000-0000-4000-8000-000000000001','authenticated','authenticated','f204coord@example.invalid',now(),now()),
  ('cb000000-0000-4000-8000-000000000002','authenticated','authenticated','f204eq@example.invalid',now(),now()),
  ('cb000000-0000-4000-8000-000000000003','authenticated','authenticated','f204other@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('cb000000-0000-4000-8000-000000000001','ab000000-0000-4000-8000-0000000000a1','Coord F204','f204coord@example.invalid','coordinador_srhds'),
  ('cb000000-0000-4000-8000-000000000002','ab000000-0000-4000-8000-0000000000a1','Equipo F204','f204eq@example.invalid','equipo'),
  ('cb000000-0000-4000-8000-000000000003','ab000000-0000-4000-8000-0000000000b1','Otro F204','f204other@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('bb000000-0000-4000-8000-000000000001','ab000000-0000-4000-8000-0000000000a1','Empresa F204','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,index_version_id,proximo_hito,semaforo_atraso) values
  ('db000000-0000-4000-8000-000000000001','ab000000-0000-4000-8000-0000000000a1','bb000000-0000-4000-8000-000000000001','inicial',current_date, current_date + 42,'00000000-0000-4000-8000-0000000000a1', (current_date - 1)::text, 'verde'),
  ('db000000-0000-4000-8000-000000000002','ab000000-0000-4000-8000-0000000000a1','bb000000-0000-4000-8000-000000000001','inicial',current_date, current_date + 42,'00000000-0000-4000-8000-0000000000a1', (current_date + 3)::text, 'verde'),
  ('db000000-0000-4000-8000-000000000003','ab000000-0000-4000-8000-0000000000a1','bb000000-0000-4000-8000-000000000001','inicial',current_date, current_date + 42,'00000000-0000-4000-8000-0000000000a1', (current_date + 30)::text, 'verde');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('db000000-0000-4000-8000-000000000001','cb000000-0000-4000-8000-000000000001','ab000000-0000-4000-8000-0000000000a1','coordinador'),
  ('db000000-0000-4000-8000-000000000001','cb000000-0000-4000-8000-000000000002','ab000000-0000-4000-8000-0000000000a1','equipo'),
  ('db000000-0000-4000-8000-000000000002','cb000000-0000-4000-8000-000000000001','ab000000-0000-4000-8000-0000000000a1','coordinador'),
  ('db000000-0000-4000-8000-000000000003','cb000000-0000-4000-8000-000000000001','ab000000-0000-4000-8000-0000000000a1','coordinador');
insert into public.logbook_entries (id,organization_id,diagnostic_id,clave,folio,responsable_sesion,fecha,horario_inicio,estado,created_by) values
  ('fb000000-0000-4000-8000-000000000001','ab000000-0000-4000-8000-0000000000a1','db000000-0000-4000-8000-000000000001','R1','BIT-R1-F204','Coord','2026-01-05','09:00','cerrada','cb000000-0000-4000-8000-000000000001');

select is(public.fn_semaforo_atraso('db000000-0000-4000-8000-000000000001'),'atrasado','fecha pasada ⇒ atrasado');
select is(public.fn_semaforo_atraso('db000000-0000-4000-8000-000000000002'),'riesgo_atraso','≤7 días ⇒ riesgo');
select is(public.fn_semaforo_atraso('db000000-0000-4000-8000-000000000003'),'en_tiempo','>7 días ⇒ en_tiempo');
select is((select semaforo_estado from public.v_diagnostic_atraso where id='db000000-0000-4000-8000-000000000001'),'atrasado','vista calcula estado');
select ok(has_table_privilege('authenticated','public.v_diagnostic_atraso','SELECT'),'vista legible authenticated');

set local role authenticated;
set local request.jwt.claims='{"sub":"cb000000-0000-4000-8000-000000000001","organization_id":"ab000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is((select count(*) from public.v_diagnostic_atraso),3::bigint,'RLS coordinador ve 3');
set local role service_role;
set local request.jwt.claims='{}';
update public.diagnostics set proximo_hito='sin fecha', semaforo_atraso='amarillo' where id='db000000-0000-4000-8000-000000000003';
select is(public.fn_semaforo_atraso('db000000-0000-4000-8000-000000000003'),'riesgo_atraso','texto sin fecha usa color persistido');
reset role;
reset request.jwt.claims;
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"cb000000-0000-4000-8000-000000000003","organization_id":"ab000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.v_diagnostic_atraso),0::bigint,'cross-tenant 0');
select is(public.fn_semaforo_atraso('db000000-0000-4000-8000-000000000001'),null::text,'RPC directa cross-tenant no filtra estado');
reset role;
reset request.jwt.claims;

set local role service_role;
set local request.jwt.claims='{}';
select is((public.fn_reprogram_milestone(
  'cb000000-0000-4000-8000-000000000001','db000000-0000-4000-8000-000000000001','R1',
  (current_date - 1)::text::date, (current_date + 10)::text::date,
  'Reprogramación autorizada por causa de la empresa con justificación suficiente.','empresa'
))->>'ok','true','reprogramación válida');
select is((select count(*) from public.milestone_reprogramming where diagnostic_id='db000000-0000-4000-8000-000000000001'),1::bigint,'historial persistido');
select ok((select count(*) from public.audit_log where entity='diagnostics' and action='update')>0,'auditoría EF-12');
select is(public.fn_semaforo_atraso('db000000-0000-4000-8000-000000000001'),'en_tiempo','nuevo próximo hito ⇒ en_tiempo');
select is((public.fn_reprogram_milestone(
  'cb000000-0000-4000-8000-000000000002','db000000-0000-4000-8000-000000000001','R1',
  (current_date - 1)::text::date, (current_date + 10)::text::date,
  'Reprogramación por equipo sin autorización suficiente.','equipo'
))->>'code','FORBIDDEN_ROLE','equipo no autorizado');
reset role;
reset request.jwt.claims;

select * from finish();
