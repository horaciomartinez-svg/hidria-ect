-- F1-15 task-229 — pgTAP alternativas R4.
begin;
select plan(33);

insert into public.organizations (id,name,org_type) values
  ('a0000000-0000-4000-8000-0000000000a1','Org ALT A','srhds'),
  ('a0000000-0000-4000-8000-0000000000b1','Org ALT B','empresa');
insert into auth.users (id,aud,role,email,created_at,updated_at) values
  ('c0000000-0000-4000-8000-000000000001','authenticated','authenticated','alt1@example.invalid',now(),now()),
  ('c0000000-0000-4000-8000-000000000002','authenticated','authenticated','alt2@example.invalid',now(),now()),
  ('c0000000-0000-4000-8000-000000000003','authenticated','authenticated','alt3@example.invalid',now(),now()),
  ('c0000000-0000-4000-8000-000000000004','authenticated','authenticated','alt4@example.invalid',now(),now());
insert into public.profiles (user_id,organization_id,full_name,email,global_role) values
  ('c0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000a1','Coord Alt','alt1@example.invalid','coordinador_srhds'),
  ('c0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-0000000000a1','Equipo Alt','alt2@example.invalid','equipo'),
  ('c0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-0000000000b1','Otro Alt','alt3@example.invalid','empresa'),
  ('c0000000-0000-4000-8000-000000000004','a0000000-0000-4000-8000-0000000000a1','Obs Alt','alt4@example.invalid','observador');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('b0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000a1','Empresa Alt','Planta','manufacturera','Calle','Parque','87000','Victoria','COMAPA');
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,fase_actual,index_version_id) values
  ('d0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000a1','b0000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12',4,'00000000-0000-4000-8000-0000000000a1'),
  ('d0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-0000000000a1','b0000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12',4,'00000000-0000-4000-8000-0000000000a1'),
  ('d0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-0000000000a1','b0000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12',4,'00000000-0000-4000-8000-0000000000a1'),
  ('d0000000-0000-4000-8000-000000000004','a0000000-0000-4000-8000-0000000000a1','b0000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12',4,'00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('d0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000a1','coordinador'),
  ('d0000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000a1','coordinador'),
  ('d0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-0000000000a1','equipo'),
  ('d0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000004','a0000000-0000-4000-8000-0000000000a1','observador');
insert into public.water_balances (id,organization_id,diagnostic_id,periodo_anio,mes_inicio,estado,version) values
  ('e0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000a1','d0000000-0000-4000-8000-000000000001',2026,1,'validado_r3',1);
insert into public.water_balances (id,organization_id,diagnostic_id,periodo_anio,mes_inicio,estado,version) values
  ('e0000000-0000-4000-8000-000000000010','a0000000-0000-4000-8000-0000000000a1','d0000000-0000-4000-8000-000000000002',2026,1,'validado_r3',1);
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values ('d0000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-0000000000a1','equipo');
insert into public.logbook_entries (id,organization_id,diagnostic_id,clave,folio,fecha,horario_inicio,responsable_sesion,estado,created_by) values
  ('e0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-0000000000a1','d0000000-0000-4000-8000-000000000001','R4','BIT-ALT-R4',current_date,'09:00','Coord','cerrada','c0000000-0000-4000-8000-000000000001');
insert into public.logbook_entries (id,organization_id,diagnostic_id,clave,folio,fecha,horario_inicio,responsable_sesion,estado,created_by) values
  ('e0000000-0000-4000-8000-000000000011','a0000000-0000-4000-8000-0000000000a1','d0000000-0000-4000-8000-000000000002','R4','BIT-ALT-R4-2',current_date,'09:00','Coord','cerrada','c0000000-0000-4000-8000-000000000001');
insert into public.alternatives (id,diagnostic_id,jerarquia,descripcion,factores_mejora,prioridad,verificado_v3) values
  ('e0000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000001',1,'Reducir consumo','["F1","F2"]'::jsonb,'alta',true),
  ('e0000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000001',2,'Reutilizar agua','["F3"]'::jsonb,'media',true),
  ('e0000000-0000-4000-8000-000000000005','d0000000-0000-4000-8000-000000000002',1,'Solo una','["F1"]'::jsonb,'baja',true),
  ('e0000000-0000-4000-8000-000000000006','d0000000-0000-4000-8000-000000000002',2,'Segunda','["F2"]'::jsonb,'media',true);

select is((select p9_alternativas from public.v_diagnostic_completeness where diagnostic_id='d0000000-0000-4000-8000-000000000001'),false,'p9 false borrador');
select is((select p9_alternativas from public.v_diagnostic_completeness where diagnostic_id='d0000000-0000-4000-8000-000000000002'),false,'p9 false sin BHE');
update public.alternatives set validado_r4=true, validado_en=now() where id='e0000000-0000-4000-8000-000000000006';
select is((select p9_alternativas from public.v_diagnostic_completeness where diagnostic_id='d0000000-0000-4000-8000-000000000003'),false,'p9 parcial false');
insert into public.water_balances (id,organization_id,diagnostic_id,periodo_anio,mes_inicio,estado,version) values ('e0000000-0000-4000-8000-000000000011','a0000000-0000-4000-8000-0000000000a1','d0000000-0000-4000-8000-000000000004',2026,1,'validado_r3',1);

set local role authenticated;
set local request.jwt.claims='{"sub":"c0000000-0000-4000-8000-000000000001","organization_id":"a0000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select is((public.fn_validate_alternatives_r4('d0000000-0000-4000-8000-000000000001','k1','h1'))->>'ok','true','validacion coordinador');
select is((select count(*) from public.alternatives where diagnostic_id='d0000000-0000-4000-8000-000000000001' and validado_r4),2::bigint,'todas validadas');
select is((select p9_alternativas from public.v_diagnostic_completeness where diagnostic_id='d0000000-0000-4000-8000-000000000001'),true,'p9 true');
select ok((select validado_por='c0000000-0000-4000-8000-000000000001' and validado_en is not null from public.alternatives where id='e0000000-0000-4000-8000-000000000003'),'validado_por/en');
select is((public.fn_validate_alternatives_r4('d0000000-0000-4000-8000-000000000003'))->>'code','GATE_BHE_R3','gate BHE R3');
select is((public.fn_validate_alternatives_r4('d0000000-0000-4000-8000-000000000004'))->>'code','GATE_FICHA','gate ficha R4');
select is((public.fn_validate_alternatives_r4('d0000000-0000-4000-8000-000000000001'))->>'code','CONFLICT_STATE','replay sin key 409');
select throws_ok($sql$ update public.alternatives set descripcion='X' where id='e0000000-0000-4000-8000-000000000003' $sql$,'42501',NULL,'validada UPDATE 42501');
select throws_ok($sql$ delete from public.alternatives where id='e0000000-0000-4000-8000-000000000003' $sql$,'42501',NULL,'validada DELETE 42501');
select throws_ok($sql$ insert into public.alternatives(diagnostic_id,jerarquia,descripcion,factores_mejora,prioridad) values ('d0000000-0000-4000-8000-000000000001',3,'Nueva','["F4"]'::jsonb,'alta') $sql$,'42501',NULL,'no insert tras validar');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c0000000-0000-4000-8000-000000000002","organization_id":"a0000000-0000-4000-8000-0000000000a1","global_role":"equipo"}';
select is((public.fn_validate_alternatives_r4('d0000000-0000-4000-8000-000000000002'))->>'code','FORBIDDEN_ROLE','equipo no valida R4');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c0000000-0000-4000-8000-000000000001","organization_id":"a0000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select throws_ok($sql$ insert into public.alternatives(diagnostic_id,jerarquia,descripcion,factores_mejora,prioridad,verificado_v3,validado_r4) values ('d0000000-0000-4000-8000-000000000002',2,'X','["F1"]'::jsonb,'alta',true,true) $sql$,'42501',NULL,'INSERT validado directo 42501');
select throws_ok($sql$ update public.alternatives set validado_r4=true where id='e0000000-0000-4000-8000-000000000005' $sql$,'42501',NULL,'UPDATE validado directo 42501');
select lives_ok($sql$ delete from public.alternatives where id='e0000000-0000-4000-8000-000000000005' $sql$,'DELETE borrador ok');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c0000000-0000-4000-8000-000000000003","organization_id":"a0000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.alternatives),0::bigint,'cross-tenant 0');
reset role;
reset request.jwt.claims;

select ok(not has_function_privilege('anon','public.fn_validate_alternatives_r4(uuid,text,text)','EXECUTE'),'ACL anon');
select ok(has_function_privilege('authenticated','public.fn_validate_alternatives_r4(uuid,text,text)','EXECUTE'),'ACL authenticated');
select ok((select count(*) from public.audit_log where entity='alternatives' and action='approve')>0,'audit approve');

set local role authenticated;
set local request.jwt.claims='{"sub":"c0000000-0000-4000-8000-000000000004","organization_id":"a0000000-0000-4000-8000-0000000000a1","global_role":"observador"}';
select throws_ok($sql$ insert into public.alternatives(diagnostic_id,jerarquia,descripcion,factores_mejora,prioridad) values ('d0000000-0000-4000-8000-000000000001',3,'Obs','["F1"]'::jsonb,'alta') $sql$,'42501',NULL,'observador insert 42501');
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c0000000-0000-4000-8000-000000000003","organization_id":"a0000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select throws_ok($sql$ insert into public.alternatives(diagnostic_id,jerarquia,descripcion,factores_mejora,prioridad) values ('d0000000-0000-4000-8000-000000000001',3,'Emp','["F1"]'::jsonb,'alta') $sql$,'42501',NULL,'empresa insert 42501');
reset role;
reset request.jwt.claims;

-- QA: DELETE borrador, roles, p9 parcial, gates, replay.
insert into public.diagnostics (id,organization_id,company_id,tipo,fecha_inicio,fecha_fin,fase_actual,index_version_id) values
  ('d0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-0000000000a1','b0000000-0000-4000-8000-000000000001','inicial','2026-01-01','2026-02-12',4,'00000000-0000-4000-8000-0000000000a1');
insert into public.project_members (diagnostic_id,user_id,organization_id,role) values
  ('d0000000-0000-4000-8000-000000000003','c0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000a1','coordinador'),
  ('d0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-0000000000a1','observador');
insert into public.alternatives (id,diagnostic_id,jerarquia,descripcion,factores_mejora,prioridad,verificado_v3) values
  ('e0000000-0000-4000-8000-000000000020','d0000000-0000-4000-8000-000000000003',1,'Borrador','["F1"]'::jsonb,'baja',true);
update public.alternatives set validado_r4=true where id='e0000000-0000-4000-8000-000000000005';
select is((select p9_alternativas from public.v_diagnostic_completeness where diagnostic_id='d0000000-0000-4000-8000-000000000002'),false,'p9 parcial false');

set local role authenticated;
set local request.jwt.claims='{"sub":"c0000000-0000-4000-8000-000000000001","organization_id":"a0000000-0000-4000-8000-0000000000a1","global_role":"coordinador_srhds"}';
select lives_ok($sql$ delete from public.alternatives where id='e0000000-0000-4000-8000-000000000020' $sql$,'DELETE borrador positivo');
select is((public.fn_validate_alternatives_r4('d0000000-0000-4000-8000-000000000003'))->>'code','GATE_BHE_R3','gate BHE R3');
select is((public.fn_validate_alternatives_r4('d0000000-0000-4000-8000-000000000001','k1','h1'))->>'replayed','true','replay misma key');
select is((public.fn_validate_alternatives_r4('d0000000-0000-4000-8000-000000000001','k1','otro'))->>'code','CONFLICT_STATE','replay hash distinto 409');
select is((public.fn_validate_alternatives_r4('d0000000-0000-4000-8000-000000000001'))->>'code','CONFLICT_STATE','validada sin key 409');
reset role; reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c0000000-0000-4000-8000-000000000003","organization_id":"a0000000-0000-4000-8000-0000000000a1","global_role":"observador"}';
select ok((select count(*) from public.alternatives where diagnostic_id='d0000000-0000-4000-8000-000000000001')>0,'observador SELECT');
select throws_ok($sql$ insert into public.alternatives(diagnostic_id,jerarquia,descripcion,factores_mejora,prioridad) values ('d0000000-0000-4000-8000-000000000001',5,'X','["F1"]'::jsonb,'baja') $sql$,'42501',NULL,'observador INSERT 42501');
reset role; reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims='{"sub":"c0000000-0000-4000-8000-000000000003","organization_id":"a0000000-0000-4000-8000-0000000000b1","global_role":"empresa"}';
select is((select count(*) from public.alternatives),0::bigint,'empresa otro tenant 0');
select throws_ok($sql$ insert into public.alternatives(diagnostic_id,jerarquia,descripcion,factores_mejora,prioridad) values ('d0000000-0000-4000-8000-000000000001',5,'X','["F1"]'::jsonb,'baja') $sql$,'42501',NULL,'empresa INSERT 42501');
reset role; reset request.jwt.claims;

select * from finish();
rollback;
