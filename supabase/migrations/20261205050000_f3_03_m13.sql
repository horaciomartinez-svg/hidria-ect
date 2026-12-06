-- ============================================================================
-- F3-03 — M13: tablero agregado anonimizado CAP-01…04.
-- Forward-only e idempotente. `docs/02` no se modifica.
-- Privacidad: solo agregados; k-anonimato (k>=3); sin organization_id,
-- razón social, RFC, coordenadas ni valores crudos por planta.
-- ============================================================================

create or replace view public.v_m13_cap_indicators
with (security_invoker = true) as
select
  coalesce(c.municipio, 'sin_municipio') as municipio,
  coalesce(nullif(trim(c.giro), ''), 'sin_sector') as sector,
  count(*)::bigint as diagnosticos,
  count(distinct d.company_id)::bigint as empresas,
  count(distinct d.organization_id)::bigint as organizaciones,
  count(*) filter (where d.estado = 'reportado')::bigint as reportados,
  round(avg(
    case when d.estado = 'reportado' and d.fecha_fin is not null
      then extract(epoch from (d.fecha_fin::timestamp - d.fecha_inicio::timestamp)) / 86400.0 end
  )::numeric, 1) as dias_cierre_prom,
  round(avg(d.ivoh_actual)::numeric, 2) as ivoh_prom,
  round(avg(d.brecha_pct)::numeric, 2) as brecha_prom
from public.diagnostics d
join public.companies c on c.id = d.company_id
group by 1, 2
having count(distinct d.company_id) >= 3;

-- Gate institucional: la vista no se expone a authenticated; solo el RPC valida rol.
revoke all on public.v_m13_cap_indicators from public, anon, authenticated;
grant select on public.v_m13_cap_indicators to service_role;

comment on view public.v_m13_cap_indicators is
  'F3-03/M13: agregado por municipio y sector con k>=3; security_invoker/RLS, sin identificadores individuales.';

create or replace function public.fn_m13_dashboard(p_min_k integer default 3)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_role text := coalesce(auth.jwt() ->> 'global_role', '');
  v_k integer := greatest(coalesce(p_min_k, 3), 3);
  v_cap01 jsonb;
  v_cap02 jsonb;
  v_cap03 jsonb;
  v_cap04 jsonb;
  v_total_diag bigint;
  v_total_reportados bigint;
  v_empresas bigint;
  v_orgs bigint;
  v_samples_total bigint;
  v_alt_total bigint;
  v_lab_total bigint;
  v_samples_empresas bigint;
  v_alt_empresas bigint;
  v_lab_empresas bigint;
  v_quiz_users bigint;
  v_badge_users bigint;
  v_nom151_users bigint;
  v_sign_users bigint;
  v_conformes bigint;
  v_no_conformes bigint;
  v_no_aplica bigint;
  v_alt_validas bigint;
  v_caudal numeric;
  v_reuso numeric;
  v_brecha numeric;
  v_ivoh_verde bigint;
  v_ivoh_amarillo bigint;
  v_ivoh_rojo bigint;
  v_quiz bigint;
  v_badges bigint;
  v_nom151 bigint;
  v_sign_audit bigint;
begin
  if v_role not in ('coordinador_srhds', 'admin_institucional', 'observador_directivo') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN_ROLE', 'message', 'Rol no autorizado para el tablero institucional.');
  end if;

  select count(*), count(*) filter (where estado = 'reportado'),
         count(distinct company_id), count(distinct organization_id)
    into v_total_diag, v_total_reportados, v_empresas, v_orgs
    from public.diagnostics;

  select coalesce(jsonb_agg(jsonb_build_object(
           'municipio', municipio, 'sector', sector,
           'diagnosticos', diagnosticos, 'reportados', reportados,
           'dias_cierre_prom', dias_cierre_prom,
           'ivoh_prom', ivoh_prom, 'brecha_prom', brecha_prom
         ) order by municipio, sector), '[]'::jsonb)
    into v_cap01
    from public.v_m13_cap_indicators;

  select coalesce(sum(s.caudal_momentaneo), 0), count(*),
         count(distinct d.company_id)
    into v_caudal, v_samples_total, v_samples_empresas
    from public.samples s
    join public.diagnostics d on d.id = s.diagnostic_id;
  select coalesce(sum(a.ahorro_m3_anio), 0), count(*),
         count(distinct d.company_id)
    into v_reuso, v_alt_total, v_alt_empresas
    from public.alternatives a
    join public.diagnostics d on d.id = a.diagnostic_id;
  select round(avg(brecha_pct)::numeric, 2)
    into v_brecha
    from public.diagnostics;

  select count(*) filter (where semaforo = 'verde'),
         count(*) filter (where semaforo = 'amarillo'),
         count(*) filter (where semaforo = 'rojo')
    into v_ivoh_verde, v_ivoh_amarillo, v_ivoh_rojo
    from public.v_ivoh_score;

  if v_empresas < v_k or v_samples_total < v_k or v_alt_total < v_k
     or v_samples_empresas < v_k or v_alt_empresas < v_k then
    v_cap02 := jsonb_build_object('suprimido', true, 'motivo', 'k');
  else
    v_cap02 := jsonb_build_object(
      'suprimido', false,
      'caudal_evaluado_lps', round(v_caudal, 2),
      'volumen_reuso_m3_anio', round(v_reuso, 2),
      'brecha_bhe_pct', v_brecha,
      'ivoh_verde', v_ivoh_verde,
      'ivoh_amarillo', v_ivoh_amarillo,
      'ivoh_rojo', v_ivoh_rojo
    );
  end if;

  select count(*) filter (where l.dictamen_estado = 'cumple'),
         count(*) filter (where l.dictamen_estado = 'fuera_de_norma'),
         count(*) filter (where l.dictamen_estado = 'no_aplica'),
         count(*), count(distinct d.company_id)
    into v_conformes, v_no_conformes, v_no_aplica, v_lab_total, v_lab_empresas
    from public.lab_results l
    join public.samples s on s.id = l.sample_id
    join public.diagnostics d on d.id = s.diagnostic_id;

  select count(*) into v_alt_validas
    from public.alternatives where validado_r4 = true;

  if v_empresas < v_k or v_lab_total < v_k or v_lab_empresas < v_k then
    v_cap03 := jsonb_build_object('suprimido', true, 'motivo', 'k');
  else
    v_cap03 := jsonb_build_object(
      'suprimido', false,
      'parametros_conformes', v_conformes,
      'parametros_no_conformes', v_no_conformes,
      'parametros_no_aplica', v_no_aplica,
      'tasa_conformidad_pct', case
        when (v_conformes + v_no_conformes) = 0 then null
        else round(100.0 * v_conformes / (v_conformes + v_no_conformes), 1)
      end,
      'alternativas_r4_validadas', v_alt_validas
    );
  end if;

  select count(*) filter (where passed = true),
         count(distinct user_id) filter (where passed = true)
    into v_quiz, v_quiz_users
    from public.quiz_attempts;
  select count(*), count(distinct user_id)
    into v_badges, v_badge_users
    from public.open_badges where revoked_at is null;
  select count(*), count(distinct signer_user_id)
    into v_nom151, v_nom151_users
    from public.signatures where folio is not null and folio <> '';
  select count(*), count(distinct user_id)
    into v_sign_audit, v_sign_users
    from public.audit_log where action = 'sign';

  if least(v_quiz_users, v_badge_users, v_nom151_users, v_sign_users) < v_k then
    v_cap04 := jsonb_build_object('suprimido', true, 'motivo', 'k');
  else
    v_cap04 := jsonb_build_object(
      'suprimido', false,
      'quiz_aprobados', v_quiz,
      'insignias_ob3_emitidas', v_badges,
      'constancias_nom151', v_nom151,
      'registros_auditables_sign', v_sign_audit
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'k', v_k,
    'generado_en', now(),
    'diagnosticos_totales', v_total_diag,
    'diagnosticos_reportados', v_total_reportados,
    'cap01', v_cap01,
    'cap02', v_cap02,
    'cap03', v_cap03,
    'cap04', v_cap04
  );
end; $$;

revoke all on function public.fn_m13_dashboard(integer) from public, anon;
grant execute on function public.fn_m13_dashboard(integer) to authenticated, service_role;

comment on function public.fn_m13_dashboard is
  'F3-03/M13: CAP-01…04 agregados y anonimizados; autoriza roles institucionales y aplica k>=3; sin datos individuales.';
