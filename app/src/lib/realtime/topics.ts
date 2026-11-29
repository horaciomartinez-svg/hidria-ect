import { diagnosticTopic } from './types';

/**
 * Topic de la vista de detalle: el canal es por **diagnóstico**, nunca por el id de
 * la muestra/ficha/entidad. Se expone para probar el mapeo (B1/B4).
 */
export function diagnosticTopicForSample(
  sample: { diagnostic_id?: string | null } | null | undefined,
): string | null {
  const diagnosticId = sample?.diagnostic_id;
  return typeof diagnosticId === 'string' && diagnosticId.length > 0
    ? diagnosticTopic(diagnosticId)
    : null;
}
