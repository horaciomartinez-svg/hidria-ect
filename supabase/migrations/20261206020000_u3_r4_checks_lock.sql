-- ============================================================================
-- U3 — Candado server-side de ivoh_r4_checks y RPC de marcado con auditoría.
-- Migración 59. Forward-only e idempotente. NO modifica docs/02 ni NOM151.
-- ============================================================================

-- 1. Trigger: una vez que el diagnóstico tiene acta R4 validada, los checks
--    de coherencia son inmutables para cualquier rol (authenticated/service_role).
create or replace function public.trg_ivoh_r4_checks_lock()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_diagnostic uuid := coalesce(new.diagnostic_id, old.diagnostic_id);
begin
  if exists (
    select 1 from public.ivoh_evaluations e
    where e.diagnostic_id = v_diagnostic
      and e.estado = 'validado_r4'
  ) then
    raise exception 'IVOH: los checks R4 están bloqueados tras el acta validada.' using errcode='42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $$;

drop trigger if exists ivoh_r4_checks_lock on public.ivoh_r4_checks;
create trigger ivoh_r4_checks_lock
  before insert or update or delete on public.ivoh_r4_checks
  for each row execute function public.trg_ivoh_r4_checks_lock();
revoke all on function public.trg_ivoh_r4_checks_lock() from public, anon, authenticated;

-- 2. Policies defensa en profundidad (RLS por tenant/rol + no-R4).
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

drop policy if exists ivoh_r4_checks_del on public.ivoh_r4_checks;
create policy ivoh_r4_checks_del on public.ivoh_r4_checks
  for delete to authenticated
  using (
    public.is_tenant_member(
      (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
    )
    and public.my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')

  );

-- 3. RPC de marcado server-side con tenant/rol, autoría y auditoría.
create or replace function public.fn_mark_ivoh_check(
  p_diagnostic_id uuid,
  p_check_code text,
  p_note text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_diag public.diagnostics%rowtype;
  v_checked_by uuid;
  v_checked_at timestamptz;
  v_audit text;
begin
  if v_uid is null then
    return jsonb_build_object('ok',false,'code','AUTH_INVALID','message','Sesión no autenticada.');
  end if;
  if p_diagnostic_id is null or p_check_code not in (
    'coherencia_puntaje_rubrica','contradicciones_entre_preguntas',
    'coincidencia_traslado','consistencia_ivoh_perfil','datos_generales'
  ) then
    return jsonb_build_object('ok',false,'code','VALIDATION_PARAMETRO_REQUERIDO','message','Diagnóstico/check inválido.');
  end if;
  v_role := public.fn_diag_role(v_uid, p_diagnostic_id);
  if v_role is null or v_role not in ('coordinador','equipo') then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_ROLE','message','Solo coordinador/equipo marca verificaciones R4.');
  end if;
  select * into v_diag from public.diagnostics where id=p_diagnostic_id;
  if not found or v_diag.estado <> 'activo'
     or not exists (select 1 from public.profiles p where p.user_id=v_uid and p.organization_id=v_diag.organization_id) then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_NOT_MEMBER','message','Diagnóstico/tenant inválido.');
  end if;
  if exists (select 1 from public.ivoh_evaluations e
             where e.diagnostic_id=p_diagnostic_id and e.estado='validado_r4') then
    return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','El acta R4 ya está validada; los checks son inmutables.');
  end if;

  insert into public.ivoh_r4_checks (diagnostic_id, check_code, checked_by, checked_at, note)
  values (p_diagnostic_id, p_check_code, v_uid, now(), nullif(left(btrim(coalesce(p_note,'')),500),''))
  on conflict (diagnostic_id, check_code) do update
    set checked_by = v_uid, checked_at = now(), note = excluded.note
  returning checked_by, checked_at into v_checked_by, v_checked_at;

  v_audit := public.fn_audit_write(v_uid,'update','ivoh_r4_checks',p_diagnostic_id::text,
    jsonb_build_object('check_code',p_check_code));
  return jsonb_build_object('ok',true,'data',jsonb_build_object(
    'diagnostic_id',p_diagnostic_id,'check_code',p_check_code,'checked_by',v_checked_by,'checked_at',v_checked_at),
    'audit_ref','audit:'||v_audit);
end; $$;
revoke all on function public.fn_mark_ivoh_check(uuid,text,text) from public, anon;
grant execute on function public.fn_mark_ivoh_check(uuid,text,text) to authenticated, service_role;
comment on function public.fn_mark_ivoh_check(uuid,text,text) is
  'U3: marca una verificación de la Tabla 12 con autoría/auditoría; bloqueada si el acta R4 ya está validada.';
