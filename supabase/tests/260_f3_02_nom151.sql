-- F3-02 — pgTAP NOM-151: RPC, constancia, audit, idempotencia y RLS.
begin;
select plan(14);

insert into public.organizations (id,name,org_type) values
  ('ad000000-0000-4000-8000-0000000000a1','Org NOM A','srhds'),
  ('ad000000-0000-4000-8000-0000000000b1','Org NOM B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('cd000000-0000-4000-8000-000000000001','authenticated','authenticated','nom1@example.invalid',now(),now()),
  ('cd000000-0000-4000-8000-000000000002','authenticated','authenticated','nom2@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('cd000000-0000-4000-8000-000000000001','ad000000-0000-4000-8000-0000000000a1','Coord NOM','nom1@example.invalid','coordinador_srhds'),
  ('cd000000-0000-4000-8000-000000000002','ad000000-0000-4000-8000-0000000000b1','Otro NOM','nom2@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('bd000000-0000-4000-8000-000000000001','ad000000-0000-4000-8000-0000000000a1','Empresa NOM','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,estado,fecha_inicio,fecha_fin,index_version_id) values
  ('dd000000-0000-4000-8000-000000000001','ad000000-0000-4000-8000-0000000000a1','bd000000-0000-4000-8000-000000000001','inicial','reportado','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members(diagnostic_id,user_id,organization_id,role)
values ('dd000000-0000-4000-8000-000000000001','cd000000-0000-4000-8000-000000000001','ad000000-0000-4000-8000-0000000000a1','coordinador');
insert into public.documents(id,organization_id,diagnostic_id,company_id,doc_type,title,r2_key,sha256,mime,size_bytes,uploaded_by)
values ('ed000000-0000-4000-8000-000000000001','ad000000-0000-4000-8000-0000000000a1','dd000000-0000-4000-8000-000000000001','bd000000-0000-4000-8000-000000000001','reporte','Reporte','org/a/diag/d/reporte.pdf',repeat('a',64),'application/pdf',100,'cd000000-0000-4000-8000-000000000001');

set local role service_role;
set local request.jwt.claims='{}';
select is(public.fn_reserve_nom151(
  'cd000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000001','hash-r'
)->>'status','reserved','reserva idempotencia');
select is(public.fn_reserve_nom151(
  'cd000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000001','hash-r'
)->>'status','in_progress','segunda reserva en curso');
select is((public.fn_register_nom151(
  'cd000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000001','mock',
  'NOM151-MOCK-1','org/ad000000-0000-4000-8000-0000000000a1/diag/dd000000-0000-4000-8000-000000000001/nom151/reporte.xml',repeat('b',64),now(),
  'token-1','e0000000-0000-4000-8000-000000000001','hash-1'
))->>'ok','true','registra constancia');
select is((select count(*) from public.signatures where document_id='ed000000-0000-4000-8000-000000000001' and folio='NOM151-MOCK-1'),1::bigint,'firma persistida');
select is((select folio_nom151 from public.documents where id='ed000000-0000-4000-8000-000000000001'),'NOM151-MOCK-1','folio en documento');
select is((select signer_name from public.signatures where document_id='ed000000-0000-4000-8000-000000000001'),'Firmante autorizado','sin PII en firmante');
select is(public.fn_reserve_nom151(
  'cd000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','hash-1'
)->>'status','replay','reserva replay');
select is((select constancia_r2_key from public.signatures where document_id='ed000000-0000-4000-8000-000000000001'),'org/ad000000-0000-4000-8000-0000000000a1/diag/dd000000-0000-4000-8000-000000000001/nom151/reporte.xml','constancia R2 key');
select ok((select count(*) from public.audit_log where entity='documents' and action='sign')>0,'audit sign');
select is((public.fn_register_nom151(
  'cd000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000001','mock',
  'NOM151-MOCK-1','org/ad000000-0000-4000-8000-0000000000a1/diag/dd000000-0000-4000-8000-000000000001/nom151/reporte.xml',repeat('b',64),now(),
  'token-1','e0000000-0000-4000-8000-000000000001','hash-1'
))->>'replayed','true','replay idempotente');
select is((public.fn_register_nom151(
  'cd000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000001','mock',
  'NOM151-MOCK-2','org/ad000000-0000-4000-8000-0000000000a1/diag/dd000000-0000-4000-8000-000000000001/nom151/reporte2.xml',repeat('c',64),now(),
  'token-2',null,null
))->>'code','CONFLICT_STATE','segunda constancia 409');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"cd000000-0000-4000-8000-000000000001","organization_id":"ad000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is((select count(*) from public.signatures where document_id='ed000000-0000-4000-8000-000000000001'),1::bigint,'RLS propia ve firma');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"cd000000-0000-4000-8000-000000000002","organization_id":"ad000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.signatures),0::bigint,'cross-tenant 0');
reset role;
reset request.jwt.claims;

select ok(not has_function_privilege('authenticated','public.fn_register_nom151(uuid,uuid,text,text,text,text,timestamptz,text,text,text)','EXECUTE'),'authenticated sin EXECUTE');
select * from finish();
