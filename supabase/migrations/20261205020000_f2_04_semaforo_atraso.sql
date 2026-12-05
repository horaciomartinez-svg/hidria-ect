-- ============================================================================
-- F2-04 — EF-12: semáforo de atraso server-side (en_tiempo/riesgo_atraso/atrasado)
-- y vista de lectura para M2/Plan. Forward-only e idempotente. No toca docs/02.
-- ============================================================================

create or replace function public.fn_semaforo_atraso(
  p_diagnostic_id uuid
) returns text language plpgsql stable security invoker
set search_path = public, pg_temp as $$
declare
  v_diag public.diagnostics%rowtype;
  v_fecha date;
begin
  select * into v_diag from public.diagnostics where id = p_diagnostic_id;
  if not found then
    return null;
  end if;
  if v_diag.proximo_hito is not null then
    begin
      v_fecha := substring(v_diag.proximo_hito from '([0-9]{4}-[0-9]{2}-[0-9]{2})\s*$')::date;
    exception when others then
      v_fecha := null;
    end;
  end if;
  if v_fecha is not null then
    if current_date > v_fecha then
      return 'atrasado';
    elsif v_fecha - current_date <= 7 then
      return 'riesgo_atraso';
    else
      return 'en_tiempo';
    end if;
  end if;
  return case v_diag.semaforo_atraso
    when 'rojo' then 'atrasado'
    when 'amarillo' then 'riesgo_atraso'
    else 'en_tiempo' end;
end; $$;

revoke all on function public.fn_semaforo_atraso(uuid) from public, anon;
grant execute on function public.fn_semaforo_atraso(uuid) to authenticated, service_role;

drop view if exists public.v_diagnostic_atraso;
create view public.v_diagnostic_atraso
with (security_invoker = true) as
select
  d.id, d.organization_id, d.folio, d.company_id, d.tipo, d.fecha_inicio, d.fecha_fin,
  d.fase_actual, d.estado, d.ivoh_actual, d.brecha_pct, d.avance_pct, d.proximo_hito,
  d.semaforo_atraso, d.cat_estado, d.index_version_id, d.bitacora_cerrada,
  d.reporte_document_id, d.reprogramacion_justificacion, d.created_at, d.updated_at,
  public.fn_semaforo_atraso(d.id) as semaforo_estado
from public.diagnostics d;
grant select on public.v_diagnostic_atraso to authenticated, service_role;

comment on function public.fn_semaforo_atraso(uuid) is
  'F2-04: semáforo de atraso calculado en servidor a partir de proximo_hito; fallback al color persistido.';
comment on view public.v_diagnostic_atraso is
  'F2-04: lectura RLS de diagnósticos + semaforo_estado calculado; security_invoker.';
