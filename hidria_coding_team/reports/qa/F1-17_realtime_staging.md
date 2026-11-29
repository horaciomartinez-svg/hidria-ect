# F1-17 — Evidencia RT-01/02 real en staging (2026-11-29)

**Entorno:** Supabase `zucalshlfcxejpukshxl` + Realtime WSS; usuario sintético coordinador (`qa.f116@example.invalid`) con claims de tenant; diagnóstico `c1000000-…-001`.
**Sin datos reales; sin secretos en este archivo.**

## RT-01 — suscripción y recepción

1. WebSocket `wss://…/realtime/v1/websocket?apikey=<anon>&vsn=1.0.0`.
2. `phx_join` a `realtime:diagnostic:c1000000-…-001` con `config.private=true` y `access_token` de la sesión:
   - **status `ok`**, `response.postgres_changes=[]`.
3. Broadcast HTTP con `service_role`:
   - **con `private:true`** → `202` y el cliente recibe
     `event: "broadcast"`, `payload.event: "phase_changed"` (payload `{fase_actual:2}`).
   - **sin `private:true`** → `202` pero **no se recibe** el evento. Se corrigió `_shared/realtime.ts` (PR #103) para enviar `private:true` en cada mensaje.
4. Repetido a `org:{organizationId}` y `user:{userId}`: join `ok` con `private=true`.

## RT-02 — sin membresía

- Join a `realtime:diagnostic:c1000000-…-002` (sin membresía) con el mismo JWT:
  - `phx_reply` **error** `Unauthorized: You do not have permissions to read from this Channel topic: diagnostic:c1000000-…-002`.
- Sin recepción de eventos; no se crea canal.
- Nota: el primer intento devolvió `MissingPartition` transitorio del servicio Realtime; al reintentar, join `ok`/denegado según membresía. No hubo cambio de DB.

## Conclusión

- **RT-01:** ✅ join privado + `phase_changed` recibido (con `private:true`).
- **RT-02:** ✅ canal ajeno rechazado por RLS de Realtime.
- Hallazgo corregido: broadcast HTTP privado requiere `private:true` (PR #103).
- `docs/02` intacto; sin datos reales; evidencia sin tokens ni URLs firmadas.
