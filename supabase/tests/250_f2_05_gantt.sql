-- F2-05 — pgTAP Gantt: columnas, avance, línea base/EF-12 y RLS.
begin;
select plan(12);

insert into public.organizations (id,name,org_type) values
  ('ac000000-0000-4000-8000-0000000000a1','Org F205 A','srhds'),
  ('ac000000-0000-4000-8000-0000000000b1','Org F205 B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('cc000000-0000-4000-8000-000000000001','authenticated','authenticated','f205a@example.invalid',now(),now()),
  ('cc000000-0000-4000-8000-000000000002','authenticated','authenticated','f205b@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('cc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-0000000000a1','Coord F205','f205a@example.invalid','coordinador_srhds'),
  ('cc000000-0000-4000-8000-000000000002','ac000000-0000-4000-8000-0000000000b1','Otro F205','f205b@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('bc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-0000000000a1','Empresa F205','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,index_version_id) values
  ('dc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-0000000000a1','bc000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('dc000000-0000-4000-8000-000000000001','cc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-0000000000a1','coordinador');
insert into public.action_plans (id,diagnostic_id,objetivo) values
  ('ec000000-0000-4000-8000-000000000001','dc000000-0000-4000-8000-000000000001','Plan F205');
insert into public.action_plan_items
  (id,plan_id,accion,responsable,fecha_inicio,fecha_fin,indicador_verificacion,estado,orden,hito,linea_base_inicio,linea_base_fin,dependencia_tipo) values
  ('fc000000-0000-4000-8000-000000000001','ec000000-0000-4000-8000-000000000001','Acción 1','Equipo','2026-01-10','2026-01-20','Medidor', 'completada',1,'R1','2026-01-01','2026-01-10','FS'),
  ('fc000000-0000-4000-8000-000000000002','ec000000-0000-4000-8000-000000000001','Acción 2','Equipo','2026-01-20','2026-01-30','Reporte','pendiente',2,'R2','2026-01-15','2026-01-25','SS');
insert into public.milestone_reprogramming
  (diagnostic_id,organization_id,hito,fecha_original,fecha_nueva,causa,justificacion,reprogramado_por) values
  ('dc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-0000000000a1','R1','2026-01-01','2026-01-08','empresa','Reprogramación con justificación suficiente para prueba.', 'cc000000-0000-4000-8000-000000000001');

select is(public.fn_avance_plan('dc000000-0000-4000-8000-000000000001'),50.0::numeric,'avance 1/2 = 50');
insert into public.action_plans (id,diagnostic_id,objetivo) values
  ('ec000000-0000-4000-8000-000000000002','dc000000-0000-4000-8000-000000000001','Plan 2');
insert into public.action_plan_items (id,plan_id,accion,responsable,fecha_inicio,fecha_fin,indicador_verificacion,estado)
values ('fc000000-0000-4000-8000-000000000003','ec000000-0000-4000-8000-000000000002','Acción 3','Equipo','2026-01-01','2026-01-05','X','pendiente');
select throws_ok($sql$
  insert into public.action_plan_items (plan_id,accion,responsable,fecha_inicio,fecha_fin,indicador_verificacion,depende_de)
  values ('ec000000-0000-4000-8000-000000000001','Cruce','Equipo','2026-01-01','2026-01-05','X','fc000000-0000-4000-8000-000000000003')
$sql$,'23514',NULL,'dependencia cross-plan rechazada');
select ok((select count(*) from information_schema.columns where table_name='action_plan_items' and column_name in ('dependencia_tipo','depende_de','linea_base_inicio','hito'))=4,'columnas Gantt');
select is((select fecha_inicio_actual from public.v_action_plan_gantt where id='fc000000-0000-4000-8000-000000000001'),'2026-01-10'::date,'fecha actual = original si reprogramada menor');
select is((select count(*) from public.v_action_plan_gantt),3::bigint,'vista 3 acciones');

set local role authenticated;
set local request.jwt.claims='{"sub":"cc000000-0000-4000-8000-000000000001","organization_id":"ac000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is((select count(*) from public.v_action_plan_gantt),3::bigint,'RLS propio 3');
select is(public.fn_avance_plan('dc000000-0000-4000-8000-000000000001'),33.3::numeric,'RPC avance propio');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"cc000000-0000-4000-8000-000000000002","organization_id":"ac000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.v_action_plan_gantt),0::bigint,'cross-tenant vista 0');
select is(public.fn_avance_plan('dc000000-0000-4000-8000-000000000001'),0::numeric,'cross-tenant avance 0');
reset role;
reset request.jwt.claims;

insert into public.milestone_reprogramming
  (diagnostic_id,organization_id,hito,fecha_original,fecha_nueva,causa,justificacion,reprogramado_por) values
  ('dc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-0000000000a1','R2','2026-01-20','2026-02-05','empresa','Otra reprogramación con justificación suficiente.', 'cc000000-0000-4000-8000-000000000001');
select is((select fecha_inicio_actual from public.v_action_plan_gantt where id='fc000000-0000-4000-8000-000000000002'),'2026-02-05'::date,'EF-12 mueve fecha actual');
select is((select fecha_fin_actual from public.v_action_plan_gantt where id='fc000000-0000-4000-8000-000000000002'),'2026-02-15'::date,'duración preservada');
select is((select dependencia_tipo from public.v_action_plan_gantt where id='fc000000-0000-4000-8000-000000000002'),'SS','dependencia SS visible');

select * from finish();
