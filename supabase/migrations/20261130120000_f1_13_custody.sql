-- ============================================================================
-- F1-13 task-203 — M7 muestras/custodia: folio, secuencia, RLS, audit y p4.
-- Forward-only; docs/02 intacto. Base main@7729fea.
-- ============================================================================

alter table public.custody_transfers add column if not exists recorded_by uuid;

create or replace function public.trg_sample_guard()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_org uuid; v_folio text; v_n int; v_item jsonb;
begin
  if auth.uid() is not null and (not public.is_diagnostic_member(new.diagnostic_id) or public.my_diagnostic_role(new.diagnostic_id) not in ('coordinador','equipo')) then
    raise exception 'Muestra: rol/membresia insuficiente.' using errcode='42501';
  end if;
  if tg_op='INSERT' then
    select d.organization_id,d.folio into v_org,v_folio from public.diagnostics d where d.id=new.diagnostic_id;
    if v_org is null then raise exception 'Muestra: diagnóstico inexistente.' using errcode='42501'; end if;
    new.organization_id:=v_org;
    if auth.uid() is not null then
      perform pg_advisory_xact_lock(hashtext('sample-folio:'||new.diagnostic_id::text));
      select count(*)+1 into v_n from public.samples where diagnostic_id=new.diagnostic_id;
      new.codigo:=v_folio||'-M'||lpad(v_n::text,2,'0');
    end if;
    if new.codigo is null or btrim(new.codigo)='' then
      select count(*)+1 into v_n from public.samples where diagnostic_id=new.diagnostic_id;
      new.codigo:=v_folio||'-M'||lpad(v_n::text,2,'0');
    end if;
    if auth.uid() is not null then new.colecta_ts:=now(); else new.colecta_ts:=coalesce(new.colecta_ts,now()); end if;
    new.estado:='planificada';
  else
    if new.codigo is distinct from old.codigo or new.organization_id is distinct from old.organization_id
       or new.diagnostic_id is distinct from old.diagnostic_id or new.colecta_ts is distinct from old.colecta_ts then
      raise exception 'Muestra: codigo/org/diagnostico/colecta_ts inmutables.' using errcode='42501';
    end if;
    if auth.uid() is not null and new.estado is distinct from old.estado
       and coalesce(current_setting('app.custody_trigger',true),'') <> '1' then
      raise exception 'Muestra: estado solo por trigger de custodia.' using errcode='42501';
    end if;
    if auth.uid() is not null and new.codigo is distinct from old.codigo then
      raise exception 'Muestra: codigo inmutable.' using errcode='42501';
    end if;
  end if;
  if auth.uid() is not null and new.tipo_muestra='compuesta' and (new.n_simples is null or new.n_simples<=0) then
    raise exception 'Muestra: n_simples obligatorio en compuesta.' using errcode='23514';
  end if;
  if auth.uid() is not null and new.tipo_muestra='simple' and new.n_simples is not null then
    raise exception 'Muestra: n_simples debe ser null en simple.' using errcode='23514';
  end if;
  if auth.uid() is not null and (new.params_solicitados is null or jsonb_typeof(new.params_solicitados)<>'array' or jsonb_array_length(new.params_solicitados)=0) then
    raise exception 'Muestra: params_solicitados obligatorio.' using errcode='23514';
  end if;
  if auth.uid() is not null and exists (select 1 from jsonb_array_elements_text(new.params_solicitados) p
             where not exists (select 1 from public.quality_parameters_catalog q where q.code=p.value)) then
    raise exception 'Muestra: parametro no está en catálogo.' using errcode='23514';
  end if;
  return new;
end; $$;
drop trigger if exists sample_guard on public.samples;
create trigger sample_guard before insert or update on public.samples
for each row execute function public.trg_sample_guard();
revoke all on function public.trg_sample_guard() from public,anon,authenticated;

create or replace function public.trg_custody_sequence()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_sample public.samples%rowtype; v_next int; v_expected text;
begin
  select * into v_sample from public.samples where id=new.sample_id for update;
  if not found then raise exception 'Custodia: muestra inexistente.' using errcode='42501'; end if;
  select coalesce(max(secuencia),0)+1 into v_next from public.custody_transfers where sample_id=new.sample_id;
  if new.secuencia <> v_next then raise exception 'Custodia: secuencia fuera de orden (esperada %).',v_next using errcode='42501'; end if;
  if new.secuencia < 1 or new.secuencia > 3 then raise exception 'Custodia: secuencia inválida.' using errcode='23514'; end if;
  v_expected := case new.secuencia when 1 then 'muestreo' when 2 then 'entrega' when 3 then 'recepcion' end;
  if new.etapa <> v_expected then raise exception 'Custodia: etapa no corresponde a la secuencia.' using errcode='23514'; end if;
  if auth.uid() is not null and (new.firma is null or btrim(new.firma)='') then raise exception 'Custodia: firma obligatoria.' using errcode='23514'; end if;
  new.ts:=now();
  if auth.uid() is not null and new.secuencia=3 and new.temperatura_recepcion is null then raise exception 'Custodia: temperatura de recepción obligatoria.' using errcode='23514'; end if;
  if new.secuencia=3 and new.integridad_recipiente is null then new.integridad_recipiente:=true; end if;
  if auth.uid() is not null then new.recorded_by:=auth.uid(); end if;
  perform set_config('app.custody_trigger','1',true);
  if new.secuencia=1 then update public.samples set estado='colectada' where id=new.sample_id;
  elsif new.secuencia=3 then update public.samples set estado='enviada' where id=new.sample_id; end if;
  perform set_config('app.custody_trigger','0',true);
  return new;
end; $$;
drop trigger if exists custody_sequence on public.custody_transfers;
create trigger custody_sequence before insert on public.custody_transfers
for each row execute function public.trg_custody_sequence();
revoke all on function public.trg_custody_sequence() from public,anon,authenticated;

create or replace function public.trg_custody_immutable()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then
    raise exception 'Custodia: append-only; UPDATE/DELETE prohibido.' using errcode='42501';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists custody_immutable on public.custody_transfers;
create trigger custody_immutable before update or delete on public.custody_transfers
for each row execute function public.trg_custody_immutable();
revoke all on function public.trg_custody_immutable() from public,anon,authenticated;

create or replace function public.trg_sample_delete_guard()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if exists (select 1 from public.custody_transfers ct where ct.sample_id=old.id)
     or exists (select 1 from public.lab_results lr where lr.sample_id=old.id) then
    raise exception 'Muestra: no se elimina con transferencias/resultados.' using errcode='42501';
  end if;
  return old;
end; $$;
drop trigger if exists sample_delete_guard on public.samples;
create trigger sample_delete_guard before delete on public.samples
for each row execute function public.trg_sample_delete_guard();
revoke all on function public.trg_sample_delete_guard() from public,anon,authenticated;

create or replace function public.trg_sample_audit()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if auth.uid() is not null then
    perform public.fn_audit_write(auth.uid(),'create','samples',new.id::text,
      jsonb_build_object('codigo',new.codigo,'diagnostic_id',new.diagnostic_id,'estado',new.estado));
  end if;
  return new;
end; $$;
drop trigger if exists sample_audit on public.samples;
create trigger sample_audit after insert on public.samples for each row execute function public.trg_sample_audit();
revoke all on function public.trg_sample_audit() from public,anon,authenticated;

create or replace function public.trg_custody_audit()
returns trigger language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_prev text;
begin
  select encode(digest(coalesce(ct.firma,'')||ct.ts::text,'sha256'),'hex') into v_prev
   from public.custody_transfers ct where ct.sample_id=new.sample_id and ct.secuencia < new.secuencia order by ct.secuencia desc limit 1;
  if auth.uid() is not null then
    perform public.fn_audit_write(auth.uid(),'sign','custody_transfers',new.sample_id::text,
      jsonb_build_object('sample_id',new.sample_id,'secuencia',new.secuencia,'etapa',new.etapa,
        'person_name',new.person_name,'recorded_by',new.recorded_by,'firma_hash',encode(digest(coalesce(new.firma,''),'sha256'),'hex'),'prev_hash',v_prev));
  end if;
  return new;
end; $$;
drop trigger if exists custody_audit on public.custody_transfers;
create trigger custody_audit after insert on public.custody_transfers for each row execute function public.trg_custody_audit();
revoke all on function public.trg_custody_audit() from public,anon,authenticated;

-- RLS muestras/custodia
alter table public.samples enable row level security;
drop policy if exists samples_write on public.samples;
drop policy if exists samples_sel on public.samples;
drop policy if exists samples_ins on public.samples;
drop policy if exists samples_upd on public.samples;
create policy samples_sel on public.samples for select to authenticated using (is_diagnostic_member(diagnostic_id));
create policy samples_ins on public.samples for insert to authenticated with check (is_diagnostic_member(diagnostic_id) and my_diagnostic_role(diagnostic_id) in ('coordinador','equipo'));
create policy samples_upd on public.samples for update to authenticated using (is_diagnostic_member(diagnostic_id) and my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')) with check (is_diagnostic_member(diagnostic_id) and my_diagnostic_role(diagnostic_id) in ('coordinador','equipo'));
drop policy if exists custody_transfers_ins on public.custody_transfers;
drop policy if exists custody_transfers_upd on public.custody_transfers;
create policy custody_transfers_ins on public.custody_transfers for insert to authenticated with check (
  exists (select 1 from public.samples s where s.id=sample_id and is_diagnostic_member(s.diagnostic_id)
    and my_diagnostic_role(s.diagnostic_id) in ('coordinador','equipo')));
drop policy if exists custody_transfers_upd on public.custody_transfers;
create policy custody_transfers_upd on public.custody_transfers for update to authenticated using (exists (select 1 from public.samples s where s.id=sample_id and is_diagnostic_member(s.diagnostic_id))) with check (exists (select 1 from public.samples s where s.id=sample_id and is_diagnostic_member(s.diagnostic_id)));
drop policy if exists custody_transfers_del on public.custody_transfers;
create policy custody_transfers_del on public.custody_transfers for delete to authenticated using (exists (select 1 from public.samples s where s.id=sample_id and is_diagnostic_member(s.diagnostic_id)));

-- p4 exacta
create or replace view public.v_diagnostic_completeness with (security_invoker = true) as
select d.id as diagnostic_id,
  (select bool_and(i.estado='validado_r1') from public.document_checklist_items i where i.diagnostic_id=d.id) as p1_documentos,
  d.cat_estado='validado_r2' as p2_cat,
  (select bool_and(a.verificado_v1) from public.iih_assets a where a.diagnostic_id=d.id) as p3_iih,
  (exists (select 1 from public.samples s where s.diagnostic_id=d.id
    and (select array_agg(ct.secuencia order by ct.secuencia) from public.custody_transfers ct where ct.sample_id=s.id)::int[] = array[1,2,3]
    and (select count(*) from public.custody_transfers ct where ct.sample_id=s.id and ct.etapa=case ct.secuencia when 1 then 'muestreo' when 2 then 'entrega' when 3 then 'recepcion' end and ct.firma is not null and btrim(ct.firma)<>'' and (ct.secuencia <> 3 or (ct.temperatura_recepcion is not null and ct.integridad_recipiente is true))) = 3)) as p4_custodia,
  (select bool_and(wb.estado='validado_r3') from public.water_balances wb where wb.diagnostic_id=d.id) as p5_bhe,
  (exists (select 1 from public.lab_results lr join public.samples s on s.id=lr.sample_id where s.diagnostic_id=d.id and lr.dictamen is not null)) as p6_lab,
  (select count(distinct le.clave)=8 and bool_and(le.estado='cerrada') and count(*) filter (where le.estado in ('abierta','en_revision'))=0 from public.logbook_entries le where le.diagnostic_id=d.id and le.clave in ('V1','V2','V3','R1','R2','R3','R4','R5')) as p7_bitacoras,
  (select count(distinct e.factor_code)=6 from public.ivoh_evaluations e join public.ivoh_factors f on f.version_id=e.version_id and f.factor_code=e.factor_code where e.diagnostic_id=d.id and e.version_id=d.index_version_id and e.estado='validado_r4') as p8_ivoh,
  (exists (select 1 from public.alternatives a where a.diagnostic_id=d.id and a.validado_r4)) as p9_alternativas,
  ((select count(*) from public.photo_log p join public.logbook_entries le on le.id=p.entry_id where le.diagnostic_id=d.id)>=8) as p10_fotos
from public.diagnostics d;

create or replace function public.trg_custody_gate()
returns trigger language plpgsql as $$
begin
  if new.dictamen is not null and (
    select count(*) from public.custody_transfers ct where ct.sample_id=new.sample_id
      and ct.firma is not null and btrim(ct.firma)<>'' and ct.secuencia between 1 and 3
      and (ct.secuencia <> 3 or (ct.temperatura_recepcion is not null and ct.integridad_recipiente is true))
  ) < 3 then
    raise exception 'Dictamen bloqueado: la muestra % requiere 3 transferencias firmadas de custodia.', new.sample_id;
  end if;
  return new;
end; $$;
