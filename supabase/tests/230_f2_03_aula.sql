-- F2-03 — pgTAP Aula M12: candado del banco, calificación server-side y OB3.
begin;
select plan(20);

insert into public.organizations (id,name,org_type) values
  ('aa000000-0000-4000-8000-0000000000a1','Org Aula A','srhds');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('ca000000-0000-4000-8000-000000000001','authenticated','authenticated','aula1@example.invalid',now(),now()),
  ('ca000000-0000-4000-8000-000000000002','authenticated','authenticated','aula2@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('ca000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-0000000000a1','Alumno 1','aula1@example.invalid','equipo'),
  ('ca000000-0000-4000-8000-000000000002','aa000000-0000-4000-8000-0000000000a1','Alumno 2','aula2@example.invalid','empresa');

select ok(not has_table_privilege('authenticated','public.quiz_questions','SELECT'),'authenticated no lee quiz_questions');
select ok(not has_table_privilege('anon','public.quiz_questions','SELECT'),'anon no lee quiz_questions');
select is((select count(*) from information_schema.columns where table_schema='public' and table_name='v_quiz_questions' and column_name='correcta'),0::bigint,'v_quiz_questions sin correcta');
select ok((select count(*) from public.v_quiz_questions) > 0,'v_quiz_questions legible con banco');

insert into public.quiz_attempts(user_id,score,passed,answers) values
  ('ca000000-0000-4000-8000-000000000001',80,true,'[]'::jsonb),
  ('ca000000-0000-4000-8000-000000000002',50,false,'[]'::jsonb);

set local role authenticated;
set local request.jwt.claims='{"sub":"ca000000-0000-4000-8000-000000000001","organization_id":"aa000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
select is((select count(*) from public.quiz_attempts),1::bigint,'RLS intentos propios');
reset role;
reset request.jwt.claims;

set local role service_role;
set local request.jwt.claims='{}';

insert into public.quiz_sessions(id,user_id,seed,question_ids,option_orders,expires_at)
select 'fa000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000001','seed-1',
  array_agg(q.id order by q.id),
  jsonb_object_agg(q.id::text, jsonb_build_array(0,1,2,3)),
  now() + interval '30 minutes'
from (select id from public.quiz_questions where module_orden=1 order by id limit 2) q;

select is((public.fn_submit_quiz(
  'ca000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000001',
  (select jsonb_agg(jsonb_build_object('question_id',id,'opcion',correcta) order by id)
     from (select id,correcta from public.quiz_questions where module_orden=1 order by id limit 2) a),
  'ba000000-0000-4000-8000-000000000001','hash-1'
))->'data'->>'score','100.0','calificación 100 server-side');
select is((public.fn_submit_quiz(
  'ca000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000001',
  (select jsonb_agg(jsonb_build_object('question_id',id,'opcion',correcta) order by id)
     from (select id,correcta from public.quiz_questions where module_orden=1 order by id limit 2) a),
  'ba000000-0000-4000-8000-000000000001','hash-1'
))->>'replayed','true','replay idempotente');
select is((public.fn_set_badge_signature(
  (select id from public.open_badges limit 1),
  'ca000000-0000-4000-8000-000000000001',
  (select json_ld || '{"proof":{"type":"DataIntegrityProof","proofValue":"firma"}}'::jsonb from public.open_badges limit 1),
  repeat('a',64),'k1'
))->>'ok','true','firma ES256 persistida');
select is((select count(*) from public.open_badges where user_id='ca000000-0000-4000-8000-000000000001'),1::bigint,'una insignia emitida');
select ok((select json_ld->>'type' like '%OpenBadgeCredential%' from public.open_badges limit 1),'OB3 json_ld');
select ok((select length(sha256)=64 from public.open_badges limit 1),'hash SHA-256');
select is((select count(*) from public.audit_log where entity='quiz_attempts'),1::bigint,'auditoría del intento');
select is((select count(*) from public.api_idempotency where endpoint='EF-11'),1::bigint,'idempotencia EF-11');
select ok(not ((public.fn_submit_quiz(
  'ca000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000001',
  (select jsonb_agg(jsonb_build_object('question_id',id,'opcion',correcta) order by id)
     from (select id,correcta from public.quiz_questions where module_orden=1 order by id limit 2) a),
  'ba000000-0000-4000-8000-000000000001','hash-1'
))->'data'->'retroalimentacion'->0 ? 'correcta'),'feedback sin opción correcta');
select ok((select (json_ld->'credentialSubject'->>'id') not like '%ca000000-0000-4000-8000-000000000001%' from public.open_badges limit 1),'subject opaco sin UUID');

insert into public.quiz_sessions(id,user_id,seed,question_ids,option_orders,expires_at)
select 'fa000000-0000-4000-8000-000000000002','ca000000-0000-4000-8000-000000000001','seed-2',
  array_agg(q.id order by q.id),
  jsonb_object_agg(q.id::text, jsonb_build_array(0,1,2,3)),
  now() + interval '30 minutes'
from (select id from public.quiz_questions where module_orden=1 order by id limit 2) q;
select is((public.fn_submit_quiz(
  'ca000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000002',
  (select jsonb_agg(jsonb_build_object('question_id',id,'opcion',mod(correcta+1,4)) order by id)
     from (select id,correcta from public.quiz_questions where module_orden=1 order by id limit 2) a),
  null,null
))->'data'->>'passed','false','reprobado no aprueba');
select is((select count(*) from public.open_badges where attempt_id=(
  select id from public.quiz_attempts order by id desc limit 1
)),0::bigint,'reprobado sin insignia');

insert into public.quiz_sessions(id,user_id,seed,question_ids,option_orders,expires_at)
select 'fa000000-0000-4000-8000-000000000003','ca000000-0000-4000-8000-000000000001','seed-3',
  array_agg(q.id order by q.id), jsonb_object_agg(q.id::text, jsonb_build_array(0,1,2,3)),
  now() - interval '1 minute'
from (select id from public.quiz_questions where module_orden=1 order by id limit 2) q;
select is((public.fn_submit_quiz(
  'ca000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000003',
  '[{"question_id":1,"opcion":0}]'::jsonb, null,null
))->>'code','CONFLICT_STATE','expirado bloquea');

select is((public.fn_submit_quiz(
  'ca000000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-000000000001',
  '[{"question_id":1,"opcion":0}]'::jsonb, null,null
))->>'code','FORBIDDEN_NOT_MEMBER','sesión ajena bloquea');

insert into public.open_badges(user_id,attempt_id,folio,json_ld,sha256)
select 'ca000000-0000-4000-8000-000000000001', id, 'HIDRIA-TEST-1', '{}'::jsonb, repeat('a',64)
from public.quiz_attempts where user_id='ca000000-0000-4000-8000-000000000001' order by id limit 1;
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"ca000000-0000-4000-8000-000000000002","organization_id":"aa000000-0000-4000-8000-0000000000a1","global_role":"empresa"}';
select is((select count(*) from public.open_badges),0::bigint,'RLS insignias ajenas');
reset role;
reset request.jwt.claims;

select * from finish();
