-- ============================================================================
-- F1-12 task-187 — Reporte M9/EF-07: folio, FK, photo_log, RPC atómica.
-- Forward-only; docs/02 intacto. Base main@bf6fe6f.
-- ============================================================================

alter table public.documents add column if not exists folio text;
alter table public.documents drop constraint if exists documents_folio_key;
alter table public.documents add constraint documents_folio_key unique (folio);

do $$
begin
  if not exists (select 1 from pg_constraint where conname='diagnostics_reporte_document_id_fkey') then
    alter table public.diagnostics add constraint diagnostics_reporte_document_id_fkey
      foreign key (reporte_document_id) references public.documents(id);
  end if;
end $$;

-- photo_log: documento obligatorio del mismo diagnóstico/tenant y registrado.
create or replace function public.trg_photo_document_guard()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_diag uuid; v_org uuid; v_doc_diag uuid; v_doc_org uuid; v_doc_status text;
begin
  if new.document_id is null then raise exception 'Foto: document_id obligatorio.' using errcode='23514'; end if;
  select e.diagnostic_id,e.organization_id into v_diag,v_org from public.logbook_entries e where e.id=new.entry_id;
  if v_diag is null then raise exception 'Foto: ficha inexistente.' using errcode='42501'; end if;
  select d.diagnostic_id,d.organization_id,d.upload_status into v_doc_diag,v_doc_org,v_doc_status from public.documents d where d.id=new.document_id;
  if v_doc_diag is distinct from v_diag or v_doc_org is distinct from v_org or v_doc_status <> 'registered' then
    raise exception 'Foto: documento de otro diagnóstico/tenant.' using errcode='42501';
  end if;
  return new;
end; $$;
drop trigger if exists photo_document_guard on public.photo_log;
create trigger photo_document_guard before insert or update on public.photo_log
for each row execute function public.trg_photo_document_guard();
revoke all on function public.trg_photo_document_guard() from public,anon,authenticated;

alter table public.photo_log enable row level security;
drop policy if exists photo_log_ins on public.photo_log;
drop policy if exists photo_log_sel on public.photo_log;
create policy photo_log_sel on public.photo_log for select to authenticated
  using (exists (select 1 from public.logbook_entries e where e.id=entry_id and is_diagnostic_member(e.diagnostic_id)));
create policy photo_log_ins on public.photo_log for insert to authenticated
  with check (exists (select 1 from public.logbook_entries e where e.id=entry_id
    and is_diagnostic_member(e.diagnostic_id)
    and fn_diag_role(auth.uid(),e.diagnostic_id) in ('coordinador','equipo')));
drop policy if exists photo_log_upd on public.photo_log;
create policy photo_log_upd on public.photo_log for update to authenticated
  using (exists (select 1 from public.logbook_entries e where e.id=entry_id and fn_diag_role(auth.uid(),e.diagnostic_id) in ('coordinador','equipo')))
  with check (exists (select 1 from public.logbook_entries e where e.id=entry_id and fn_diag_role(auth.uid(),e.diagnostic_id) in ('coordinador','equipo')));

-- ---------------------------------------------------------------------------
-- fn_emit_report
-- ---------------------------------------------------------------------------
create or replace function public.fn_emit_report(
  p_user_id uuid, p_diagnostic_id uuid, p_document_id uuid,
  p_r2_key text, p_sha256 text, p_size_bytes bigint, p_folio text,
  p_idempotency_key text default null, p_request_hash text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_key text:=nullif(p_idempotency_key,''); v_existing public.api_idempotency%rowtype;
  v_role text; v_diag public.diagnostics%rowtype; v_doc public.documents%rowtype;
  v_folio text; v_faltantes text[]; v_matrix jsonb; v_required int; v_r5 int;
  v_audit text; v_resp jsonb; v_emitido timestamptz;
begin
  if p_user_id is null or p_diagnostic_id is null or p_document_id is null or p_r2_key is null
     or p_sha256 is null or p_size_bytes is null or p_folio is null then
    return jsonb_build_object('ok',false,'code','VALIDATION_PARAMETRO_REQUERIDO','message','Parámetros incompletos.');
  end if;
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('EF-07.emit-report:'||p_user_id::text||':'||v_key));
    select * into v_existing from public.api_idempotency where user_id=p_user_id and endpoint='EF-07.emit-report' and key=v_key;
    if found then
      if v_existing.request_hash is distinct from coalesce(p_request_hash,'') then
        return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Idempotency-Key reutilizada con otro payload.');
      end if;
      if v_existing.response_body is not null then return v_existing.response_body || jsonb_build_object('replayed',true); end if;
    end if;
  end if;
  select * into v_diag from public.diagnostics where id=p_diagnostic_id for update;
  if not found then return jsonb_build_object('ok',false,'code','FORBIDDEN_NOT_MEMBER','message','Diagnóstico inexistente o fuera del tenant.'); end if;
  v_role:=public.fn_diag_role(p_user_id,p_diagnostic_id);
  if v_role is null or v_role <> 'coordinador' then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_ROLE','message','Solo el coordinador emite el reporte.');
  end if;
  if not exists (select 1 from public.profiles p where p.user_id=p_user_id and p.organization_id=v_diag.organization_id) then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_NOT_MEMBER','message','El usuario no pertenece al tenant.');
  end if;
  -- Idempotencia de negocio: ya reportado (antes de estado/fase).
  if v_diag.reporte_document_id is not null or v_diag.estado='reportado' then
    select * into v_doc from public.documents where id=v_diag.reporte_document_id;
    if v_doc.id is null or v_doc.diagnostic_id is distinct from p_diagnostic_id or v_doc.organization_id is distinct from v_diag.organization_id then
      return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Reporte existente inconsistente.');
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('orden',orden,'nombre',nombre,'verificado_en',verificado_en,'ok',ok) order by orden),'[]'::jsonb)
      into v_matrix from public.fn_completeness(p_diagnostic_id);
    return jsonb_build_object('ok',true,'replayed',true,'data',jsonb_build_object(
      'diagnostic_id',p_diagnostic_id,
      'reporte',jsonb_build_object('document_id',v_doc.id,'folio',v_doc.folio,'emitido_en',v_doc.created_at,'mime',v_doc.mime,'size_bytes',v_doc.size_bytes,'sha256',v_doc.sha256),
      'matriz',v_matrix));
  end if;
  if v_diag.estado <> 'activo' or v_diag.fase_actual < 6 then
    return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','El diagnóstico no está activo en fase 6.');
  end if;
  v_folio := v_diag.folio || '-R1';
  select coalesce(jsonb_agg(jsonb_build_object('orden',orden,'nombre',nombre,'verificado_en',verificado_en,'ok',ok) order by orden),'[]'::jsonb),
         coalesce(array_agg(nombre order by orden) filter (where not ok),'{}'::text[])
    into v_matrix,v_faltantes
    from public.fn_completeness(p_diagnostic_id);
  if coalesce(array_length(v_faltantes,1),0) > 0 then
    return jsonb_build_object('ok',false,'code','GATE_REPORTE_INCOMPLETO','message','La matriz 10/10 no está completa.','details',jsonb_build_object('faltantes',to_jsonb(v_faltantes)));
  end if;
  if not exists (select 1 from public.logbook_entries le where le.diagnostic_id=p_diagnostic_id and le.clave='R5' and le.estado='cerrada') then
    return jsonb_build_object('ok',false,'code','GATE_FICHA','message','Falta la ficha R5 cerrada.');
  end if;
  if p_r2_key not like ('org/'||v_diag.organization_id::text||'/diag/'||p_diagnostic_id::text||'/%') then
    return jsonb_build_object('ok',false,'code','VALIDATION_R2_KEY','message','r2_key fuera del prefijo del diagnóstico.');
  end if;
  if p_sha256 !~ '^[0-9a-fA-F]{64}$' then
    return jsonb_build_object('ok',false,'code','VALIDATION_SHA256','message','sha256 inválido.');
  end if;
  if p_size_bytes <= 0 then
    return jsonb_build_object('ok',false,'code','VALIDATION_SIZE','message','size_bytes inválido.');
  end if;

  -- Idempotencia de negocio: ya reportado.
  if v_diag.reporte_document_id is not null or v_diag.estado='reportado' then
    select * into v_doc from public.documents where id=v_diag.reporte_document_id;
    if v_doc.id is null then
      return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Reporte existente inconsistente.');
    end if;
    v_resp:=jsonb_build_object('ok',true,'replayed',true,'data',jsonb_build_object(
      'diagnostic_id',p_diagnostic_id,
      'reporte',jsonb_build_object('document_id',v_doc.id,'folio',v_doc.folio,'emitido_en',v_doc.created_at,'mime',v_doc.mime,'size_bytes',v_doc.size_bytes,'sha256',v_doc.sha256),
      'matriz','[]'::jsonb,'replayed',true));
    return v_resp;
  end if;

  if p_document_id is null or exists (select 1 from public.documents where id=p_document_id) then
    return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','document_id ya existe.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('orden',orden,'nombre',nombre,'verificado_en',verificado_en,'ok',ok) order by orden),'[]'::jsonb),
         coalesce(array_agg(nombre order by orden) filter (where not ok),'{}'::text[])
    into v_matrix,v_faltantes
    from public.fn_completeness(p_diagnostic_id);
  select count(*) into v_required from public.completeness_items;
  if coalesce(array_length(v_faltantes,1),0) > 0 then
    return jsonb_build_object('ok',false,'code','GATE_REPORTE_INCOMPLETO','message','La matriz 10/10 no está completa.','details',jsonb_build_object('faltantes',to_jsonb(v_faltantes)));
  end if;
  if not exists (select 1 from public.logbook_entries le where le.diagnostic_id=p_diagnostic_id and le.clave='R5' and le.estado='cerrada') then
    return jsonb_build_object('ok',false,'code','GATE_FICHA','message','Falta la ficha R5 cerrada.');
  end if;

  insert into public.documents(id,organization_id,diagnostic_id,doc_type,title,r2_key,sha256,mime,size_bytes,
    exposure_level,folio,upload_status,uploaded_by)
  values (p_document_id,v_diag.organization_id,p_diagnostic_id,'reporte','Reporte de Diagnóstico',p_r2_key,p_sha256,
    'application/pdf',p_size_bytes,'restringido_nda',v_folio,'registered',p_user_id);
  v_emitido:=now();
  update public.diagnostics set estado='reportado',reporte_document_id=p_document_id where id=p_diagnostic_id;
  v_audit:=public.fn_audit_write(p_user_id,'sign','documents',p_document_id::text,
    jsonb_build_object('diagnostic_id',p_diagnostic_id,'folio',v_folio,'sha256',p_sha256,'size_bytes',p_size_bytes,'idempotency_key',v_key));
  v_resp:=jsonb_build_object('ok',true,'replayed',false,'data',jsonb_build_object(
    'diagnostic_id',p_diagnostic_id,
    'reporte',jsonb_build_object('document_id',p_document_id,'folio',v_folio,'emitido_en',v_emitido,'mime','application/pdf','size_bytes',p_size_bytes,'sha256',p_sha256),
    'matriz',v_matrix));
  if v_key is not null then
    insert into public.api_idempotency(user_id,endpoint,key,request_hash,status_code,response_body,response_ref,completed_at)
    values (p_user_id,'EF-07.emit-report',v_key,coalesce(p_request_hash,''),200,v_resp,'audit:'||v_audit,now());
  end if;
  return v_resp;
end; $$;
revoke all on function public.fn_emit_report(uuid,uuid,uuid,text,text,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.fn_emit_report(uuid,uuid,uuid,text,text,bigint,text,text,text) to service_role;
