-- ============================================================================
-- F3-02 — EF-13 NOM-151: constancia en signatures + RPC atómica de registro.
-- Forward-only e idempotente. `docs/02` no se modifica.
-- ============================================================================

alter table public.signatures
  add column if not exists constancia_r2_key text,
  add column if not exists constancia_sha256 text,
  add column if not exists stamped_at timestamptz,
  add column if not exists timestamp_token text,
  add column if not exists nom151_version text not null default 'NOM-151-SCFI-2016';

create unique index if not exists signatures_document_nom151_key
  on public.signatures(document_id)
  where folio is not null;

create or replace function public.fn_register_nom151(
  p_user_id uuid,
  p_document_id uuid,
  p_provider text,
  p_folio text,
  p_constancia_r2_key text,
  p_constancia_sha256 text,
  p_stamped_at timestamptz,
  p_token text,
  p_idempotency_key text default null,
  p_request_hash text default null
) returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_key text := nullif(p_idempotency_key, '');
  v_existing public.api_idempotency%rowtype;
  v_doc public.documents%rowtype;
  v_profile public.profiles%rowtype;
  v_org public.organizations%rowtype;
  v_sig uuid;
  v_audit text;
  v_resp jsonb;
begin
  if p_user_id is null or p_document_id is null or p_provider is null
     or p_folio is null or p_constancia_r2_key is null
     or p_constancia_sha256 is null or p_stamped_at is null then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_NOM151', 'message', 'Datos de constancia incompletos.');
  end if;
  if p_constancia_sha256 !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_NOM151', 'message', 'Hash de constancia inválido.');
  end if;

  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('EF-13:' || p_user_id::text || ':' || v_key));
    select * into v_existing from public.api_idempotency
     where user_id = p_user_id and endpoint = 'EF-13' and key = v_key;
    if found then
      if v_existing.request_hash is distinct from coalesce(p_request_hash, '') then
        return jsonb_build_object('ok', false, 'code', 'CONFLICT_STATE', 'message', 'Idempotency-Key reutilizada con otro payload.');
      end if;
      if v_existing.response_body is not null then
        return v_existing.response_body || jsonb_build_object('replayed', true);
      end if;
    end if;
  end if;

  select * into v_doc from public.documents where id = p_document_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN_NOT_MEMBER', 'message', 'Documento inexistente o fuera del tenant.');
  end if;
  select * into v_profile from public.profiles where user_id = p_user_id;
  if not found or v_profile.organization_id is distinct from v_doc.organization_id then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN_NOT_MEMBER', 'message', 'Usuario fuera del tenant.');
  end if;
  select * into v_org from public.organizations where id = v_doc.organization_id;
  if v_doc.doc_type is distinct from 'reporte' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_NOM151', 'message', 'Solo el reporte emitido puede sellarse.');
  end if;
  if v_doc.upload_status is distinct from 'registered' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_NOM151', 'message', 'El documento no está registrado.');
  end if;
  if not exists (
    select 1 from public.diagnostics d
     where d.id = v_doc.diagnostic_id and d.estado = 'reportado'
  ) then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_NOM151', 'message', 'El diagnóstico no está reportado.');
  end if;
  if p_constancia_r2_key not like 'org/' || v_doc.organization_id::text || '/diag/' || v_doc.diagnostic_id::text || '/nom151/%' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_NOM151', 'message', 'Ruta de constancia inválida.');
  end if;
  if exists (select 1 from public.signatures where document_id = p_document_id and folio is not null) then
    return jsonb_build_object('ok', false, 'code', 'CONFLICT_STATE', 'message', 'El documento ya tiene constancia NOM-151.');
  end if;

  insert into public.signatures(
    organization_id, document_id, signer_user_id, signer_name, signer_role, signer_org,
    order_no, status, psc_provider, folio, signed_at,
    constancia_r2_key, constancia_sha256, stamped_at, timestamp_token
  ) values (
    v_doc.organization_id, p_document_id, p_user_id,
    'Firmante autorizado',
    'coordinador',
    'SRHDS',
    1, 'firmado', p_provider, p_folio, p_stamped_at,
    p_constancia_r2_key, p_constancia_sha256, p_stamped_at, p_token
  ) returning id into v_sig;

  update public.documents set folio_nom151 = p_folio where id = p_document_id;

  v_audit := public.fn_audit_write(p_user_id, 'sign', 'documents', p_document_id::text,
    jsonb_build_object('nom151_folio', p_folio, 'psc_provider', p_provider,
      'constancia_sha256', p_constancia_sha256, 'stamped_at', p_stamped_at,
      'idempotency_key', v_key));

  v_resp := jsonb_build_object('ok', true, 'replayed', false, 'data', jsonb_build_object(
    'document_id', p_document_id,
    'signature_id', v_sig,
    'folio', p_folio,
    'provider', p_provider,
    'stamped_at', p_stamped_at,
    'constancia_sha256', p_constancia_sha256,
    'audit_ref', v_audit
  ));

  if v_key is not null then
    insert into public.api_idempotency(user_id, endpoint, key, request_hash, status_code, response_body, response_ref, completed_at)
    values (p_user_id, 'EF-13', v_key, coalesce(p_request_hash, ''), 200, v_resp, 'audit:' || v_audit, now())
    on conflict (user_id, endpoint, key) do update
      set status_code = 200, response_body = excluded.response_body,
          response_ref = excluded.response_ref, completed_at = now();
  end if;
  return v_resp;
end; $$;

revoke all on function public.fn_register_nom151(uuid,uuid,text,text,text,text,timestamptz,text,text,text) from public, anon, authenticated;
grant execute on function public.fn_register_nom151(uuid,uuid,text,text,text,text,timestamptz,text,text,text) to service_role;

comment on function public.fn_register_nom151 is
  'F3-02: registra constancia NOM-151 (R2 document_id→signatures) con audit e idempotencia; service_role.';

create or replace function public.fn_reserve_nom151(
  p_user_id uuid,
  p_key text,
  p_request_hash text
) returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_row public.api_idempotency%rowtype;
  v_existed boolean;
begin
  if p_user_id is null or p_key is null or p_request_hash is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  select exists(
    select 1 from public.api_idempotency
     where user_id = p_user_id and endpoint = 'EF-13' and key = p_key
  ) into v_existed;
  insert into public.api_idempotency(user_id, endpoint, key, request_hash, status_code, completed_at)
  values (p_user_id, 'EF-13', p_key, p_request_hash, 102, null)
  on conflict (user_id, endpoint, key) do nothing;
  select * into v_row from public.api_idempotency
   where user_id = p_user_id and endpoint = 'EF-13' and key = p_key
   for update;
  if v_row.request_hash is distinct from p_request_hash then
    return jsonb_build_object('status', 'conflict');
  end if;
  if v_row.response_body is not null then
    return jsonb_build_object('status', 'replay', 'body', v_row.response_body);
  end if;
  if not v_existed then
    return jsonb_build_object('status', 'reserved');
  end if;
  if v_row.status_code = 102 and v_row.created_at < now() - interval '30 seconds' then
    update public.api_idempotency set status_code = 102, created_at = now()
     where user_id = p_user_id and endpoint = 'EF-13' and key = p_key;
    return jsonb_build_object('status', 'reserved');
  end if;
  if v_row.status_code = 102 then
    return jsonb_build_object('status', 'in_progress');
  end if;
  return jsonb_build_object('status', 'reserved');
end; $$;
revoke all on function public.fn_reserve_nom151(uuid,text,text) from public, anon, authenticated;
grant execute on function public.fn_reserve_nom151(uuid,text,text) to service_role;

create or replace function public.fn_release_nom151(p_user_id uuid, p_key text)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from public.api_idempotency
   where user_id = p_user_id and endpoint = 'EF-13' and key = p_key
     and response_body is null;
$$;
revoke all on function public.fn_release_nom151(uuid,text) from public, anon, authenticated;
grant execute on function public.fn_release_nom151(uuid,text) to service_role;
