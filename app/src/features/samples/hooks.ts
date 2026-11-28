import { useEffect, useState } from 'react';
import { useOnline } from '../../lib/online';
import {
  SampleApiError,
  getSampleContext,
  listSamples,
  type SampleContextData,
} from './api';
import type { SampleListRow } from './types';

export type SamplesStatus =
  | 'loading'
  | 'ready'
  | 'empty'
  | 'offline'
  | 'forbidden'
  | 'config'
  | 'error';

function statusFromError(error: SampleApiError): SamplesStatus {
  if (error.kind === 'forbidden' || error.kind === 'auth') return 'forbidden';
  if (error.kind === 'config') return 'config';
  return 'error';
}

export interface SamplesListState {
  status: SamplesStatus;
  data: SampleListRow[];
  error: SampleApiError | null;
}

export function useSamplesList(userId: string | undefined, reloadKey = 0): SamplesListState {
  const online = useOnline();
  const [state, setState] = useState<SamplesListState>({ status: 'loading', data: [], error: null });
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
    void listSamples(userId)
      .then((data) => {
        if (!active) return;
        setState({ status: data.length === 0 ? 'empty' : 'ready', data, error: null });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const apiError =
          error instanceof SampleApiError
            ? error
            : new SampleApiError('unknown', 'No fue posible cargar las muestras.');
        setState({ status: statusFromError(apiError), data: [], error: apiError });
      });
    return () => {
      active = false;
    };
  }, [userId, online, reloadKey]);
  return state;
}

export interface SampleContextState {
  status: SamplesStatus;
  data: SampleContextData | null;
  error: SampleApiError | null;
}

export function useSampleContext(
  sampleId: string | undefined,
  userId: string | undefined,
  reloadKey = 0,
): SampleContextState {
  const online = useOnline();
  const [state, setState] = useState<SampleContextState>({ status: 'loading', data: null, error: null });
  useEffect(() => {
    if (!sampleId || !userId) {
      setState({ status: 'empty', data: null, error: null });
      return;
    }
    if (!online) {
      setState((previous) => ({ ...previous, status: 'offline' }));
      return;
    }
    let active = true;
    setState((previous) => ({ ...previous, status: 'loading', error: null }));
    void getSampleContext(sampleId, userId)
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
          error instanceof SampleApiError
            ? error
            : new SampleApiError('unknown', 'No fue posible cargar la muestra.');
        setState({ status: statusFromError(apiError), data: null, error: apiError });
      });
    return () => {
      active = false;
    };
  }, [sampleId, userId, online, reloadKey]);
  return state;
}
