-- Ubicación de 35 lugares publicados que no la tenían: para el mapa del día de «Planificá tu visita», el mapa de la
-- ciudad y los alojamientos cerca. Salen de OpenStreetMap (Nominatim): por el número de puerta de la dirección de la
-- ficha o por el propio comercio/teatro cargado en OSM; el Museo San Francisco usa la del templo. Solo completa los
-- que siguen sin coordenadas: si alguien ya las cargó desde el panel, no se tocan. Queda en la auditoría.
-- Sin ubicación fiable (se cargan desde el panel): campus-educativo-ambiental, florencia-rosello-pasteleria,
-- la-9-pena-y-restobar, la-rural-parque, museo-escultorico, totem-parque-9-de-julio.
update public.contenidos c
set datos = jsonb_set(c.datos, '{coordenadas}', jsonb_build_object('lat', u.lat, 'lng', u.lng))
from (values
  ('beans', -26.828889, -65.208159),
  ('el-alto-de-la-lechuza', -26.828833, -65.215412),
  ('el-cardon', -26.832022, -65.201636),
  ('el-molino', -26.830740, -65.205473),
  ('el-portal-comidas-regionales', -26.831249, -65.202679),
  ('filipo', -26.828171, -65.204217),
  ('grido-helados', -26.831213, -65.203879),
  ('il-postino', -26.826911, -65.203831),
  ('jockey-club', -26.829738, -65.203647),
  ('la-casa-de-yamil', -26.818193, -65.196224),
  ('la-marina', -26.830970, -65.205151),
  ('la-pizzada', -26.830741, -65.204936),
  ('leno', -26.831160, -65.204157),
  ('lo-de-la-paliza', -26.828939, -65.202762),
  ('los-naranjos-bar-y-patio', -26.830749, -65.202988),
  ('mercado-de-abasto', -26.834138, -65.220944),
  ('mi-nueva-estancia', -26.827130, -65.202393),
  ('midgard-resto-beer-house', -26.830624, -65.198204),
  ('museo-folklorico-provincial', -26.830729, -65.205666),
  ('museo-san-francisco', -26.829492, -65.204608),
  ('oliver-brown', -26.830369, -65.207543),
  ('pena-la-escondida', -26.831211, -65.220901),
  ('pena-la-taba', -26.823377, -65.213001),
  ('pizzeria-kentucky', -26.831178, -65.204064),
  ('positano-bar', -26.823427, -65.241019),
  ('rose', -26.820374, -65.200065),
  ('sala-orestes-caviglia', -26.830365, -65.200695),
  ('san-telmo-sangucheria', -26.831366, -65.195083),
  ('sir-harris', -26.828438, -65.202459),
  ('teatro-alberdi', -26.830803, -65.210889),
  ('teatro-general-manuel-belgrano', -26.831354, -65.209084),
  ('teatro-mercedes-sosa', -26.829691, -65.203729),
  ('teatro-sala-ross', -26.829441, -65.202890),
  ('teatro-san-martin', -26.817809, -65.203351),
  ('tutti-sangucheria', -26.822222, -65.199346)
) as u(slug, lat, lng)
where c.coleccion = 'lugares'
  and c.slug = u.slug
  and coalesce(c.datos -> 'coordenadas' ->> 'lat', '') !~ '^-?[0-9.]+$';
