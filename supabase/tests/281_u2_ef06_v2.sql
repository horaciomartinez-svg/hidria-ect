-- U2 — pgTAP migracion 58: checks R4, RPCs EF-06 v2 y calculo por areas.
begin;
select plan(23);

insert into public.organizations (id,name,org_type) values
  ('ae000000-0000-4000-8000-0000000000a1','Org U2 A','srhds'),
  ('ae000000-0000-4000-8000-0000000000b1','Org U2 B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('ce000000-0000-4000-8000-000000000001','authenticated','authenticated','u2a@example.invalid',now(),now()),
  ('ce000000-0000-4000-8000-000000000002','authenticated','authenticated','u2b@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('ce000000-0000-4000-8000-000000000001','ae000000-0000-4000-8000-0000000000a1','Coord U2 A','u2a@example.invalid','coordinador_srhds'),
  ('ce000000-0000-4000-8000-000000000002','ae000000-0000-4000-8000-0000000000b1','Empresa U2 B','u2b@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('be000000-0000-4000-8000-000000000001','ae000000-0000-4000-8000-0000000000a1','Empresa U2 A','Planta U2 A','maquiladora','Calle','Parque','87000','Victoria','COMAPA'),
  ('be000000-0000-4000-8000-000000000002','ae000000-0000-4000-8000-0000000000b1','Empresa U2 B','Planta U2 B','alimentos_bebidas','Calle','Parque','87000','Reynosa','COMAPA');
insert into public.ivoh_index_versions (id,version,vigente) values
  ('00000000-0000-4000-8000-0000000000a1',1,true)
on conflict (version) do nothing;
insert into public.diagnostics (id,organization_id,company_id,tipo,estado,fecha_inicio,fecha_fin,index_version_id) values
  ('de000000-0000-4000-8000-000000000001','ae000000-0000-4000-8000-0000000000a1','be000000-0000-4000-8000-000000000001','inicial','activo','2026-01-01','2026-02-10','00000000-0000-4000-8000-0000000000a1'),
  ('de000000-0000-4000-8000-000000000002','ae000000-0000-4000-8000-0000000000b1','be000000-0000-4000-8000-000000000002','inicial','activo','2026-01-01','2026-02-10','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('de000000-0000-4000-8000-000000000001','ce000000-0000-4000-8000-000000000001','ae000000-0000-4000-8000-0000000000a1','coordinador'),
  ('de000000-0000-4000-8000-000000000002','ce000000-0000-4000-8000-000000000002','ae000000-0000-4000-8000-0000000000b1','equipo');
insert into public.logbook_entries (id,organization_id,diagnostic_id,clave,folio,responsable_sesion,fecha,horario_inicio,estado,created_by) values
  ('fa000000-0000-4000-8000-0000000000a1','ae000000-0000-4000-8000-0000000000a1','de000000-0000-4000-8000-000000000001','R4','BIT-R4-U2A','Coord U2','2026-02-10','09:00','cerrada','ce000000-0000-4000-8000-000000000001'),
  ('fa000000-0000-4000-8000-0000000000b1','ae000000-0000-4000-8000-0000000000b1','de000000-0000-4000-8000-000000000002','R4','BIT-R4-U2B','Coord U2 B','2026-02-10','09:00','cerrada','ce000000-0000-4000-8000-000000000002');

insert into public.water_balances (id,organization_id,diagnostic_id,periodo_anio,mes_inicio,estado,version) values
  ('ee000000-0000-4000-8000-000000000001','ae000000-0000-4000-8000-0000000000a1','de000000-0000-4000-8000-000000000001',2026,1,'validado_r3',1);

insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)
select 'de000000-0000-4000-8000-000000000001', q.id, v.score, 'Evidencia U2 '||v.code
from public.v_ivoh_questions q
join (values
    ('P1.1',7),
    ('P1.2',6),
    ('P1.3',5),
    ('P1.4',7),
    ('P1.5',7),
    ('P1.6',6),
    ('P1.7',4),
    ('P2.1',5),
    ('P2.2',5),
    ('P2.3',4),
    ('P2.4',4),
    ('P2.5',4),
    ('P2.6',4),
    ('P2.7',4),
    ('P2.8',6),
    ('P3.1',8),
    ('P3.2',8),
    ('P3.3',7),
    ('P3.4',8),
    ('P3.5',6),
    ('P3.6',7),
    ('P3.7',5),
    ('P4.1',4),
    ('P4.2',5),
    ('P4.3',6),
    ('P4.4',6),
    ('P4.5',6),
    ('P4.6',5),
    ('P4.7',6),
    ('P4.8',6),
    ('P5.1',7),
    ('P5.2',7),
    ('P5.3',6),
    ('P5.4',7),
    ('P5.5',6),
    ('P5.6',6),
    ('P5.7',6),
    ('P5.8',7),
    ('P6.1',4),
    ('P6.2',6),
    ('P6.3',5),
    ('P6.4',5),
    ('P6.5',5),
    ('P6.6',5)
) v(code,score) on v.code=q.code;

insert into public.ivoh_r4_checks (diagnostic_id,check_code,checked_by) values
  ('de000000-0000-4000-8000-000000000001','coherencia_puntaje_rubrica','ce000000-0000-4000-8000-000000000001'),
  ('de000000-0000-4000-8000-000000000001','contradicciones_entre_preguntas','ce000000-0000-4000-8000-000000000001'),
  ('de000000-0000-4000-8000-000000000001','coincidencia_traslado','ce000000-0000-4000-8000-000000000001'),
  ('de000000-0000-4000-8000-000000000001','consistencia_ivoh_perfil','ce000000-0000-4000-8000-000000000001'),
  ('de000000-0000-4000-8000-000000000001','datos_generales','ce000000-0000-4000-8000-000000000001');

select is((select count(*) from public.ivoh_r4_checks where diagnostic_id='de000000-0000-4000-8000-000000000001'),5::bigint,'5 checks');
select is((select count(*) from public.ivoh_answers where diagnostic_id='de000000-0000-4000-8000-000000000001'),44::bigint,'44 respuestas');
select is((select count(*) from public.v_ivoh_factor_detail where diagnostic_id='de000000-0000-4000-8000-000000000001' and calificacion is not null),6::bigint,'6 factores completos');

select throws_ok($sql$
  insert into public.ivoh_r4_checks(diagnostic_id,check_code,checked_by)
  values ('de000000-0000-4000-8000-000000000001','datos_generales','ce000000-0000-4000-8000-000000000001')
$sql$, '23505', NULL, 'UNIQUE check/diagnostico');

set local role authenticated;
set local request.jwt.claims='{"sub":"ce000000-0000-4000-8000-000000000002","organization_id":"ae000000-0000-4000-8000-0000000000b1","tenant_id":"ae000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.ivoh_r4_checks where diagnostic_id='de000000-0000-4000-8000-000000000001'),0::bigint,'B no ve checks de A');
select throws_ok($sql$
  insert into public.ivoh_r4_checks(diagnostic_id,check_code,checked_by)
  values ('de000000-0000-4000-8000-000000000001','datos_generales','ce000000-0000-4000-8000-000000000002')
$sql$, '42501', NULL, 'B no inserta checks de A');
select throws_ok($sql$
  insert into public.ivoh_evaluations(diagnostic_id,version_id,factor_code,puntaje,estado)
  values ('de000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-0000000000a1','F1',6,'validado_r4')
$sql$, '42501', NULL, 'authenticated no escribe ivoh_evaluations');
reset role;
reset request.jwt.claims;

-- RPC is service_role-only; execute as service_role.
set local role service_role;
select is(public.fn_save_ivoh_answer('ce000000-0000-4000-8000-000000000001','de000000-0000-4000-8000-000000000001','P1.1',7,'Evidencia actualizada',null,null)->>'ok','true','save-answer ok');
select is(public.fn_save_ivoh_answer('ce000000-0000-4000-8000-000000000001','de000000-0000-4000-8000-000000000001','P1.1',11,'x',null,null)->>'code','VALIDATION_IVOH_PUNTAJE','score 11 rechazado');
select is(public.fn_save_ivoh_answer('ce000000-0000-4000-8000-000000000001','de000000-0000-4000-8000-000000000001','P1.1',7,'   ',null,null)->>'code','VALIDATION_IVOH_EVIDENCIA','evidencia vacia rechazada');
select is(public.fn_ivoh_factor_detail('ce000000-0000-4000-8000-000000000001','de000000-0000-4000-8000-000000000001')->'data'->>'ivoh','5.8','factor detail 5.8');
select is(public.fn_validate_ivoh_r4_v2('ce000000-0000-4000-8000-000000000001','de000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-0000000000a1',null,null)->'data'->>'total','5.8','validate 5.8');
select is(public.fn_validate_ivoh_r4_v2('ce000000-0000-4000-8000-000000000001','de000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-0000000000a1',null,null)->>'replayed','true','revalidate replay');
select is((select count(*) from public.ivoh_evaluations where diagnostic_id='de000000-0000-4000-8000-000000000001'),6::bigint,'6 actas, no duplica');
select is((select count(*) from public.ivoh_evaluations where diagnostic_id='de000000-0000-4000-8000-000000000001' and estado='validado_r4'),6::bigint,'6 validado_r4');
reset role;
select is((select ivoh_actual from public.diagnostics where id='de000000-0000-4000-8000-000000000001'),5.8::numeric,'diagnostics ivoh 5.8');

-- R4 checks author + unique already tested; 5 checks + all factors are gate inputs.
select is((select count(*) from public.ivoh_r4_checks where diagnostic_id='de000000-0000-4000-8000-000000000001' and checked_by='ce000000-0000-4000-8000-000000000001'),5::bigint,'autoría de checks');
select is((select count(*) from public.v_ivoh_factor_detail where diagnostic_id='de000000-0000-4000-8000-000000000001' and preguntas_calificadas=preguntas_totales),6::bigint,'6/6 factores completos');
select is((select semaforo from public.v_ivoh_score where diagnostic_id='de000000-0000-4000-8000-000000000001'),'amarillo','v_ivoh_score semaforo amarillo');
select is((select count(*) from public.v_ivoh_score where diagnostic_id='de000000-0000-4000-8000-000000000001'),1::bigint,'una fila de score');
select is((select ivoh from public.v_ivoh_score where diagnostic_id='de000000-0000-4000-8000-000000000001'),5.8::numeric,'v_ivoh_score 5.8');

-- Faltantes: 43 respuestas / 4 checks se validan en otro diagnóstico sin BHE? use BHE fixture simpler.
insert into public.water_balances (id,organization_id,diagnostic_id,periodo_anio,mes_inicio,estado,version) values
  ('ee000000-0000-4000-8000-000000000002','ae000000-0000-4000-8000-0000000000b1','de000000-0000-4000-8000-000000000002',2026,1,'validado_r3',1);
insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)
select 'de000000-0000-4000-8000-000000000002', id, 5, 'Evidencia B' from public.v_ivoh_questions where code <> 'P1.7';
set local role service_role;
select is(public.fn_validate_ivoh_r4_v2('ce000000-0000-4000-8000-000000000002','de000000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-0000000000b1',null,null)->>'code','VALIDATION_IVOH_INCOMPLETO','43/44 rechazado');
select is(public.fn_validate_ivoh_r4_v2('ce000000-0000-4000-8000-000000000002','de000000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-0000000000b1',null,null)->'details'->>'answered','43','detalle 43');
reset role;

select * from finish();
rollback;
