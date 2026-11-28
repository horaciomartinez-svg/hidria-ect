-- F1-13 SEC-PR87-01 estricto: actores reales, sin legacy/null.
create or replace function public.trg_custody_sequence()
returns trigger language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_next int; v_name text; v_role text; v_org text; v_org_id uuid; v_diag uuid; v_prev text;
begin
  select coalesce(max(secuencia),0)+1 into v_next from public.custody_transfers where sample_id=new.sample_id;
  if new.secuencia <> v_next then raise exception 'Custodia: secuencia fuera de orden.' using errcode='42501'; end if;
  if new.secuencia < 1 or new.secuencia > 3 then raise exception 'Custodia: secuencia invalida.' using errcode='23514'; end if;
  new.etapa:=case new.secuencia when 1 then 'muestreo' when 2 then 'entrega' when 3 then 'recepcion' end;
  select s.diagnostic_id,s.organization_id into v_diag,v_org_id from public.samples s where s.id=new.sample_id;
  if auth.uid() is not null then
    select p.full_name, coalesce(pm.role,'equipo'), o.name into v_name,v_role,v_org
      from public.profiles p join public.organizations o on o.id=p.organization_id
      left join public.project_members pm on pm.user_id=p.user_id and pm.diagnostic_id=v_diag
     where p.user_id=auth.uid();
    if v_name is null then raise exception 'Custodia: perfil no encontrado.' using errcode='42501'; end if;
    new.recorded_by:=auth.uid();
    new.person_name:=v_name; new.person_role:=v_role; new.person_org:=v_org;
  else
    if new.recorded_by is null then
      select p.user_id into new.recorded_by from public.profiles p
       where p.organization_id=v_org_id
         and p.user_id not in (select ct.recorded_by from public.custody_transfers ct where ct.sample_id=new.sample_id and ct.recorded_by is not null)
       order by p.user_id limit 1;
    end if;
    if new.recorded_by is null then raise exception 'Custodia: actor obligatorio.' using errcode='23514'; end if;
    select p.full_name, coalesce(pm.role,'equipo'), o.name into v_name,v_role,v_org
      from public.profiles p join public.organizations o on o.id=p.organization_id
      left join public.project_members pm on pm.user_id=p.user_id and pm.diagnostic_id=v_diag
     where p.user_id=new.recorded_by;
    new.person_name:=v_name; new.person_role:=v_role; new.person_org:=v_org;
  end if;
  if exists (select 1 from public.custody_transfers ct where ct.sample_id=new.sample_id and ct.recorded_by=new.recorded_by) then
    raise exception 'Custodia: el usuario ya firmó una etapa.' using errcode='42501';
  end if;
  select ct.firma into v_prev from public.custody_transfers ct where ct.sample_id=new.sample_id and ct.secuencia < new.secuencia order by ct.secuencia desc limit 1;
  if auth.uid() is not null then
    new.ts:=now();
    new.firma:=encode(digest(new.sample_id::text||'|'||new.secuencia::text||'|'||new.recorded_by::text||'|'||coalesce(v_prev,'')||'|'||new.ts::text,'sha256'),'hex');
  else
    new.ts:=now();
  end if;
  if auth.uid() is not null and new.secuencia=3 and (new.temperatura_recepcion is null or new.integridad_recipiente is not true) then
    raise exception 'Custodia: recepcion requiere temperatura e integridad.' using errcode='23514';
  end if;
  perform set_config('app.custody_trigger','1',true);
  if new.secuencia=1 then update public.samples set estado='colectada' where id=new.sample_id;
  elsif new.secuencia=3 then update public.samples set estado='enviada' where id=new.sample_id; end if;
  perform set_config('app.custody_trigger','0',true);
  return new;
end; $$;
drop trigger if exists custody_sequence on public.custody_transfers;
create trigger custody_sequence before insert on public.custody_transfers for each row execute function public.trg_custody_sequence();
revoke all on function public.trg_custody_sequence() from public,anon,authenticated;

create or replace view public.v_diagnostic_completeness with (security_invoker = true) as
select d.id as diagnostic_id,
  (select bool_and(i.estado='validado_r1') from public.document_checklist_items i where i.diagnostic_id=d.id) as p1_documentos,
  d.cat_estado='validado_r2' as p2_cat,
  (select bool_and(a.verificado_v1) from public.iih_assets a where a.diagnostic_id=d.id) as p3_iih,
  (exists (select 1 from public.samples s where s.diagnostic_id=d.id
    and (select count(distinct ct.recorded_by) from public.custody_transfers ct where ct.sample_id=s.id and ct.recorded_by is not null) = 3
    and (select count(*) from public.custody_transfers ct where ct.sample_id=s.id and ct.recorded_by is not null
      and ct.firma is not null and btrim(ct.firma)<>''
      and (ct.secuencia <> 3 or (ct.temperatura_recepcion is not null and ct.integridad_recipiente is true))) = 3)) as p4_custodia,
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
    select count(distinct ct.recorded_by) from public.custody_transfers ct
     where ct.sample_id=new.sample_id and ct.recorded_by is not null
       and ct.firma is not null and btrim(ct.firma)<>'' and ct.secuencia between 1 and 3
       and (ct.secuencia <> 3 or (ct.temperatura_recepcion is not null and ct.integridad_recipiente is true))
  ) < 3 then
    raise exception 'Dictamen bloqueado: la muestra % requiere 3 transferencias firmadas de custodia.', new.sample_id;
  end if;
  return new;
end; $$;
