-- ============================================================================
-- U1 — IVOH por áreas: banco de 44 preguntas y respuestas por diagnóstico.
-- Migración 57. Forward-only e idempotente. NO modifica docs/02 ni gates.
-- Fuente única del seed: hoja «Calificación por Áreas» del Excel oficial
-- «Nueva Herramienta de Calificación IVOH» (P1.1…P6.6, 44 filas).
-- ============================================================================

-- 1. Banco protegido de preguntas (solo service_role; vista pública sin secretos).
create table if not exists public.ivoh_questions (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,
  factor          text not null check (factor in ('F1','F2','F3','F4','F5','F6')),
  orden           smallint not null check (orden between 1 and 20),
  texto           text not null,
  rubrica_02      text not null,
  rubrica_35      text not null,
  rubrica_68      text not null,
  rubrica_910     text not null,
  version         text not null default 'v1',
  activo          boolean not null default true
);

create unique index if not exists uq_ivoh_questions_factor_orden
  on public.ivoh_questions(factor, orden);
create index if not exists idx_ivoh_questions_factor on public.ivoh_questions(factor, orden);

alter table public.ivoh_questions enable row level security;

drop policy if exists ivoh_questions_service on public.ivoh_questions;
create policy ivoh_questions_service on public.ivoh_questions
  for all to service_role using (true) with check (true);

revoke all on public.ivoh_questions from public, anon, authenticated;
grant select on public.ivoh_questions to service_role;

-- Vista de lectura para la UI/EF: no contiene respuestas correctas ni PII.
create or replace view public.v_ivoh_questions
with (security_invoker = false) as
select id, code, factor, orden, texto, rubrica_02, rubrica_35, rubrica_68,
       rubrica_910, version, activo
from public.ivoh_questions
where activo;

revoke all on public.v_ivoh_questions from public, anon, authenticated, service_role;
grant select on public.v_ivoh_questions to authenticated, service_role;

comment on table public.ivoh_questions is
  'U1: banco protegido IVOH, 44 preguntas oficiales por factor; la tabla no se expone a authenticated, solo v_ivoh_questions.';
comment on view public.v_ivoh_questions is
  'U1: lectura del banco IVOH sin columnas de respuesta; seguridad definer por ser catálogo público.';

-- 2. Seed oficial (44 filas; sin paráfrasis).
insert into public.ivoh_questions
  (code, factor, orden, texto, rubrica_02, rubrica_35, rubrica_68, rubrica_910, version)
values
  ('P1.1', 'F1', 1, '¿Todas las entradas de agua de la planta (toma de la red municipal, pozos propios, captación pluvial y agua residual tratada de terceros) cuentan con medición operativa?', 'Sin medición de entradas; el volumen se estima con la facturación o con horas de bombeo.', 'Medición solo en la toma principal; pozos o fuentes alternas sin medidor o sin calibración documentada.', 'Todas las entradas medidas con medidores operativos y verificación documentada al menos del medidor principal.', 'Medición en todas las entradas, medidores calibrados, verificación periódica y registro digital conciliado con la facturación.', 'v1'),
  ('P1.2', 'F1', 2, '¿La planta mide el agua que consume cada área o proceso, o solo conoce el consumo global de la instalación?', 'Sin medición por área; solo se conoce el consumo global.', 'Medición únicamente en las áreas o procesos de mayor consumo; cobertura parcial.', 'Medidores en la mayoría de las áreas y procesos relevantes, con lectura periódica.', 'Medición sectorizada completa, con medidores en cada área o proceso y registro digital por turno.', 'v1'),
  ('P1.3', 'F1', 3, '¿Se miden o se aforan las salidas de agua de la planta: descargas, evaporación, lodos y agua incorporada al producto?', 'No se mide ni se estima ninguna salida; se desconoce el volumen descargado.', 'Solo se mide la descarga final de forma ocasional (aforos o cálculos), sin registro sistemático.', 'La descarga final tiene medición o aforo periódico documentado.', 'Todas las salidas relevantes están medidas o estimadas con método documentado y verificado.', 'v1'),
  ('P1.4', 'F1', 4, '¿Con qué frecuencia y en qué medio se registran los datos de agua, y hay un responsable asignado a mantenerlos?', 'No existe registro; los datos se reconstruyen de memoria o de recibos.', 'Registro manual esporádico (mensual o por evento), en hojas sueltas o libretas.', 'Registro sistemático en bitácoras, con frecuencia semanal o mensual y responsable asignado.', 'Registro digital diario, con respaldo, validación y acceso controlado del equipo de trabajo.', 'v1'),
  ('P1.5', 'F1', 5, '¿Existe un balance hídrico documentado, con qué periodicidad y con qué nivel de desglose por área y por flujo?', 'No existe balance hídrico o es un esquema anecdótico sin cifras.', 'Balance anual agregado, sin desglose por área ni por flujo.', 'Balance mensual con desglose por área y tipo de uso, documentado en hoja de cálculo.', 'Balance enriquecido mensual con todos los flujos, calidad por corriente y conciliación con mediciones.', 'v1'),
  ('P1.6', 'F1', 6, '¿La brecha del balance (agua no contabilizada) está calculada y es menor al 10 % de las entradas?', 'La brecha supera 40 % o no se calcula.', 'La brecha se ubica entre 20 % y 40 %.', 'La brecha se ubica entre 10 % y 20 %.', 'La brecha es menor a 10 %, está explicada y verificada con mediciones.', 'v1'),
  ('P1.7', 'F1', 7, '¿Los datos de agua son trazables a una fuente y se han verificado en campo o contra la facturación?', 'Los datos no se pueden rastrear a una fuente y no se han verificado.', 'Algunos datos se contrastan con recibos; no se verificaron medidores en campo.', 'Conciliación documentada con la facturación y verificación de medidores en la visita de campo.', 'Datos auditables, conciliados anualmente y verificados con medición independiente (aforo o medidor portátil).', 'v1'),
  ('P2.1', 'F2', 1, '¿El consumo específico de la planta (m³ por unidad de producción) se conoce y cómo se compara con la referencia de su giro industrial?', 'Consumo específico muy superior a la referencia (más de 30 % arriba) o desconocido.', 'Consumo específico entre 10 % y 30 % arriba de la referencia del giro.', 'Consumo específico dentro de ±10 % de la referencia del giro.', 'Consumo específico igual o mejor que la mejor referencia disponible del giro.', 'v1'),
  ('P2.2', 'F2', 2, '¿La planta cuenta con un programa de detección y reparación de fugas o solo atiende las fugas cuando son evidentes?', 'Solo reparación reactiva; las fugas visibles no tienen atención programada.', 'Reparación reactiva con alguna campaña aislada; sin sectorización ni registro.', 'Programa básico de detección y reparación, con registro de fugas atendidas.', 'Programa permanente con sectorización, metas de reducción y verificación de resultados.', 'v1'),
  ('P2.3', 'F2', 3, '¿Cuál es el porcentaje estimado de pérdidas por fugas y desperdicios respecto del consumo total?', 'Pérdidas mayores al 20 % del consumo, o sin estimación.', 'Pérdidas entre 10 % y 20 % del consumo.', 'Pérdidas entre 5 % y 10 % del consumo.', 'Pérdidas menores al 5 %, con causa identificada y controlada.', 'v1'),
  ('P2.4', 'F2', 4, '¿Los equipos que más agua consumen (torres de enfriamiento, calderas, chillers y equipos de un solo paso) operan con criterios de eficiencia?', 'Torres con 1–2 ciclos de concentración o enfriamiento de un solo paso; calderas sin retorno de condensados.', 'Torres con 2–3 ciclos y purgas manuales; retorno de condensados parcial o inexistente.', 'Torres con 4–5 ciclos controlados, purgas optimizadas y retorno de condensados documentado.', 'Ciclos optimizados según la calidad de reposición, purgas automáticas y retorno de condensados ≥ 80 %.', 'v1'),
  ('P2.5', 'F2', 5, '¿Los procesos de lavado y enjuague tienen control de flujos, contadores o prácticas que reduzcan el consumo?', 'Lavados con manguera abierta o flujo continuo sin control.', 'Controles parciales (operador cierra válvulas) sin medición ni procedimiento escrito.', 'Procedimientos documentados de lavado con control de flujo y contadores en las líneas principales.', 'Lavados optimizados con reutilización de enjuagues, control automático y metas por línea.', 'v1'),
  ('P2.6', 'F2', 6, '¿Los usos generales (sanitarios, regaderas, comedor y riego de áreas verdes) tienen dispositivos ahorradores y control operativo?', 'Riego continuo o sin control, muebles sin dispositivos ahorradores y fugas evidentes.', 'Dispositivos ahorradores aislados y riego sin programa definido.', 'Dispositivos ahorradores en la mayoría de los muebles y riego programado por temporada.', 'Usos generales de bajo consumo, riego con tecnología eficiente y agua de fuente alternativa.', 'v1'),
  ('P2.7', 'F2', 7, '¿La planta conoce el contexto de estrés hídrico de su cuenca y cuenta con medidas para reducir su exposición?', 'No se conoce el contexto de cuenca; la planta opera en zona de estrés alto sin mitigación.', 'Contexto conocido de forma general, sin análisis de riesgo ni medidas.', 'Riesgo de cuenca identificado y documentado, con medidas básicas de mitigación.', 'Riesgo monitoreado, con plan de adaptación y metas de reducción de la exposición.', 'v1'),
  ('P2.8', 'F2', 8, '¿Existen metas de reducción del consumo y se da seguimiento a un indicador de eficiencia?', 'No existen metas ni indicadores de consumo.', 'Se registra el consumo total, sin meta ni indicador de eficiencia.', 'Indicador de consumo específico calculado y meta anual definida con seguimiento.', 'Metas por área, revisión periódica con la dirección y resultados verificables.', 'v1'),
  ('P3.1', 'F3', 1, '¿La planta cuenta con título de concesión o asignación de agua vigente para todas sus fuentes y usos?', 'No existe título o está vencido sin trámite.', 'Título vigente con observaciones, o inconsistente con fuentes o volúmenes operados.', 'Título vigente y consistente con las fuentes y los volúmenes operados.', 'Títulos vigentes, actualizados e inscritos en el REPDA, con verificación documental completa.', 'v1'),
  ('P3.2', 'F3', 2, '¿El volumen extraído está medido y se mantiene dentro del volumen anual concesionado?', 'Se extrae por encima del volumen concesionado sin control.', 'No se compara el volumen extraído con el autorizado; riesgo de sobreexplotación.', 'Volumen medido y dentro del autorizado, con seguimiento periódico.', 'Gestión activa del volumen: medición, proyección y trámites de ampliación o cesión cuando se requieren.', 'v1'),
  ('P3.3', 'F3', 3, '¿La planta cuenta con permiso de descarga vigente y cumple las condiciones particulares que le fijó la autoridad o el organismo operador?', 'Sin permiso de descarga, o descarga en condiciones no permitidas.', 'Permiso vencido o en renovación, o condiciones particulares incumplidas parcialmente.', 'Permiso vigente y condiciones particulares cumplidas y documentadas.', 'Permiso vigente, condiciones verificadas con monitoreo propio y comunicación con el organismo operador.', 'v1'),
  ('P3.4', 'F3', 4, '¿Los resultados del muestreo del efluente del diagnóstico cumplen los límites de la NOM-001-SEMARNAT-2021 o de la NOM-002-SEMARNAT-1996, según el destino de la descarga?', 'Resultados fuera de límites de forma grave, o sin muestreo que permita verificarlo.', 'Desviaciones menores u ocasionales en parámetros no críticos.', 'Todos los parámetros del muestreo dentro de los límites aplicables.', 'Cumplimiento sostenido, con historial de análisis y márgenes de seguridad verificados.', 'v1'),
  ('P3.5', 'F3', 5, '¿La planta monitorea periódicamente la calidad de su descarga con laboratorio acreditado?', 'Nunca se han realizado análisis; se desconoce la calidad de la descarga.', 'Análisis aislados, sin periodicidad ni laboratorio acreditado.', 'Monitoreo programado con laboratorio acreditado y registro de resultados.', 'Monitoreo periódico con tendencias, alertas por desviación y plan de acción.', 'v1'),
  ('P3.6', 'F3', 6, '¿La planta está al corriente en el pago de derechos por aprovechamiento y descarga y en sus obligaciones ante el organismo operador?', 'Adeudos o incumplimiento de obligaciones con la autoridad.', 'Pagos al corriente, con retrasos esporádicos o comprobantes incompletos.', 'Pagos y trámites al corriente y documentados.', 'Gestión administrativa completa, con calendario de obligaciones y responsable asignado.', 'v1'),
  ('P3.7', 'F3', 7, '¿Se ha evaluado la viabilidad regulatoria de los proyectos de reúso conforme a la NOM-003 y a los artículos 158 y 163 de la Ley de Aguas del Estado de Tamaulipas?', 'No se conoce el marco de reúso y no se han evaluado trámites.', 'Se conoce el marco, pero no se han realizado gestiones ni evaluaciones.', 'Viabilidad de reúso evaluada (NOM-003, artículos 158 y 163) y trámites identificados.', 'Gestión proactiva: solicitudes presentadas, permisos de reúso en trámite o vigentes y relación institucional documentada.', 'v1'),
  ('P4.1', 'F4', 1, '¿Qué porcentaje del agua consumida corresponde a agua reusada o recirculada?', 'Reúso o recirculación entre 0 % y 5 % del consumo.', 'Reúso o recirculación entre 5 % y 20 % del consumo.', 'Reúso o recirculación entre 20 % y 50 % del consumo.', 'Reúso o recirculación mayor al 50 % del consumo.', 'v1'),
  ('P4.2', 'F4', 2, '¿La recirculación en torres de enfriamiento, calderas y otros sistemas está medida y controlada?', 'Sin recirculación; sistemas de un solo paso o purga total.', 'Recirculación incipiente, sin medición de ciclos ni del caudal de reposición.', 'Recirculación medida, con ciclos definidos y purgas controladas.', 'Recirculación optimizada, medida y con indicadores de desempeño por sistema.', 'v1'),
  ('P4.3', 'F4', 3, '¿Se conoce la calidad de las corrientes de agua de la planta y los requisitos de calidad de cada uso receptor?', 'Se desconoce la calidad de las corrientes internas.', 'Solo se conocen algunos parámetros de la descarga final.', 'Caracterización de las corrientes relevantes y de los requisitos de calidad por uso.', 'Matriz calidad–uso completa, actualizada y verificada con laboratorio.', 'v1'),
  ('P4.4', 'F4', 4, '¿Se han identificado oportunidades de reúso en cascada entre procesos con requisitos de calidad decrecientes?', 'No se han identificado oportunidades de reúso.', 'Oportunidades identificadas de forma general, sin análisis.', 'Cascadas potenciales identificadas por corriente y uso receptor, con volumen estimado.', 'Cascadas evaluadas técnicamente, con balance y proyectos definidos.', 'v1'),
  ('P4.5', 'F4', 5, '¿Existe al menos una alternativa de reúso o de tratamiento evaluada técnica y económicamente?', 'Sin estudios ni evaluaciones de alternativas.', 'Ideas o estudios preliminares sin dimensionamiento.', 'Al menos una alternativa evaluada con caudal, calidad y costo de orden de magnitud.', 'Cartera de alternativas con CAPEX/OPEX, retorno y priorización.', 'v1'),
  ('P4.6', 'F4', 6, '¿La planta aprovecha o ha evaluado fuentes alternas, como la captación pluvial o el agua residual tratada del organismo operador municipal?', 'No se aprovechan fuentes alternas ni se han evaluado.', 'Captación pluvial parcial o en desuso; sin evaluación de agua tratada municipal.', 'Una fuente alterna evaluada o en operación parcial.', 'Fuentes alternas operando y contabilizadas en el balance.', 'v1'),
  ('P4.7', 'F4', 7, '¿Existe infraestructura (red de agua tratada, interconexiones, almacenamiento) que permita dirigir las corrientes a usos de menor exigencia?', 'Sin red ni interconexiones; es imposible dirigir una corriente a otro uso.', 'Interconexiones aisladas o informales, sin control.', 'Red de reúso o interconexiones identificadas y operadas con control básico.', 'Red de reúso dedicada, sectorizada y monitoreada, con calidad garantizada.', 'v1'),
  ('P4.8', 'F4', 8, '¿La planta tiene una meta de reúso y un proyecto o programa de circularidad en marcha?', 'Sin metas ni proyecto de circularidad.', 'Intención declarada, sin plan ni responsables.', 'Meta de reúso y proyecto priorizado en el Plan de Acción.', 'Programa de circularidad con metas, presupuesto, responsables y seguimiento.', 'v1'),
  ('P5.1', 'F5', 1, '¿La planta cuenta con un inventario de infraestructura hidráulica completo, actualizado y verificado en campo?', 'No existe inventario de infraestructura.', 'Inventario parcial o desactualizado, sin verificación en campo.', 'Inventario completo, con estado y especificaciones, verificado en campo.', 'Inventario actualizado y codificado con TAG, con hoja de vida y actualización periódica.', 'v1'),
  ('P5.2', 'F5', 2, '¿Cuál es el estado físico predominante de los activos hídricos (índice de conservación del inventario)?', 'Predominan activos deficientes o fuera de servicio; índice de conservación menor a 50.', 'Índice de conservación entre 50 y 70.', 'Índice de conservación entre 70 y 85.', 'Índice de conservación mayor a 85, con activos en muy buen estado.', 'v1'),
  ('P5.3', 'F5', 3, '¿La capacidad de captación, almacenamiento, tratamiento y distribución es suficiente para la demanda actual y la proyectada?', 'Infraestructura insuficiente; se recurre a pipas, tandeo o by-pass.', 'Capacidad suficiente con limitaciones frecuentes.', 'Capacidad suficiente, con limitaciones menores y planes de respaldo.', 'Capacidad suficiente con margen de expansión documentado.', 'v1'),
  ('P5.4', 'F5', 4, '¿Existe un programa de mantenimiento para los activos hídricos y deja registro de su ejecución?', 'Sin programa ni registros; mantenimiento inexistente.', 'Mantenimiento correctivo predominante, sin programa documentado.', 'Programa preventivo documentado, con órdenes de trabajo y registro.', 'Mantenimiento preventivo y predictivo, con indicadores y hoja de vida por activo.', 'v1'),
  ('P5.5', 'F5', 5, '¿Los activos críticos cuentan con respaldo o redundancia para mantener la continuidad del servicio?', 'Activos críticos sin respaldo; una falla detiene el proceso.', 'Respaldo parcial o informal en algunos activos críticos.', 'Respaldos definidos para los activos críticos principales.', 'Redundancia diseñada y probada, con plan de continuidad vigente.', 'v1'),
  ('P5.6', 'F5', 6, '¿La infraestructura cuenta con instrumentación operativa (niveles, presiones, dosificación) en los puntos clave?', 'Sin instrumentación operativa.', 'Instrumentación mínima, sin calibración ni registro.', 'Instrumentación funcionando en los puntos clave (nivel, presión, dosificación).', 'Instrumentación calibrada, integrada al control y con alarmas.', 'v1'),
  ('P5.7', 'F5', 7, '¿Con qué frecuencia fallan los sistemas de agua y qué impacto tienen esas fallas en la operación?', 'Fallas frecuentes, con paros de proceso o incumplimientos.', 'Fallas recurrentes con afectación parcial de la operación.', 'Fallas esporádicas, atendidas dentro del programa de mantenimiento.', 'Operación estable, con registro de confiabilidad y análisis de causa raíz.', 'v1'),
  ('P5.8', 'F5', 8, '¿Cuántas horas de autonomía ofrece el almacenamiento de agua ante una interrupción del suministro?', 'Autonomía menor a 4 horas.', 'Autonomía entre 4 y 12 horas.', 'Autonomía entre 12 y 24 horas.', 'Autonomía mayor a 24 horas, con reserva sectorizada.', 'v1'),
  ('P6.1', 'F6', 1, '¿Existe un responsable designado para la gestión del agua, con funciones y dedicación definidas?', 'Sin responsable designado para la gestión del agua.', 'Responsable con funciones parciales, sin dedicación ni funciones documentadas.', 'Responsable designado, con equipo y funciones documentadas.', 'Responsable con dedicación sustantiva, perfil técnico y respaldo explícito de la dirección.', 'v1'),
  ('P6.2', 'F6', 2, '¿Existe presupuesto asignado para la operación, el mantenimiento y los proyectos del sistema hídrico?', 'No existe presupuesto para el sistema hídrico.', 'Presupuesto reactivo, aprobado caso por caso.', 'Presupuesto anual aprobado para operación y mantenimiento.', 'Presupuesto plurianual, con partidas para eficiencia y circularidad.', 'v1'),
  ('P6.3', 'F6', 3, '¿El personal operativo y de mantenimiento recibe capacitación en uso eficiente del agua?', 'Nunca se ha capacitado al personal en el uso del agua.', 'Capacitación esporádica, sin registro.', 'Programa anual de capacitación, documentado.', 'Programa con evaluación de competencias y personal certificado.', 'v1'),
  ('P6.4', 'F6', 4, '¿Existe una política y metas de agua aprobadas por la dirección y conocidas por el personal?', 'No existen política ni metas de agua.', 'Metas verbales o sin seguimiento.', 'Política y metas documentadas y conocidas por el personal.', 'Política y metas aprobadas por la dirección, con presupuesto y seguimiento formal.', 'v1'),
  ('P6.5', 'F6', 5, '¿Se reportan periódicamente indicadores de agua a la dirección, al corporativo o en un informe ESG?', 'No se reportan indicadores de agua.', 'Reporte ocasional, sin indicadores definidos.', 'Indicadores de agua reportados periódicamente a la dirección.', 'Reporte periódico interno y externo (ESG o sostenibilidad), con verificación.', 'v1'),
  ('P6.6', 'F6', 6, '¿La dirección participa en las decisiones de agua y promueve una cultura de mejora ambiental?', 'La decisión sobre el agua es ajena a la dirección; sin involucramiento.', 'Interés declarado, sin acciones ni asignación de recursos.', 'Dirección informada y participativa en las decisiones de agua.', 'Liderazgo visible, con certificaciones o reconocimientos y cultura de mejora documentada.', 'v1')
on conflict (code) do update set
  factor = excluded.factor,
  orden = excluded.orden,
  texto = excluded.texto,
  rubrica_02 = excluded.rubrica_02,
  rubrica_35 = excluded.rubrica_35,
  rubrica_68 = excluded.rubrica_68,
  rubrica_910 = excluded.rubrica_910,
  version = excluded.version,
  activo = true;

-- 2b. Catálogo de factores de la nueva calificación por áreas.
-- Se mantiene separado de ivoh_factors (índice v1, inmutable) para no alterar
-- el catálogo histórico ni los diagnósticos ya creados con la versión 1.
create table if not exists public.ivoh_area_factors (
  factor_code        text primary key check (factor_code in ('F1','F2','F3','F4','F5','F6')),
  nombre             text not null,
  peso               numeric(3,2) not null check (peso > 0 and peso <= 1),
  preguntas_esperadas smallint not null check (preguntas_esperadas between 1 and 20)
);

insert into public.ivoh_area_factors (factor_code,nombre,peso,preguntas_esperadas) values
  ('F1','Medición, datos y balance hídrico',0.15,7),
  ('F2','Intensidad y eficiencia del uso del agua',0.20,8),
  ('F3','Cumplimiento normativo y gestión regulatoria',0.20,7),
  ('F4','Potencial de circularidad y reúso',0.20,8),
  ('F5','Infraestructura y estado de los activos hídricos',0.15,8),
  ('F6','Gobernanza, capacidades y compromiso organizacional',0.10,6)
on conflict (factor_code) do update set
  nombre = excluded.nombre,
  peso = excluded.peso,
  preguntas_esperadas = excluded.preguntas_esperadas;

alter table public.ivoh_area_factors enable row level security;
drop policy if exists ivoh_area_factors_sel on public.ivoh_area_factors;
create policy ivoh_area_factors_sel on public.ivoh_area_factors
  for select to authenticated using (true);
revoke all on public.ivoh_area_factors from public, anon, authenticated;
grant select on public.ivoh_area_factors to authenticated, service_role;

comment on table public.ivoh_area_factors is
  'U1: catálogo de factores de la calificación por áreas (nombres y pesos oficiales); separado de ivoh_factors v1 para no alterar el índice histórico.';

-- 3. Respuestas por diagnóstico/pregunta.
create table if not exists public.ivoh_answers (
  id              uuid primary key default gen_random_uuid(),
  diagnostic_id   uuid not null references public.diagnostics(id) on delete cascade,
  question_id     uuid not null references public.ivoh_questions(id) on delete restrict,
  score           numeric(3,1) not null check (score between 0 and 10),
  evidence        text not null check (btrim(evidence) <> ''),
  created_by      uuid default auth.uid() references public.profiles(user_id),
  updated_by      uuid default auth.uid() references public.profiles(user_id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint uq_ivoh_answers_diag_question unique (diagnostic_id, question_id)
);

create index if not exists idx_ivoh_answers_diag on public.ivoh_answers(diagnostic_id);
create index if not exists idx_ivoh_answers_question on public.ivoh_answers(question_id);

alter table public.ivoh_answers enable row level security;

drop policy if exists ivoh_answers_sel on public.ivoh_answers;
create policy ivoh_answers_sel on public.ivoh_answers
  for select to authenticated
  using (public.is_tenant_member(
    (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
  ));

drop policy if exists ivoh_answers_ins on public.ivoh_answers;
create policy ivoh_answers_ins on public.ivoh_answers
  for insert to authenticated
  with check (
    public.is_tenant_member(
      (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
    )
    and public.my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
  );

drop policy if exists ivoh_answers_upd on public.ivoh_answers;
create policy ivoh_answers_upd on public.ivoh_answers
  for update to authenticated
  using (
    public.is_tenant_member(
      (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
    )
    and public.my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
  )
  with check (
    public.is_tenant_member(
      (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
    )
    and public.my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
  );

drop policy if exists ivoh_answers_del on public.ivoh_answers;
create policy ivoh_answers_del on public.ivoh_answers
  for delete to authenticated
  using (
    public.is_tenant_member(
      (select d.organization_id from public.diagnostics d where d.id = diagnostic_id)
    )
    and public.my_diagnostic_role(diagnostic_id) in ('coordinador','equipo')
  );

-- Autoría no falsificable: el cliente autenticado no puede cambiar created_by/updated_by.
create or replace function public.trg_ivoh_answers_author()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if new.diagnostic_id is distinct from old.diagnostic_id
       or new.question_id is distinct from old.question_id then
      raise exception 'IVOH: claves de respuesta inmutables.' using errcode='42501';
    end if;
    new.created_by := old.created_by;
  end if;
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
    end if;
    new.updated_by := auth.uid();
  end if;
  return new;
end; $$;

drop trigger if exists ivoh_answers_author on public.ivoh_answers;
create trigger ivoh_answers_author
  before insert or update on public.ivoh_answers
  for each row execute function public.trg_ivoh_answers_author();

revoke all on function public.trg_ivoh_answers_author() from public, anon, authenticated;
-- Candado post-R4: una respuesta no se modifica ni borra si el diagnóstico
-- ya tiene un acta R4 validada para su versión de índice.
create or replace function public.trg_ivoh_answers_r4_lock()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_diagnostic uuid;
  v_version uuid;
begin
  v_diagnostic := coalesce(new.diagnostic_id, old.diagnostic_id);
  select d.index_version_id into v_version from public.diagnostics d where d.id = v_diagnostic;
  if exists (select 1 from public.ivoh_evaluations e
             where e.diagnostic_id = v_diagnostic
               and e.version_id = v_version
               and e.estado = 'validado_r4') then
    raise exception 'IVOH: respuestas bloqueadas tras el acta R4.' using errcode='42501';
  end if;
  return coalesce(new, old);
end; $$;

drop trigger if exists ivoh_answers_r4_lock on public.ivoh_answers;
create trigger ivoh_answers_r4_lock
  before insert or update or delete on public.ivoh_answers
  for each row execute function public.trg_ivoh_answers_r4_lock();

revoke all on function public.trg_ivoh_answers_r4_lock() from public, anon, authenticated;



drop trigger if exists ivoh_answers_updated_at on public.ivoh_answers;
create trigger ivoh_answers_updated_at
  before update on public.ivoh_answers
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.ivoh_answers to authenticated;
revoke all on public.ivoh_answers from anon;

comment on table public.ivoh_answers is
  'U1: respuestas IVOH por diagnóstico y pregunta; UNIQUE(diagnostic_id, question_id), score 0–10 y evidencia obligatoria.';

-- 4. Vista de detalle por factor: sin persistir agregados y sin promediar parciales.
create or replace view public.v_ivoh_factor_detail
with (security_invoker = true) as
with factor_codes(factor_code) as (
  values ('F1'),('F2'),('F3'),('F4'),('F5'),('F6')
),
diagnostics_base as (
  select d.id as diagnostic_id, d.organization_id, d.index_version_id
  from public.diagnostics d
)
select
  db.diagnostic_id,
  fc.factor_code,
  coalesce(f.nombre, '') as factor_nombre,
  coalesce(f.peso, 0)::numeric(3,2) as peso,
  count(q.id)::integer as preguntas_totales,
  count(a.id)::integer as preguntas_calificadas,
  coalesce(sum(a.score), 0)::numeric(4,1) as puntos_obtenidos,
  (count(q.id) * 10)::numeric(4,1) as puntos_maximos,
  case
    when count(q.id) > 0 and count(a.id) = count(q.id)
      then round((sum(a.score) / (count(q.id) * 10)) * 10, 1)
    else null
  end as calificacion,
  (count(q.id) > 0 and count(a.id) = count(q.id)) as completo
from diagnostics_base db
cross join factor_codes fc
left join public.v_ivoh_questions q
  on q.factor = fc.factor_code and q.version = 'v1' and q.activo = true
left join public.ivoh_answers a
  on a.diagnostic_id = db.diagnostic_id and a.question_id = q.id
left join public.ivoh_area_factors f
  on f.factor_code = fc.factor_code
group by db.diagnostic_id, fc.factor_code, f.nombre, f.peso;

revoke all on public.v_ivoh_factor_detail from public, anon, authenticated, service_role;
grant select on public.v_ivoh_factor_detail to authenticated, service_role;

comment on view public.v_ivoh_factor_detail is
  'U1: n/m, puntos, máximos y calificación ROUND(...,1) por factor; calificación NULL en captura parcial (nunca promedia parcial).';

-- 5. Transición de compatibilidad: la vista histórica queda como legacy y
-- v_ivoh_score sigue disponible para M13/informes hasta U2.
do $$
begin
  if to_regclass('public.v_ivoh_score') is not null
     and to_regclass('public.v_ivoh_score_legacy') is null then
    execute 'alter view public.v_ivoh_score rename to v_ivoh_score_legacy';
  end if;
end $$;

create or replace view public.v_ivoh_score
with (security_invoker = true) as
with agg as (
  select d.id as diagnostic_id, d.index_version_id as version_id,
    round(sum(f.peso * e.puntaje),1) as ivoh,
    jsonb_object_agg(e.factor_code, e.puntaje order by e.factor_code) as serie_factores,
    jsonb_agg(jsonb_build_object('factor_code',e.factor_code,'peso',f.peso,'puntaje',e.puntaje,
      'aportacion',round(f.peso*e.puntaje,2)) order by e.factor_code) as por_factor
  from public.diagnostics d
  join public.ivoh_evaluations e on e.diagnostic_id=d.id and e.version_id=d.index_version_id and e.estado='validado_r4'
  join public.ivoh_factors f on f.version_id=e.version_id and f.factor_code=e.factor_code
  group by d.id,d.index_version_id
)
select a.*, s.nivel as semaforo, s.label as semaforo_label
from agg a left join public.ivoh_semaforo s
  on a.ivoh >= s.min_total and a.ivoh <= s.max_total;

revoke all on public.v_ivoh_score from public, anon, authenticated, service_role;
revoke all on public.v_ivoh_score_legacy from public, anon, authenticated, service_role;
grant select on public.v_ivoh_score to authenticated, service_role;
grant select on public.v_ivoh_score_legacy to authenticated, service_role;

comment on view public.v_ivoh_score_legacy is
  'U1: vista histórica de captura manual por factor, preservada para M13 e informes; se elimina en migración 59 si el PO confirma.';
comment on view public.v_ivoh_score is
  'U1: vista de compatibilidad temporal; delega en v_ivoh_score_legacy hasta que U2 publique el cálculo por áreas.';
