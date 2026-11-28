-- F1-12 task-187 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â pgTAP Reporte/EF-07: matriz, folio, RPC, photo_log y RLS.
begin;
select plan(25);

insert into public.organizations (id,name,org_type) values
  ('af000000-0000-4000-8000-0000000000a1','Org RPT A','srhds'),
  ('af000000-0000-4000-8000-0000000000b1','Org RPT B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('cf000000-0000-4000-8000-000000000001','authenticated','authenticated','coord113@example.invalid',now(),now()),
  ('cf000000-0000-4000-8000-000000000002','authenticated','authenticated','equipo113@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('cf000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','Coord 113','coord113@example.invalid','coordinador_srhds'),
  ('cf000000-0000-4000-8000-000000000002','af000000-0000-4000-8000-0000000000a1','Equipo 113','equipo113@example.invalid','equipo');
insert into auth.users (id,aud,role,email,created_at,updated_at) values ('cf000000-0000-4000-8000-000000000003','authenticated','authenticated','obs113@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values ('cf000000-0000-4000-8000-000000000003','af000000-0000-4000-8000-0000000000a1','Obs 113','obs113@example.invalid','observador');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('bf000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','Empresa RPT','Planta RPT','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,fase_actual,cat_estado,index_version_id) values
  ('df000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','bf000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12',6,'validado_r2','00000000-0000-4000-8000-0000000000a1'),
  ('df000000-0000-4000-8000-000000000002','af000000-0000-4000-8000-0000000000a1','bf000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12',6,'no_enviado','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('df000000-0000-4000-8000-000000000001','cf000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','coordinador'),
  ('df000000-0000-4000-8000-000000000001','cf000000-0000-4000-8000-000000000002','af000000-0000-4000-8000-0000000000a1','equipo'),
  ('df000000-0000-4000-8000-000000000002','cf000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','coordinador'),
  ('df000000-0000-4000-8000-000000000001','cf000000-0000-4000-8000-000000000003','af000000-0000-4000-8000-0000000000a1','equipo');
insert into public.document_checklist_items (diagnostic_id,item_code,estado) values ('df000000-0000-4000-8000-000000000001','layout','validado_r1');
insert into public.iih_assets (organization_id,diagnostic_id,stage_code,asset_type_id,tag,ubicacion,estado_fisico,opera,criticidad,intervencion,prioridad,verificado_v1)
select 'af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','CAP',id,'RPT-CAP','U','bueno','si','alta','ninguna','media',true
from public.iih_asset_types where stage_code='CAP' order by id limit 1;
insert into public.water_balances (id,organization_id,diagnostic_id,periodo_anio,mes_inicio,estado,version) values
  ('ef000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001',2026,1,'validado_r3',1);
insert into public.logbook_entries (id,organization_id,diagnostic_id,clave,folio,fecha,horario_inicio,responsable_sesion,estado,created_by) values
  ('ff000000-0000-4000-8000-000000000001','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','V1','BIT-RPT-V1',current_date,'09:00','Coord','cerrada','cf000000-0000-4000-8000-000000000001'),
  ('ff000000-0000-4000-8000-000000000002','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','V2','BIT-RPT-V2',current_date,'09:00','Coord','cerrada','cf000000-0000-4000-8000-000000000001'),
  ('ff000000-0000-4000-8000-000000000003','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','V3','BIT-RPT-V3',current_date,'09:00','Coord','cerrada','cf000000-0000-4000-8000-000000000001'),
  ('ff000000-0000-4000-8000-000000000004','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','R1','BIT-RPT-R1',current_date,'09:00','Coord','cerrada','cf000000-0000-4000-8000-000000000001'),
  ('ff000000-0000-4000-8000-000000000005','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','R2','BIT-RPT-R2',current_date,'09:00','Coord','cerrada','cf000000-0000-4000-8000-000000000001'),
  ('ff000000-0000-4000-8000-000000000006','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','R3','BIT-RPT-R3',current_date,'09:00','Coord','cerrada','cf000000-0000-4000-8000-000000000001'),
  ('ff000000-0000-4000-8000-000000000007','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','R4','BIT-RPT-R4',current_date,'09:00','Coord','cerrada','cf000000-0000-4000-8000-000000000001'),
  ('ff000000-0000-4000-8000-000000000008','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','R5','BIT-RPT-R5',current_date,'09:00','Coord','cerrada','cf000000-0000-4000-8000-000000000001');
insert into public.documents (id,organization_id,diagnostic_id,doc_type,title,r2_key,sha256,mime,size_bytes,uploaded_by) values
  ('ff000000-0000-4000-8000-000000000009','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','otro','foto.pdf','rpt/foto.pdf',repeat('a',64),'application/pdf',10,'cf000000-0000-4000-8000-000000000001'),
  ('ff000000-0000-4000-8000-00000000000a','af000000-0000-4000-8000-0000000000b1','df000000-0000-4000-8000-000000000002','otro','ajena.pdf','rpt/ajena.pdf',repeat('b',64),'application/pdf',10,'cf000000-0000-4000-8000-000000000001');
insert into public.documents (id,organization_id,diagnostic_id,doc_type,title,r2_key,sha256,mime,size_bytes,upload_status,uploaded_by) values
  ('ff000000-0000-4000-8000-00000000000e','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','otro','pending.pdf','rpt/pending.pdf',repeat('c',64),'application/pdf',10,'pendiente','cf000000-0000-4000-8000-000000000001');
insert into public.photo_log (entry_id,folio,document_id) values
  ('ff000000-0000-4000-8000-000000000001','RPT-P01','ff000000-0000-4000-8000-000000000009'),
  ('ff000000-0000-4000-8000-000000000001','RPT-P02','ff000000-0000-4000-8000-000000000009'),
  ('ff000000-0000-4000-8000-000000000001','RPT-P03','ff000000-0000-4000-8000-000000000009'),
  ('ff000000-0000-4000-8000-000000000001','RPT-P04','ff000000-0000-4000-8000-000000000009'),
  ('ff000000-0000-4000-8000-000000000001','RPT-P05','ff000000-0000-4000-8000-000000000009'),
  ('ff000000-0000-4000-8000-000000000001','RPT-P06','ff000000-0000-4000-8000-000000000009'),
  ('ff000000-0000-4000-8000-000000000001','RPT-P07','ff000000-0000-4000-8000-000000000009'),
  ('ff000000-0000-4000-8000-000000000001','RPT-P08','ff000000-0000-4000-8000-000000000009');
insert into public.samples (id,organization_id,diagnostic_id,codigo,punto,tipo_muestra,params_solicitados,estado) values
  ('ff000000-0000-4000-8000-00000000000b','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','RPT-M1','descarga_final','simple','[]'::jsonb,'resultados_recibidos');
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,temperatura_recepcion,integridad_recipiente,recorded_by) values
  ('ff000000-0000-4000-8000-00000000000b',1,'muestreo','A','T','O',now(),'f1',null,true,'cf000000-0000-4000-8000-000000000001'),
  ('ff000000-0000-4000-8000-00000000000b',2,'entrega','B','T','O',now(),'f2',null,true,'cf000000-0000-4000-8000-000000000002'),
  ('ff000000-0000-4000-8000-00000000000b',3,'recepcion','C','T','O',now(),'f3',4.5,true,'cf000000-0000-4000-8000-000000000003');
insert into public.lab_results (sample_id,param_code,valor,unidad,dictamen) values ('ff000000-0000-4000-8000-00000000000b','DQO',12.5,'mg/L',true);
insert into public.ivoh_evaluations (diagnostic_id,factor_code,version_id,puntaje,justificacion,evidencia,estado)
select 'df000000-0000-4000-8000-000000000001',f,'00000000-0000-4000-8000-0000000000a1',7,'J','[]'::jsonb,'validado_r4' from unnest(array['F1','F2','F3','F4','F5','F6']) f;
insert into public.alternatives (diagnostic_id,jerarquia,descripcion,validado_r4) values ('df000000-0000-4000-8000-000000000001',1,'Alt',true);

select is((select reporte_emitible from public.fn_completeness('df000000-0000-4000-8000-000000000001') limit 1),true,'matriz 10/10');
select is((select count(*) from public.photo_log),8::bigint,'8 fotos seed');
select throws_ok($sql$ insert into public.photo_log(entry_id,document_id) values ('ff000000-0000-4000-8000-000000000001','ff000000-0000-4000-8000-00000000000a') $sql$,'42501',NULL,'foto documento ajeno 42501');
select throws_ok($sql$ update public.photo_log set document_id='ff000000-0000-4000-8000-00000000000a' where entry_id='ff000000-0000-4000-8000-000000000001' $sql$,'42501',NULL,'foto update ajeno 42501');
select throws_ok($sql$ insert into public.photo_log(entry_id,folio,document_id) values ('ff000000-0000-4000-8000-000000000001','RPT-P09','ff000000-0000-4000-8000-00000000000e') $sql$,'42501',NULL,'foto documento no registered 42501');

set local role service_role;
set local request.jwt.claims='{}';
select ok(has_function_privilege('service_role','public.fn_emit_report(uuid,uuid,uuid,text,text,bigint,text,text,text)','EXECUTE'),'ACL service report');
select is((public.fn_emit_report('cf000000-0000-4000-8000-000000000001','df000000-0000-4000-8000-000000000002','ff000000-0000-4000-8000-00000000000c',
  'org/af000000-0000-4000-8000-0000000000a1/diag/df000000-0000-4000-8000-000000000002/r.pdf',repeat('a',64),10,
  (select folio||'-R1' from public.diagnostics where id='df000000-0000-4000-8000-000000000002')))->>'code','GATE_REPORTE_INCOMPLETO','RPT-01 matriz incompleta');
select is((public.fn_emit_report('cf000000-0000-4000-8000-000000000001','df000000-0000-4000-8000-000000000001','ff000000-0000-4000-8000-00000000000c',
  'org/af000000-0000-4000-8000-0000000000a1/diag/df000000-0000-4000-8000-000000000001/r.pdf',repeat('a',64),10,
  (select folio||'-R1' from public.diagnostics where id='df000000-0000-4000-8000-000000000001'),'r-1','rh-1'))->>'ok','true','RPT-02 emisiÃƒÆ’Ã‚Â³n OK');
select is((select estado from public.diagnostics where id='df000000-0000-4000-8000-000000000001'),'reportado','estado reportado');
select ok((select reporte_document_id='ff000000-0000-4000-8000-00000000000c' from public.diagnostics where id='df000000-0000-4000-8000-000000000001'),'reporte_document_id ligado');
select is((select folio from public.documents where id='ff000000-0000-4000-8000-00000000000c'),(select folio||'-R1' from public.diagnostics where id='df000000-0000-4000-8000-000000000001'),'documents.folio -R1');
select is((public.fn_emit_report('cf000000-0000-4000-8000-000000000001','df000000-0000-4000-8000-000000000001','ff000000-0000-4000-8000-00000000000d',
  'org/af000000-0000-4000-8000-0000000000a1/diag/df000000-0000-4000-8000-000000000001/r2.pdf',repeat('b',64),10,
  (select folio||'-R1' from public.diagnostics where id='df000000-0000-4000-8000-000000000001')))->>'replayed','true','emisiÃƒÆ’Ã‚Â³n replayed');
select is((public.fn_emit_report('cf000000-0000-4000-8000-000000000002','df000000-0000-4000-8000-000000000001','ff000000-0000-4000-8000-00000000000d','x',repeat('a',64),10,'x'))->>'code','FORBIDDEN_ROLE','RPT-03 equipo 403');
select is((public.fn_emit_report('cf000000-0000-4000-8000-000000000001','df000000-0000-4000-8000-000000000002','ff000000-0000-4000-8000-00000000000d','x',repeat('a',64),10,'X-R1'))->>'code','GATE_REPORTE_INCOMPLETO','matriz precedencia');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"cf000000-0000-4000-8000-000000000001","organization_id":"af000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select throws_ok($sql$ update public.diagnostics set estado='activo' where id='df000000-0000-4000-8000-000000000001' $sql$,'42501',NULL,'UPDATE estado directo 42501');
reset role;
reset request.jwt.claims;

select ok(not has_function_privilege('authenticated','public.fn_emit_report(uuid,uuid,uuid,text,text,bigint,text,text,text)','EXECUTE'),'ACL authenticated sin report');
select ok((select proacl::text from pg_proc where proname='fn_emit_report') like '%service_role=X%','proacl service');
select ok((select count(*) from public.audit_log where entity='documents' and action='sign')>0,'audit sign');
select is((public.fn_emit_report('cf000000-0000-4000-8000-000000000001','df000000-0000-4000-8000-000000000001','ff000000-0000-4000-8000-00000000000d',
  'org/af000000-0000-4000-8000-0000000000a1/diag/df000000-0000-4000-8000-000000000001/r2.pdf',repeat('b',64),10,
  (select folio||'-R1' from public.diagnostics where id='df000000-0000-4000-8000-000000000001'),'r-1','other-hash'))->>'code','CONFLICT_STATE','idempotencia hash distinto');
select throws_ok($sql$ insert into public.documents(id,organization_id,diagnostic_id,doc_type,title,r2_key,sha256,mime,size_bytes,folio,uploaded_by) values ('ff000000-0000-4000-8000-00000000000f','af000000-0000-4000-8000-0000000000a1','df000000-0000-4000-8000-000000000001','otro','dup','rpt/dup.pdf',repeat('d',64),'application/pdf',10,(select folio from public.documents where id='ff000000-0000-4000-8000-00000000000c'),'cf000000-0000-4000-8000-000000000001') $sql$,'23505',NULL,'documents.folio UNIQUE');
select ok(jsonb_array_length((public.fn_emit_report('cf000000-0000-4000-8000-000000000001','df000000-0000-4000-8000-000000000002','ff000000-0000-4000-8000-00000000000f','x',repeat('a',64),10,'x'))->'details'->'faltantes')>0,'details.faltantes no vacÃƒÂ­o');
update public.diagnostics set estado='suspendido' where id='df000000-0000-4000-8000-000000000002';
select is((public.fn_emit_report('cf000000-0000-4000-8000-000000000001','df000000-0000-4000-8000-000000000002','ff000000-0000-4000-8000-00000000000f','x',repeat('a',64),10,'x'))->>'code','CONFLICT_STATE','estado no activo');
select is((select count(*) from public.documents where doc_type='reporte'),1::bigint,'una sola emisiÃƒÂ³n documento');
select is((public.fn_emit_report('cf000000-0000-4000-8000-000000000001','df000000-0000-4000-8000-000000000001','ff000000-0000-4000-8000-00000000000f','org/af000000-0000-4000-8000-0000000000a1/diag/df000000-0000-4000-8000-000000000001/r3.pdf',repeat('c',64),10,(select folio||'-R1' from public.diagnostics where id='df000000-0000-4000-8000-000000000001')))->>'replayed','true','post-emisiÃƒÂ³n no regenera');
insert into public.photo_log(entry_id,folio,document_id) values ('ff000000-0000-4000-8000-000000000001','RPT-P10','ff000000-0000-4000-8000-000000000009'),('ff000000-0000-4000-8000-000000000001','RPT-P11','ff000000-0000-4000-8000-000000000009');
select is((select count(*) from public.photo_log),10::bigint,'fotos validas registered + folios ÃƒÂºnicos');
select * from finish();
rollback;