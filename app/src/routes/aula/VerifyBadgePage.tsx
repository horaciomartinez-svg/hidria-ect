import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { verifyBadge, type PublicCredential } from '../../features/aula/api';

export function VerifyBadgePage() {
  const { folio = '' } = useParams();
  const [credential, setCredential] = useState<PublicCredential | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void verifyBadge(folio)
      .then((value) => {
        if (!cancelled) setCredential(value);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : 'Credencial no encontrada.');
      });
    return () => {
      cancelled = true;
    };
  }, [folio]);

  return (
    <main className="mx-auto max-w-2xl p-6" data-testid="verify-page">
      <h1 className="text-lg font-semibold text-hidria-900">Verificación de insignia</h1>
      <p className="mt-1 font-mono text-xs text-slate-600">{folio}</p>
      {error && (
        <p className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-semaforo-crit" role="alert" data-testid="verify-error">
          {error}
        </p>
      )}
      {credential && (
        <section className="mt-4 rounded-lg border border-line bg-panel p-4" data-testid="verify-credential">
          <p className={`text-sm font-semibold ${credential.verified ? 'text-semaforo-ok' : 'text-semaforo-crit'}`} data-testid="verify-status">
            {credential.verified ? 'Credencial válida' : 'Credencial revocada'}
          </p>
          <p className="mt-2 break-all font-mono text-[10px] text-slate-600" data-testid="verify-sha256">
            SHA-256 {credential.sha256}
          </p>
          <pre className="mt-3 max-h-96 overflow-auto rounded bg-surface p-3 text-[10px] leading-relaxed">
            {JSON.stringify(credential.credential, null, 2)}
          </pre>
        </section>
      )}
    </main>
  );
}
