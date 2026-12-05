import {
  CLIENT_MAX_UPLOAD_BYTES,
  presignDocument,
  putToPresignedUrl,
  registerDocument,
  sha256OfFile,
} from '../checklist/api';

/**
 * F2-02 — adjunto de informe de laboratorio al diagnóstico vía EF-08.
 *
 * Flujo: presign (membresía/tenant/allowlist server-side) → PUT directo a R2 → register
 * (metadatos, SHA-256). El cliente nunca recibe credenciales R2 ni `r2_key`.
 */
export interface LabReportUpload {
  documentId: string;
  sha256: string;
  filename: string;
}

export async function uploadLabReport(params: {
  diagnosticId: string;
  file: File;
}): Promise<LabReportUpload> {
  const { diagnosticId, file } = params;
  if (file.size <= 0 || file.size > CLIENT_MAX_UPLOAD_BYTES) {
    throw new Error(
      `El informe debe pesar entre 1 byte y ${Math.round(CLIENT_MAX_UPLOAD_BYTES / (1024 * 1024))} MiB.`,
    );
  }
  const mime = file.type || 'application/pdf';
  const sha256 = await sha256OfFile(file);
  const presign = await presignDocument({
    diagnosticId,
    filename: file.name,
    docType: 'informe_laboratorio',
    mime,
    sizeBytes: file.size,
    exposureLevel: 'restringido_nda',
  });
  await putToPresignedUrl(presign.upload_url, file, mime);
  const registered = await registerDocument({
    diagnosticId,
    documentId: presign.document_id,
    filename: file.name,
    docType: 'informe_laboratorio',
    mime,
    sizeBytes: file.size,
    exposureLevel: 'restringido_nda',
    sha256,
  });
  return { documentId: registered.document_id, sha256: registered.sha256, filename: file.name };
}
