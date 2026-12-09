-- Deshace 20261210130000_fichas_de_sedes.sql: borra las seis fichas de sedes. Correr a mano y solo si hace falta: si el equipo
-- ya las editó o les cargó fotos desde el panel, se pierde. Antes, respaldarlas:
--   select slug, estado, datos from public.contenidos where coleccion = 'lugares' and slug in (…);
delete from public.contenidos
where coleccion = 'lugares'
  and slug in ('casa-de-la-ciudad', 'plaza-tematica', 'cementerio-del-oeste', 'plaza-los-platanos', 'complejo-ledesma', 'plaza-gutenberg');
