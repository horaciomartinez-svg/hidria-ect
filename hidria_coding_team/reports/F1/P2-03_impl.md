# P2-03 — Implementación offline-first (Dexie + LWW)

**Base:** `main@8c15461`; rama `feat/P2-03-offline`. Sin migraciones; `docs/02` intacto.

## 1. Dexie / almacenamiento local

- `app/src/lib/offline/db.ts`: `OfflineDb` (Dexie v4) con `drafts` y `opsQueue`;
  instancia perezosa (`offlineDatabase()`) para no abrir IndexedDB al importar.
- `LocalDraft` (payload + `updatedAt` + `syncedAt`) y `QueuedOp` (`clientOpId`, intentos,
  `nextAttemptAt`, estado, último error).
- **Sin secretos/JWT crudos/PII real** en IndexedDB: solo cargas sintéticas de la app.

## 2. Cola de sincronización

- `app/src/lib/offline/queue.ts`: `OfflineQueue` con dedupe por `client_op_id`,
  ejecución FIFO, backoff exponencial 1 s → 5 min (`maxAttempts=5`), estado `pending|error`
  y descarte tras agotar intentos.
- `app/src/lib/offline/cat-queue.ts`: adaptador Dexie + ejecutor real `saveCatAnswer`
  (mutación no-gate); `enqueueCatAnswer` guarda borrador local y encola.
- `useOfflineSync(online)`: cuenta pendientes/errores, reintenta al volver online y cada 15 s;
  expone `flush` para la UI.
- `SincronizacionPage`: muestra conectividad, cola real (`offline-queue-count`), estado LWW y
  botón **Sincronizar ahora** (deshabilitado offline); `CatFormPage` guarda en cola si falla
  la red en vez de perder la respuesta.

## 3. LWW y gates

- `app/src/lib/offline/lww.ts`: merge **por campo** integrado en el executor CAT: si el servidor es más nuevo y difiere, la op va a dead-letter `lww_conflict` (no se pisa). con `FieldStamp{value,updatedAt}`; gana el
  timestamp mayor; empate local determinista marcado como conflicto; nunca pisa en silencio.
- `app/src/lib/offline/gates.ts`: lista dura EF-01…EF-07, EF-10, EF-12, R1–R4 y custodia;
  `gateBlockedOffline`/`canEnqueueOffline` impiden encolar/ejecutar gates sin conexión.
  La UI offline enumera las operaciones no encolables y deshabilita el sync.

## 4. Pruebas

| Suite | Resultado |
|---|---|
| Vitest | **26/26** (9 Realtime + 8 queue + 5 LWW/gates + 4 cat-queue con fake-indexeddb) |
| Playwright | `p2-03-offline.spec.ts` **1 passed** + `cat.spec.ts` fallo de red/cola/sync con **Idempotency-Key** **1 passed** |
| `npm run typecheck` / `lint` / `build` | verdes |

## 4.b Correcciones de revisión

- IndexedDB **aislada por org/user**, purge al logout y botón “Borrar datos locales”; TTL 7 d (dead 14 d).
- `saveCatAnswer` upsert por PK + `Idempotency-Key: client_op_id` cuando existe.
- Coalesce por (diagnóstico, item) y **dead-letter** (`dead`, reintento manual UI; no se procesa en flush).
- `useOfflineSync` sin bucle; lock multi-pestaña `navigator.locks` cuando está disponible.
- `enqueue` valida gates (`operation`), executor integra LWW.

## 5. Limitaciones / follow-ups

- Los gates siguen validándose solo online (por diseño); no hay reintento de gates.
- **Recorte B4 documentado:** el CAT no captura con el banco sin red; P2-03 cubre la cola de fallos de red al guardar y el banco offline completo queda para Fase 2/piloto.
- El E2E no simula WebSocket ni un endpoint real de sincronización de CAT (se usan mocks);
  la cola/LWW se cubren con Vitest y la UI offline con Playwright.
- Integración de captura offline en bitácora/evidencia y LWW contra servidor real quedan para
  Fase 2/piloto; `client_op_id` ya viaja como `Idempotency-Key` en el ejecutor CAT.
