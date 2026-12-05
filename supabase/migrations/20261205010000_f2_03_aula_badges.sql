-- ============================================================================
-- F2-03 — EF-11 Aula MD-OHI: sesiones de examen, calificación server-side y
-- insignia Open Badges 3.0 verificable.
--
-- Forward-only e idempotente. No toca docs/02. No siembra datos reales.
-- El banco `quiz_questions.correcta` sigue solo en service_role; esta migración
-- no le otorga acceso al cliente.
-- ============================================================================

create table if not exists public.quiz_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  seed text not null,
  question_ids bigint[] not null,
  option_orders jsonb not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_at timestamptz,
  attempt_id bigint references public.quiz_attempts(id),
  score numeric(5,1),
  passed boolean
);

create index if not exists idx_quiz_sessions_user on public.quiz_sessions(user_id, started_at desc);

create table if not exists public.open_badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  attempt_id bigint not null unique references public.quiz_attempts(id) on delete cascade,
  folio text not null unique,
  achievement text not null default 'Taller MD-OHI',
  json_ld jsonb not null,
  sha256 text not null default '',
  issued_at timestamptz not null default now(),
  signed_at timestamptz,
  signature_kid text,
  revoked_at timestamptz
);

create index if not exists idx_open_badges_user on public.open_badges(user_id, issued_at desc);

alter table public.quiz_sessions enable row level security;
alter table public.open_badges enable row level security;
drop policy if exists open_badges_sel_own on public.open_badges;
create policy open_badges_sel_own on public.open_badges
  for select to authenticated using (user_id = auth.uid());
revoke all on public.quiz_sessions from anon, authenticated;
revoke all on public.open_badges from anon, authenticated;
grant select on public.open_badges to authenticated;
grant all on public.quiz_sessions to service_role;
grant all on public.open_badges to service_role;

-- Respuesta JSON de calificación + insignia, en una transacción.
drop function if exists public.fn_submit_quiz(uuid,uuid,jsonb,text,text,text,text);

create or replace function public.fn_submit_quiz(
  p_user_id uuid,
  p_session_id uuid,
  p_answers jsonb,
  p_idempotency_key text default null,
  p_request_hash text default null
) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare
  v_key text := nullif(p_idempotency_key, '');
  v_existing public.api_idempotency%rowtype;
  v_session public.quiz_sessions%rowtype;
  v_q public.quiz_questions%rowtype;
  v_qid bigint;
  v_opcion integer;
  v_orig integer;
  v_correct int := 0;
  v_total int := 0;
  v_score numeric(5,1);
  v_passed boolean;
  v_attempt_id bigint;
  v_feedback jsonb := '[]'::jsonb;
  v_answers jsonb := '[]'::jsonb;
  v_badge_id uuid;
  v_folio text;
  v_json jsonb;
  v_hash text;
  v_canonical text;
  v_existing_badge jsonb;
  v_resp jsonb;
  v_audit text;
begin
  if p_user_id is null or p_session_id is null or p_answers is null
     or jsonb_typeof(p_answers) <> 'array' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ANSWERS', 'message', 'Respuestas incompletas.');
  end if;

  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext('EF-11:' || p_user_id::text || ':' || v_key));
    select * into v_existing from public.api_idempotency
     where user_id = p_user_id and endpoint = 'EF-11' and key = v_key;
    if found then
      if v_existing.request_hash is distinct from coalesce(p_request_hash, '') then
        return jsonb_build_object('ok', false, 'code', 'CONFLICT_STATE', 'message', 'Idempotency-Key reutilizada con otro payload.');
      end if;
      if v_existing.response_body is not null then
        return v_existing.response_body || jsonb_build_object('replayed', true);
      end if;
    end if;
  end if;

  select * into v_session from public.quiz_sessions where id = p_session_id for update;
  if not found or v_session.user_id <> p_user_id then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN_NOT_MEMBER', 'message', 'Intento inexistente o de otro usuario.');
  end if;
  if v_session.submitted_at is not null then
    -- Recuperación de firma: si el intento ya se envió, devolver el badge existente
    -- (posiblemente unsigned) para que EF-11 complete la firma ES256.
    select jsonb_build_object('id', b.id, 'folio', b.folio, 'json_ld', b.json_ld, 'sha256', b.sha256)
      into v_existing_badge
      from public.open_badges b where b.attempt_id = v_session.attempt_id limit 1;
    return jsonb_build_object('ok', true, 'replayed', true, 'data', jsonb_build_object(
      'attempt_id', v_session.attempt_id,
      'score', v_session.score,
      'passed', v_session.passed,
      'retroalimentacion', '[]'::jsonb,
      'badge', v_existing_badge
    ));
  end if;
  if v_session.expires_at < now() then
    return jsonb_build_object('ok', false, 'code', 'CONFLICT_STATE', 'message', 'El tiempo del examen expiró.');
  end if;

  v_total := coalesce(array_length(v_session.question_ids, 1), 0);
  if v_total = 0 or jsonb_array_length(p_answers) <> v_total then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ANSWERS', 'message', 'Debe responder todas las preguntas.');
  end if;

  for v_qid in select unnest(v_session.question_ids) loop
    select * into v_q from public.quiz_questions where id = v_qid;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'INTERNAL_ERROR', 'message', 'Banco de preguntas inconsistente.');
    end if;
    select (elem->>'opcion')::integer into v_opcion
      from jsonb_array_elements(p_answers) elem
     where (elem->>'question_id')::bigint = v_qid
     limit 1;
    if v_opcion is null or v_opcion < 0 or v_opcion >= jsonb_array_length(v_q.opciones) then
      return jsonb_build_object('ok', false, 'code', 'VALIDATION_ANSWERS', 'message', 'Opción inválida.');
    end if;
    v_orig := coalesce((v_session.option_orders->v_qid::text->>v_opcion)::integer, v_opcion);
    if v_orig = v_q.correcta then v_correct := v_correct + 1; end if;
    v_answers := v_answers || jsonb_build_array(jsonb_build_object('question_id', v_qid, 'opcion', v_orig));
    -- SEC-PR121-01: solo acierto; nunca la opción correcta ni texto revelador.
    v_feedback := v_feedback || jsonb_build_array(jsonb_build_object(
      'question_id', v_qid,
      'acerto', v_orig = v_q.correcta
    ));
  end loop;

  v_score := round((v_correct::numeric * 100) / v_total, 1);
  v_passed := v_score >= 80;

  insert into public.quiz_attempts(user_id, score, passed, answers)
  values (p_user_id, v_score, v_passed, v_answers)
  returning id into v_attempt_id;

  update public.quiz_sessions
     set submitted_at = now(), attempt_id = v_attempt_id, score = v_score, passed = v_passed
   where id = p_session_id;

  if v_passed then
    v_folio := 'HIDRIA-MDOHI-' || to_char(now(), 'YYYY') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    v_json := jsonb_build_object(
      '@context', jsonb_build_array('https://www.w3.org/ns/credentials/v2', 'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json'),
      'id', 'urn:hidria:credential:' || v_folio,
      'type', jsonb_build_array('VerifiableCredential', 'OpenBadgeCredential'),
      'issuer', jsonb_build_object('id', 'https://hidria-staging.pages.dev/issuer', 'type', jsonb_build_array('Profile'), 'name', 'SDFI/UCI — Programa EHR'),
      'validFrom', now(),
      'credentialSubject', jsonb_build_object(
        'id', 'urn:hidria:subject:' || encode(digest('hidria-subject:' || p_user_id::text, 'sha256'), 'hex'),
        'type', jsonb_build_array('AchievementSubject'),
        'achievement', jsonb_build_object(
          'id', 'urn:hidria:achievement:taller-md-ohi',
          'type', jsonb_build_array('Achievement'),
          'name', 'Taller MD-OHI',
          'description', 'Aprobar el examen del Taller MD-OHI con calificación ≥ 80.',
          'criteria', jsonb_build_object('narrative', 'Calificación server-side ≥ 80 en el examen del Aula MD-OHI.')
        )
      ),
      'evidence', jsonb_build_array(jsonb_build_object('id', 'urn:hidria:evidence:' || encode(digest('evidence:' || v_attempt_id::text, 'sha256'), 'hex'), 'type', jsonb_build_array('Evidence'), 'name', 'Intento de examen'))
    );
    -- Firma ES256 en EF (B1/B4): se inserta unsigned y signed_at NULL hasta fn_set_badge_signature.
    insert into public.open_badges(user_id, attempt_id, folio, json_ld, sha256)
    values (p_user_id, v_attempt_id, v_folio, v_json, '')
    returning id into v_badge_id;
  end if;

  v_audit := public.fn_audit_write(p_user_id, 'sign', 'quiz_attempts', v_attempt_id::text,
    jsonb_build_object('score', v_score, 'passed', v_passed, 'folio', v_folio, 'badge_pending_signature', v_badge_id is not null, 'idempotency_key', v_key));

  v_resp := jsonb_build_object('ok', true, 'replayed', false, 'data', jsonb_build_object(
    'attempt_id', v_attempt_id,
    'score', v_score,
    'passed', v_passed,
    'retroalimentacion', v_feedback,
    'badge', case when v_passed then jsonb_build_object('id', v_badge_id, 'folio', v_folio, 'json_ld', v_json, 'sha256', '') else null end,
    'audit_ref', v_audit
  ));

  if v_key is not null then
    insert into public.api_idempotency(user_id, endpoint, key, request_hash, status_code, response_body, response_ref, completed_at)
    values (p_user_id, 'EF-11', v_key, coalesce(p_request_hash, ''), 200, v_resp, 'audit:' || v_audit, now());
  end if;
  return v_resp;
end; $$;

revoke all on function public.fn_submit_quiz(uuid,uuid,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.fn_submit_quiz(uuid,uuid,jsonb,text,text) to service_role;

-- SEC-PR121-03: EF-11 firma el JSON-LD con ES256 y persiste el proof final + auditoría.
create or replace function public.fn_set_badge_signature(
  p_badge_id uuid,
  p_user_id uuid,
  p_json_ld jsonb,
  p_sha256 text,
  p_kid text
) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_audit text;
begin
  if p_badge_id is null or p_user_id is null or p_json_ld is null or p_sha256 is null or length(p_sha256) <> 64 then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_PARAMETRO_REQUERIDO', 'message', 'Firma incompleta.');
  end if;
  update public.open_badges
     set json_ld = p_json_ld, sha256 = p_sha256, signed_at = coalesce(signed_at, now()), signature_kid = p_kid
   where id = p_badge_id and user_id = p_user_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Insignia inexistente.');
  end if;
  v_audit := public.fn_audit_write(p_user_id, 'sign', 'open_badges', p_badge_id::text,
    jsonb_build_object('sha256', p_sha256, 'kid', p_kid));
  return jsonb_build_object('ok', true, 'data', jsonb_build_object('badge_id', p_badge_id, 'sha256', p_sha256, 'audit_ref', v_audit));
end; $$;

revoke all on function public.fn_set_badge_signature(uuid,uuid,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.fn_set_badge_signature(uuid,uuid,jsonb,text,text) to service_role;

-- B2: compensación si la firma ES256 no se puede persistir (no dejar badge emitido).
create or replace function public.fn_delete_unsigned_badge(
  p_badge_id uuid,
  p_user_id uuid
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
  delete from public.open_badges
   where id = p_badge_id and user_id = p_user_id and signed_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'CONFLICT_STATE', 'message', 'Insignia ya firmada o inexistente.');
  end if;
  return jsonb_build_object('ok', true);
end; $$;

revoke all on function public.fn_delete_unsigned_badge(uuid,uuid) from public, anon, authenticated;
grant execute on function public.fn_delete_unsigned_badge(uuid,uuid) to service_role;
