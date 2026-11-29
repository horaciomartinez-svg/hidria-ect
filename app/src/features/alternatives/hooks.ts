import { useEffect, useState } from 'react';
import { useOnline } from '../../lib/online';
import {
  AlternativeApiError,
  getAlternativesContext,
  listAlternativeDiagnostics,
} from './api';
import type { AlternativeDiagnostic, AlternativesContext } from './types';

export type AlternativesStatus =
  | 'loading'
  | 'ready'
  | 'empty'
  | 'offline'
  | 'forbidden'
  | 'config'
  | 'error';

function statusFromError(error: AlternativeApiError): AlternativesStatus {
  if (error.kind === 'forbidden' || error.kind === 'auth') return 'forbidden';
  if (error.kind === 'config') return 'config';
  return 'error';
}

export interface AlternativesListState {
  status: AlternativesStatus;
  data: AlternativeDiagnostic[];
  error: AlternativeApiError | null;
}

export function useAlternativeDiagnostics(
  userId: string | undefined,
  reloadKey = 0,
): AlternativesListState {
  const online = useOnline();
  const [state, setState] = useState<AlternativesListState>({
    status: 'loading',
    data: [],
    error: null,
  });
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
    void listAlternativeDiagnostics(userId)
      .then((data) => {
        if (!active) return;
        setState({ status: data.length === 0 ? 'empty' : 'ready', data, error: null });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const apiError =
          error instanceof AlternativeApiError
            ? error
            : new AlternativeApiError('unknown', 'No fue posible cargar los diagnósticos.');
        setState({ status: statusFromError(apiError), data: [], error: apiError });
      });
    return () => {
      active = false;
    };
  }, [userId, online, reloadKey]);
  return state;
}

export interface AlternativesContextState {
  status: AlternativesStatus;
  data: AlternativesContext | null;
  error: AlternativeApiError | null;
}

export function useAlternativesContext(
  diagnosticId: string | undefined,
  userId: string | undefined,
  reloadKey = 0,
): AlternativesContextState {
  const online = useOnline();
  const [state, setState] = useState<AlternativesContextState>({
    status: 'loading',
    data: null,
    error: null,
  });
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
    void getAlternativesContext(diagnosticId, userId)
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
          error instanceof AlternativeApiError
            ? error
            : new AlternativeApiError('unknown', 'No fue posible cargar la cartera.');
        setState({ status: statusFromError(apiError), data: null, error: apiError });
      });
    return () => {
      active = false;
    };
  }, [diagnosticId, userId, online, reloadKey]);
  return state;
}
