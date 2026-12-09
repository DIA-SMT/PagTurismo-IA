-- Planificador (Planificá tu visita): «¿Te sirvió?» y las visitas compartidas por enlace. Solo crea dos tablas
-- nuevas: no toca datos. Ninguna guarda nada de la persona (ni lo que escribió ni desde dónde lo pidió).

-- «¿Te sirvió esta visita?»: sí o no, con IA o sin IA y en qué idioma. Para el tablero del panel.
create table public.planificador_opinion (
  id bigint generated always as identity primary key,
  creado_at timestamptz not null default now(),
  util boolean not null,
  con_ia boolean not null,
  idioma text not null check (idioma in ('es', 'en', 'pt'))
);
create index planificador_opinion_fecha on public.planificador_opinion (creado_at desc);
alter table public.planificador_opinion enable row level security;

-- Una visita compartida (/planifica?visita=código): la visita tal como se ve, ya revisada campo por campo
-- (lib/planificador-compartir.ts). El código sale de su contenido: la misma visita no se guarda dos veces.
create table public.planificador_compartida (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{12}$'),
  creado_at timestamptz not null default now(),
  vence date not null,
  plan jsonb not null check (jsonb_typeof(plan) = 'object' and pg_column_size(plan) < 65536)
);
create index planificador_compartida_vence on public.planificador_compartida (vence);
alter table public.planificador_compartida enable row level security;

-- Sin políticas: el sitio y el visitante no las leen ni las escriben directo; solo el servidor (rol de servicio).
