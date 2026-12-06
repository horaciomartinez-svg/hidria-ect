-- ============================================================================
-- U2 — EF-06 v2: captura por pregunta, checks R4 y cálculo por áreas.
-- Migración 58. Forward-only e idempotente. NO modifica docs/02 ni gates G0-G3.
-- ============================================================================

-- 1. Verificaciones de coherencia de la Tabla 12 (no automatizables).
create table if not exists public.ivoh_r4_checks (
  id              uuid primary key default gen_random_uuid(),
  diagnostic_id   uuid not null references public.diagnostics(id) on delete cascade,
  check_code      text not null check (check_code in (
    'coherencia_puntaje_rubrica',
    'contradicciones_entre_preguntas',
    'coincidencia_traslado',
    'consistencia_ivoh_perfil',
    'datos_generales'
  )),
  checked_by      uuid not null default auth.uid() references public.profiles(user_id),
  checked_at      timestamptz not null default now(),
  note            text,
  constraint uq_ivoh_r4_checks_diag_code unique (diagnostic_id, check_code)
);

create index if not exists idx_ivoh_r4_checks_diag on public.ivoh_r4_checks(diagnostic_id);

alter table public.ivoh_r4_checks enable row level security;

drop policy if exists ivoh_r4_checks_sel on public.ivoh_r4_checks;
create policy ivoh_r4_checks_sel on public.ivoh_r4_checks
  for select to authenticated
  using (public.is_tenant_member(
    (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
  ));

drop policy if exists ivoh_r4_checks_ins on public.ivoh_r4_checks;
create policy ivoh_r4_checks_ins on public.ivoh_r4_checks
  for insert to authenticated
  with check (
    public.is_tenant_member(
      (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
    )
    and public.my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
    and checked_by = auth.uid()
  );

drop policy if exists ivoh_r4_checks_upd on public.ivoh_r4_checks;
create policy ivoh_r4_checks_upd on public.ivoh_r4_checks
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

create or replace function public.trg_ivoh_r4_checks_author()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if new.diagnostic_id is distinct from old.diagnostic_id
       or new.check_code is distinct from old.check_code then
      raise exception 'IVOH: claves de check R4 inmutables.' using errcode='42501';
    end if;
  end if;
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.checked_by := auth.uid();
    else
      new.checked_by := old.checked_by;
    end if;
  end if;
  return new;
end; $$;

drop trigger if exists ivoh_r4_checks_author on public.ivoh_r4_checks;
create trigger ivoh_r4_checks_author
  before insert or update on public.ivoh_r4_checks
  for each row execute function public.trg_ivoh_r4_checks_author();
revoke all on function public.trg_ivoh_r4_checks_author() from public, anon, authenticated;

grant select, insert, update on public.ivoh_r4_checks to authenticated;
grant select on public.ivoh_r4_checks to service_role;
grant select on public.ivoh_answers to service_role;
grant select on public.ivoh_semaforo to service_role;
revoke all on public.ivoh_r4_checks from anon;
comment on table public.ivoh_r4_checks is
  'U2: cinco verificaciones no automatizables de la Tabla 12; una por diagnóstico/check, autoría forzada y RLS por tenant.';

-- 2. Candado de escritura de ivoh_evaluations: los puntajes son calculados.
--    La tabla ya no admite DML de authenticated (RLS/trigger ADR-015); U2
--    revoca explícitamente y deja la escritura únicamente al RPC de validación.
revoke truncate on public.ivoh_evaluations from authenticated, anon;
comment on table public.ivoh_evaluations is
  'U1/U2: acta de factores IVOH. Los puntajes son calculados por validate-r4 (áreas); no hay captura manual por el cliente.';

-- 3. RPC save-answer: upsert idempotente por (diagnóstico, code).
create or replace function public.fn_save_ivoh_answer(
  p_user_id uuid, p_diagnostic_id uuid, p_code text,
  p_score numeric, p_evidence text,
  p_idempotency_key text default null, p_request_hash text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_key text := nullif(p_idempotency_key, '');
  v_existing public.api_idempotency%rowtype;
  v_role text;
  v_diag public.diagnostics%rowtype;
  v_question public.ivoh_questions%rowtype;
  v_answered int;
  v_audit text;
  v_resp jsonb;
begin
  if p_user_id is null or p_diagnostic_id is null or nullif(btrim(coalesce(p_code,'')),'') is null
     or p_score is null or p_evidence is null then
    return jsonb_build_object('ok',false,'code','VALIDATION_PARAMETRO_REQUERIDO','message','Parámetros incompletos.');
  end if;
  if p_score < 0 or p_score > 10 then
    return jsonb_build_object('ok',false,'code','VALIDATION_IVOH_PUNTAJE','message','El puntaje debe estar entre 0 y 10.');
  end if;
  if btrim(p_evidence) = '' then
    return jsonb_build_object('ok',false,'code','VALIDATION_IVOH_EVIDENCIA','message','La evidencia es obligatoria.');
  end if;
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('EF-06.save-answer:'||p_user_id::text||':'||v_key));
    select * into v_existing from public.api_idempotency
      where user_id=p_user_id and endpoint='EF-06.save-answer' and key=v_key;
    if found then
      if v_existing.request_hash is distinct from coalesce(p_request_hash,'') then
        return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Idempotency-Key reutilizada.');
      end if;
      if v_existing.response_body is not null then
        return v_existing.response_body || jsonb_build_object('replayed',true);
      end if;
    end if;
  end if;

  v_role := public.fn_diag_role(p_user_id, p_diagnostic_id);
  if v_role is null or v_role not in ('coordinador','equipo') then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_ROLE','message','Solo coordinador/equipo captura IVOH.');
  end if;
  select * into v_diag from public.diagnostics where id=p_diagnostic_id;
  if not found or v_diag.estado <> 'activo'
     or not exists (select 1 from public.profiles p where p.user_id=p_user_id and p.organization_id=v_diag.organization_id) then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_NOT_MEMBER','message','Diagnóstico/tenant inválido.');
  end if;
  if not exists (select 1 from public.water_balances wb
                 where wb.diagnostic_id=p_diagnostic_id and wb.estado='validado_r3') then
    return jsonb_build_object('ok',false,'code','GATE_BHE_R3','message','El BHE no está validado en R3.');
  end if;
  select * into v_question from public.ivoh_questions where code=p_code and activo=true and version='v1';
  if not found then
    return jsonb_build_object('ok',false,'code','VALIDATION_IVOH_PREGUNTA','message','Código de pregunta inválido.');
  end if;
  if exists (select 1 from public.ivoh_evaluations e
             where e.diagnostic_id=p_diagnostic_id
               and e.version_id=v_diag.index_version_id and e.estado='validado_r4') then
    return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','El IVOH ya está validado en R4.');
  end if;

  insert into public.ivoh_answers (diagnostic_id,question_id,score,evidence,created_by,updated_by)
  values (p_diagnostic_id, v_question.id, p_score, btrim(p_evidence), p_user_id, p_user_id)
  on conflict (diagnostic_id,question_id) do update
    set score=excluded.score, evidence=excluded.evidence, updated_by=p_user_id, updated_at=now();

  select count(*) into v_answered
    from public.ivoh_answers a
    join public.ivoh_questions q on q.id=a.question_id
   where a.diagnostic_id=p_diagnostic_id and q.activo and q.version='v1';

  v_audit := public.fn_audit_write(p_user_id,'update','ivoh_answers',p_diagnostic_id::text,
    jsonb_build_object('code',p_code,'score',p_score,'answered',v_answered,'idempotency_key',v_key));
  v_resp := jsonb_build_object('ok',true,'replayed',false,
    'data',jsonb_build_object('diagnostic_id',p_diagnostic_id,'code',p_code,'score',p_score,
      'answered',v_answered,'total',44),
    'audit_ref','audit:'||v_audit);
  if v_key is not null then
    insert into public.api_idempotency(user_id,endpoint,key,request_hash,status_code,response_body,response_ref,completed_at)
    values (p_user_id,'EF-06.save-answer',v_key,coalesce(p_request_hash,''),200,v_resp,'audit:'||v_audit,now());
  end if;
  return v_resp;
end; $$;
revoke all on function public.fn_save_ivoh_answer(uuid,uuid,text,numeric,text,text,text) from public, anon, authenticated;
grant execute on function public.fn_save_ivoh_answer(uuid,uuid,text,numeric,text,text,text) to service_role;

-- 4. RPC factor-detail: lectura mínima de la vista de áreas.
create or replace function public.fn_ivoh_factor_detail(
  p_user_id uuid, p_diagnostic_id uuid
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_role text;
  v_rows jsonb;
  v_total numeric;
begin
  if p_user_id is null or p_diagnostic_id is null then
    return jsonb_build_object('ok',false,'code','VALIDATION_PARAMETRO_REQUERIDO','message','Parámetros incompletos.');
  end if;
  v_role := public.fn_diag_role(p_user_id, p_diagnostic_id);
  if v_role is null then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_NOT_MEMBER','message','El usuario no es miembro del diagnóstico.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'factor_code', factor_code,
    'factor_nombre', factor_nombre,
    'peso', peso,
    'preguntas_totales', preguntas_totales,
    'preguntas_calificadas', preguntas_calificadas,
    'puntos_obtenidos', puntos_obtenidos,
    'puntos_maximos', puntos_maximos,
    'calificacion', calificacion,
    'completo', completo
  ) order by factor_code), '[]'::jsonb),
    case when count(calificacion) = 6 then round(sum(peso * calificacion),1) else null end
    into v_rows, v_total
    from public.v_ivoh_factor_detail where diagnostic_id=p_diagnostic_id;
  return jsonb_build_object('ok',true,'data',jsonb_build_object(
    'diagnostic_id',p_diagnostic_id,'factores',v_rows,'ivoh',v_total,
    'respondidas',coalesce((select count(*) from public.ivoh_answers where diagnostic_id=p_diagnostic_id),0),
    'total',44));
end; $$;
revoke all on function public.fn_ivoh_factor_detail(uuid,uuid) from public, anon, authenticated;
grant execute on function public.fn_ivoh_factor_detail(uuid,uuid) to service_role;

-- 5. RPC validate-r4 v2: ficha R4 cerrada + 44/44 + 5 checks + cálculo por áreas.
drop function if exists public.fn_validate_ivoh_r4_v2(uuid,uuid,text,text);
create or replace function public.fn_validate_ivoh_r4_v2(
  p_user_id uuid, p_diagnostic_id uuid, p_r4_logbook_id uuid,
  p_idempotency_key text default null, p_request_hash text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_key text := nullif(p_idempotency_key, '');
  v_existing public.api_idempotency%rowtype;
  v_role text; v_diag public.diagnostics%rowtype; v_ficha uuid;
  v_answered int; v_checks int; v_factors int; v_total numeric;
  v_semaforo text; v_label text; v_por jsonb; v_audit text; v_resp jsonb;
begin
  if p_user_id is null or p_diagnostic_id is null or p_r4_logbook_id is null then
    return jsonb_build_object('ok',false,'code','VALIDATION_PARAMETRO_REQUERIDO','message','Parámetros incompletos.');
  end if;
  -- B6: serializa por diagnóstico para que dos Idempotency-Key concurrentes
  -- no produzcan doble aprobación/auditoría.
  perform pg_advisory_xact_lock(hashtext('EF-06.validate-r4:diag:'||p_diagnostic_id::text));

  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('EF-06.validate-r4:'||p_user_id::text||':'||v_key));
    select * into v_existing from public.api_idempotency
      where user_id=p_user_id and endpoint='EF-06.validate-r4' and key=v_key;
    if found then
      if v_existing.request_hash is distinct from coalesce(p_request_hash,'') then
        return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Idempotency-Key reutilizada.');
      end if;
      if v_existing.response_body is not null then
        return v_existing.response_body || jsonb_build_object('replayed',true);
      end if;
    end if;
  end if;

  v_role := public.fn_diag_role(p_user_id, p_diagnostic_id);
  if v_role is null or v_role not in ('coordinador','equipo') then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_ROLE','message','Solo coordinador/equipo valida R4.');
  end if;
  select * into v_diag from public.diagnostics where id=p_diagnostic_id;
  if not found or v_diag.estado <> 'activo'
     or not exists (select 1 from public.profiles p where p.user_id=p_user_id and p.organization_id=v_diag.organization_id) then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_NOT_MEMBER','message','Diagnóstico/tenant inválido.');
  end if;
  if not exists (select 1 from public.water_balances wb
                 where wb.diagnostic_id=p_diagnostic_id and wb.estado='validado_r3') then
    return jsonb_build_object('ok',false,'code','GATE_BHE_R3','message','El BHE no está validado en R3.');
  end if;
  select le.id into v_ficha from public.logbook_entries le
   where le.id=p_r4_logbook_id and le.diagnostic_id=p_diagnostic_id
     and le.clave='R4' and le.estado='cerrada';
  if v_ficha is null then
    return jsonb_build_object('ok',false,'code','GATE_R4_FICHA',
      'message','validate-r4 exige una ficha BIT-R4 cerrada del diagnóstico.');
  end if;
  if exists (select 1 from public.ivoh_evaluations e
             where e.diagnostic_id=p_diagnostic_id and e.version_id=v_diag.index_version_id and e.estado='validado_r4') then
    select jsonb_build_object('diagnostic_id',diagnostic_id,'total',ivoh,
      'semaforo',semaforo,'semaforo_label',semaforo_label,'por_factor',por_factor)
      into v_resp from public.v_ivoh_score where diagnostic_id=p_diagnostic_id;
    return jsonb_build_object('ok',true,'replayed',true,'data',coalesce(v_resp, '{}'::jsonb));
  end if;

  select count(*) into v_answered
    from public.ivoh_answers a join public.ivoh_questions q on q.id=a.question_id
   where a.diagnostic_id=p_diagnostic_id and q.activo and q.version='v1';
  if v_answered <> 44 then
    return jsonb_build_object('ok',false,'code','VALIDATION_IVOH_INCOMPLETO',
      'message','Se requieren 44/44 preguntas calificadas con evidencia.',
      'details',jsonb_build_object('answered',v_answered,'total',44));
  end if;
  select count(*) into v_checks from public.ivoh_r4_checks
   where diagnostic_id=p_diagnostic_id and check_code in (
     'coherencia_puntaje_rubrica','contradicciones_entre_preguntas',
     'coincidencia_traslado','consistencia_ivoh_perfil','datos_generales');
  if v_checks <> 5 then
    return jsonb_build_object('ok',false,'code','VALIDATION_IVOH_CHECKLIST',
      'message','Se requieren las 5 verificaciones de coherencia de la Tabla 12.',
      'details',jsonb_build_object('checks',v_checks,'total',5));
  end if;
  select count(*) into v_factors from public.v_ivoh_factor_detail
   where diagnostic_id=p_diagnostic_id and calificacion is not null;
  if v_factors <> 6 then
    return jsonb_build_object('ok',false,'code','VALIDATION_IVOH_INCOMPLETO',
      'message','Los 6 factores deben estar completos para calcular el IVOH.',
      'details',jsonb_build_object('factores',v_factors,'total',6));
  end if;
  if (select coalesce(sum(peso),0) from public.ivoh_area_factors) <> 1.0 then
    return jsonb_build_object('ok',false,'code','CONFLICT_IVOH_VERSION','message','Los pesos de área no suman 100%.');
  end if;

  select round(sum(f.peso * d.calificacion),1), jsonb_agg(jsonb_build_object(
    'factor_code', d.factor_code, 'factor_nombre', d.factor_nombre,
    'peso', f.peso, 'puntaje', d.calificacion,
    'preguntas_calificadas', d.preguntas_calificadas,
    'preguntas_totales', d.preguntas_totales) order by d.factor_code)
    into v_total, v_por
    from public.v_ivoh_factor_detail d
    join public.ivoh_area_factors f on f.factor_code=d.factor_code
   where d.diagnostic_id=p_diagnostic_id and d.calificacion is not null;

  select nivel,label into v_semaforo,v_label from public.ivoh_semaforo
   where v_total >= min_total and v_total <= max_total limit 1;

  insert into public.ivoh_evaluations (diagnostic_id,version_id,factor_code,puntaje,justificacion,evidencia,estado,r4_logbook_id)
  select p_diagnostic_id, v_diag.index_version_id, d.factor_code, d.calificacion,
    'Calculado por áreas (U2)', jsonb_build_array(jsonb_build_object(
      'tipo','indicador','ref','v_ivoh_factor_detail',
      'preguntas_calificadas',d.preguntas_calificadas)),
    'validado_r4', v_ficha
  from public.v_ivoh_factor_detail d
   where d.diagnostic_id=p_diagnostic_id and d.calificacion is not null
  on conflict (diagnostic_id,version_id,factor_code) do update
    set puntaje=excluded.puntaje, justificacion=excluded.justificacion,
        evidencia=excluded.evidencia, estado='validado_r4',
        r4_logbook_id=excluded.r4_logbook_id, updated_at=now()
    where public.ivoh_evaluations.estado <> 'validado_r4';

  update public.diagnostics set ivoh_actual=v_total, updated_at=now() where id=p_diagnostic_id;
  v_audit := public.fn_audit_write(p_user_id,'approve','ivoh_evaluations',p_diagnostic_id::text,
    jsonb_build_object('total',v_total,'semaforo',v_semaforo,'checks',v_checks,'answered',v_answered,
      'ficha_r4_id',v_ficha,'idempotency_key',v_key));
  v_resp := jsonb_build_object('ok',true,'replayed',false,
    'data',jsonb_build_object('diagnostic_id',p_diagnostic_id,'total',v_total,
      'semaforo',v_semaforo,'semaforo_label',v_label,'por_factor',v_por),
    'audit_ref','audit:'||v_audit);
  if v_key is not null then
    insert into public.api_idempotency(user_id,endpoint,key,request_hash,status_code,response_body,response_ref,completed_at)
    values (p_user_id,'EF-06.validate-r4',v_key,coalesce(p_request_hash,''),200,v_resp,'audit:'||v_audit,now());
  end if;
  return v_resp;
end; $$;
revoke all on function public.fn_validate_ivoh_r4_v2(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.fn_validate_ivoh_r4_v2(uuid,uuid,uuid,text,text) to service_role;

-- 6. v_ivoh_score por áreas; fallback legacy mientras no haya 44 respuestas.
create or replace view public.v_ivoh_score
with (security_invoker = true) as
with area as (
  select d.diagnostic_id, diag.index_version_id as version_id,
    round(sum(f.peso * d.calificacion),1) as ivoh,
    jsonb_object_agg(d.factor_code, d.calificacion order by d.factor_code) as serie_factores,
    jsonb_agg(jsonb_build_object('factor_code',d.factor_code,'peso',f.peso,
      'puntaje',d.calificacion,'aportacion',round(f.peso*d.calificacion,2)) order by d.factor_code) as por_factor
  from public.v_ivoh_factor_detail d
  join public.diagnostics diag on diag.id=d.diagnostic_id
  join public.ivoh_area_factors f on f.factor_code=d.factor_code
  where d.calificacion is not null
    and exists (select 1 from public.ivoh_evaluations e
                where e.diagnostic_id=d.diagnostic_id
                  and e.version_id=diag.index_version_id
                  and e.estado='validado_r4')
  group by d.diagnostic_id, diag.index_version_id
  having count(*) = 6
)
select a.*, s.nivel as semaforo, s.label as semaforo_label
from area a left join public.ivoh_semaforo s
  on a.ivoh >= s.min_total and a.ivoh <= s.max_total
union all
select l.* from public.v_ivoh_score_legacy l
where not exists (select 1 from area a where a.diagnostic_id=l.diagnostic_id);

revoke all on public.v_ivoh_score from public, anon, authenticated, service_role;
grant select on public.v_ivoh_score to authenticated, service_role;
comment on view public.v_ivoh_score is
  'U2: IVOH calculado desde las 44 respuestas por áreas; fallback a v_ivoh_score_legacy mientras no haya captura completa.';
