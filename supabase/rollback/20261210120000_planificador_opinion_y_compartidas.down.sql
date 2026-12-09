-- Deshace 20261210120000_planificador_opinion_y_compartidas.sql. Borra las opiniones y las visitas compartidas:
-- correr a mano y solo si hace falta (antes, respaldar las dos tablas).
drop table if exists public.planificador_compartida;
drop table if exists public.planificador_opinion;
