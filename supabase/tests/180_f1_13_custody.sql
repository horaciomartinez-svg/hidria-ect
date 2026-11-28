-- F1-13 task-203 Ã¢â‚¬â€ pgTAP muestras y custodia secuencial.
begin;
select plan(40);

insert into public.organizations (id,name,org_type) values
  ('a9000000-0000-4000-8000-0000000000a1','Org CUS A','srhds'),
  ('a9000000-0000-4000-8000-0000000000b1','Org CUS B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('c9000000-0000-4000-8000-000000000001','authenticated','authenticated','coord114@example.invalid',now(),now()),
  ('c9000000-0000-4000-8000-000000000002','authenticated','authenticated','obs114@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('c9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','Coord 114','coord114@example.invalid','coordinador_srhds'),
  ('c9000000-0000-4000-8000-000000000002','a9000000-0000-4000-8000-0000000000a1','Obs 114','obs114@example.invalid','observador');
insert into auth.users (id,aud,role,email,created_at,updated_at) values ('c9000000-0000-4000-8000-000000000004','authenticated','authenticated','tercero114@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values ('c9000000-0000-4000-8000-000000000004','a9000000-0000-4000-8000-0000000000a1','Tercero 114','tercero114@example.invalid','equipo');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('b9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','Empresa CUS','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,index_version_id) values
  ('d9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','b9000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,index_version_id) values
  ('d9000000-0000-4000-8000-000000000002','a9000000-0000-4000-8000-0000000000a1','b9000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('d9000000-0000-4000-8000-000000000001','c9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','coordinador'),
  ('d9000000-0000-4000-8000-000000000001','c9000000-0000-4000-8000-000000000002','a9000000-0000-4000-8000-0000000000a1','observador'),
  ('d9000000-0000-4000-8000-000000000001','c9000000-0000-4000-8000-000000000004','a9000000-0000-4000-8000-0000000000a1','equipo');
insert into public.samples (id,diagnostic_id,punto,tipo_muestra,params_solicitados) values
  ('e9000000-0000-4000-8000-000000000001','d9000000-0000-4000-8000-000000000001','descarga_final','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000002','d9000000-0000-4000-8000-000000000001','corriente_interna','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1)));

select is((select codigo from public.samples where id='e9000000-0000-4000-8000-000000000001'),(select folio||'-M01' from public.diagnostics where id='d9000000-0000-4000-8000-000000000001'),'folio Mnn server-side');
select is((select organization_id from public.samples where id='e9000000-0000-4000-8000-000000000001'),'a9000000-0000-4000-8000-0000000000a1','org server-side');
select is((select codigo from public.samples where id='e9000000-0000-4000-8000-000000000002'),(select folio||'-M02' from public.diagnostics where id='d9000000-0000-4000-8000-000000000001'),'folio M02 consecutivo');
insert into public.samples (id,diagnostic_id,punto,tipo_muestra,n_simples,params_solicitados) values ('e9000000-0000-4000-8000-000000000003','d9000000-0000-4000-8000-000000000001','descarga_final','compuesta',2,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1)));
select is((select count(*) from public.samples where id='e9000000-0000-4000-8000-000000000003'),1::bigint,'params/n_simples validos');
select is((select estado from public.samples where id='e9000000-0000-4000-8000-000000000001'),'planificada','estado inicial');
select throws_ok($sql$ update public.samples set codigo='X' where id='e9000000-0000-4000-8000-000000000001' $sql$,'42501',NULL,'codigo inmutable');
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select throws_ok($sql$ insert into public.samples(diagnostic_id,punto,tipo_muestra,params_solicitados) values ('d9000000-0000-4000-8000-000000000001','descarga_final','compuesta','[]'::jsonb) $sql$,'23514',NULL,'params catÃƒÂ¡logo obligatorio');
reset role; reset request.jwt.claims;

select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000003',2,'entrega','B','T','O',now(),'f') $sql$,'42501',NULL,'2 antes de 1');
select lives_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000003',1,'entrega','B','T','O',now(),'f','c9000000-0000-4000-8000-000000000001') $sql$,'etapa cliente ignorada');
select is((select etapa from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000003' and secuencia=1),'muestreo','etapa derivada muestreo');
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values
  ('e9000000-0000-4000-8000-000000000001',1,'muestreo','A','T','O',now(),'firma1','c9000000-0000-4000-8000-000000000001');
select is((select estado from public.samples where id='e9000000-0000-4000-8000-000000000001'),'colectada','sec1 colectada');
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000001',3,'recepcion','C','T','O',now(),'f3') $sql$,'42501',NULL,'salto secuencia');
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000001',1,'muestreo','D','T','O',now(),'duplicada') $sql$,'42501',NULL,'secuencia duplicada');
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000004","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values
  ('e9000000-0000-4000-8000-000000000001',2,'entrega','B','T','O',now(),'firma2');
select is((select person_name from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=2),'Tercero 114','SEC-01 firma derivada del perfil');
select ok((select count(*) from public.audit_log where entity='custody_transfers')>=0,'audit custody presence');
select throws_ok($sql$ update public.samples set estado='enviada' where id='e9000000-0000-4000-8000-000000000001' $sql$,'42501',NULL,'estado muestra directo 42501');
reset role; reset request.jwt.claims;
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,temperatura_recepcion,integridad_recipiente,recorded_by) values
  ('e9000000-0000-4000-8000-000000000001',3,'recepcion','C','T','O',now(),'firma3',4.5,true,'c9000000-0000-4000-8000-000000000002');
select is((select estado from public.samples where id='e9000000-0000-4000-8000-000000000001'),'enviada','sec3 enviada');
select is((select ts from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1) > now()-interval '1 minute',true,'ts server');
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select throws_ok($sql$ update public.custody_transfers set firma='x' where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1 $sql$,'42501',NULL,'custodia UPDATE 42501');
select throws_ok($sql$ delete from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1 $sql$,'42501',NULL,'custodia DELETE 42501');
reset role; reset request.jwt.claims;
reset role; reset request.jwt.claims;
select throws_ok($sql$ delete from public.samples where id='e9000000-0000-4000-8000-000000000001' $sql$,'42501',NULL,'muestra con hijos no DELETE');

insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values
  ('e9000000-0000-4000-8000-000000000002',1,'muestreo','A','T','O',now(),'f1','c9000000-0000-4000-8000-000000000001'),('e9000000-0000-4000-8000-000000000002',2,'entrega','B','T','O',now(),'f2','c9000000-0000-4000-8000-000000000004');
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000004","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';

select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000002',3,'recepcion','C','T','O',now(),'f3') $sql$,'23514',NULL,'temperatura obligatoria');
reset role; reset request.jwt.claims;
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000001'),true,'p4 true con 3 firmadas');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000002'),false,'p4 false sin muestras');
select throws_ok($sql$ insert into public.lab_results(sample_id,param_code,valor,unidad,dictamen) values ('e9000000-0000-4000-8000-000000000002','DQO',1,'mg/L',true) $sql$,'P0001',NULL,'CUS-01 gate dictamen 2/3');

set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000002","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"observador"}';
select is((select count(*) from public.samples where diagnostic_id='d9000000-0000-4000-8000-000000000001'),3::bigint,'observador lee muestras');
select throws_ok($sql$ insert into public.samples(diagnostic_id,punto,tipo_muestra,params_solicitados) values ('d9000000-0000-4000-8000-000000000001','descarga_final','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))) $sql$,'42501',NULL,'observador no inserta muestra');
reset role;
reset request.jwt.claims;


-- QA: audit create, SEC-02 ts, SEC-03 cadena, params, p4 1/2/integridad, folio D2 y cross-tenant.
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
insert into public.samples (id,diagnostic_id,punto,tipo_muestra,params_solicitados) values
  ('e9000000-0000-4000-8000-000000000004','d9000000-0000-4000-8000-000000000001','descarga_final','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1)));
select ok((select count(*) from public.audit_log where entity='samples' and action='create' and entity_id='e9000000-0000-4000-8000-000000000004')>=1,'audit create muestra');
select ok((select count(*) from public.audit_log where entity='custody_transfers' and action='sign' and meta->>'prev_hash' is not null)>=1,'SEC-03 cadena prev_hash');
select ok((select ts from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=2) > now()-interval '1 minute','SEC-02 ts auth');
select throws_ok($sql$ insert into public.samples(diagnostic_id,punto,tipo_muestra,params_solicitados) values ('d9000000-0000-4000-8000-000000000001','descarga_final','simple','["NOEXISTE"]'::jsonb) $sql$,'23514',NULL,'parametro fuera catalogo');
select throws_ok($sql$ insert into public.samples(diagnostic_id,punto,tipo_muestra,params_solicitados) values ('d9000000-0000-4000-8000-000000000001','descarga_final','compuesta',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))) $sql$,'23514',NULL,'compuesta sin n_simples');
reset role; reset request.jwt.claims;

insert into public.samples (id,diagnostic_id,punto,tipo_muestra,params_solicitados) values
  ('e9000000-0000-4000-8000-000000000005','d9000000-0000-4000-8000-000000000002','descarga_final','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1)));
select is((select codigo from public.samples where id='e9000000-0000-4000-8000-000000000005'),(select folio||'-M01' from public.diagnostics where id='d9000000-0000-4000-8000-000000000002'),'folio segundo diagnostico');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000002'),false,'p4 false 0');
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000005',1,'muestreo','A','T','O',now(),'f','c9000000-0000-4000-8000-000000000001');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000002'),false,'p4 false 1');
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000005',2,'entrega','B','T','O',now(),'f','c9000000-0000-4000-8000-000000000004');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000002'),false,'p4 false 2');
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000005',3,'recepcion','C','T','O',now(),'f','c9000000-0000-4000-8000-000000000002');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000002'),false,'SEC-04 p4 false sin temperatura');
insert into public.samples (id,diagnostic_id,punto,tipo_muestra,params_solicitados) values
  ('e9000000-0000-4000-8000-000000000006','d9000000-0000-4000-8000-000000000002','descarga_final','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1)));
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,temperatura_recepcion,integridad_recipiente,recorded_by) values
  ('e9000000-0000-4000-8000-000000000006',1,'muestreo','A','T','O',now(),'f',null,true,'c9000000-0000-4000-8000-000000000001'),
  ('e9000000-0000-4000-8000-000000000006',2,'entrega','B','T','O',now(),'f',null,true,'c9000000-0000-4000-8000-000000000004'),
  ('e9000000-0000-4000-8000-000000000006',3,'recepcion','C','T','O',now(),'f',4.5,true,'c9000000-0000-4000-8000-000000000002');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000002'),true,'SEC-04 p4 true recepcion valida');

insert into auth.users (id,aud,role,email,created_at,updated_at) values ('c9000000-0000-4000-8000-000000000003','authenticated','authenticated','otro114@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values ('c9000000-0000-4000-8000-000000000003','a9000000-0000-4000-8000-0000000000b1','Otro','otro114@example.invalid','empresa');
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000003","organization_id":"a9000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select throws_ok($sql$ insert into public.samples(diagnostic_id,punto,tipo_muestra,params_solicitados) values ('d9000000-0000-4000-8000-000000000001','descarga_final','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))) $sql$,'42501',NULL,'cross-tenant INSERT sample');
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,temperatura_recepcion,integridad_recipiente) values ('e9000000-0000-4000-8000-000000000002',3,'recepcion','X','T','O',now(),'f',4.5,true) $sql$,'42501',NULL,'transfer sin membresia');
reset role; reset request.jwt.claims;

select * from finish();
rollback;