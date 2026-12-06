-- U1 — pgTAP: banco IVOH 44, cálculo por factor, RLS, grants y restricciones.

begin;

select plan(55);

-- ---------------------------------------------------------------------------

-- Fixtures sintéticas (dos tenants).

-- ---------------------------------------------------------------------------

insert into public.organizations (id,name,org_type) values

  ('af000000-0000-4000-8000-0000000000a1','Org U1 A','srhds'),

  ('af000000-0000-4000-8000-0000000000b1','Org U1 B','empresa');

insert into auth.users (id,aud,role,email,created_at,updated_at) values

  ('cf000000-0000-4000-8000-000000000001','authenticated','authenticated','u1a@example.invalid',now(),now()),

  ('cf000000-0000-4000-8000-000000000002','authenticated','authenticated','u1b@example.invalid',now(),now());

insert into public.profiles (user_id,organization_id,full_name,email,global_role) values

  ('cf000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','Coord U1 A','u1a@example.invalid','coordinador_srhds'),

  ('cf000000-0000-4000-8000-000000000002','af000000-0000-4000-8000-0000000000b1','Coord U1 B','u1b@example.invalid','coordinador_srhds');

insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('cf000000-0000-4000-8000-000000000003','authenticated','authenticated','u1c@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('cf000000-0000-4000-8000-000000000003','af000000-0000-4000-8000-0000000000b1','Empresa U1 B','u1c@example.invalid','empresa');
insert into public.ivoh_index_versions (id,version,vigente) values
  ('00000000-0000-4000-8000-0000000000a1',1,true)
on conflict (version) do nothing;

insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values

  ('bf000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','Empresa U1 A','Planta U1 A','maquiladora','Calle','Parque','87000','Victoria','COMAPA'),

  ('bf000000-0000-4000-8000-000000000002','af000000-0000-4000-8000-0000000000b1','Empresa U1 B','Planta U1 B','alimentos_bebidas','Calle','Parque','87000','Reynosa','COMAPA');

insert into public.diagnostics (id,organization_id,company_id,tipo,estado,fecha_inicio,fecha_fin,index_version_id) values

  ('df000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','bf000000-0000-4000-8000-000000000001','inicial','activo','2026-01-01','2026-02-10','00000000-0000-4000-8000-0000000000a1'),

  ('df000000-0000-4000-8000-000000000002','af000000-0000-4000-8000-0000000000b1','bf000000-0000-4000-8000-000000000002','inicial','activo','2026-01-01','2026-02-10','00000000-0000-4000-8000-0000000000a1');

insert into public.project_members (diagnostic_id,user_id,organization_id,role) values

  ('df000000-0000-4000-8000-000000000001','cf000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','coordinador'),

  ('df000000-0000-4000-8000-000000000002','cf000000-0000-4000-8000-000000000002','af000000-0000-4000-8000-0000000000b1','coordinador');

insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('df000000-0000-4000-8000-000000000002','cf000000-0000-4000-8000-000000000003','af000000-0000-4000-8000-0000000000b1','empresa');

-- ---------------------------------------------------------------------------

-- 1. Seed 44/44, distribución y contenido.

-- ---------------------------------------------------------------------------

select is((select count(*) from public.ivoh_questions), 44::bigint, 'seed 44 preguntas');

select is((select count(*) from public.ivoh_questions where factor='F1'), 7::bigint, 'F1 = 7 preguntas');

select is((select count(*) from public.ivoh_questions where factor='F2'), 8::bigint, 'F2 = 8 preguntas');

select is((select count(*) from public.ivoh_questions where factor='F3'), 7::bigint, 'F3 = 7 preguntas');

select is((select count(*) from public.ivoh_questions where factor='F4'), 8::bigint, 'F4 = 8 preguntas');

select is((select count(*) from public.ivoh_questions where factor='F5'), 8::bigint, 'F5 = 8 preguntas');

select is((select count(*) from public.ivoh_questions where factor='F6'), 6::bigint, 'F6 = 6 preguntas');

select is((select sum(preguntas_totales) from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001'), 44::bigint, '44 preguntas en la vista');

select is((select count(*) from public.ivoh_questions where code ~ '^P[1-6]\.[1-9][0-9]*$'), 44::bigint, 'códigos P1.1–P6.6');

select is((select count(*) from public.ivoh_questions where texto is null or rubrica_02 is null or rubrica_35 is null or rubrica_68 is null or rubrica_910 is null), 0::bigint, 'sin textos/rúbricas nulos');

select ok((select texto from public.ivoh_questions where code='P1.1') like '%Todas las entradas de agua%', 'transcripcion P1.1');

select is((select count(*) from (select factor,orden from public.ivoh_questions group by factor,orden having count(*)>1) x), 0::bigint, 'orden único por factor');

select is((select count(*) from public.v_ivoh_questions), 44::bigint, 'vista de preguntas 44');
select is((select md5(string_agg(code || '|' || texto || '|' || rubrica_02 || '|' || rubrica_35 || '|' || rubrica_68 || '|' || rubrica_910, E'\n' order by factor, orden)) from public.ivoh_questions), '6cd32ae566996689844ee97af356628b', 'checksum de los 44 textos y rúbricas');
select is((select count(*) from public.ivoh_area_factors), 6::bigint, 'catálogo de 6 factores de área');
select is((select round(sum(peso),2) from public.ivoh_area_factors), 1.00::numeric, 'pesos de área suman 100%');
select is((select nombre from public.ivoh_area_factors where factor_code='F1'), 'Medición, datos y balance hídrico', 'nombre oficial F1');

-- ---------------------------------------------------------------------------

-- 2. Grants del banco protegido.

-- ---------------------------------------------------------------------------

select ok(not has_table_privilege('authenticated','public.ivoh_questions','SELECT'), 'authenticated sin SELECT en ivoh_questions');

select ok(not has_table_privilege('anon','public.ivoh_questions','SELECT'), 'anon sin SELECT en ivoh_questions');

select ok(has_table_privilege('service_role','public.ivoh_questions','SELECT'), 'service_role con SELECT');

select ok(has_table_privilege('authenticated','public.v_ivoh_questions','SELECT'), 'authenticated con SELECT en vista');

-- ---------------------------------------------------------------------------

-- 3. RLS de respuestas: tenant A captura sus 7 respuestas F1 (ejemplo oficial).

-- ---------------------------------------------------------------------------

set local role authenticated;

set local request.jwt.claims='{"sub":"cf000000-0000-4000-8000-000000000001","organization_id":"af000000-0000-4000-8000-0000000000a1","tenant_id":"af000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';

insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)

select 'df000000-0000-4000-8000-000000000001', q.id, v.score,

       'Evidencia documental U1 para ' || q.code

from public.v_ivoh_questions q

join (values ('P1.1',7),('P1.2',6),('P1.3',5),('P1.4',7),('P1.5',7),('P1.6',6),('P1.7',4)) v(code,score)

  on v.code=q.code

where q.factor='F1';

select is((select created_by from public.ivoh_answers
  where diagnostic_id='df000000-0000-4000-8000-000000000001'
    and question_id=(select id from public.v_ivoh_questions where code='P1.1')),
  'cf000000-0000-4000-8000-000000000001'::uuid, 'created_by forzado a auth.uid()');

update public.ivoh_answers
set updated_by='cf000000-0000-4000-8000-000000000002', evidence='Evidencia actualizada U1 P1.1'
where diagnostic_id='df000000-0000-4000-8000-000000000001'
  and question_id=(select id from public.v_ivoh_questions where code='P1.1');

select is((select updated_by from public.ivoh_answers
  where diagnostic_id='df000000-0000-4000-8000-000000000001'
    and question_id=(select id from public.v_ivoh_questions where code='P1.1')),
  'cf000000-0000-4000-8000-000000000001'::uuid, 'updated_by no se puede falsificar');

update public.ivoh_answers set created_by='cf000000-0000-4000-8000-000000000003'
where diagnostic_id='df000000-0000-4000-8000-000000000001'
  and question_id=(select id from public.v_ivoh_questions where code='P1.2');

select is((select created_by from public.ivoh_answers
  where diagnostic_id='df000000-0000-4000-8000-000000000001'
    and question_id=(select id from public.v_ivoh_questions where code='P1.2')),
  'cf000000-0000-4000-8000-000000000001'::uuid, 'created_by no se puede falsificar en UPDATE');

select throws_ok($sql$
  update public.ivoh_answers set diagnostic_id='df000000-0000-4000-8000-000000000002'
  where diagnostic_id='df000000-0000-4000-8000-000000000001'
    and question_id=(select id from public.v_ivoh_questions where code='P1.2')
$sql$, '42501', NULL, 'claves diagnostic/question inmutables');

select is((select count(*) from public.ivoh_answers where diagnostic_id='df000000-0000-4000-8000-000000000001'), 7::bigint, 'tenant A ve sus 7 respuestas');

select is((select count(*) from public.ivoh_answers where diagnostic_id='df000000-0000-4000-8000-000000000002'), 0::bigint, 'tenant A no ve respuestas de B');

reset role;

reset request.jwt.claims;

-- ---------------------------------------------------------------------------

-- 4. RLS de respuestas: tenant B no puede leer ni escribir A.

-- ---------------------------------------------------------------------------

set local role authenticated;

set local request.jwt.claims='{"sub":"cf000000-0000-4000-8000-000000000002","organization_id":"af000000-0000-4000-8000-0000000000b1","tenant_id":"af000000-0000-4000-8000-0000000000b1","global_role":"coordinador_srhds"}';

select is((select count(*) from public.ivoh_answers where diagnostic_id='df000000-0000-4000-8000-000000000001'), 0::bigint, 'tenant B no ve respuestas A');

select throws_ok($sql$

  insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)

  select 'df000000-0000-4000-8000-000000000001', id, 5, 'Intento cross-tenant'

  from public.v_ivoh_questions where code='P1.1'

$sql$, '42501', NULL, 'tenant B no escribe respuestas A');

reset role;

reset request.jwt.claims;

-- ---------------------------------------------------------------------------

-- 5. Restricciones: UNIQUE, score 0–10 y evidencia NOT NULL.

-- ---------------------------------------------------------------------------

set local role authenticated;

set local request.jwt.claims='{"sub":"cf000000-0000-4000-8000-000000000001","organization_id":"af000000-0000-4000-8000-0000000000a1","tenant_id":"af000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';

select throws_ok($sql$

  insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)

  select 'df000000-0000-4000-8000-000000000001', id, 5, 'Duplicado'

  from public.v_ivoh_questions where code='P1.1'

$sql$, '23505', NULL, 'UNIQUE impide duplicado diag/pregunta');

select throws_ok($sql$

  insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)

  select 'df000000-0000-4000-8000-000000000001', id, 10.1, 'Fuera de rango'

  from public.v_ivoh_questions where code='P2.1'

$sql$, '23514', NULL, 'score > 10 rechazado');

select throws_ok($sql$

  insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)

  select 'df000000-0000-4000-8000-000000000001', id, -0.1, 'Fuera de rango'

  from public.v_ivoh_questions where code='P2.2'

$sql$, '23514', NULL, 'score < 0 rechazado');

select throws_ok($sql$

  insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)

  select 'df000000-0000-4000-8000-000000000001', id, 5, NULL

  from public.v_ivoh_questions where code='P2.3'

$sql$, '23502', NULL, 'evidencia NULL rechazada');

select throws_ok($sql$
  insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)
  select 'df000000-0000-4000-8000-000000000001', id, 5, ''
  from public.v_ivoh_questions where code='P2.4'
$sql$, '23514', NULL, 'evidencia vacía rechazada');

reset role;

reset request.jwt.claims;

-- ---------------------------------------------------------------------------

-- 6. Cálculo oficial F1: 7+6+5+7+7+6+4 = 42/70 => 6.0.

-- ---------------------------------------------------------------------------

select is((select factor_nombre from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001' and factor_code='F1'), 'Medición, datos y balance hídrico', 'F1 nombre oficial con índice v1 real');
select is((select preguntas_totales from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001' and factor_code='F1'), 7, 'F1 total 7');

select is((select preguntas_calificadas from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001' and factor_code='F1'), 7, 'F1 calificadas 7');

select is((select puntos_obtenidos from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001' and factor_code='F1'), 42.0::numeric, 'F1 puntos 42');

select is((select puntos_maximos from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001' and factor_code='F1'), 70.0::numeric, 'F1 máximos 70');

select is((select calificacion from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001' and factor_code='F1'), 6.0::numeric, 'F1 calificación 6.0');

select is((select count(*) from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001'), 6::bigint, 'seis factores por diagnóstico');

select is((select peso from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001' and factor_code='F1'), 0.15::numeric, 'F1 peso 15%');

select is((select preguntas_totales from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001' and factor_code='F2'), 8, 'F2 total 8');

select is((select puntos_maximos from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001' and factor_code='F2'), 80.0::numeric, 'F2 máximos 80');

-- ---------------------------------------------------------------------------

-- 7. Captura parcial: no se promedia; calificación NULL.

-- ---------------------------------------------------------------------------

set local role authenticated;

set local request.jwt.claims='{"sub":"cf000000-0000-4000-8000-000000000002","organization_id":"af000000-0000-4000-8000-0000000000b1","tenant_id":"af000000-0000-4000-8000-0000000000b1","global_role":"coordinador_srhds"}';

insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)

select 'df000000-0000-4000-8000-000000000002', q.id, 8,

       'Evidencia parcial U1 para ' || q.code

from public.v_ivoh_questions q

join (values ('P1.1'),('P1.2'),('P1.3'),('P1.4'),('P1.5'),('P1.6')) v(code) on v.code=q.code

where q.factor='F1';

reset role;

reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"cf000000-0000-4000-8000-000000000003","organization_id":"af000000-0000-4000-8000-0000000000b1","tenant_id":"af000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select throws_ok($sql$
  insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)
  select 'df000000-0000-4000-8000-000000000002', id, 10, 'Empresa intenta calificar'
  from public.v_ivoh_questions where code='P2.1'
$sql$, '42501', NULL, 'rol empresa no puede calificar IVOH');
reset role;
reset request.jwt.claims;

select is((select preguntas_calificadas from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000002' and factor_code='F1'), 6, 'parcial: 6/7');

select is((select calificacion from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000002' and factor_code='F1'), NULL::numeric, 'parcial: calificación NULL (no promedio)');

select is((select completo from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000002' and factor_code='F1'), false, 'parcial: completo=false');

-- ---------------------------------------------------------------------------

-- Candado post-R4 (acta sintética).
set local session_replication_role = replica;
insert into public.ivoh_evaluations (diagnostic_id,factor_code,version_id,puntaje,estado)
values ('df000000-0000-4000-8000-000000000001','F1','00000000-0000-4000-8000-0000000000a1',6.0,'validado_r4');
reset session_replication_role;

set local role authenticated;
set local request.jwt.claims='{"sub":"cf000000-0000-4000-8000-000000000001","organization_id":"af000000-0000-4000-8000-0000000000a1","tenant_id":"af000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select throws_ok($sql$
  update public.ivoh_answers set score=5
  where diagnostic_id='df000000-0000-4000-8000-000000000001'
    and question_id=(select id from public.v_ivoh_questions where code='P1.1')
$sql$, '42501', NULL, 'respuestas bloqueadas tras R4');

select throws_ok($sql$
  insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence)
  select 'df000000-0000-4000-8000-000000000001', id, 5, 'Intento post-R4'
  from public.v_ivoh_questions where code='P2.5'
$sql$, '42501', NULL, 'alta bloqueada tras R4');

select throws_ok($sql$
  delete from public.ivoh_answers
  where diagnostic_id='df000000-0000-4000-8000-000000000001'
    and question_id=(select id from public.v_ivoh_questions where code='P1.3')
$sql$, '42501', NULL, 'baja bloqueada tras R4');
reset role;
reset request.jwt.claims;

-- 8. Compatibilidad legacy y aislamiento de la vista.

-- ---------------------------------------------------------------------------

select is(to_regclass('public.v_ivoh_score_legacy')::text, 'v_ivoh_score_legacy', 'v_ivoh_score_legacy existe');

select is(to_regclass('public.v_ivoh_score')::text, 'v_ivoh_score', 'v_ivoh_score de compatibilidad existe');
select is((select count(*) from information_schema.columns where table_schema='public' and table_name='v_ivoh_score'), (select count(*) from information_schema.columns where table_schema='public' and table_name='v_ivoh_score_legacy'), 'paridad de columnas legacy/compat');

set local role authenticated;

set local request.jwt.claims='{"sub":"cf000000-0000-4000-8000-000000000002","organization_id":"af000000-0000-4000-8000-0000000000b1","tenant_id":"af000000-0000-4000-8000-0000000000b1","global_role":"coordinador_srhds"}';

select is((select count(*) from public.v_ivoh_factor_detail where diagnostic_id='df000000-0000-4000-8000-000000000001'), 0::bigint, 'vista no expone diagnóstico de otro tenant');

reset role;

reset request.jwt.claims;

select * from finish();

rollback;

