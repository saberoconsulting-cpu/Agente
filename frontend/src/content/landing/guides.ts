import type { LandingPage } from './types';

const base = { group: 'guia', published: '2026-12-06', updated: '2026-12-06' } as const;

export const guides: LandingPage[] = [
  {
    ...base,
    slug: 'como-automatizar-ventas-por-whatsapp',
    label: 'Cómo automatizar ventas por WhatsApp',
    title: 'Cómo automatizar tus ventas por WhatsApp paso a paso',
    description: 'Guía práctica para automatizar ventas por WhatsApp: qué preparar, qué automatizar primero, cómo medir y qué errores evitar. Con ejemplos para pymes.',
    h1: 'Cómo automatizar tus ventas por WhatsApp, paso a paso',
    eyebrow: 'Guía práctica',
    intro: 'Automatizar las ventas por WhatsApp no exige cambiar cómo trabajas: exige ordenar lo que ya haces. Esta guía muestra el orden que mejor funciona en pequeñas y medianas empresas.',
    quick: {
      q: '¿Cómo empiezo a automatizar mis ventas por WhatsApp?',
      a: 'Primero ordena tu información (catálogo, precios, horarios, preguntas frecuentes), luego conecta tu número a un agente que responda de inmediato, y después suma seguimiento y agenda. Mide el tiempo de respuesta y las oportunidades abiertas durante un mes antes de ampliar.',
    },
    sections: [
      {
        h2: '1. Reúne la información que el agente necesita',
        paragraphs: ['Un agente responde tan bien como la información que tiene. Junta tu catálogo con precios, horarios, formas de pago, políticas de cambios y las diez preguntas que más te hacen.'],
      },
      {
        h2: '2. Conecta tu número de forma oficial',
        paragraphs: ['Usa la plataforma oficial de WhatsApp para empresas. Evita soluciones que dependen de leer un código QR de tu teléfono: pueden poner en riesgo tu número.'],
      },
      {
        h2: '3. Empieza por responder rápido',
        paragraphs: ['El mayor beneficio inmediato es contestar al instante, también de noche y en fines de semana. Define qué puede responder el agente y qué debe pasar a una persona.'],
      },
      {
        h2: '4. Suma seguimiento y agenda',
        paragraphs: ['Cuando la primera respuesta funcione, activa el seguimiento a quienes no contestaron y la agenda de reuniones o visitas en tu calendario.'],
      },
      {
        h2: '5. Mide y ajusta',
        bullets: ['Tiempo de primera respuesta.', 'Oportunidades abiertas y cuántas avanzan de etapa.', 'Citas agendadas.', 'Ventas del periodo, por quincena o por mes.'],
      },
    ],
    faq: [
      { q: '¿Cuánto se tarda en automatizar las ventas?', a: 'Puedes tener una primera versión en un día con tu catálogo y tus preguntas frecuentes, y mejorarla con el uso.' },
      { q: '¿Necesito programar?', a: 'No. Con SABERO AI se configura desde un panel, sin escribir código.' },
    ],
    related: ['/automatizacion-de-ventas', '/agente-whatsapp-ia', '/guias/como-calificar-prospectos-por-whatsapp'],
    keywords: ['cómo automatizar ventas por WhatsApp', 'automatizar WhatsApp para vender', 'pasos para automatizar ventas', 'automatizar respuestas de WhatsApp Business'],
  },
  {
    ...base,
    slug: 'whatsapp-business-app-o-api',
    label: 'WhatsApp Business app o API',
    title: 'WhatsApp Business app o API: cuál elegir para tu negocio',
    description: 'Diferencias entre la app WhatsApp Business y la plataforma oficial (API): cuándo basta la app, cuándo necesitas la API y qué cambia para tu equipo.',
    h1: 'WhatsApp Business app o API: cuál conviene a tu negocio',
    eyebrow: 'Guía de decisión',
    intro: 'Muchos negocios empiezan con la app WhatsApp Business y, cuando crecen, se preguntan si necesitan algo más. La respuesta depende de cuántos mensajes recibes y de cuánto quieres automatizar.',
    quick: {
      q: '¿Cuándo necesito la API de WhatsApp Business en lugar de la app?',
      a: 'La app es suficiente si atiendes tú mismo, con pocos mensajes y respuestas rápidas. Necesitas la plataforma oficial (API) cuando quieres conectar un agente con IA, trabajar en equipo sobre un mismo número, automatizar seguimientos o integrar tus conversaciones con un panel de ventas.',
    },
    sections: [
      {
        h2: 'Cuándo basta la app WhatsApp Business',
        bullets: ['Atiendes tú solo o con una persona.', 'Recibes pocos mensajes al día.', 'No necesitas automatizar ni integrar con otros sistemas.'],
      },
      {
        h2: 'Cuándo conviene la plataforma oficial',
        bullets: ['Recibes más mensajes de los que puedes contestar.', 'Quieres un agente con IA que atienda a cualquier hora.', 'Varias personas deben ver y gestionar las conversaciones.', 'Quieres medir oportunidades y resultados.'],
      },
      {
        h2: 'Qué cambia al pasar a la API',
        paragraphs: [
          'Tu número se conecta a un software, y es ese software el que muestra las conversaciones. Fuera de la ventana de 24 horas desde el último mensaje del cliente, solo puedes escribir con plantillas aprobadas por WhatsApp.',
          'Antes de migrar, revisa las indicaciones de Meta sobre el uso de tu número y guarda el historial que quieras conservar.',
        ],
      },
    ],
    faq: [
      { q: '¿Puedo usar la app y la API con el mismo número?', a: 'Depende de las reglas vigentes de Meta para tu caso. Revisa su documentación actual antes de migrar.' },
      { q: '¿Cuánto cuesta la API?', a: 'Meta define su propia tarifa por conversación, que puede cambiar. Consulta su lista de precios vigente.' },
    ],
    related: ['/bot-whatsapp-business', '/agente-whatsapp-ia', '/guias/como-automatizar-ventas-por-whatsapp'],
    keywords: ['WhatsApp Business app o API', 'diferencia entre WhatsApp Business y WhatsApp API', 'cuándo usar la API de WhatsApp', 'WhatsApp Business Platform para pymes'],
  },
  {
    ...base,
    slug: 'como-elegir-un-agente-de-ventas-con-ia',
    label: 'Cómo elegir un agente de ventas con IA',
    title: 'Cómo elegir un agente de ventas con IA: checklist',
    description: 'Checklist para comparar agentes de ventas con IA: conexión oficial, uso de tu información, control humano, seguimiento, privacidad y costo.',
    h1: 'Cómo elegir un agente de ventas con IA: 8 preguntas clave',
    eyebrow: 'Guía de compra',
    intro: 'Hay muchas herramientas que prometen vender por WhatsApp. Estas preguntas te ayudan a separar las que funcionan para un negocio real de las que solo lucen bien en una demostración.',
    quick: {
      q: '¿Cómo elijo el mejor agente de ventas con IA para mi empresa?',
      a: 'Compara si usa WhatsApp de forma oficial, si responde con la información de tu negocio, si tu equipo puede tomar el control, si da seguimiento y agenda, cómo separa y protege tus datos, qué límites tiene cada plan y cuánto cuesta. Prueba con tus propios clientes antes de comprometerte.',
    },
    sections: [
      {
        h2: 'Las 8 preguntas',
        steps: [
          '¿Se conecta a WhatsApp por la vía oficial de Meta?',
          '¿Responde con tu información (catálogo, documentos) o inventa?',
          '¿Tu equipo puede ver todas las conversaciones y tomar el control?',
          '¿Da seguimiento y agenda reuniones en tu calendario?',
          '¿Entiende las fotos que envían tus clientes?',
          '¿Cómo se guardan y separan los datos de tu empresa?',
          '¿Qué límites tiene cada plan (contactos, imágenes, fotos de catálogo)?',
          '¿Puedes probarlo gratis antes de pagar?',
        ],
      },
      {
        h2: 'Señales de alerta',
        bullets: ['Promesas de resultados garantizados.', 'Conexión que depende de escanear un código QR.', 'Sin forma de que una persona intervenga.', 'Precios que no puedes ver antes de registrarte.'],
      },
      {
        h2: 'Cómo probarlo sin riesgo',
        paragraphs: ['Elige una herramienta con prueba gratuita, carga tu información real y revisa las conversaciones durante una semana. SABERO AI ofrece 7 días gratis con las funciones del plan Básico.'],
      },
    ],
    faq: [
      { q: '¿Qué plan conviene empezar?', a: 'Empieza con la prueba gratuita y decide según cuántos contactos e imágenes necesites al mes.' },
      { q: '¿Se puede cambiar de plan?', a: 'Sí. Los planes son mensuales y puedes cambiar cuando termine el plan vigente.' },
    ],
    related: ['/agente-de-ventas-ia', '/inteligencia-artificial-para-empresas', '/planes'],
    keywords: ['cómo elegir un agente de ventas con IA', 'mejor agente de ventas con IA', 'comparar chatbots de WhatsApp', 'qué preguntar antes de contratar un chatbot'],
  },
  {
    ...base,
    slug: 'mensajes-de-seguimiento-por-whatsapp',
    label: 'Mensajes de seguimiento por WhatsApp',
    title: 'Mensajes de seguimiento por WhatsApp: ejemplos para vender',
    description: 'Ejemplos de mensajes de seguimiento para clientes por WhatsApp, cuándo enviarlos y cómo hacerlo sin molestar. Incluye reglas de plantillas.',
    h1: 'Mensajes de seguimiento por WhatsApp que no molestan',
    eyebrow: 'Guía con ejemplos',
    intro: 'La mayoría de las ventas se pierden por falta de seguimiento, no por falta de interés. Un buen mensaje retoma la conversación sin presionar.',
    quick: {
      q: '¿Cómo hacer seguimiento a un cliente por WhatsApp sin molestarlo?',
      a: 'Escribe un mensaje corto que recuerde de qué hablaron, aporte algo útil y ofrezca un siguiente paso fácil. Espera uno o dos días antes del primer recordatorio, no insistas más de dos o tres veces y respeta a quien pide no recibir mensajes.',
    },
    sections: [
      {
        h2: 'Ejemplos que puedes adaptar',
        bullets: [
          '"Hola, Ana. Ayer vimos las dos opciones de plan. ¿Te ayudo a decidir cuál te conviene?"',
          '"Buen día, Luis. Quedó pendiente tu cotización: ¿la revisamos hoy o prefieres que te escriba mañana?"',
          '"Hola, te escribo por la visita del sábado. ¿Sigue bien a las 11:00 o prefieres otro horario?"',
        ],
      },
      {
        h2: 'Cuándo y cuántas veces escribir',
        steps: ['Primer seguimiento: uno o dos días después.', 'Segundo: tres a cinco días, aportando algo nuevo (una foto, una promoción vigente).', 'Tercero: un cierre amable que deje la puerta abierta.'],
      },
      {
        h2: 'Una regla de WhatsApp que debes conocer',
        paragraphs: ['Pasadas 24 horas desde el último mensaje del cliente, para escribirle primero necesitas una plantilla de mensaje aprobada por WhatsApp. Prepara tus plantillas de seguimiento con anticipación.'],
      },
    ],
    faq: [
      { q: '¿Puede un agente con IA hacer estos seguimientos?', a: 'Sí. El agente retoma las conversaciones que se enfrían, y tú defines su tono y sus límites.' },
      { q: '¿Qué hago si el cliente no responde?', a: 'Tras dos o tres intentos, deja una última invitación amable y archiva la oportunidad.' },
    ],
    related: ['/automatizacion-de-ventas', '/bot-whatsapp-business', '/guias/como-calificar-prospectos-por-whatsapp'],
    keywords: ['mensajes de seguimiento por WhatsApp', 'ejemplos de seguimiento a clientes', 'cómo dar seguimiento a un cliente por WhatsApp', 'plantillas de WhatsApp para ventas'],
  },
  {
    ...base,
    slug: 'como-calificar-prospectos-por-whatsapp',
    label: 'Cómo calificar prospectos por WhatsApp',
    title: 'Cómo calificar prospectos por WhatsApp con 5 preguntas',
    description: 'Aprende a calificar prospectos por WhatsApp: qué preguntar, cómo detectar a los compradores reales y cómo registrar cada oportunidad para dar seguimiento.',
    h1: 'Cómo calificar prospectos por WhatsApp sin interrogarlos',
    eyebrow: 'Guía de ventas',
    intro: 'Calificar es decidir en qué clientes invertir tu tiempo. Hecho con naturalidad, lo agradece incluso el cliente, porque llega antes a lo que necesita.',
    quick: {
      q: '¿Cómo califico un prospecto por WhatsApp?',
      a: 'Con cinco preguntas naturales: qué necesita, para cuándo, con qué presupuesto aproximado, quién decide y qué ha visto hasta ahora. Según las respuestas, clasifica la oportunidad por etapa y define el siguiente paso.',
    },
    sections: [
      {
        h2: 'Las cinco preguntas',
        steps: ['¿Qué necesitas resolver o comprar?', '¿Para cuándo lo necesitas?', '¿Tienes un presupuesto aproximado?', '¿Decides tú o hay alguien más involucrado?', '¿Qué opciones has visto hasta ahora?'],
      },
      {
        h2: 'Cómo preguntar sin sonar a formulario',
        paragraphs: ['Haz una pregunta a la vez, ofrece algo útil antes de pedir otro dato y explica para qué lo preguntas. Un agente con IA conversa de esta forma y registra las respuestas automáticamente.'],
      },
      {
        h2: 'Qué hacer con cada resultado',
        bullets: ['Listo para comprar: agenda la reunión o cierra el pedido.', 'Interesado, sin urgencia: programa un seguimiento.', 'Solo curioseando: responde bien y archiva sin insistir.'],
      },
    ],
    faq: [
      { q: '¿Cuántas preguntas son demasiadas?', a: 'Más de tres seguidas suelen cansar. Alterna preguntas con información útil.' },
      { q: '¿Dónde guardo las respuestas?', a: 'En el panel de SABERO AI, cada contacto y cada oportunidad queda registrado con su etapa.' },
    ],
    related: ['/agente-de-ventas-ia', '/crm-whatsapp', '/guias/mensajes-de-seguimiento-por-whatsapp'],
    keywords: ['cómo calificar prospectos por WhatsApp', 'preguntas para calificar clientes', 'calificación de leads por WhatsApp', 'cómo saber si un cliente va a comprar'],
  },
  {
    ...base,
    slug: 'errores-al-automatizar-whatsapp-con-ia',
    label: 'Errores al automatizar WhatsApp con IA',
    title: '7 errores al automatizar WhatsApp con IA y cómo evitarlos',
    description: 'Los errores más comunes al poner un agente de IA en WhatsApp: promesas sin control, falta de información, ausencia de humanos y cómo evitarlos.',
    h1: '7 errores al automatizar WhatsApp con inteligencia artificial',
    eyebrow: 'Guía de buenas prácticas',
    intro: 'Un agente mal configurado cuesta clientes. Estos son los errores más habituales y cómo evitarlos desde el primer día.',
    quick: {
      q: '¿Qué errores se cometen al automatizar WhatsApp con IA?',
      a: 'Los más comunes son dar poca información al agente, no definir qué puede prometer, no dejar que una persona intervenga, insistir demasiado en el seguimiento, usar números no oficiales, no revisar las conversaciones y medir tarde. Todos se evitan con una configuración cuidadosa y revisión periódica.',
    },
    sections: [
      {
        h2: 'Los siete errores',
        steps: [
          'Cargar poca información y esperar respuestas precisas.',
          'No definir qué puede prometer: precios, plazos, descuentos.',
          'Impedir que una persona tome la conversación.',
          'Insistir demasiado en el seguimiento.',
          'Conectar el número con métodos no oficiales.',
          'No leer las conversaciones los primeros días.',
          'No medir antes y después.',
        ],
      },
      {
        h2: 'Cómo evitarlos',
        paragraphs: ['Empieza con una prueba corta, revisa las primeras conversaciones a diario, ajusta las instrucciones y amplía solo cuando los resultados lo respalden. Mantén siempre una puerta abierta para que tu equipo intervenga.'],
      },
    ],
    faq: [
      { q: '¿Puede el agente inventar información?', a: 'Se configura para responder con la información que cargas y derivar a una persona lo que no sabe. Revisar las conversaciones es la mejor forma de detectar vacíos.' },
      { q: '¿Con qué frecuencia debo revisarlo?', a: 'A diario durante la primera semana y luego una vez por semana.' },
    ],
    related: ['/chatbot-whatsapp', '/agente-whatsapp-ia', '/guias/como-elegir-un-agente-de-ventas-con-ia'],
    keywords: ['errores al automatizar WhatsApp', 'riesgos de un chatbot de ventas', 'buenas prácticas chatbot WhatsApp', 'cómo evitar que un bot espante clientes'],
  },
];
