-- ============================================================================
-- F1-14 task-214 — M7 laboratorio/dictamen: trazabilidad, append-only, RLS, RPC.
-- Forward-only; docs/02 intacto. Base main@15fb80f (BD=47).
-- ============================================================================

alter table public.lab_results add column if not exists id uuid default uuid_generate_v4();
alter table public.lab_results add column if not exists created_by uuid references public.profiles(user_id);
alter table public.lab_results add column if not exists created_at timestamptz not null default now();
create unique index if not exists lab_results_id_uk on public.lab_results(id);
do $$ begin
  if not exists (select 1 from pg_constraint where conname='quality_parameters_lab_result_id_fkey') then
    alter table public.quality_parameters add constraint quality_parameters_lab_result_id_fkey
      foreign key (lab_result_id) references public.lab_results(id);
  end if;
end $$;

alter table public.samples add column if not exists dictamen_manual text
  check (dictamen_manual in ('cumple','parcial','no_cumple'));
alter table public.samples add column if not exists dictaminado_en timestamptz;
alter table public.samples add column if not exists dictaminado_por uuid references public.profiles(user_id);

create or replace function public.trg_lab_results_append_only()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then
    raise exception 'Resultados de laboratorio: append-only; use EF-10.' using errcode='42501';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists lab_results_append_only on public.lab_results;
create trigger lab_results_append_only before insert or update or delete on public.lab_results
for each row execute function public.trg_lab_results_append_only();
revoke all on function public.trg_lab_results_append_only() from public,anon,authenticated;

drop policy if exists lab_results_ins on public.lab_results;
drop policy if exists lab_results_upd on public.lab_results;
drop policy if exists lab_results_del on public.lab_results;
create policy lab_results_upd on public.lab_results for update to authenticated using (exists (select 1 from public.samples s where s.id=sample_id and is_diagnostic_member(s.diagnostic_id))) with check (exists (select 1 from public.samples s where s.id=sample_id and is_diagnostic_member(s.diagnostic_id)));
create policy lab_results_del on public.lab_results for delete to authenticated using (exists (select 1 from public.samples s where s.id=sample_id and is_diagnostic_member(s.diagnostic_id)));

create or replace function public.fn_register_lab_results(
  p_user_id uuid, p_sample_id uuid, p_resultados jsonb,
  p_informe_document_id uuid default null,
  p_idempotency_key text default null, p_request_hash text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_key text:=nullif(p_idempotency_key,''); v_existing public.api_idempotency%rowtype;
  v_sample public.samples%rowtype; v_diag public.diagnostics%rowtype; v_doc public.documents%rowtype;
  v_role text; v_global text; v_n int; v_req text[]; v_got text[]; v_r jsonb; v_item jsonb;
  v_resp jsonb; v_audit text; v_balance uuid; v_true int; v_false int;
begin
  if p_user_id is null or p_sample_id is null or p_resultados is null or jsonb_typeof(p_resultados)<>'array' then
    return jsonb_build_object('ok',false,'code','VALIDATION_PARAMETRO_REQUERIDO','message','Parámetros incompletos.');
  end if;
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('EF-10.dictamen:'||p_user_id::text||':'||v_key));
    select * into v_existing from public.api_idempotency where user_id=p_user_id and endpoint='EF-10.dictamen' and key=v_key;
    if found then
      if v_existing.request_hash is distinct from coalesce(p_request_hash,'') then
        return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Idempotency-Key reutilizada con otro payload.');
      end if;
      if v_existing.response_body is not null then return v_existing.response_body || jsonb_build_object('replayed',true); end if;
    end if;
  end if;
  select * into v_sample from public.samples where id=p_sample_id for update;
  if not found then return jsonb_build_object('ok',false,'code','FORBIDDEN_NOT_MEMBER','message','Muestra inexistente o fuera del tenant.'); end if;
  select * into v_diag from public.diagnostics where id=v_sample.diagnostic_id;
  v_role:=public.fn_diag_role(p_user_id,v_sample.diagnostic_id);
  if v_role is null or v_role not in ('coordinador','equipo') then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_ROLE','message','Solo coordinador/equipo registra resultados.');
  end if;
  if not exists (select 1 from public.profiles p where p.user_id=p_user_id and p.organization_id=v_diag.organization_id) then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_NOT_MEMBER','message','Usuario fuera del tenant.');
  end if;
  if (select count(distinct ct.recorded_by) from public.custody_transfers ct
      where ct.sample_id=p_sample_id and ct.recorded_by is not null
        and ct.firma ~ '^[0-9a-f]{64}$' and ct.secuencia between 1 and 3
        and (ct.secuencia <> 3 or (ct.temperatura_recepcion is not null and ct.integridad_recipiente is true))) < 3 then
    return jsonb_build_object('ok',false,'code','GATE_CUSTODIA','message','Se requieren 3 transferencias firmadas válidas.');
  end if;
  if p_informe_document_id is not null then
    select * into v_doc from public.documents where id=p_informe_document_id;
    if v_doc.id is null or v_doc.diagnostic_id is distinct from v_sample.diagnostic_id
       or v_doc.organization_id is distinct from v_sample.organization_id or v_doc.upload_status <> 'registered' then
      return jsonb_build_object('ok',false,'code','VALIDATION_INFORME','message','Informe inválido o de otro diagnóstico.');
    end if;
  end if;
  select array_agg(value) into v_req from jsonb_array_elements_text(v_sample.params_solicitados) x(value);
  select array_agg(value) into v_got from (select distinct e->>'param_code' value from jsonb_array_elements(p_resultados) e) q;
  if coalesce(array_length(v_got,1),0)=0 or (select count(*) from jsonb_array_elements(p_resultados)) <> array_length(v_got,1)
     or not (v_got @> v_req) or not (v_req @> v_got) then
    return jsonb_build_object('ok',false,'code','VALIDATION_RESULTADOS','message','Debe enviar exactamente todos los params_solicitados sin duplicados.');
  end if;
  if exists (select 1 from jsonb_array_elements(p_resultados) e
    left join public.quality_parameters_catalog q on q.code=e->>'param_code'
    where q.code is null or coalesce(jsonb_typeof(e->'dictamen'),'null')<>'boolean' or (e->>'valor') is null
      or not ((e->>'valor') ~ '^-?[0-9]+([.][0-9]+)?$') or coalesce(btrim(e->>'unidad'),'')='') then
    return jsonb_build_object('ok',false,'code','VALIDATION_RESULTADOS','message','Resultado inválido.');
  end if;
  if coalesce(v_sample.norma_ref,'') in ('NOM-001','NOM-002','NOM-003') and not v_sample.acreditacion_ema then
    return jsonb_build_object('ok',false,'code','VALIDATION_LAB_NO_ACREDITADO','message','Laboratorio sin acreditación EMA para norma oficial.');
  end if;
  if v_sample.dictamen_manual is not null or v_sample.estado='resultados_recibidos' then
    return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','La muestra ya tiene dictamen.');
  end if;
  if v_sample.estado not in ('colectada','enviada','en_analisis') then
    return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Estado de muestra no permite dictamen.');
  end if;
  for v_item in select * from jsonb_array_elements(p_resultados) loop
    insert into public.lab_results(sample_id,param_code,valor,unidad,metodo,informe_document_id,dictamen,created_by)
    values (p_sample_id,v_item->>'param_code',(v_item->>'valor')::numeric,v_item->>'unidad',nullif(v_item->>'metodo',''),
      p_informe_document_id,(v_item->>'dictamen')::boolean,p_user_id);
  end loop;
  select count(*) filter (where dictamen is true), count(*) filter (where dictamen is false)
    into v_true,v_false from public.lab_results where sample_id=p_sample_id;
  v_global:=case when v_true>0 and v_false=0 then 'cumple' when v_false>0 and v_true=0 then 'no_cumple' else 'parcial' end;
  update public.samples set estado='resultados_recibidos',dictamen_manual=v_global,dictaminado_en=now(),dictaminado_por=p_user_id
   where id=p_sample_id;
  select id into v_balance from public.water_balances where diagnostic_id=v_sample.diagnostic_id order by version desc limit 1;
  if v_balance is not null then
    update public.quality_parameters qp set valor=lr.valor,dictamen=lr.dictamen,lab_result_id=lr.id
      from public.lab_results lr where lr.sample_id=p_sample_id and qp.balance_id=v_balance and qp.param_code=lr.param_code;
  end if;
  v_audit:=public.fn_audit_write(p_user_id,'approve','samples',p_sample_id::text,
    jsonb_build_object('diagnostic_id',v_sample.diagnostic_id,'dictamen_manual',v_global,'params',v_got,'idempotency_key',v_key));
  select jsonb_agg(jsonb_build_object('param_code',param_code,'dictamen',dictamen) order by param_code) into v_r
    from public.lab_results where sample_id=p_sample_id;
  v_resp:=jsonb_build_object('ok',true,'replayed',false,'data',jsonb_build_object(
    'sample_id',p_sample_id,'estado','resultados_recibidos','dictamen_manual',v_global,'dictamenes',v_r));
  if v_key is not null then
    insert into public.api_idempotency(user_id,endpoint,key,request_hash,status_code,response_body,response_ref,completed_at)
    values (p_user_id,'EF-10.dictamen',v_key,coalesce(p_request_hash,''),200,v_resp,'audit:'||v_audit,now());
  end if;
  return v_resp;
end; $$;
revoke all on function public.fn_register_lab_results(uuid,uuid,jsonb,uuid,text,text) from public,anon,authenticated;
grant execute on function public.fn_register_lab_results(uuid,uuid,jsonb,uuid,text,text) to service_role;
