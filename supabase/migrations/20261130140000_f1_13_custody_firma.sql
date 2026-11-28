-- F1-13 SEC-PR87-01: derivar firmante desde perfil en INSERT autenticado.
create or replace function public.trg_custody_sequence()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_next int; v_expected text; v_name text; v_role text; v_org text; v_diag uuid;
begin
  select coalesce(max(secuencia),0)+1 into v_next from public.custody_transfers where sample_id=new.sample_id;
  if new.secuencia <> v_next then raise exception 'Custodia: secuencia fuera de orden.' using errcode='42501'; end if;
  if new.secuencia < 1 or new.secuencia > 3 then raise exception 'Custodia: secuencia invalida.' using errcode='23514'; end if;
  v_expected := case new.secuencia when 1 then 'muestreo' when 2 then 'entrega' when 3 then 'recepcion' end;
  if new.etapa <> v_expected then raise exception 'Custodia: etapa incorrecta.' using errcode='23514'; end if;
  if auth.uid() is not null then
    select s.diagnostic_id into v_diag from public.samples s where s.id=new.sample_id;
    select p.full_name, coalesce(pm.role,'equipo'), o.name into v_name, v_role, v_org
      from public.profiles p join public.organizations o on o.id=p.organization_id
      left join public.project_members pm on pm.user_id=p.user_id and pm.diagnostic_id=v_diag
     where p.user_id=auth.uid();
    if v_name is null then raise exception 'Custodia: perfil no encontrado.' using errcode='42501'; end if;
    new.person_name:=v_name;
    new.person_role:=v_role;
    new.person_org:=v_org;
    new.firma:=v_name;
    new.recorded_by:=auth.uid();
  end if;
  if auth.uid() is not null and (new.firma is null or btrim(new.firma)='') then raise exception 'Custodia: firma obligatoria.' using errcode='23514'; end if;
  new.ts:=now();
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
create trigger custody_sequence before insert on public.custody_transfers
for each row execute function public.trg_custody_sequence();
revoke all on function public.trg_custody_sequence() from public,anon,authenticated;
