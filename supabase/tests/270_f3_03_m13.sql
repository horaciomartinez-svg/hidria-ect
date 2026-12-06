-- F3-03 — pgTAP M13: agregados, k-anonimato, sin PII y autorización.
begin;
select plan(14);

insert into public.organizations (id,name,org_type) values
  ('ae000000-0000-4000-8000-0000000000a1','Org M13 A','srhds'),
  ('ae000000-0000-4000-8000-0000000000b1','Org M13 B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('ce000000-0000-4000-8000-000000000001','authenticated','authenticated','m13a@example.invalid',now(),now()),
  ('ce000000-0000-4000-8000-000000000002','authenticated','authenticated','m13b@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('ce000000-0000-4000-8000-000000000001','ae000000-0000-4000-8000-0000000000a1','Coord M13','m13a@example.invalid','coordinador_srhds'),
  ('ce000000-0000-4000-8000-000000000002','ae000000-0000-4000-8000-0000000000b1','Empresa M13','m13b@example.invalid','empresa');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('be000000-0000-4000-8000-000000000001','ae000000-0000-4000-8000-0000000000a1','Empresa Secreta A','Planta A','maquiladora','Calle','Parque','87000','Victoria','COMAPA'),
  ('be000000-0000-4000-8000-000000000002','ae000000-0000-4000-8000-0000000000a1','Empresa Secreta B','Planta B','maquiladora','Calle','Parque','87000','Victoria','COMAPA'),
  ('be000000-0000-4000-8000-000000000003','ae000000-0000-4000-8000-0000000000a1','Empresa Secreta C','Planta C','maquiladora','Calle','Parque','87000','Victoria','COMAPA'),
  ('be000000-0000-4000-8000-000000000004','ae000000-0000-4000-8000-0000000000a1','Empresa Secreta D','Planta D','alimentos_bebidas','Calle','Parque','87000','Reynosa','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,estado,fecha_inicio,fecha_fin,index_version_id) values
  ('de000000-0000-4000-8000-000000000001','ae000000-0000-4000-8000-0000000000a1','be000000-0000-4000-8000-000000000001','inicial','reportado','2026-01-01','2026-02-10','00000000-0000-4000-8000-0000000000a1'),
  ('de000000-0000-4000-8000-000000000002','ae000000-0000-4000-8000-0000000000a1','be000000-0000-4000-8000-000000000002','inicial','activo','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1'),
  ('de000000-0000-4000-8000-000000000003','ae000000-0000-4000-8000-0000000000a1','be000000-0000-4000-8000-000000000003','inicial','reportado','2026-01-01','2026-02-11','00000000-0000-4000-8000-0000000000a1'),
  ('de000000-0000-4000-8000-000000000004','ae000000-0000-4000-8000-0000000000a1','be000000-0000-4000-8000-000000000004','inicial','activo','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1');
insert into public.diagnostics (id,organization_id,company_id,tipo,estado,fecha_inicio,fecha_fin,index_version_id) values
  ('de000000-0000-4000-8000-000000000005','ae000000-0000-4000-8000-0000000000a1','be000000-0000-4000-8000-000000000004','inicial','activo','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1'),
  ('de000000-0000-4000-8000-000000000006','ae000000-0000-4000-8000-0000000000a1','be000000-0000-4000-8000-000000000004','inicial','activo','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1'),
  ('de000000-0000-4000-8000-000000000007','ae000000-0000-4000-8000-0000000000a1','be000000-0000-4000-8000-000000000004','inicial','activo','2026-01-01','2026-02-12','00000000-0000-4000-8000-0000000000a1');
update public.companies set municipio='Matamoros' where id='be000000-0000-4000-8000-000000000004';
insert into public.samples (id,organization_id,diagnostic_id,codigo,punto,tipo_muestra,estado,caudal_momentaneo) values
  ('ee000000-0000-4000-8000-000000000001','ae000000-0000-4000-8000-0000000000a1','de000000-0000-4000-8000-000000000001','S1','descarga_final','simple','resultados_recibidos',2),
  ('ee000000-0000-4000-8000-000000000002','ae000000-0000-4000-8000-0000000000a1','de000000-0000-4000-8000-000000000001','S2','descarga_final','simple','resultados_recibidos',3),
  ('ee000000-0000-4000-8000-000000000003','ae000000-0000-4000-8000-0000000000a1','de000000-0000-4000-8000-000000000002','S3','descarga_final','simple','resultados_recibidos',0),
  ('ee000000-0000-4000-8000-000000000004','ae000000-0000-4000-8000-0000000000a1','de000000-0000-4000-8000-000000000003','S4','descarga_final','simple','resultados_recibidos',0);
set local session_replication_role = replica;
insert into public.lab_results (sample_id,param_code,valor,unidad,dictamen,dictamen_estado,norma_ref) values
  ('ee000000-0000-4000-8000-000000000001','SST',10,'mg/L',true,'cumple','NOM-001'),
  ('ee000000-0000-4000-8000-000000000001','DBO',40,'mg/L',false,'fuera_de_norma','NOM-001'),
  ('ee000000-0000-4000-8000-000000000001','pH',7,'upH',true,'cumple','NOM-001'),
  ('ee000000-0000-4000-8000-000000000003','SST',9,'mg/L',true,'cumple','NOM-001'),
  ('ee000000-0000-4000-8000-000000000004','SST',8,'mg/L',true,'cumple','NOM-001');
reset session_replication_role;
insert into public.alternatives (diagnostic_id,jerarquia,descripcion,validado_r4,ahorro_m3_anio) values
  ('de000000-0000-4000-8000-000000000001',4,'Reúso',true,100),
  ('de000000-0000-4000-8000-000000000001',4,'Reúso 2',true,200),
  ('de000000-0000-4000-8000-000000000002',4,'Reúso 3',true,0),
  ('de000000-0000-4000-8000-000000000003',4,'Reúso 4',true,0);

set local role authenticated;
set local request.jwt.claims='{"sub":"ce000000-0000-4000-8000-000000000002","organization_id":"ae000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((public.fn_m13_dashboard(3))->>'code','FORBIDDEN_ROLE','rol empresa rechazado');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"ce000000-0000-4000-8000-000000000001","organization_id":"ae000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is((public.fn_m13_dashboard(3))->>'ok','true','coordinador autorizado');
select is(jsonb_array_length((public.fn_m13_dashboard(3))->'cap01'),1,'solo grupo k>=3');
select is(((public.fn_m13_dashboard(3))->'cap01'->0)->>'diagnosticos','3','conteo agregado 3');
select ok(not ((public.fn_m13_dashboard(3))->'cap01' @> '[{"municipio":"Reynosa"}]'::jsonb),'grupo con 2 suprimido');
select ok(position('Empresa Secreta' in (public.fn_m13_dashboard(3))::text)=0,'sin razón social');
select ok(position('organization_id' in (public.fn_m13_dashboard(3))::text)=0,'sin organization_id');
select is(((public.fn_m13_dashboard(3))->'cap03'->>'tasa_conformidad_pct')::numeric,80.0,'conformidad NOM 80%');
select is(((public.fn_m13_dashboard(3))->'cap02'->>'caudal_evaluado_lps')::numeric,5.0,'CAP-02 caudal exacto sin fanout');
select is(((public.fn_m13_dashboard(3))->'cap02'->>'volumen_reuso_m3_anio')::numeric,300.0,'CAP-02 reúso exacto sin fanout');
select ok(not ((public.fn_m13_dashboard(3))->'cap01' @> '[{"municipio":"Matamoros"}]'::jsonb),'3 diag misma empresa suprimido');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local role service_role;
delete from public.lab_results;
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"ce000000-0000-4000-8000-000000000001","organization_id":"ae000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is((public.fn_m13_dashboard(3))->'cap03'->>'suprimido','true','CAP-03 suprimido con <k labs');
reset role;
reset request.jwt.claims;
set local role authenticated;
select throws_ok($sql$select * from public.v_m13_cap_indicators$sql$,'42501',NULL,'vista no expuesta a authenticated');
reset role;
select ok(not has_function_privilege('anon','public.fn_m13_dashboard(integer)','EXECUTE'),'anon sin EXECUTE');
select * from finish();
