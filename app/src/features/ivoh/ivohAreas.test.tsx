import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RubricAccordion } from '../../routes/ivoh/IvohDetailPage';
import {
  answerComplete,
  canEditAnswers,
  checksComplete,
  scoreRangeLabel,
} from './types';

const QUESTION = {
  id: 'q1',
  code: 'P1.1',
  factor: 'F1',
  orden: 1,
  texto: '¿Todas las entradas tienen medición?',
  rubrica_02: 'Sin medición de entradas.',
  rubrica_35: 'Medición parcial.',
  rubrica_68: 'Todas las entradas medidas.',
  rubrica_910: 'Medición calibrada y conciliada.',
  version: 'v1',
  activo: true,
} as const;

describe('M8 IVOH por áreas', () => {
  it('acordeón de rúbrica muestra los cuatro niveles', () => {
    const html = renderToStaticMarkup(<RubricAccordion question={QUESTION as never} />);
    expect(html).toContain('0–2 · Incipiente');
    expect(html).toContain('3–5 · Básico');
    expect(html).toContain('6–8 · Consolidado');
    expect(html).toContain('9–10 · Referente');
    expect(html).toContain('Medición calibrada');
  });

  it('puntaje y evidencia se bloquean juntos', () => {
    expect(answerComplete({ score: '7', evidence: '' })).toBe(false);
    expect(answerComplete({ score: '', evidence: 'DOC-1' })).toBe(false);
    expect(answerComplete({ score: '7', evidence: 'DOC-1' })).toBe(true);
    expect(answerComplete({ score: '11', evidence: 'DOC-1' })).toBe(false);
  });

  it('checklist exige las cinco verificaciones', () => {
    expect(checksComplete([])).toBe(false);
    expect(checksComplete([
      { check_code: 'coherencia_puntaje_rubrica' },
      { check_code: 'contradicciones_entre_preguntas' },
      { check_code: 'coincidencia_traslado' },
      { check_code: 'consistencia_ivoh_perfil' },
    ])).toBe(false);
    expect(checksComplete([
      { check_code: 'coherencia_puntaje_rubrica' },
      { check_code: 'contradicciones_entre_preguntas' },
      { check_code: 'coincidencia_traslado' },
      { check_code: 'consistencia_ivoh_perfil' },
      { check_code: 'datos_generales' },
    ])).toBe(true);
  });

  it('post-R4 bloquea la edición', () => {
    expect(canEditAnswers('coordinador', true, true)).toBe(false);
    expect(canEditAnswers('equipo', false, true)).toBe(true);
    expect(canEditAnswers('empresa', false, true)).toBe(false);
    expect(canEditAnswers('equipo', false, false)).toBe(false);
  });

  it('etiqueta de nivel usa los cuatro rangos', () => {
    expect(scoreRangeLabel('1')).toContain('Incipiente');
    expect(scoreRangeLabel('4')).toContain('Básico');
    expect(scoreRangeLabel('7')).toContain('Consolidado');
    expect(scoreRangeLabel('9')).toContain('Referente');
  });
});

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('identidad institucional AA', () => {
  it('texto oficial cumple contraste AA sobre blanco', () => {
    for (const color of ['#A62337', '#333333', '#1A1A1A', '#595959', '#1A5599']) {
      expect(contrast(color, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('semáforo se usa como indicador, no como texto ámbar', () => {
    expect(contrast('#C0392B', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#1E8449', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#D68910', '#FFFFFF')).toBeLessThan(4.5);
  });
});
