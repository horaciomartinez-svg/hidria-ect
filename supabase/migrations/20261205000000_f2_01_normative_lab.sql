-- ============================================================================
-- F2-01 — EF-10 dictamen automatizado NOM-001/002/003 y cierre de custodia
--
-- Forward-only e idempotente. Añade límites normativos de referencia y el estado
-- por parámetro; el dictamen se calcula server-side en fn_register_lab_results.
--
-- Los valores sembrados son límites de REFERENCIA del MVP (unidades del catálogo);
-- deben validarse contra el texto vigente de cada NOM y las condiciones particulares
-- del organismo operador antes del piloto (E4). No sustituyen al laboratorio acreditado.
-- ============================================================================

create table if not exists public.normative_limits (
  id uuid primary key default uuid_generate_v4(),
  norma_ref text not null check (norma_ref in ('NOM-001','NOM-002','NOM-003')),
  param_code text not null references public.quality_parameters_catalog(code),
  limite_min numeric(14,4),
  limite_max numeric(14,4),
  unidad text not null,
  condicion text not null default 'descarga',
  fuente text not null,
  version_norma text not null default 'MVP-2026',
  dof_fecha date,
  revisado_legal boolean not null default false,
  unique (norma_ref, param_code, condicion)
);

alter table public.normative_limits enable row level security;
drop policy if exists normative_limits_sel on public.normative_limits;
create policy normative_limits_sel on public.normative_limits
  for select to authenticated using (true);
revoke all on public.normative_limits from anon, authenticated;
grant select on public.normative_limits to authenticated;
grant all on public.normative_limits to service_role;

insert into public.normative_limits
  (norma_ref, param_code, limite_min, limite_max, unidad, condicion, fuente)
values
  ('NOM-001','PH',6.0,9.0,'u.pH','cuerpo_receptor','NOM-001-SEMARNAT-2021 (referencia MVP)'),
  ('NOM-001','TEMP',null,40,'°C','cuerpo_receptor','NOM-001-SEMARNAT-2021 (referencia MVP)'),
  ('NOM-001','SST',null,40,'mg/L','cuerpo_receptor','NOM-001-SEMARNAT-2021 (referencia MVP)'),
  ('NOM-001','DBO5',null,30,'mg/L','cuerpo_receptor','NOM-001-SEMARNAT-2021 (referencia MVP)'),
  ('NOM-001','DQO',null,100,'mg/L','cuerpo_receptor','NOM-001-SEMARNAT-2021 (referencia MVP)'),
  ('NOM-001','GYA',null,15,'mg/L','cuerpo_receptor','NOM-001-SEMARNAT-2021 (referencia MVP)'),
  ('NOM-001','CF',null,1000,'NMP/100 mL','cuerpo_receptor','NOM-001-SEMARNAT-2021 (referencia MVP)'),
  ('NOM-001','HH',null,1,'HUA/L','cuerpo_receptor','NOM-001-SEMARNAT-2021 (referencia MVP)'),
  ('NOM-002','PH',6.5,9.5,'u.pH','alcantarillado','NOM-002-SEMARNAT-1996 (referencia MVP)'),
  ('NOM-002','SST',null,150,'mg/L','alcantarillado','NOM-002-SEMARNAT-1996 (referencia MVP)'),
  ('NOM-002','DBO5',null,150,'mg/L','alcantarillado','NOM-002-SEMARNAT-1996 (referencia MVP)'),
  ('NOM-002','DQO',null,300,'mg/L','alcantarillado','NOM-002-SEMARNAT-1996 (referencia MVP)'),
  ('NOM-002','GYA',null,50,'mg/L','alcantarillado','NOM-002-SEMARNAT-1996 (referencia MVP)'),
  ('NOM-003','PH',6.0,9.0,'u.pH','reuso','NOM-003-SEMARNAT-1997 (referencia MVP)'),
  ('NOM-003','SST',null,30,'mg/L','reuso','NOM-003-SEMARNAT-1997 (referencia MVP)'),
  ('NOM-003','DBO5',null,30,'mg/L','reuso','NOM-003-SEMARNAT-1997 (referencia MVP)'),
  ('NOM-003','DQO',null,60,'mg/L','reuso','NOM-003-SEMARNAT-1997 (referencia MVP)'),
  ('NOM-003','GYA',null,15,'mg/L','reuso','NOM-003-SEMARNAT-1997 (referencia MVP)'),
  ('NOM-003','CF',null,240,'NMP/100 mL','reuso','NOM-003-SEMARNAT-1997 (referencia MVP)'),
  ('NOM-003','HH',null,1,'HUA/L','reuso','NOM-003-SEMARNAT-1997 (referencia MVP)')
on conflict (norma_ref, param_code, condicion) do nothing;

alter table public.lab_results
  add column if not exists dictamen_estado text
    check (dictamen_estado in ('cumple','fuera_de_norma','no_aplica')),
  add column if not exists limite_aplicable numeric(14,4),
  add column if not exists norma_ref text;

comment on column public.lab_results.dictamen_estado is
  'F2-01: resultado por parámetro calculado contra normative_limits (no editable por cliente).';

create or replace function public.fn_register_lab_results(
  p_user_id uuid, p_sample_id uuid, p_resultados jsonb,
  p_informe_document_id uuid default null,
  p_idempotency_key text default null, p_request_hash text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_key text:=nullif(p_idempotency_key,''); v_existing public.api_idempotency%rowtype;
  v_sample public.samples%rowtype; v_diag public.diagnostics%rowtype; v_doc public.documents%rowtype;
  v_role text; v_n int; v_req text[]; v_got text[]; v_r jsonb; v_item jsonb;
  v_resp jsonb; v_audit text; v_balance uuid; v_true int; v_false int; v_noaplica int;
  v_limit public.normative_limits%rowtype; v_estado text; v_dictamen boolean; v_global text;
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
  if v_sample.dictamen_manual is not null or v_sample.estado='resultados_recibidos' then
    return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','La muestra ya tiene dictamen.');
  end if;
  if v_sample.estado not in ('colectada','enviada','en_analisis') then
    return jsonb_build_object('ok',false,'code','CONFLICT_STATE','message','Estado de muestra no permite dictamen.');
  end if;
  -- Gate duro F2-01: 3 transferencias firmadas válidas (misma condición que p4).
  if (select count(distinct ct.recorded_by) from public.custody_transfers ct
      where ct.sample_id=p_sample_id and ct.recorded_by is not null
        and ct.firma ~ '^[0-9a-f]{64}$' and ct.secuencia between 1 and 3
        and (ct.secuencia <> 3 or (ct.temperatura_recepcion is not null and ct.integridad_recipiente is true))) < 3
     or (select array_agg(ct.secuencia order by ct.secuencia) from public.custody_transfers ct
         where ct.sample_id=p_sample_id and ct.firma ~ '^[0-9a-f]{64}$') is distinct from array[1,2,3]::smallint[] then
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
    where q.code is null or coalesce(jsonb_typeof(e->'dictamen'),'null') not in ('boolean','null') or (e->>'valor') is null
      or not ((e->>'valor') ~ '^-?[0-9]+([.][0-9]+)?$') or coalesce(btrim(e->>'unidad'),'')='') then
    return jsonb_build_object('ok',false,'code','VALIDATION_RESULTADOS','message','Resultado inválido.');
  end if;
  if coalesce(v_sample.norma_ref,'') in ('NOM-001','NOM-002','NOM-003') and not v_sample.acreditacion_ema then
    return jsonb_build_object('ok',false,'code','VALIDATION_LAB_NO_ACREDITADO','message','Laboratorio sin acreditación EMA para norma oficial.');
  end if;

  for v_item in select * from jsonb_array_elements(p_resultados) loop
    v_estado:=null; v_dictamen:=null; v_limit:=null;
    if coalesce(v_sample.norma_ref,'') in ('NOM-001','NOM-002','NOM-003') then
      -- SEC-PR118-01: para NOM el dictamen es 100% server-side; el cliente no puede fijarlo.
      select * into v_limit from public.normative_limits
       where norma_ref=v_sample.norma_ref and param_code=v_item->>'param_code'
         and condicion=case v_sample.norma_ref
           when 'NOM-001' then 'cuerpo_receptor'
           when 'NOM-002' then 'alcantarillado'
           else 'reuso' end;
      if v_limit.id is null then
        v_estado := 'no_aplica';
      else
        if btrim(v_item->>'unidad') <> v_limit.unidad then
          return jsonb_build_object('ok',false,'code','VALIDATION_RESULTADOS','message','Unidad incompatible con el límite normativo.');
        end if;
        v_dictamen := (v_limit.limite_min is null or (v_item->>'valor')::numeric >= v_limit.limite_min)
          and (v_limit.limite_max is null or (v_item->>'valor')::numeric <= v_limit.limite_max);
        v_estado := case when v_dictamen then 'cumple' else 'fuera_de_norma' end;
      end if;
    elsif coalesce(jsonb_typeof(v_item->'dictamen'),'null')='boolean' then
      -- Compatibilidad F1-14 solo fuera de NOM: sin límite normativo aplicable.
      v_dictamen := (v_item->>'dictamen')::boolean;
      v_estado := case when v_dictamen then 'cumple' else 'fuera_de_norma' end;
    else
      v_estado := 'no_aplica';
    end if;
    insert into public.lab_results(sample_id,param_code,valor,unidad,metodo,informe_document_id,dictamen,dictamen_estado,limite_aplicable,norma_ref,created_by)
    values (p_sample_id,v_item->>'param_code',(v_item->>'valor')::numeric,v_item->>'unidad',nullif(v_item->>'metodo',''),
      p_informe_document_id,v_dictamen,v_estado,v_limit.limite_max,v_sample.norma_ref,p_user_id);
  end loop;

  select count(*) filter (where dictamen is true), count(*) filter (where dictamen is false),
         count(*) filter (where dictamen_estado='no_aplica')
    into v_true,v_false,v_noaplica from public.lab_results where sample_id=p_sample_id;
  v_global:=case
    when v_true>0 and v_false>0 then 'parcial'
    when v_false>0 then 'no_cumple'
    when v_true>0 and v_noaplica>0 then 'parcial'
    when v_true>0 then 'cumple'
    else 'parcial' end;
  update public.samples set estado='resultados_recibidos',dictamen_manual=v_global,dictaminado_en=now(),dictaminado_por=p_user_id
   where id=p_sample_id;
  select id into v_balance from public.water_balances where diagnostic_id=v_sample.diagnostic_id and estado='validado_r3' order by version desc limit 1;
  if v_balance is not null then
    insert into public.quality_parameters(balance_id,param_code,valor,unidad,dictamen,limite_aplicable,norma_ref,lab_result_id)
      select v_balance,lr.param_code,lr.valor,lr.unidad,lr.dictamen,lr.limite_aplicable,lr.norma_ref,lr.id from public.lab_results lr where lr.sample_id=p_sample_id
      on conflict (balance_id,param_code) do update set valor=excluded.valor,unidad=excluded.unidad,dictamen=excluded.dictamen,
        limite_aplicable=excluded.limite_aplicable,norma_ref=excluded.norma_ref,lab_result_id=excluded.lab_result_id;
  end if;
  v_audit:=public.fn_audit_write(p_user_id,'approve','samples',p_sample_id::text,
    jsonb_build_object('diagnostic_id',v_sample.diagnostic_id,'dictamen_manual',v_global,'params',v_got,'idempotency_key',v_key));
  select jsonb_agg(jsonb_build_object('param_code',param_code,'dictamen',dictamen,'estado',dictamen_estado,
    'limite_aplicable',limite_aplicable,'norma_ref',norma_ref) order by param_code) into v_r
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
