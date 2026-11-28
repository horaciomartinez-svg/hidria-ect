-- F1-13 task-203 - pgTAP muestras y custodia (SEC-PR87-01: 3 actores, hash server).
begin;
select plan(60);

insert into public.organizations (id,name,org_type) values
  ('a9000000-0000-4000-8000-0000000000a1','Org CUS A','srhds'),
  ('a9000000-0000-4000-8000-0000000000b1','Org CUS B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('c9000000-0000-4000-8000-000000000001','authenticated','authenticated','coord114@example.invalid',now(),now()),
  ('c9000000-0000-4000-8000-000000000002','authenticated','authenticated','obs114@example.invalid',now(),now()),
  ('c9000000-0000-4000-8000-000000000003','authenticated','authenticated','ajeno114@example.invalid',now(),now()),
  ('c9000000-0000-4000-8000-000000000004','authenticated','authenticated','equipo114@example.invalid',now(),now()),
  ('c9000000-0000-4000-8000-000000000005','authenticated','authenticated','quinto114@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('c9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','Coord 114','coord114@example.invalid','coordinador_srhds'),
  ('c9000000-0000-4000-8000-000000000002','a9000000-0000-4000-8000-0000000000a1','Obs 114','obs114@example.invalid','observador'),
  ('c9000000-0000-4000-8000-000000000003','a9000000-0000-4000-8000-0000000000b1','Ajeno 114','ajeno114@example.invalid','empresa'),
  ('c9000000-0000-4000-8000-000000000004','a9000000-0000-4000-8000-0000000000a1','Equipo 114','equipo114@example.invalid','equipo'),
  ('c9000000-0000-4000-8000-000000000005','a9000000-0000-4000-8000-0000000000a1','Quinto 114','quinto114@example.invalid','equipo');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('b9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-0000000000a1','Empresa CUS A','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA'),
  ('b9000000-0000-4000-8000-000000000002','a9000000-0000-4000-8000-0000000000b1','Empresa CUS B','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,index_version_id)
select ('d9000000-0000-4000-8000-00000000000'||n)::uuid,
       'a9000000-0000-4000-8000-0000000000a1','b9000000-0000-4000-8000-000000000001',
       'inicial','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1'
from generate_series(1,9) n;
insert into public.project_members (diagnostic_id,user_id,organization_id,role)
select d.id, u.uid, 'a9000000-0000-4000-8000-0000000000a1', 'equipo'
from public.diagnostics d
cross join (values ('c9000000-0000-4000-8000-000000000001'::uuid),
                   ('c9000000-0000-4000-8000-000000000002'::uuid),
                   ('c9000000-0000-4000-8000-000000000004'::uuid),
                   ('c9000000-0000-4000-8000-000000000005'::uuid)) u(uid)
where d.organization_id='a9000000-0000-4000-8000-0000000000a1';
update public.project_members set role='coordinador'
 where diagnostic_id='d9000000-0000-4000-8000-000000000001'
   and user_id='c9000000-0000-4000-8000-000000000001';
update public.project_members set role='observador'
 where diagnostic_id='d9000000-0000-4000-8000-000000000001'
   and user_id='c9000000-0000-4000-8000-000000000002';
insert into public.samples (id,diagnostic_id,punto,tipo_muestra,n_simples,params_solicitados) values
  ('e9000000-0000-4000-8000-000000000001','d9000000-0000-4000-8000-000000000001','descarga_final','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000002','d9000000-0000-4000-8000-000000000001','corriente_interna','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000003','d9000000-0000-4000-8000-000000000001','descarga_final','compuesta',2,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000004','d9000000-0000-4000-8000-000000000002','descarga_final','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000005','d9000000-0000-4000-8000-000000000003','descarga_final','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000006','d9000000-0000-4000-8000-000000000004','descarga_final','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000007','d9000000-0000-4000-8000-000000000005','descarga_final','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000008','d9000000-0000-4000-8000-000000000006','descarga_final','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000009','d9000000-0000-4000-8000-000000000007','descarga_final','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000010','d9000000-0000-4000-8000-000000000008','descarga_final','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000011','d9000000-0000-4000-8000-000000000009','descarga_final','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))),
  ('e9000000-0000-4000-8000-000000000012','d9000000-0000-4000-8000-000000000001','corriente_interna','simple',null,jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1)));

select is((select codigo from public.samples where id='e9000000-0000-4000-8000-000000000001'),(select folio||'-M01' from public.diagnostics where id='d9000000-0000-4000-8000-000000000001'),'folio M01 server-side');
select is((select organization_id from public.samples where id='e9000000-0000-4000-8000-000000000001'),'a9000000-0000-4000-8000-0000000000a1','org server-side');
select is((select codigo from public.samples where id='e9000000-0000-4000-8000-000000000002'),(select folio||'-M02' from public.diagnostics where id='d9000000-0000-4000-8000-000000000001'),'folio M02 consecutivo');
select is((select count(*) from public.samples where id='e9000000-0000-4000-8000-000000000003'),1::bigint,'params/n_simples validos');
select is((select estado from public.samples where id='e9000000-0000-4000-8000-000000000001'),'planificada','estado inicial');
select throws_ok($sql$ update public.samples set codigo='X' where id='e9000000-0000-4000-8000-000000000001' $sql$,'42501',NULL,'codigo inmutable');
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select throws_ok($sql$ insert into public.samples(diagnostic_id,punto,tipo_muestra,params_solicitados) values ('d9000000-0000-4000-8000-000000000001','descarga_final','simple','[]'::jsonb) $sql$,'23514',NULL,'params catalogo obligatorio');
reset role; reset request.jwt.claims;

-- Service/postgres: actor explicito obligatorio, verificado, sin auto-asignacion.
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000001',1,'muestreo','X','X','X',now(),'') $sql$,'42501',NULL,'service sin actor 42501');
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000001',1,'muestreo','X','X','X',now(),'','c9000000-0000-4000-8000-000000000003') $sql$,'42501',NULL,'service actor ajeno 42501');
select lives_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000012',1,'muestreo','X','X','X',now(),'f','c9000000-0000-4000-8000-000000000001') $sql$,'service actor explicito verificado');
select ok((select recorded_by='c9000000-0000-4000-8000-000000000001' and firma ~ '^[0-9a-f]{64}$' from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000012' and secuencia=1) and exists (select 1 from public.audit_log where entity='custody_transfers' and action='sign' and entity_id='e9000000-0000-4000-8000-000000000012' and meta->>'recorded_by'='c9000000-0000-4000-8000-000000000001' and meta->>'firma_hash' ~ '^[0-9a-f]{64}$'),'service: recorded_by/hash/audit reales');
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000012',2,'entrega','X','X','X',now(),'f','c9000000-0000-4000-8000-000000000003') $sql$,'42501',NULL,'service actor ajeno seq2 42501');

-- 3 usuarios auth distintos, firma vacia/spoof neutralizados, hash server-side.
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select lives_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000001',1,'entrega','Hacker','X','X',now(),'','c9000000-0000-4000-8000-000000000005') $sql$,'auth: firma vacia y spoof aceptados, servidor manda');
select is((select etapa from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1),'muestreo','etapa derivada muestreo');
select is((select recorded_by from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1),'c9000000-0000-4000-8000-000000000001'::uuid,'spoof recorded_by neutralizado');
select is((select person_name from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1),'Coord 114','spoof person_name neutralizado');
select ok((select firma ~ '^[0-9a-f]{64}$' and firma <> '' from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1),'firma SHA-256 server-side');
select is((select estado from public.samples where id='e9000000-0000-4000-8000-000000000001'),'colectada','sec1 colectada');
select ok((select count(*) from public.audit_log where entity='custody_transfers' and action='sign' and entity_id='e9000000-0000-4000-8000-000000000001' and meta->>'secuencia'='1' and meta->>'recorded_by'='c9000000-0000-4000-8000-000000000001' and meta->>'firma_hash' ~ '^[0-9a-f]{64}$')>0,'audit sign real seq1');
select ok((select ts from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1) > now()-interval '1 minute','ts server-side');
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000001',2,'entrega','Y','X','X',now(),'') $sql$,'42501',NULL,'mismo usuario segunda etapa 42501');
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000004","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
select lives_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000001',2,'entrega','Spoof','X','X',now(),'x','c9000000-0000-4000-8000-000000000001') $sql$,'segundo usuario distinto con spoof');
reset role; reset request.jwt.claims;
select is((select recorded_by from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=2),'c9000000-0000-4000-8000-000000000004'::uuid,'seq2 recorded_by real');
select is((select person_name from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=2),'Equipo 114','seq2 person_name del perfil');
select ok((select count(*) from public.audit_log where entity='custody_transfers' and action='sign' and entity_id='e9000000-0000-4000-8000-000000000001' and meta->>'secuencia'='2' and meta->>'recorded_by'='c9000000-0000-4000-8000-000000000004' and meta->>'firma_hash' ~ '^[0-9a-f]{64}$')>0,'audit sign real seq2');
select ok((select count(*) from public.audit_log where entity='custody_transfers' and action='sign' and entity_id='e9000000-0000-4000-8000-000000000001' and meta->>'secuencia'='2' and meta->>'prev_hash' is not null)>0,'SEC-03 cadena prev_hash');
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000005","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
select lives_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,temperatura_recepcion,integridad_recipiente) values ('e9000000-0000-4000-8000-000000000001',3,'recepcion','Z','X','X',now(),'',4.5,true) $sql$,'tercer usuario auth recepcion');
reset role; reset request.jwt.claims;
select is((select estado from public.samples where id='e9000000-0000-4000-8000-000000000001'),'enviada','sec3 enviada');
select is((select count(distinct recorded_by) from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001'),3::bigint,'3 actores distintos');
select is((select count(*) from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and firma ~ '^[0-9a-f]{64}$'),3::bigint,'3 firmas hash');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000001'),true,'p4 true con 3 firmas reales');

-- Secuencia: 2 antes de 1, duplicada y salto.
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000003',2,'entrega','B','T','O',now(),'f') $sql$,'42501',NULL,'2 antes de 1');
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select lives_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000003',1,'recepcion','B','T','O',now(),'f') $sql$,'etapa cliente ignorada');
reset role; reset request.jwt.claims;
select is((select etapa from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000003' and secuencia=1),'muestreo','etapa derivada muestreo s3');
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000005","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000003',1,'muestreo','D','T','O',now(),'duplicada') $sql$,'42501',NULL,'secuencia duplicada');
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000003',3,'recepcion','D','T','O',now(),'f3') $sql$,'42501',NULL,'salto secuencia');
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select throws_ok($sql$ update public.custody_transfers set firma='x' where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1 $sql$,'42501',NULL,'custodia UPDATE 42501');
select throws_ok($sql$ delete from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000001' and secuencia=1 $sql$,'42501',NULL,'custodia DELETE 42501');
reset role; reset request.jwt.claims;
select throws_ok($sql$ delete from public.samples where id='e9000000-0000-4000-8000-000000000001' $sql$,'42501',NULL,'muestra con hijos no DELETE');

-- p4 false 0/1/2 (diagnostico d2).
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000002'),false,'p4 false 0');
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000004',1,'muestreo','A','T','O',now(),'f','c9000000-0000-4000-8000-000000000001');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000002'),false,'p4 false 1');
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000004',2,'entrega','B','T','O',now(),'f','c9000000-0000-4000-8000-000000000002');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000002'),false,'p4 false 2');

-- p4 false por integridad de recipiente (firmas hash validas).
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by,temperatura_recepcion,integridad_recipiente) values
  ('e9000000-0000-4000-8000-000000000005',1,'muestreo','A','T','O',now(),'f','c9000000-0000-4000-8000-000000000001',null,true),
  ('e9000000-0000-4000-8000-000000000005',2,'entrega','B','T','O',now(),'f','c9000000-0000-4000-8000-000000000002',null,true),
  ('e9000000-0000-4000-8000-000000000005',3,'recepcion','C','T','O',now(),'f','c9000000-0000-4000-8000-000000000005',4.5,false);
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000003'),false,'p4 false integridad false');

-- p4 false por firma no-hash (dato legacy que no paso por el trigger).
alter table public.custody_transfers disable trigger custody_sequence;
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by,temperatura_recepcion,integridad_recipiente) values
  ('e9000000-0000-4000-8000-000000000006',1,'muestreo','A','T','O',now(),'zz','c9000000-0000-4000-8000-000000000001',null,true),
  ('e9000000-0000-4000-8000-000000000006',2,'entrega','B','T','O',now(),repeat('a',64),'c9000000-0000-4000-8000-000000000002',null,true),
  ('e9000000-0000-4000-8000-000000000006',3,'recepcion','C','T','O',now(),repeat('b',64),'c9000000-0000-4000-8000-000000000005',4.5,true);
alter table public.custody_transfers enable trigger custody_sequence;
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000004'),false,'p4 false firma no-hash');

-- p4 false por firma null (dato legacy; se restaura NOT NULL tras el caso).
alter table public.custody_transfers alter column firma drop not null;
alter table public.custody_transfers disable trigger custody_sequence;
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by,temperatura_recepcion,integridad_recipiente) values
  ('e9000000-0000-4000-8000-000000000007',1,'muestreo','A','T','O',now(),repeat('a',64),'c9000000-0000-4000-8000-000000000001',null,true),
  ('e9000000-0000-4000-8000-000000000007',2,'entrega','B','T','O',now(),null,'c9000000-0000-4000-8000-000000000002',null,true),
  ('e9000000-0000-4000-8000-000000000007',3,'recepcion','C','T','O',now(),repeat('b',64),'c9000000-0000-4000-8000-000000000005',4.5,true);
alter table public.custody_transfers enable trigger custody_sequence;
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000005'),false,'p4 false firma null');
delete from public.custody_transfers where sample_id='e9000000-0000-4000-8000-000000000007';
alter table public.custody_transfers alter column firma set not null;

-- Gate CUS-01: 0/3 y 2/3 bloquean; 3/3 habilita dictamen.
select throws_ok($sql$ insert into public.lab_results(sample_id,param_code,valor,unidad,dictamen) values ('e9000000-0000-4000-8000-000000000008','DQO',1,'mg/L',true) $sql$,'P0001',NULL,'gate 0/3');
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values
  ('e9000000-0000-4000-8000-000000000009',1,'muestreo','A','T','O',now(),'f','c9000000-0000-4000-8000-000000000001'),
  ('e9000000-0000-4000-8000-000000000009',2,'entrega','B','T','O',now(),'f','c9000000-0000-4000-8000-000000000002');
select throws_ok($sql$ insert into public.lab_results(sample_id,param_code,valor,unidad,dictamen) values ('e9000000-0000-4000-8000-000000000009','DQO',1,'mg/L',true) $sql$,'P0001',NULL,'gate 2/3');
insert into public.custody_transfers (sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by,temperatura_recepcion,integridad_recipiente) values
  ('e9000000-0000-4000-8000-000000000010',1,'muestreo','A','T','O',now(),'f','c9000000-0000-4000-8000-000000000001',null,true),
  ('e9000000-0000-4000-8000-000000000010',2,'entrega','B','T','O',now(),'f','c9000000-0000-4000-8000-000000000002',null,true),
  ('e9000000-0000-4000-8000-000000000010',3,'recepcion','C','T','O',now(),'f','c9000000-0000-4000-8000-000000000005',4.5,true);
select lives_ok($sql$ insert into public.lab_results(sample_id,param_code,valor,unidad,dictamen) values ('e9000000-0000-4000-8000-000000000010','DQO',1,'mg/L',true) $sql$,'dictamen 3/3');
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000008'),true,'p4 true dictamen');

-- Recepcion autenticada exige temperatura e integridad.
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000011',1,'muestreo','X','X','X',now(),'');
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000004","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000011',2,'entrega','X','X','X',now(),'');
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000005","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma) values ('e9000000-0000-4000-8000-000000000011',3,'recepcion','X','X','X',now(),'') $sql$,'23514',NULL,'recepcion sin temperatura 23514');
select lives_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,temperatura_recepcion,integridad_recipiente) values ('e9000000-0000-4000-8000-000000000011',3,'recepcion','X','X','X',now(),'',4.5,true) $sql$,'recepcion con temperatura');
reset role; reset request.jwt.claims;
select is((select p4_custodia from public.v_diagnostic_completeness where diagnostic_id='d9000000-0000-4000-8000-000000000009'),true,'p4 true recepcion valida');

-- Cross-tenant.
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000003","organization_id":"a9000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.samples where diagnostic_id='d9000000-0000-4000-8000-000000000001'),0::bigint,'cross-tenant SELECT 0');
select throws_ok($sql$ insert into public.samples(diagnostic_id,punto,tipo_muestra,params_solicitados) values ('d9000000-0000-4000-8000-000000000001','descarga_final','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))) $sql$,'42501',NULL,'cross-tenant INSERT sample');
select throws_ok($sql$ insert into public.custody_transfers(sample_id,secuencia,etapa,person_name,person_role,person_org,ts,firma,recorded_by) values ('e9000000-0000-4000-8000-000000000002',2,'entrega','X','T','O',now(),'f','c9000000-0000-4000-8000-000000000003') $sql$,'42501',NULL,'cross-tenant INSERT custody');

-- Observador: lee, no inserta.
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000002","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"observador"}';
select ok((select count(*) from public.samples where diagnostic_id='d9000000-0000-4000-8000-000000000001')>=4,'observador lee muestras');
select throws_ok($sql$ insert into public.samples(diagnostic_id,punto,tipo_muestra,params_solicitados) values ('d9000000-0000-4000-8000-000000000001','descarga_final','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1))) $sql$,'42501',NULL,'observador no inserta muestra');
reset role; reset request.jwt.claims;

-- Audit create y NOT NULL de recorded_by.
set local role authenticated;
set local request.jwt.claims='{"sub":"c9000000-0000-4000-8000-000000000001","organization_id":"a9000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
insert into public.samples (id,diagnostic_id,punto,tipo_muestra,params_solicitados) values ('e9000000-0000-4000-8000-000000000013','d9000000-0000-4000-8000-000000000001','descarga_final','simple',jsonb_build_array((select code from public.quality_parameters_catalog order by code limit 1)));
reset role; reset request.jwt.claims;
select ok((select count(*) from public.audit_log where entity='samples' and action='create' and entity_id='e9000000-0000-4000-8000-000000000013')>=1,'audit create muestra');
select is((select is_nullable from information_schema.columns where table_schema='public' and table_name='custody_transfers' and column_name='recorded_by'),'NO','recorded_by NOT NULL');
select is((select count(*) from public.lab_results where sample_id='e9000000-0000-4000-8000-000000000010' and dictamen is not null),1::bigint,'dictamen 3/3 persistido');

select * from finish();
rollback;
