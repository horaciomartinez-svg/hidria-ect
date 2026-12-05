import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from '../../lib/config';
import { supabase } from '../../lib/supabase';

export interface CourseModule {
  orden: number;
  titulo: string;
  materiales: string[];
}

export interface QuizQuestion {
  id: number;
  pregunta: string;
  opciones: string[];
}

export interface QuizSession {
  session_id: string;
  expires_at: string;
  total: number;
  questions: QuizQuestion[];
}

export interface QuizFeedback {
  question_id: number;
  correcta: number;
  acerto: boolean;
  retroalimentacion: string | null;
}

export interface QuizBadge {
  id: string;
  folio: string;
  sha256: string;
  json_ld: Record<string, unknown>;
}

export interface QuizResult {
  attempt_id: number;
  score: number;
  passed: boolean;
  retroalimentacion: QuizFeedback[];
  badge: QuizBadge | null;
}

export interface BadgeRow {
  id: string;
  folio: string;
  achievement: string;
  sha256: string;
  issued_at: string;
}

export class AulaApiError extends Error {
  readonly kind: 'config' | 'auth' | 'network' | 'server' | 'validation';
  constructor(kind: AulaApiError['kind'], message: string) {
    super(message);
    this.name = 'AulaApiError';
    this.kind = kind;
  }
}

async function accessToken(): Promise<string> {
  if (!isSupabaseConfigured || !supabase) {
    throw new AulaApiError('config', 'La configuración de Supabase está incompleta.');
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AulaApiError('auth', 'Tu sesión expiró. Vuelve a iniciar sesión.');
  return token;
}

async function post<T>(path: string, body: unknown, idempotencyKey?: string): Promise<T> {
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(`${SUPABASE_URL}/functions/v1/${path}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AulaApiError('network', 'No fue posible contactar el servidor.');
  }
  const text = await response.text();
  const parsed = text ? JSON.parse(text) as Record<string, unknown> : {};
  if (!response.ok) {
    const error = parsed.error as { message?: string } | undefined;
    throw new AulaApiError(
      response.status >= 500 ? 'server' : 'validation',
      error?.message ?? 'No fue posible completar la operación.',
    );
  }
  return parsed as T;
}

export async function fetchModules(): Promise<CourseModule[]> {
  if (!isSupabaseConfigured || !supabase) throw new AulaApiError('config', 'Supabase no configurado.');
  const { data, error } = await supabase
    .from('course_modules')
    .select('orden,titulo,materiales')
    .order('orden', { ascending: true });
  if (error) throw new AulaApiError('server', error.message);
  return (data ?? []).map((row) => ({
    orden: row.orden as number,
    titulo: row.titulo as string,
    materiales: Array.isArray(row.materiales) ? row.materiales as string[] : [],
  }));
}

export async function startQuiz(): Promise<QuizSession> {
  return post<QuizSession>('ef-11-aula/quiz/start', {});
}

export async function submitQuiz(
  sessionId: string,
  answers: Array<{ question_id: number; opcion: number }>,
): Promise<QuizResult> {
  const idempotencyKey = globalThis.crypto?.randomUUID?.();
  return post<QuizResult>('ef-11-aula/quiz/submit', {
    session_id: sessionId,
    answers,
  }, idempotencyKey);
}

export async function fetchMyBadges(): Promise<BadgeRow[]> {
  if (!isSupabaseConfigured || !supabase) throw new AulaApiError('config', 'Supabase no configurado.');
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new AulaApiError('auth', 'Sesión no válida.');
  const { data, error } = await supabase
    .from('open_badges')
    .select('id,folio,achievement,sha256,issued_at')
    .eq('user_id', userId)
    .order('issued_at', { ascending: false });
  if (error) throw new AulaApiError('server', error.message);
  return (data ?? []) as BadgeRow[];
}

export interface PublicCredential {
  verified: boolean;
  revoked_at: string | null;
  sha256: string;
  issued_at: string;
  credential: Record<string, unknown>;
}

/** Verificación pública: EF-11 sin JWT de usuario (solo apikey publishable). */
export async function verifyBadge(folio: string): Promise<PublicCredential> {
  let response: Response;
  try {
    response = await fetch(
      `${SUPABASE_URL}/functions/v1/ef-11-aula/quiz/credentials/${encodeURIComponent(folio)}`,
      { headers: { apikey: SUPABASE_ANON_KEY } },
    );
  } catch {
    throw new AulaApiError('network', 'No fue posible verificar la credencial.');
  }
  const text = await response.text();
  const parsed = text ? JSON.parse(text) as Record<string, unknown> : {};
  if (!response.ok) {
    const error = parsed.error as { message?: string } | undefined;
    throw new AulaApiError('validation', error?.message ?? 'Credencial no encontrada.');
  }
  return parsed as unknown as PublicCredential;
}
