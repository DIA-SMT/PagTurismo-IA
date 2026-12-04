-- «Dónde dormir» (Planificá) pasa a ser la puerta a la sección Alojamientos: se publica con un resumen que dice
-- lo que es, el ícono de la cama y su texto en inglés y portugués. Solo si sigue siendo el borrador pendiente de la
-- carga inicial; si alguien ya la editó desde el panel, no se toca. Queda en la auditoría (actor «sistema»).
update public.contenidos
set estado = 'publicado',
    datos = datos || $guia${"resumen":"Hoteles, hostels y departamentos habilitados en la ciudad, según el registro oficial del Ente Tucumán Turismo.","icono":"cama","secciones":[{"titulo":"Alojamientos habilitados","texto":"Están en la sección Alojamientos: hoteles por estrellas, hostels y departamentos, con dirección, teléfono y cómo llegar.","traducciones":{"en":{"titulo":"Licensed accommodation","texto":"See the Accommodation section: hotels by stars, hostels and apartments, with address, phone and directions."},"pt":{"titulo":"Hospedagens habilitadas","texto":"Veja a seção Hospedagem: hotéis por estrelas, hostels e apartamentos, com endereço, telefone e como chegar."}}}],"traducciones":{"en":{"titulo":"Where to stay","resumen":"Licensed hotels, hostels and apartments in the city, from the official registry of Ente Tucumán Turismo."},"pt":{"titulo":"Onde ficar","resumen":"Hotéis, hostels e apartamentos habilitados na cidade, segundo o registro oficial do Ente Tucumán Turismo."}}}$guia$::jsonb
where coleccion = 'planifica'
  and slug = 'donde-dormir'
  and estado = 'borrador'
  and datos ->> 'resumen' like 'Pendiente%';
