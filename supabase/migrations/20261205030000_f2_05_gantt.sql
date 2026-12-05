-- ============================================================================
-- F2-05 — M9: Plan de Acción Gantt (dependencias, línea base vs EF-12, avance).
-- Forward-only e idempotente. `docs/02` no se modifica.
-- ============================================================================

alter table public.action_plan_items
  add column if not exists hito text
    check (hito is null or hito in ('V1','V2','V3','R1','R2','R3','R4','R5')),
  add column if not exists dependencia_tipo text not null default 'FS'
    check (dependencia_tipo in ('FS','SS')),
  add column if not exists depende_de uuid references public.action_plan_items(id) on delete set null,
  add column if not exists linea_base_inicio date,
  add column if not exists linea_base_fin date;

create index if not exists idx_planitems_depende on public.action_plan_items(depende_de);

-- SEC-PR125-01: una dependencia solo puede apuntar a una acción del mismo plan.
create or replace function public.trg_action_plan_dependency_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_plan uuid;
begin
  if new.depende_de is null then return new; end if;
  if new.depende_de = new.id then
    raise exception 'Una acción no puede depender de sí misma.' using errcode='23514';
  end if;
  select plan_id into v_plan from public.action_plan_items where id = new.depende_de;
  if v_plan is null or v_plan <> new.plan_id then
    raise exception 'La dependencia debe pertenecer al mismo plan.' using errcode='23514';
  end if;
  return new;
end; $$;
drop trigger if exists action_plan_dependency_guard on public.action_plan_items;
create trigger action_plan_dependency_guard
before insert or update of depende_de, plan_id on public.action_plan_items
for each row execute function public.trg_action_plan_dependency_guard();
revoke all on function public.trg_action_plan_dependency_guard() from public, anon, authenticated;

create or replace function public.fn_avance_plan(
  p_diagnostic_id uuid
) returns numeric language sql stable security invoker as $$
  select coalesce(round(100.0 * count(*) filter (where i.estado = 'completada')
    / nullif(count(*) filter (where i.estado <> 'cancelada'), 0), 1), 0)
  from public.action_plan_items i
  join public.action_plans p on p.id = i.plan_id
  where p.diagnostic_id = p_diagnostic_id;
$$;

revoke all on function public.fn_avance_plan(uuid) from public, anon;
grant execute on function public.fn_avance_plan(uuid) to authenticated, service_role;

drop view if exists public.v_action_plan_gantt;
create view public.v_action_plan_gantt
with (security_invoker = true) as
select
  i.id, i.plan_id, p.diagnostic_id, i.accion, i.responsable, i.estado, i.orden,
  i.fecha_inicio, i.fecha_fin, i.indicador_verificacion, i.hito,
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
  'F2-05: Gantt M9 con línea base, fechas actuales (EF-12 por hito), dependencias y RLS security_invoker.';
