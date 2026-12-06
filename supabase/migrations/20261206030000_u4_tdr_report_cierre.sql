-- ============================================================================
-- U4 — Enriquecimientos TdR: ficha de acción, aceptación del reporte y fuentes.
-- Migración 60. Forward-only e idempotente. NO modifica docs/02 ni la matriz 10/10.
-- ============================================================================

-- 1. Ficha de acción priorizada (TdR §12.2).
alter table public.action_plan_items
  add column if not exists prioridad text check (prioridad in ('alta','media','baja')),
  add column if not exists indicador text,
  add column if not exists meta text,
  add column if not exists responsable_rol text check (responsable_rol is null or char_length(responsable_rol) <= 80);

update public.action_plan_items set prioridad = coalesce(prioridad, 'media')
  where prioridad is null;

alter table public.action_plan_items
  alter column prioridad set default 'media';

comment on column public.action_plan_items.prioridad is
  'U4/TdR §12.2: alta/media/baja; no altera el Gantt ni la regla depende_de.';
comment on column public.action_plan_items.indicador is
  'U4/TdR §12.2: indicador de verificación (línea base/meta/frecuencia en texto).';
comment on column public.action_plan_items.meta is
  'U4/TdR §12.2: meta verificable.';
comment on column public.action_plan_items.responsable_rol is
  'U4/TdR §12.2: rol responsable; sin PII.';

-- La vista del Gantt conserva la lógica y expone los cuatro campos nuevos.
drop view if exists public.v_action_plan_gantt;
create view public.v_action_plan_gantt
with (security_invoker = true) as
select
  i.id, i.plan_id, p.diagnostic_id, i.accion, i.responsable, i.estado, i.orden,
  i.fecha_inicio, i.fecha_fin, i.indicador_verificacion, i.hito,
  i.prioridad, i.indicador, i.meta, i.responsable_rol,
  i.dependencia_tipo, i.depende_de,
  coalesce(i.linea_base_inicio, i.fecha_inicio) as linea_base_inicio,
  coalesce(i.linea_base_fin, i.fecha_fin) as linea_base_fin,
  r.fecha_nueva as fecha_reprogramada,
  greatest(i.fecha_inicio, coalesce(r.fecha_nueva, i.fecha_inicio)) as fecha_inicio_actual,
  greatest(i.fecha_inicio, coalesce(r.fecha_nueva, i.fecha_inicio))
    + (i.fecha_fin - i.fecha_inicio) as fecha_fin_actual
from public.action_plan_items i
join public.action_plans p on p.id = i.plan_id
left join lateral (
  select mr.fecha_nueva
    from public.milestone_reprogramming mr
   where mr.diagnostic_id = p.diagnostic_id and mr.hito = i.hito
   order by mr.created_at desc
   limit 1
) r on true;
grant select on public.v_action_plan_gantt to authenticated, service_role;
comment on view public.v_action_plan_gantt is
  'F2-05/U4: Gantt con línea base, reprogramación y ficha priorizada TdR §12.2.';

-- 2. Catálogo de aceptación del reporte (TdR §2.5, Tabla 2).
create table if not exists public.report_acceptance_items (
  check_code text primary key,
  label      text not null,
  orden      smallint not null unique
);

insert into public.report_acceptance_items (check_code,label,orden) values
  ('portada_firmas','Portada institucional, versión, fecha y firmas de los cuatro participantes',1),
  ('objeto_alcance','Objeto, alcance de doce meses, límites y versión del instrumento IVOH',2),
  ('resumen_ejecutivo','Resumen máximo de dos cuartillas con IVOH, radial, hallazgos y cartera',3),
  ('antecedentes','Empresa, planta, proceso, sistema hídrico y fuentes/destino de descargas',4),
  ('analisis_sectorial','Clasificación SCIAN y fuentes oficiales públicas exclusivamente',5),
  ('metodologia','Acredita fases, V1–V3, R1–R5, documentación y muestreo',6),
  ('balance_hidrico','Diagrama, volúmenes, calidad, brecha e indicadores base',7),
  ('laboratorio','Cadena de custodia, informe acreditado y comparación normativa',8),
  ('cumplimiento_normativo','Concesiones, permisos, límites de descarga y viabilidad de reúso',9),
  ('evaluacion_ivoh','Respuestas con evidencia, ficha de 6 factores, cálculo, semáforo y radial',10),
  ('conclusiones','Máximo seis conclusiones verificables con riesgos y oportunidades',11),
  ('plan_accion','Acciones priorizadas con ficha, ahorro, CAPEX/OPEX, retorno e indicadores',12),
  ('anexos','Anexos I–V y VI en su caso, rotulados y referenciados',13)
on conflict (check_code) do update set label=excluded.label, orden=excluded.orden;

alter table public.report_acceptance_items enable row level security;
drop policy if exists report_acceptance_items_sel on public.report_acceptance_items;
create policy report_acceptance_items_sel on public.report_acceptance_items
  for select to authenticated using (true);
revoke all on public.report_acceptance_items from public, anon, authenticated;
grant select on public.report_acceptance_items to authenticated, service_role;

-- 3. Marcas de aceptación por diagnóstico.
create table if not exists public.report_acceptance_checks (
  diagnostic_id uuid not null references public.diagnostics(id) on delete cascade,
  check_code    text not null references public.report_acceptance_items(check_code) on delete restrict,
  label         text not null,
  checked_by    uuid not null default auth.uid() references public.profiles(user_id),
  checked_at    timestamptz not null default now(),
  note          text check (note is null or char_length(note) <= 500),
  primary key (diagnostic_id, check_code)
);

alter table public.report_acceptance_checks enable row level security;

drop policy if exists report_acceptance_checks_sel on public.report_acceptance_checks;
create policy report_acceptance_checks_sel on public.report_acceptance_checks
  for select to authenticated
  using (public.is_tenant_member(
    (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
  ));

drop policy if exists report_acceptance_checks_ins on public.report_acceptance_checks;
create policy report_acceptance_checks_ins on public.report_acceptance_checks
  for insert to authenticated
  with check (
    public.is_tenant_member(
      (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
    )
    and public.my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
    and checked_by = auth.uid()
  );

drop policy if exists report_acceptance_checks_upd on public.report_acceptance_checks;
create policy report_acceptance_checks_upd on public.report_acceptance_checks
  for update to authenticated
  using (
    public.is_tenant_member(
      (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
    )
    and public.my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
  )
  with check (
    public.is_tenant_member(
      (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
    )
    and public.my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
    and checked_by = auth.uid()
  );

grant select, insert, update on public.report_acceptance_checks to authenticated;
revoke all on public.report_acceptance_checks from anon;
grant select on public.report_acceptance_checks to service_role;
comment on table public.report_acceptance_checks is
  'U4/TdR §2.5: marcas de aceptación por diagnóstico con autoría/timestamp; 13 criterios.';

-- Auditoría del marcado de aceptación (INSERT/UPDATE).
create or replace function public.trg_audit_report_acceptance()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  perform public.fn_audit_write(
    coalesce(new.checked_by, auth.uid()),
    case when tg_op='INSERT' then 'create' when tg_op='UPDATE' then 'update' else 'delete' end,
    'report_acceptance_checks',
    new.diagnostic_id::text,
    jsonb_build_object('check_code', new.check_code)
  );
  return new;
end; $$;
drop trigger if exists report_acceptance_audit on public.report_acceptance_checks;
create trigger report_acceptance_audit
  after insert or update on public.report_acceptance_checks
  for each row execute function public.trg_audit_report_acceptance();
revoke all on function public.trg_audit_report_acceptance() from public, anon, authenticated;

-- El label de la marca se toma del catálogo, no del cliente.
create or replace function public.trg_report_acceptance_label()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  select label into new.label from public.report_acceptance_items where check_code = new.check_code;
  return new;
end; $$;
drop trigger if exists report_acceptance_label on public.report_acceptance_checks;
create trigger report_acceptance_label
  before insert or update on public.report_acceptance_checks
  for each row execute function public.trg_report_acceptance_label();
revoke all on function public.trg_report_acceptance_label() from public, anon, authenticated;

-- B3/B6: inmutabilidad de claves/autoría y candado post-emisión.
create or replace function public.trg_report_acceptance_guard()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_estado text; v_doc uuid;
begin
  select d.estado, d.reporte_document_id into v_estado, v_doc
    from public.diagnostics d where d.id = new.diagnostic_id;
  if v_estado = 'reportado' or v_doc is not null then
    raise exception 'El reporte ya fue emitido; el checklist de aceptación es inmutable.' using errcode='42501';
  end if;
  if tg_op = 'UPDATE' then
    if new.diagnostic_id <> old.diagnostic_id
       or new.check_code <> old.check_code
       or new.checked_by <> old.checked_by then
      raise exception 'diagnostic_id, check_code y checked_by son inmutables.' using errcode='42501';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists report_acceptance_guard on public.report_acceptance_checks;
create trigger report_acceptance_guard
  before insert or update on public.report_acceptance_checks
  for each row execute function public.trg_report_acceptance_guard();
revoke all on function public.trg_report_acceptance_guard() from public, anon, authenticated;

-- 4. Fuentes oficiales TdR §5.8 (catálogo de sólo lectura para equipo).
create table if not exists public.reference_sources (
  id              bigint generated always as identity primary key,
  fuente          text not null,
  dependencia     text not null,
  url             text,
  seccion_tdr     text not null,
  uso_recomendado text not null,
  unique (fuente, dependencia)
);

insert into public.reference_sources (fuente,dependencia,url,seccion_tdr,uso_recomendado) values
  ('SCIAN','INEGI','https://www.inegi.org.mx','5.8','Delimitar sector, subsector, rama y clase'),
  ('Censos Económicos','INEGI','https://www.inegi.org.mx','5.8','Tamaño y estructura del subsector'),
  ('DENUE','INEGI','https://www.inegi.org.mx','5.8','Universo y presencia municipal'),
  ('EMIM y BIE','INEGI','https://www.inegi.org.mx','5.8','Coyuntura de producción y empleo'),
  ('ETEF','INEGI','https://www.inegi.org.mx','5.8','Comercio exterior estatal'),
  ('Data México','Secretaría de Economía','https://www.economia.gob.mx','5.8','Contexto económico y comparación'),
  ('Datos abiertos','IMSS','https://datos.imss.gob.mx','5.8','Empleo formal del subsector'),
  ('SINA','CONAGUA','https://sinav30.conagua.gob.mx','5.8','Disponibilidad, usos, presión y sequía'),
  ('Estadísticas del Agua en México','CONAGUA','https://www.gob.mx/conagua','5.8','Eficiencia, reúso y saneamiento industrial'),
  ('REPDA','CONAGUA','https://www.gob.mx/conagua','5.8','Títulos y volúmenes concesionados'),
  ('SIGA','CONAGUA','https://www.gob.mx/conagua','5.8','Cuenca y acuífero del sitio'),
  ('RETC e INECC','SEMARNAT','https://www.gob.mx/semarnat','5.8','Descargas reportadas y estadísticas ambientales'),
  ('Programa Estatal de Desarrollo','Gobierno de Tamaulipas','https://www.tamaulipas.gob.mx','5.8','Prioridades sectoriales estatales')
on conflict (fuente, dependencia) do nothing;

alter table public.reference_sources enable row level security;
drop policy if exists reference_sources_sel on public.reference_sources;
create policy reference_sources_sel on public.reference_sources
  for select to authenticated
  using (coalesce(auth.jwt() ->> 'global_role','') in
    ('coordinador_srhds','equipo','admin_institucional','observador'));
revoke all on public.reference_sources from public, anon, authenticated;
grant select on public.reference_sources to authenticated, service_role;
comment on table public.reference_sources is
  'U4/TdR §5.8: catálogo oficial; empresa no tiene SELECT, equipo sí.';

-- 5. Tope de note de checks R4 (endurecimiento U3) y candado de aceptación.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ivoh_r4_checks_note_len'
      and conrelid = 'public.ivoh_r4_checks'::regclass
  ) then
    alter table public.ivoh_r4_checks
      add constraint ivoh_r4_checks_note_len
      check (note is null or char_length(note) <= 500) not valid;
  end if;
end $$;
alter table public.ivoh_r4_checks validate constraint ivoh_r4_checks_note_len;

-- 6. Gate de emisión: matriz 10/10 + 13/13 criterios de aceptación.
create or replace function public.fn_reporte_emitible(p_diagnostic_id uuid)
returns boolean language sql stable set search_path=public,pg_temp as $$
  select
    (select coalesce(bool_and(ok), false) from public.fn_completeness(p_diagnostic_id))
    and
    (select count(*) from public.report_acceptance_items) = 13
    and (select count(*) from public.report_acceptance_checks c
      where c.diagnostic_id = p_diagnostic_id) = 13;
$$;

revoke all on function public.fn_reporte_emitible(uuid) from public, anon;
grant execute on function public.fn_reporte_emitible(uuid) to authenticated, service_role;
comment on function public.fn_reporte_emitible(uuid) is
  'U4: matriz 10/10 AND 13/13 criterios TdR §2.5; la matriz existente no se altera.';
