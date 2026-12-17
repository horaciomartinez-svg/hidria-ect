-- P1 — pgTAP migración 61: restricción responsable_rol y candados de action_plan_items.
begin;
select plan(13);

-- Idempotencia: mismas sentencias de la migración 61 aplicadas dos veces dentro de la transacción.
alter table public.action_plan_items drop constraint if exists action_plan_items_responsable_rol_check;
alter table public.action_plan_items add constraint action_plan_items_responsable_rol_check check (responsable_rol is null or char_length(responsable_rol) <= 80);
alter table public.action_plan_items drop constraint if exists action_plan_items_responsable_rol_check;
alter table public.action_plan_items add constraint action_plan_items_responsable_rol_check check (responsable_rol is null or char_length(responsable_rol) <= 80);

insert into public.organizations (id,name,org_type) values
  ('a7000000-0000-4000-8000-0000000000a1','Org P1','srhds');
insert into public.companies (id,organization_id,razon_social,nombre_planta,giro,calle,colonia_parque,cp,municipio,organismo_operador) values
  ('b7000000-0000-4000-8000-000000000001','a7000000-0000-4000-8000-0000000000a1','Empresa P1','Planta P1','maquiladora','Calle','Parque','87000','Victoria','COMAPA');
insert into public.ivoh_index_versions (id,version,vigente) values
  ('00000000-0000-4000-8000-0000000000a1',1,true) on conflict (version) do nothing;
insert into public.diagnostics (id,organization_id,company_id,tipo,estado,fecha_inicio,fecha_fin,index_version_id) values
  ('d7000000-0000-4000-8000-000000000001','a7000000-0000-4000-8000-0000000000a1','b7000000-0000-4000-8000-000000000001','inicial','activo','2026-01-01','2026-02-10','00000000-0000-4000-8000-0000000000a1');
insert into public.action_plans (id,diagnostic_id,objetivo) values
  ('e7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000001','Plan P1');

select is((select count(*) from pg_constraint where conname='action_plan_items_responsable_rol_check' and conrelid='public.action_plan_items'::regclass),1::bigint,'restricción presente y única tras idempotencia');
select ok((select pg_get_constraintdef(oid) like '%char_length(responsable_rol) <= 80%' from pg_constraint where conname='action_plan_items_responsable_rol_check'),'definición exacta del CHECK');
select lives_ok($sql$ insert into public.action_plan_items(plan_id,accion,responsable,fecha_inicio,fecha_fin,indicador_verificacion,responsable_rol) values ('e7000000-0000-4000-8000-000000000001','Acción 80','Empresa','2026-01-01','2026-01-10','Indicador',repeat('x',80)) $sql$,'acepta 80 caracteres');
select throws_ok($sql$ insert into public.action_plan_items(plan_id,accion,responsable,fecha_inicio,fecha_fin,indicador_verificacion,responsable_rol) values ('e7000000-0000-4000-8000-000000000001','Acción 81','Empresa','2026-01-01','2026-01-10','Indicador',repeat('x',81)) $sql$, '23514', NULL, 'rechaza 81 caracteres');
select lives_ok($sql$ insert into public.action_plan_items(plan_id,accion,responsable,fecha_inicio,fecha_fin,indicador_verificacion,responsable_rol) values ('e7000000-0000-4000-8000-000000000001','Acción NULL','Empresa','2026-01-01','2026-01-10','Indicador',NULL) $sql$,'acepta NULL');
select is((select count(*) from public.action_plan_items where plan_id='e7000000-0000-4000-8000-000000000001'),2::bigint,'solo persisten 80 y NULL');
select ok((select relrowsecurity from pg_class where oid='public.action_plan_items'::regclass),'RLS de action_plan_items intacta');
select is((select count(*) from pg_policies where schemaname='public' and tablename='action_plan_items'),3::bigint,'políticas sel/ins/upd intactas');
select ok(exists(select 1 from pg_trigger where tgname='action_plan_dependency_guard' and tgrelid='public.action_plan_items'::regclass),'guard de depende_de intacto');
select throws_ok($sql$ insert into public.action_plan_items(id,plan_id,accion,responsable,fecha_inicio,fecha_fin,indicador_verificacion,depende_de) values ('e7000000-0000-4000-8000-0000000000f1','e7000000-0000-4000-8000-000000000001','Auto dependencia','Empresa','2026-01-01','2026-01-10','Indicador','e7000000-0000-4000-8000-0000000000f1') $sql$, '23514', NULL, 'guard rechaza autodependencia');
select is((select count(*) from pg_constraint where conname='action_plan_items_responsable_rol_check' and conrelid='public.action_plan_items'::regclass),1::bigint,'constraint sigue única');
select is(public.fn_reporte_emitible('d7000000-0000-4000-8000-000000000001'),false,'gate de emisión no cambia por la restricción');
select throws_ok($sql$ insert into public.action_plan_items(plan_id,accion,responsable,fecha_inicio,fecha_fin,indicador_verificacion,responsable_rol) values ('e7000000-0000-4000-8000-000000000001','Acción 81b','Empresa','2026-01-01','2026-01-10','Indicador',repeat('y',81)) $sql$, '23514', NULL, 'segundo rechazo 81');

select * from finish();
rollback;
