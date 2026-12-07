import type { LandingPage } from './types';

const base = { group: 'sector', published: '2026-12-06', updated: '2026-12-06' } as const;

export const sectors: LandingPage[] = [
  {
    ...base,
    slug: 'inmobiliarias',
    label: 'Inmobiliarias',
    title: 'Agente de WhatsApp con IA para inmobiliarias',
    description: 'Atiende consultas de propiedades por WhatsApp, califica interesados, entiende sus fotos y agenda visitas en tu calendario con un agente de IA.',
    h1: 'Agente de WhatsApp con IA para inmobiliarias y corredores',
    eyebrow: 'Sector inmobiliario',
    intro: 'En el mercado inmobiliario, quien responde primero suele quedarse con el cliente. El agente atiende cada consulta al instante y lleva al interesado hasta la visita.',
    quick: {
      q: '¿Cómo ayuda un agente de IA a una inmobiliaria?',
      a: 'Atiende por WhatsApp las consultas sobre propiedades a cualquier hora, pregunta lo necesario para calificar al interesado (zona, presupuesto, tipo de inmueble), interpreta las fotos que envía y agenda visitas en el calendario del asesor. Los asesores se concentran en las visitas y el cierre.',
    },
    sections: [
      {
        h2: 'Los problemas más comunes de una inmobiliaria',
        bullets: ['Consultas fuera de horario que se enfrían antes de la mañana.', 'Muchos curiosos y pocos compradores reales.', 'Asesores que repiten la misma información de cada propiedad.', 'Visitas mal coordinadas.'],
      },
      {
        h2: 'Cómo lo resuelve el agente',
        steps: [
          'Responde de inmediato con la información de la propiedad que cargaste.',
          'Califica: zona, presupuesto, compra o alquiler, plazo.',
          'Si el interesado envía una foto de un inmueble que le gustó, la interpreta y propone opciones parecidas.',
          'Agenda la visita con el asesor disponible.',
          'Da seguimiento a quien no confirmó.',
        ],
      },
      {
        h2: 'Qué queda registrado',
        paragraphs: ['Cada interesado se convierte en una oportunidad con su etapa, para que el equipo vea quién está listo para visita y a quién conviene retomar.'],
      },
    ],
    faq: [
      { q: '¿Puede enviar fotos y fichas de propiedades?', a: 'El agente responde con la información que cargas. Puedes tener la información de tus propiedades en documentos o sincronizarla desde Google Drive.' },
      { q: '¿Funciona con varios asesores?', a: 'El agente agenda según la disponibilidad de tu calendario y tu equipo puede tomar cualquier conversación.' },
    ],
    related: ['/agente-comercial-inteligente', '/crm-whatsapp', '/paises/peru'],
    keywords: ['chatbot para inmobiliarias', 'agente de IA para inmobiliaria', 'ventas inmobiliarias con IA', 'WhatsApp para corredores de bienes raíces', 'automatizar visitas de propiedades'],
  },
  {
    ...base,
    slug: 'tiendas-de-moda',
    label: 'Tiendas de moda y ropa',
    title: 'Agente de WhatsApp con IA para tiendas de moda y ropa',
    description: 'Muestra tu catálogo de ropa con fotos, responde por tallas, colores y precios, y atiende pedidos por WhatsApp con un agente de IA.',
    h1: 'Agente de WhatsApp con IA para tiendas de ropa y moda',
    eyebrow: 'Moda y ropa',
    intro: 'La ropa se vende con fotos, tallas y respuestas rápidas. El agente muestra tu catálogo y contesta lo mismo de siempre, para que tú atiendas los pedidos.',
    quick: {
      q: '¿Cómo vende ropa por WhatsApp un agente de IA?',
      a: 'Presenta los productos de tu catálogo con foto y precio, responde por tallas, colores y disponibilidad, y entiende las fotos que envía la clienta para orientarla hacia lo que tienes. Registra cada conversación y retoma a quien preguntó y no compró.',
    },
    sections: [
      {
        h2: 'Un catálogo pensado para moda',
        paragraphs: ['Al elegir el tipo de negocio, el catálogo usa campos propios de la moda y muestra los precios en la moneda de tu país. Subes las fotos de cada prenda y el agente las usa al conversar.'],
      },
      {
        h2: 'Lo que automatiza',
        bullets: ['Consultas de talla, color y precio.', 'Envío de fotos de las prendas pedidas.', 'Información de envíos y cambios, si la cargas.', 'Seguimiento a quien se quedó en "lo pienso".'],
      },
      {
        h2: 'Cuando la clienta envía una foto',
        paragraphs: ['Si te manda la captura de una prenda que vio en redes, el agente interpreta la imagen y le responde con lo que tienes parecido en tu catálogo.'],
      },
    ],
    faq: [
      { q: '¿Cuántas fotos de productos puedo subir?', a: 'Depende de tu plan; cada plan indica su límite de fotos del catálogo.' },
      { q: '¿Puedo importar mis productos?', a: 'Sí, el catálogo permite importar productos desde un archivo CSV.' },
    ],
    related: ['/vendedor-virtual', '/sectores/comercio-minorista', '/paises/mexico'],
    keywords: ['chatbot para tienda de ropa', 'vender ropa por WhatsApp', 'catálogo de ropa en WhatsApp', 'agente de IA para boutique'],
  },
  {
    ...base,
    slug: 'restaurantes',
    label: 'Restaurantes y comida',
    title: 'Agente de WhatsApp con IA para restaurantes y delivery',
    description: 'Comparte tu carta, responde por platos, precios y horarios, y toma consultas de pedidos por WhatsApp con un agente de IA para tu restaurante.',
    h1: 'Agente de WhatsApp con IA para restaurantes y negocios de comida',
    eyebrow: 'Restaurantes y comida',
    intro: 'En un restaurante el WhatsApp suena en plena hora punta. El agente contesta la carta, los horarios y los precios, y tu equipo se concentra en cocinar y despachar.',
    quick: {
      q: '¿Para qué sirve un agente de IA en un restaurante?',
      a: 'Para responder por WhatsApp las preguntas repetidas sobre la carta, precios, horarios, zonas de reparto y reservas, incluso cuando el local está lleno, y dejar registrado cada contacto. El personal toma la conversación cuando hace falta confirmar un pedido especial.',
    },
    sections: [
      {
        h2: 'Tu carta siempre actualizada',
        paragraphs: ['El catálogo para comida permite describir cada plato con foto y precio. Si cambias un precio o retiras un plato, el agente usa la información nueva.'],
      },
      {
        h2: 'Qué responde el agente',
        bullets: ['Carta, ingredientes y precios.', 'Horarios y zonas de reparto que configures.', 'Reservas y reuniones para eventos, con Google Calendar.', 'Promociones del día que cargues.'],
      },
      {
        h2: 'Qué sigue en manos de tu personal',
        paragraphs: ['Los pedidos con cambios, los reclamos y todo lo que requiera confirmar con cocina o reparto los toma tu equipo desde el panel.'],
      },
    ],
    faq: [
      { q: '¿Puede tomar pedidos completos?', a: 'Puede orientar al cliente y registrar el interés; la confirmación final de pedidos con variaciones conviene que la haga tu equipo.' },
      { q: '¿Sirve para pastelerías y cafeterías?', a: 'Sí, cualquier negocio de comida con carta y consultas frecuentes.' },
    ],
    related: ['/vendedor-virtual', '/asistente-virtual-whatsapp', '/paises/peru'],
    keywords: ['chatbot para restaurantes', 'WhatsApp para restaurantes', 'bot de pedidos por WhatsApp', 'atención automática delivery', 'agente de IA para pastelería'],
  },
  {
    ...base,
    slug: 'tecnologia-y-electronica',
    label: 'Tecnología y electrónica',
    title: 'Agente de WhatsApp con IA para tiendas de tecnología',
    description: 'Responde por modelos, especificaciones y precios de equipos, entiende fotos de productos y atiende consultas por WhatsApp con un agente de IA.',
    h1: 'Agente de WhatsApp con IA para tiendas de tecnología y electrónica',
    eyebrow: 'Tecnología y electrónica',
    intro: 'En tecnología los clientes comparan modelos, memoria, garantía y precio. El agente responde con tus fichas y no se confunde entre una variante y otra.',
    quick: {
      q: '¿Cómo ayuda un agente de IA a una tienda de tecnología?',
      a: 'Responde por especificaciones, precios, stock y garantía usando el catálogo y los documentos de la tienda, y puede interpretar la foto de un equipo o de una caja que envíe el cliente para identificar de qué producto se trata.',
    },
    sections: [
      {
        h2: 'Catálogo con las características que importan',
        paragraphs: ['El tipo de negocio "tecnología" adapta los campos del catálogo para describir los equipos con sus especificaciones, además de foto y precio en tu moneda.'],
      },
      {
        h2: 'Preguntas que resuelve',
        bullets: ['Diferencias entre dos modelos de tu catálogo.', 'Disponibilidad y precio actualizado.', 'Políticas de garantía y soporte que documentes.', 'Compatibilidad, cuando la tengas registrada.'],
      },
      {
        h2: 'Cuando hay una foto de por medio',
        paragraphs: ['Si el cliente envía la foto de un equipo, de una etiqueta o de una caja, el agente la interpreta y responde con la información relacionada de tu catálogo.'],
      },
    ],
    faq: [
      { q: '¿Puedo cargar manuales o fichas técnicas?', a: 'Sí. Los documentos que cargas, o sincronizas desde Google Drive, forman parte del conocimiento del agente.' },
      { q: '¿Soporta precios en distintas monedas?', a: 'El catálogo usa la moneda del país que elijas.' },
    ],
    related: ['/vendedor-virtual', '/sectores/comercio-minorista', '/paises/colombia'],
    keywords: ['chatbot para tienda de tecnología', 'bot de WhatsApp para venta de celulares', 'atención automática tienda de electrónica', 'agente de IA para venta de equipos'],
  },
  {
    ...base,
    slug: 'clinicas-y-salud',
    label: 'Clínicas y salud',
    title: 'Agente de WhatsApp con IA para clínicas y consultorios',
    description: 'Coordina citas, responde horarios y requisitos y reduce llamadas repetidas en tu consultorio con un agente de IA por WhatsApp.',
    h1: 'Agente de WhatsApp con IA para clínicas, consultorios y bienestar',
    eyebrow: 'Salud y bienestar',
    intro: 'La recepción pierde mucho tiempo en llamadas y mensajes sobre horarios, precios y disponibilidad. El agente se ocupa de esa coordinación y la atención clínica sigue siendo de tu equipo.',
    quick: {
      q: '¿Puede un agente de IA coordinar citas en una clínica?',
      a: 'Sí. Puede responder horarios, requisitos y precios que hayas cargado, consultar tu disponibilidad en Google Calendar y agendar la cita. No da diagnósticos ni reemplaza la atención profesional: eso queda en manos de tu equipo de salud.',
    },
    sections: [
      {
        h2: 'Coordinación, no diagnóstico',
        paragraphs: ['El agente se limita a información administrativa: horarios, especialidades, requisitos de la consulta y reservas. Conviene indicarle que derive a una persona cualquier consulta de carácter médico.'],
      },
      {
        h2: 'Qué automatiza',
        steps: ['Responde horarios, ubicación y precios de consulta.', 'Consulta la agenda y propone horarios.', 'Confirma la cita y la crea en el calendario.', 'Recuerda y reprograma si el paciente lo pide.'],
      },
      {
        h2: 'Privacidad de la información',
        paragraphs: ['Cada empresa trabaja con su propia base de datos, separada de las demás. Evita pedir datos clínicos por WhatsApp y define en tus instrucciones qué información no debe tratar el agente.'],
      },
    ],
    faq: [
      { q: '¿Puede recetar o aconsejar sobre síntomas?', a: 'No debe hacerlo. Se configura para derivar a tu equipo cualquier consulta médica.' },
      { q: '¿Sirve para centros de estética o psicología?', a: 'Sí, para la coordinación de citas e información general; la atención profesional queda en manos de especialistas.' },
    ],
    related: ['/asistente-virtual-whatsapp', '/sectores/turismo-y-hoteles', '/paises/chile'],
    keywords: ['chatbot para clínicas', 'agendar citas médicas por WhatsApp', 'asistente virtual para consultorios', 'WhatsApp para centros de salud'],
  },
  {
    ...base,
    slug: 'turismo-y-hoteles',
    label: 'Turismo y hoteles',
    title: 'Agente de WhatsApp con IA para turismo, hoteles y tours',
    description: 'Resuelve dudas de viajeros, propone horarios y confirma reservas por WhatsApp con un agente de IA para tu agencia, hotel o tour.',
    h1: 'Agente de WhatsApp con IA para turismo, hoteles y agencias',
    eyebrow: 'Turismo y servicios',
    intro: 'Los viajeros escriben desde cualquier país y zona horaria, y quien responde primero suele ganar la reserva. El agente atiende siempre, y tu equipo confirma lo importante.',
    quick: {
      q: '¿Cómo ayuda un agente de IA a una agencia o un hotel?',
      a: 'Responde a cualquier hora las preguntas frecuentes de los viajeros sobre servicios, tarifas, horarios y qué incluye cada tour, propone fechas con tu calendario y deja el contacto registrado para que tu equipo confirme la reserva.',
    },
    sections: [
      {
        h2: 'Viajeros de zonas horarias distintas',
        paragraphs: ['Un huésped potencial no espera a que abra tu oficina. El agente contesta al momento y recoge fechas, número de personas y preferencias.'],
      },
      {
        h2: 'Información que puedes cargar',
        bullets: ['Itinerarios, qué incluye y qué no incluye cada servicio.', 'Tarifas por temporada.', 'Políticas de cancelación.', 'Preguntas frecuentes sobre el destino que tú definas.'],
      },
      {
        h2: 'La confirmación sigue siendo tuya',
        paragraphs: ['Las reservas con pagos, cambios o condiciones especiales las confirma tu equipo, con el historial de la conversación a la vista.'],
      },
    ],
    faq: [
      { q: '¿Atiende en otros idiomas?', a: 'Puedes indicarle en sus instrucciones en qué idiomas debe atender, y cargar tu información en esos idiomas.' },
      { q: '¿Puede cobrar la reserva?', a: 'Puede compartir la información de pago que configures; el cobro y la confirmación los gestiona tu negocio.' },
    ],
    related: ['/asistente-virtual-whatsapp', '/agente-whatsapp-ia', '/paises/panama'],
    keywords: ['chatbot para hoteles', 'WhatsApp para agencias de viajes', 'automatizar reservas por WhatsApp', 'atención a turistas con IA'],
  },
  {
    ...base,
    slug: 'academias-y-educacion',
    label: 'Academias y educación',
    title: 'Agente de WhatsApp con IA para academias e institutos',
    description: 'Informa sobre cursos, horarios y matrícula, califica interesados y agenda llamadas de admisión por WhatsApp con un agente de IA.',
    h1: 'Agente de WhatsApp con IA para academias, institutos y cursos',
    eyebrow: 'Educación y capacitación',
    intro: 'Cada nuevo interesado pregunta por fechas, costos, modalidad y requisitos. El agente lo atiende al momento y pasa a tu equipo a quien está listo para matricularse.',
    quick: {
      q: '¿Cómo puede un agente de IA ayudar a una academia?',
      a: 'Responde por WhatsApp sobre cursos, horarios, modalidad y requisitos con la información que cargaste, califica al interesado, agenda una llamada o visita de admisión y da seguimiento a quienes no se matricularon.',
    },
    sections: [
      {
        h2: 'Del interesado al matriculado',
        steps: ['El interesado pregunta por un curso.', 'El agente responde con fechas, modalidad y costos que cargaste.', 'Descubre su objetivo y lo orienta al programa adecuado.', 'Agenda la llamada o visita con admisiones.', 'Retoma el contacto si no respondió.'],
      },
      {
        h2: 'Información que centralizas',
        paragraphs: ['Mallas, calendarios de inicio, políticas de pago y preguntas frecuentes se cargan como documentos o se sincronizan desde Google Drive, y el agente las usa al responder.'],
      },
      {
        h2: 'Seguimiento a la temporada de matrícula',
        paragraphs: ['En épocas de alta demanda, el seguimiento automático evita que se pierdan interesados mientras tu equipo atiende a los matriculados.'],
      },
    ],
    faq: [
      { q: '¿Puede enviar el temario en PDF?', a: 'Puede responder con la información que cargues. El envío de archivos depende de cómo configures tu conocimiento y tus plantillas.' },
      { q: '¿Sirve para academias pequeñas?', a: 'Sí. Puedes empezar con unos pocos documentos y ampliar con el tiempo.' },
    ],
    related: ['/asistente-virtual-whatsapp', '/automatizacion-de-ventas', '/paises/ecuador'],
    keywords: ['chatbot para academias', 'WhatsApp para institutos', 'automatizar admisión de alumnos', 'agente de IA para cursos'],
  },
  {
    ...base,
    slug: 'comercio-minorista',
    label: 'Comercio minorista',
    title: 'Agente de WhatsApp con IA para tiendas y comercios',
    description: 'Atiende consultas de producto, precio y stock, y retoma clientes que no compraron con un agente de IA por WhatsApp para tu comercio.',
    h1: 'Agente de WhatsApp con IA para tiendas y comercios',
    eyebrow: 'Comercio y retail',
    intro: 'En el comercio, la mayoría de los mensajes son preguntas de producto y precio. El agente las contesta y deja a tu equipo las ventas que requieren atención personal.',
    quick: {
      q: '¿Qué puede hacer un agente de IA por una tienda?',
      a: 'Responder por producto, precio y disponibilidad con tu catálogo, interpretar las fotos de lo que el cliente busca, registrar cada consulta como oportunidad y retomar a los clientes que no compraron.',
    },
    sections: [
      {
        h2: 'Tu catálogo con fotos y precios locales',
        paragraphs: ['Armas tu catálogo con fotos y precios en la moneda de tu país, y lo mantienes actualizado desde el panel o importando un archivo CSV.'],
      },
      {
        h2: 'Qué resuelve cada día',
        bullets: ['Preguntas repetidas de precio y stock.', 'Clientes que envían una foto de lo que quieren.', 'Consultas fuera del horario de atención.', 'Seguimiento a quien preguntó y no compró.'],
      },
      {
        h2: 'Medir para decidir',
        paragraphs: ['El panel muestra los contactos y las ventas por quincena o por mes, para que veas con datos si el esfuerzo está rindiendo.'],
      },
    ],
    faq: [
      { q: '¿Funciona para ferreterías, librerías o bazares?', a: 'Sí, cualquier comercio con productos que se consultan por WhatsApp. Elige el tipo de negocio "general" si ninguno de los demás encaja.' },
      { q: '¿Necesito una tienda online?', a: 'No. El agente trabaja con tu catálogo dentro de SABERO AI y la conversación sucede en WhatsApp.' },
    ],
    related: ['/vendedor-virtual', '/sectores/tiendas-de-moda', '/paises/guatemala'],
    keywords: ['chatbot para tiendas', 'WhatsApp para comercio minorista', 'automatizar ventas de tienda', 'atención automática para negocios pequeños'],
  },
];
