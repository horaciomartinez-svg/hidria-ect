-- ============================================================================
-- P1 — Migración 61 correctiva: restricción de longitud de responsable_rol.
-- Forward-only e idempotente. NO edita la migración 60 ni docs/02.
-- Motivo: la columna ya existía en el remoto cuando la migración 60 añadió el
-- CHECK; `add column if not exists` fue no-op y la restricción no quedó aplicada.
-- ============================================================================

alter table public.action_plan_items
  drop constraint if exists action_plan_items_responsable_rol_check;

alter table public.action_plan_items
  add constraint action_plan_items_responsable_rol_check
  check (responsable_rol is null or char_length(responsable_rol) <= 80);

comment on constraint action_plan_items_responsable_rol_check on public.action_plan_items is
  'P1/m61: responsable_rol es un rol (sin PII) y no excede 80 caracteres.';
