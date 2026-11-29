-- F1-15 task-229 — alternativas R4: validación, RLS, inmutabilidad, RPC y p9.
alter table public.alternatives add column if not exists validado_por uuid references public.profiles(user_id);
alter table public.alternatives add column if not exists validado_en timestamptz;
update public.alternatives set validado_en=created_at where validado_r4 and validado_en is null;

create or replace function public.trg_alternatives_guard()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_diag uuid; v_validated boolean;
begin
  v_diag := coalesce(new.diagnostic_id, old.diagnostic_id);
  if auth.uid() is not null and coalesce(current_setting('app.alternatives_validation',true),'') <> '1' then
    select exists(select 1 from public.alternatives a where a.diagnostic_id=v_diag and a.validado_r4) into v_validated;
    if v_validated then raise exception 'Alternativas: cartera ya validada.' using errcode='42501'; end if;
    if tg_op='INSERT' and (new.validado_r4 or new.validado_por is not null or new.validado_en is not null) then
      raise exception 'Alternativas: validación solo por RPC.' using errcode='42501';
    end if;
    if tg_op='UPDATE' and (new.validado_r4 is distinct from old.validado_r4
      or new.validado_por is distinct from old.validado_por
      or new.validado_en is distinct from old.validado_en) then
      raise exception 'Alternativas: validación solo por RPC.' using errcode='42501';
    end if;
    if old.validado_r4 then raise exception 'Alternativas: validadas inmutables.' using errcode='42501'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists alternatives_guard on public.alternatives;
create trigger alternatives_guard before insert or update or delete on public.alternatives
for each row execute function public.trg_alternatives_guard();
revoke all on function public.trg_alternatives_guard() from public,anon,authenticated;

drop policy if exists alternatives_ins on public.alternatives;
drop policy if exists alternatives_upd on public.alternatives;
drop policy if exists alternatives_del on public.alternatives;
create policy alternatives_ins on public.alternatives for insert to authenticated with check (
  is_diagnostic_member(diagnostic_id) and my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
  and not exists (select 1 from public.alternatives a where a.diagnostic_id=diagnostic_id and a.validado_r4));
create policy alternatives_upd on public.alternatives for update to authenticated using (
  is_diagnostic_member(diagnostic_id) and my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
  and not exists (select 1 from public.alternatives a where a.diagnostic_id=diagnostic_id and a.validado_r4))
  with check (is_diagnostic_member(diagnostic_id) and my_diagnostic_role(diagnostic_id) in ('coordinador','equipo'));
create policy alternatives_del on public.alternatives for delete to authenticated using (
  is_diagnostic_member(diagnostic_id) and my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
  and not exists (select 1 from public.alternatives a where a.diagnostic_id=diagnostic_id and a.validado_r4));

create or replace function public.fn_validate_alternatives_r4(
  p_diagnostic_id uuid, p_idempotency_key text default null, p_request_hash text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_key text:=nullif(p_idempotency_key,''); v_existing public.api_idempotency%rowtype;
  v_diag public.diagnostics%rowtype; v_n int; v_bad int; v_validated int; v_bhe uuid; v_audit text; v_resp jsonb; v_nombre text;
begin
  if p_diagnostic_id is null then return jsonb_build_object('ok',false,'code','VALIDATION_PARAMETRO_REQUERIDO','message','diagnóstico requerido.'); end if;
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('EF-15.validate-r4:'||auth.uid()::text||':'||v_key));
    select * into v_existing from public.api_idempotency where user_id=auth.uid() and endpoint='EF-15.validate-r4' and key=v_key;
    if found then
      if v_existing.request_hash is distinct from coalesce(p_request_hash,'') then return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Idempotency-Key con otro payload.'); end if;
      if v_existing.response_body is not null then return v_existing.response_body || jsonb_build_object('replayed',true); end if;
    end if;
  end if;
  select * into v_diag from public.diagnostics where id=p_diagnostic_id for update;
  if not found then return jsonb_build_object('ok',false,'code','FORBIDDEN_NOT_MEMBER','message','Diagnóstico inexistente.'); end if;
  if public.fn_diag_role(auth.uid(),p_diagnostic_id) is distinct from 'coordinador' then
    return jsonb_build_object('ok',false,'code','FORBIDDEN_ROLE','message','Solo coordinador valida R4.');
  end if;
  if v_diag.estado <> 'activo' or v_diag.fase_actual < 4 then return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Diagnóstico no activo/fase 4.'); end if;
  select id into v_bhe from public.water_balances where diagnostic_id=p_diagnostic_id and estado='validado_r3' order by version desc limit 1;
  if v_bhe is null then return jsonb_build_object('ok',false,'code','GATE_BHE_R3','message','Falta BHE validado R3.'); end if;
  if not exists (select 1 from public.logbook_entries le where le.diagnostic_id=p_diagnostic_id and le.clave='R4' and le.estado='cerrada') then
    return jsonb_build_object('ok',false,'code','GATE_FICHA','message','Falta ficha R4 cerrada.');
  end if;
  select count(*), count(*) filter (where validado_r4) into v_n,v_validated from public.alternatives where diagnostic_id=p_diagnostic_id;
  if v_n=0 then return jsonb_build_object('ok',false,'code','VALIDATION_ALTERNATIVAS','message','Sin alternativas.'); end if;
  if v_validated > 0 then
    if v_validated = v_n then
      select validado_en, validado_por into v_diag.updated_at, v_diag.created_at from public.alternatives where diagnostic_id=p_diagnostic_id order by validado_en desc limit 1;
      return jsonb_build_object('ok',true,'replayed',true,'data',jsonb_build_object('diagnostic_id',p_diagnostic_id,'validadas',v_n,'validado_en',(select max(validado_en) from public.alternatives where diagnostic_id=p_diagnostic_id)));
    end if;
    return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Cartera parcialmente validada.');
  end if;
  select count(*) into v_bad from public.alternatives where diagnostic_id=p_diagnostic_id and (
    jerarquia not between 1 and 5 or btrim(descripcion)='' or jsonb_typeof(factores_mejora)<>'array'
    or jsonb_array_length(factores_mejora)=0 or prioridad not in ('alta','media','baja') or not verificado_v3
    or (ahorro_m3_anio is not null and ahorro_m3_anio<0) or (capex is not null and capex<0) or (retorno_simple is not null and retorno_simple<0));
  if v_bad > 0 then return jsonb_build_object('ok',false,'code','VALIDATION_ALTERNATIVAS','message','Alternativas incompletas.'); end if;
  perform set_config('app.alternatives_validation','1',true);
  update public.alternatives set validado_r4=true, validado_por=auth.uid(), validado_en=now() where diagnostic_id=p_diagnostic_id;
  perform set_config('app.alternatives_validation','0',true);
  select full_name into v_nombre from public.profiles where user_id=auth.uid();
  v_audit:=public.fn_audit_write(auth.uid(),'approve','alternatives',p_diagnostic_id::text,jsonb_build_object('diagnostic_id',p_diagnostic_id,'validadas',v_n,'validado_en',now()));
  v_resp:=jsonb_build_object('ok',true,'replayed',false,'data',jsonb_build_object('diagnostic_id',p_diagnostic_id,'validadas',v_n,'validado_en',now()));
  if v_key is not null then
    insert into public.api_idempotency(user_id,endpoint,key,request_hash,status_code,response_body,response_ref,completed_at)
    values (auth.uid(),'EF-15.validate-r4',v_key,coalesce(p_request_hash,''),200,v_resp,'audit:'||v_audit,now());
  end if;
  return v_resp;
end; $$;
revoke all on function public.fn_validate_alternatives_r4(uuid,text,text) from public,anon;
grant execute on function public.fn_validate_alternatives_r4(uuid,text,text) to authenticated;

create or replace view public.v_diagnostic_completeness with (security_invoker = true) as
select d.id as diagnostic_id,
  (select bool_and(i.estado='validado_r1') from public.document_checklist_items i where i.diagnostic_id=d.id) as p1_documentos,
  d.cat_estado='validado_r2' as p2_cat,
  (select bool_and(a.verificado_v1) from public.iih_assets a where a.diagnostic_id=d.id) as p3_iih,
  (exists (select 1 from public.samples s where s.diagnostic_id=d.id
    and (select count(distinct ct.recorded_by) from public.custody_transfers ct where ct.sample_id=s.id and ct.recorded_by is not null and ct.firma ~ '^[0-9a-f]{64}$' and ct.secuencia between 1 and 3 and (ct.secuencia <> 3 or (ct.temperatura_recepcion is not null and ct.integridad_recipiente is true)))=3
    and (select count(distinct ct.recorded_by) from public.custody_transfers ct where ct.sample_id=s.id and ct.recorded_by is not null)=3)) as p4_custodia,
  (select bool_and(wb.estado='validado_r3') from public.water_balances wb where wb.diagnostic_id=d.id) as p5_bhe,
  (exists (select 1 from public.lab_results lr join public.samples s on s.id=lr.sample_id where s.diagnostic_id=d.id and lr.dictamen is not null)) as p6_lab,
  (select count(distinct le.clave)=8 and bool_and(le.estado='cerrada') and count(*) filter (where le.estado in ('abierta','en_revision'))=0 from public.logbook_entries le where le.diagnostic_id=d.id and le.clave in ('V1','V2','V3','R1','R2','R3','R4','R5')) as p7_bitacoras,
  (select count(distinct e.factor_code)=6 from public.ivoh_evaluations e join public.ivoh_factors f on f.version_id=e.version_id and f.factor_code=e.factor_code where e.diagnostic_id=d.id and e.version_id=d.index_version_id and e.estado='validado_r4') as p8_ivoh,
  (select count(*)>=1 and bool_and(validado_r4) from public.alternatives a where a.diagnostic_id=d.id) as p9_alternativas,
  ((select count(*) from public.photo_log p join public.logbook_entries le on le.id=p.entry_id where le.diagnostic_id=d.id)>=8) as p10_fotos
from public.diagnostics d;
