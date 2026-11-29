import { RouterProvider } from 'react-router-dom';
import { useAuth } from './lib/auth/AuthProvider';
import { useOnline } from './lib/online';
import { RealtimeProvider } from './lib/realtime/RealtimeProvider';
import { router } from './router';

/** Raíz del cliente HIDRIA: sesión, Realtime y rutas (F1-02/F1-17). */
export default function App() {
  const { claims, session } = useAuth();
  const online = useOnline();

  return (
    <RealtimeProvider
      userId={claims?.sub ?? null}
      organizationId={claims?.organizationId ?? null}
      accessToken={session?.access_token ?? null}
      online={online}
    >
      <RouterProvider router={router} />
    </RealtimeProvider>
  );
}
