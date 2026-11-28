import { useEffect, useState } from 'react';
import { useOnline } from '../../lib/online';
import {
  ReportApiError,
  getReportContext,
  listReportDiagnostics,
  type ReportContextData,
} from './api';
import type { ReportDiagnostic } from './types';

export type ReportStatus =
  | 'loading'
  | 'ready'
  | 'empty'
  | 'offline'
  | 'forbidden'
  | 'config'
  | 'error';

function statusFromError(error: ReportApiError): ReportStatus {
  if (error.kind === 'forbidden' || error.kind === 'auth') return 'forbidden';
  if (error.kind === 'config') return 'config';
  return 'error';
}

export interface ReportListState {
  status: ReportStatus;
  data: ReportDiagnostic[];
  error: ReportApiError | null;
}

export function useReportList(userId: string | undefined, reloadKey = 0): ReportListState {
  const online = useOnline();
  const [state, setState] = useState<ReportListState>({ status: 'loading', data: [], error: null });
  useEffect(() => {
    if (!userId) {
      setState({ status: 'empty', data: [], error: null });
      return;
    }
    if (!online) {
      setState({ status: 'offline', data: [], error: null });
      return;
    }
    let active = true;
    setState({ status: 'loading', data: [], error: null });
    void listReportDiagnostics(userId)
      .then((data) => {
        if (!active) return;
        setState({ status: data.length === 0 ? 'empty' : 'ready', data, error: null });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const apiError =
          error instanceof ReportApiError
            ? error
            : new ReportApiError('unknown', 'No fue posible cargar los diagnósticos.');
        setState({ status: statusFromError(apiError), data: [], error: apiError });
      });
    return () => {
      active = false;
    };
  }, [userId, online, reloadKey]);
  return state;
}

export interface ReportContextState {
  status: ReportStatus;
  data: ReportContextData | null;
  error: ReportApiError | null;
}

export function useReportContext(
  diagnosticId: string | undefined,
  userId: string | undefined,
  reloadKey = 0,
): ReportContextState {
  const online = useOnline();
  const [state, setState] = useState<ReportContextState>({ status: 'loading', data: null, error: null });
  useEffect(() => {
    if (!diagnosticId || !userId) {
      setState({ status: 'empty', data: null, error: null });
      return;
    }
    if (!online) {
      setState((previous) => ({ ...previous, status: 'offline' }));
      return;
    }
    let active = true;
    setState((previous) => ({ ...previous, status: 'loading', error: null }));
    void getReportContext(diagnosticId, userId)
      .then((data) => {
        if (!active) return;
        if (!data) {
          setState({ status: 'empty', data: null, error: null });
          return;
        }
        setState({ status: 'ready', data, error: null });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const apiError =
          error instanceof ReportApiError
            ? error
            : new ReportApiError('unknown', 'No fue posible cargar el reporte.');
        setState({ status: statusFromError(apiError), data: null, error: apiError });
      });
    return () => {
      active = false;
    };
  }, [diagnosticId, userId, online, reloadKey]);
  return state;
}
