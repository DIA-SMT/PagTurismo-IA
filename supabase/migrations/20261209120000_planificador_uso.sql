-- Cuántas visitas arma el planificador (Planificá tu visita) y si salieron con IA, para el tablero del panel: en
-- diciembre de 2026 el modelo quedó dado de baja y las visitas se armaron semanas sin IA sin que nadie lo notara.
-- Nada de la persona: ni lo que escribió ni desde dónde lo pidió. Solo crea una tabla nueva: no toca datos.
create table public.planificador_uso (
  id bigint generated always as identity primary key,
  creado_at timestamptz not null default now(),
  con_ia boolean not null,
  modelo text,
  dias smallint not null check (dias between 1 and 7),
  idioma text not null check (idioma in ('es', 'en', 'pt')),
  ms integer not null check (ms >= 0)
);
create index planificador_uso_fecha on public.planificador_uso (creado_at desc);

-- Sin políticas: el sitio y el visitante no la leen ni la escriben; solo el servidor (rol de servicio).
alter table public.planificador_uso enable row level security;
