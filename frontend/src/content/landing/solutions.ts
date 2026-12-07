import type { LandingPage } from './types';

const published = '2026-12-06';
const updated = '2026-12-06';
const base = { group: 'solucion', published, updated } as const;

export const solutions: LandingPage[] = [
  {
    ...base,
    slug: 'agente-whatsapp-ia',
    label: 'Agente de WhatsApp con IA',
    title: 'Agente de WhatsApp con IA para atender y vender 24/7',
    description: 'Un agente de WhatsApp con IA responde con la información de tu negocio, entiende fotos, agenda citas y da seguimiento. Pruébalo 7 días gratis.',
    h1: 'Agente de WhatsApp con IA que atiende y vende por ti',
    eyebrow: 'Agente IA para WhatsApp',
    intro: 'Tus clientes escriben a cualquier hora y esperan una respuesta clara. Un agente de WhatsApp con IA conversa con ellos usando lo que tu empresa sabe, y deja en manos de tu equipo lo que necesita una persona.',
    quick: {
      q: '¿Qué es un agente de WhatsApp con IA?',
      a: 'Es un asistente conectado al WhatsApp de tu negocio que mantiene conversaciones reales con tus clientes. Responde con la información de tu empresa, interpreta las fotos que le envían, agenda reuniones y retoma las conversaciones que se enfrían. Tu equipo puede tomar cualquier chat cuando quiera.',
    },
    sections: [
      {
        h2: 'Qué hace un agente de WhatsApp con IA',
        bullets: [
          'Responde consultas de producto, precio, horarios y disponibilidad con tu propia información.',
          'Entiende las fotos que envía el cliente y responde sobre lo que ve.',
          'Califica al prospecto: qué busca, para cuándo y con qué presupuesto.',
          'Agenda reuniones o citas en Google Calendar según tu disponibilidad real.',
          'Da seguimiento cuando el cliente deja de responder.',
        ],
      },
      {
        h2: 'Cómo funciona SABERO AI paso a paso',
        steps: [
          'Conectas el número de tu negocio con el registro integrado de Meta, el camino oficial de WhatsApp Business Platform.',
          'Cargas tus documentos o los sincronizas desde Google Drive, y armas tu catálogo con fotos.',
          'Defines cómo debe hablar el agente y qué puede o no puede prometer.',
          'El agente atiende, y tú ves cada conversación y cada oportunidad en un solo panel.',
        ],
      },
      {
        h2: 'Qué sigue en manos de tu equipo',
        paragraphs: [
          'El agente no reemplaza a tu equipo: lo libera de las preguntas repetidas. Cuando una conversación necesita criterio, negociación o atención humana, tu gente la toma desde el panel y el agente deja de intervenir.',
          'Cada empresa trabaja con su propia base de datos, separada de las demás, y tú decides qué información usa el agente.',
        ],
      },
    ],
    faq: [
      { q: '¿Necesito un número de WhatsApp nuevo?', a: 'No necesariamente. Conectas el número de tu negocio mediante el registro integrado de Meta. Conviene que sea un número dedicado a la atención del negocio.' },
      { q: '¿El agente puede equivocarse?', a: 'Responde con la información que le das y tú ves las conversaciones. Puedes ajustar sus instrucciones, y tu equipo puede intervenir en cualquier momento.' },
      { q: '¿Cuánto tarda en estar listo?', a: 'Depende de cuánta información cargues. Puedes empezar con unos pocos documentos y un catálogo básico, y mejorarlo con el uso.' },
    ],
    related: ['/chatbot-whatsapp', '/asistente-virtual-whatsapp', '/bot-whatsapp-business', '/guias/como-automatizar-ventas-por-whatsapp'],
    keywords: ['agente de WhatsApp con IA', 'agente IA para WhatsApp', 'asistente de ventas por WhatsApp', 'cómo tener un agente de IA en mi WhatsApp Business', 'agente de IA para WhatsApp para tienda'],
  },
  {
    ...base,
    slug: 'chatbot-whatsapp',
    label: 'Chatbot de WhatsApp',
    title: 'Chatbot de WhatsApp con IA: diferencias y cuándo elegirlo',
    description: 'Chatbot de reglas o con inteligencia artificial: qué diferencia hay, cuándo conviene cada uno y cómo atender mejor a tus clientes por WhatsApp.',
    h1: 'Chatbot de WhatsApp: del menú de opciones a la conversación real',
    eyebrow: 'Chatbot WhatsApp',
    intro: 'Muchos chatbots obligan al cliente a elegir números de un menú. Los que usan inteligencia artificial entienden lo que la persona escribe, aunque lo escriba a su manera.',
    quick: {
      q: '¿Cuál es la diferencia entre un chatbot de WhatsApp tradicional y uno con IA?',
      a: 'Un chatbot tradicional sigue un guion de reglas y botones: solo responde lo que se programó. Uno con inteligencia artificial interpreta el mensaje libre del cliente, usa la información de la empresa para responder y puede manejar preguntas que nadie previó, siempre dentro de las instrucciones que le des.',
    },
    sections: [
      {
        h2: 'Chatbot de reglas frente a chatbot con IA',
        table: {
          caption: 'Comparación entre un chatbot de reglas y un agente con IA',
          head: ['Aspecto', 'Chatbot de reglas', 'Agente con IA'],
          rows: [
            ['Cómo entiende al cliente', 'Por palabras clave u opciones de menú', 'Interpreta mensajes escritos libremente'],
            ['Preguntas imprevistas', 'Responde "no entendí"', 'Busca en tu información y responde, o pasa a tu equipo'],
            ['Fotos del cliente', 'No las interpreta', 'Puede interpretarlas y responder sobre ellas'],
            ['Mantenimiento', 'Hay que programar cada flujo', 'Se actualiza cargando documentos y catálogo'],
            ['Seguimiento', 'Mensajes fijos', 'Retoma la conversación según el contexto'],
          ],
        },
      },
      {
        h2: 'Cuándo basta un chatbot de reglas',
        paragraphs: [
          'Si solo necesitas un menú con tres respuestas fijas, como horario, dirección y un enlace, un chatbot sencillo puede ser suficiente y es barato de mantener.',
        ],
      },
      {
        h2: 'Cuándo conviene un agente con IA',
        bullets: [
          'Tus clientes preguntan de muchas formas distintas lo mismo.',
          'Vendes productos con variantes, precios o disponibilidad que cambian.',
          'Quieres que alguien califique prospectos y agende reuniones sin intervención manual.',
          'Los clientes envían fotos de lo que buscan.',
        ],
      },
      {
        h2: 'Cómo lo resuelve SABERO AI',
        paragraphs: [
          'SABERO AI combina la conversación natural con el control que necesita un negocio: respondes con tu propia información, ves cada chat en un panel y tu equipo puede tomar la conversación cuando lo decida.',
        ],
      },
    ],
    faq: [
      { q: '¿Un chatbot con IA reemplaza a mi equipo?', a: 'No. Atiende lo repetitivo y deja lo importante a tu gente, que puede tomar cualquier conversación.' },
      { q: '¿Puedo seguir usando botones?', a: 'Sí. La conversación libre y las respuestas guiadas no se excluyen: lo importante es que el cliente nunca quede sin respuesta.' },
    ],
    related: ['/agente-whatsapp-ia', '/agente-de-ventas-ia', '/guias/errores-al-automatizar-whatsapp-con-ia'],
    keywords: ['chatbot WhatsApp', 'chatbot con IA para WhatsApp', 'chatbot de ventas para WhatsApp', 'diferencia entre chatbot y agente de IA', 'chatbot de WhatsApp para pequeñas empresas'],
  },
  {
    ...base,
    slug: 'agente-de-ventas-ia',
    label: 'Agente de ventas con IA',
    title: 'Agente de ventas con IA: qué es y cómo vende por WhatsApp',
    description: 'Un agente de ventas con IA califica prospectos, resuelve objeciones, agenda reuniones y da seguimiento por WhatsApp. Conoce cómo funciona y pruébalo.',
    h1: 'Agente de ventas con IA para convertir más conversaciones en clientes',
    eyebrow: 'Agente de ventas IA',
    intro: 'La venta se pierde cuando tardas en responder o cuando nadie retoma al cliente que dijo "lo pienso". Un agente de ventas con IA cubre esos dos huecos sin cansarse.',
    quick: {
      q: '¿Qué hace un agente de ventas con IA?',
      a: 'Atiende a cada prospecto en el momento en que escribe, entiende qué necesita, responde con la información de tu negocio, propone el siguiente paso (una reunión, una cotización, una visita) y le da seguimiento si deja de responder. Registra cada oportunidad para que tu equipo cierre.',
    },
    sections: [
      {
        h2: 'El recorrido del cliente con un agente de ventas',
        steps: [
          'Primer mensaje: responde al instante, aunque sea de noche o fin de semana.',
          'Descubrimiento: pregunta lo necesario para entender qué busca el cliente.',
          'Propuesta: presenta productos o servicios de tu catálogo con sus fotos y precios.',
          'Siguiente paso: agenda la reunión o visita en tu Google Calendar.',
          'Seguimiento: retoma la conversación si el cliente se enfrió.',
        ],
      },
      {
        h2: 'Qué mide tu equipo',
        paragraphs: [
          'Cada contacto queda registrado y cada oportunidad avanza por etapas, de modo que puedes ver qué conversaciones están abiertas, cuáles se enfriaron y cuánto se vendió en cada quincena o mes.',
        ],
      },
      {
        h2: 'Qué no debe hacer un agente de ventas',
        bullets: [
          'Prometer descuentos, plazos o condiciones que no definiste.',
          'Insistir a clientes que pidieron no ser contactados.',
          'Reemplazar la negociación final cuando el cliente la pide con una persona.',
        ],
      },
    ],
    faq: [
      { q: '¿Cuántos prospectos puede atender a la vez?', a: 'Puede mantener muchas conversaciones simultáneas. Cada plan define el número de contactos incluidos; los planes y límites están en la página de planes.' },
      { q: '¿Cómo sé si está funcionando?', a: 'En el panel ves contactos, oportunidades por etapa y los resultados de ventas por quincena o por mes.' },
    ],
    related: ['/vendedor-virtual', '/crm-whatsapp', '/automatizacion-de-ventas', '/agente-comercial-inteligente'],
    keywords: ['agente de ventas IA', 'agente de ventas con inteligencia artificial', 'vendedor con IA por WhatsApp', 'cómo automatizar el seguimiento de prospectos', 'mejor agente de ventas con IA'],
  },
  {
    ...base,
    slug: 'vendedor-virtual',
    label: 'Vendedor virtual',
    title: 'Vendedor virtual para tu negocio: atiende clientes 24/7',
    description: 'Un vendedor virtual por WhatsApp presenta tu catálogo con fotos y precios, responde dudas y toma pedidos. Ideal para negocios pequeños y medianos.',
    h1: 'Vendedor virtual que muestra tu catálogo y responde a tus clientes',
    eyebrow: 'Vendedor virtual',
    intro: 'Si vendes por WhatsApp, probablemente repites todo el día los mismos precios, tallas, horarios y medios de pago. Un vendedor virtual lo hace por ti y deja las ventas más difíciles a tu equipo.',
    quick: {
      q: '¿Qué es un vendedor virtual?',
      a: 'Es un asistente con inteligencia artificial que vende por WhatsApp como lo haría un vendedor de tu negocio: presenta tus productos con foto y precio, responde dudas y orienta al cliente hasta el pedido o la reunión. Trabaja con tu catálogo, tus documentos y las instrucciones que tú definas.',
    },
    sections: [
      {
        h2: 'Tu catálogo, siempre disponible',
        paragraphs: [
          'Cargas tus productos con fotos y precios en la moneda de tu país. Los campos del catálogo se adaptan al tipo de negocio, de modo que una tienda de ropa, un restaurante y un negocio de tecnología describen sus productos de la forma que corresponde.',
          'Cuando un cliente envía la foto de algo que le interesa, el agente puede interpretarla y orientarlo hacia lo que tienes.',
        ],
      },
      {
        h2: 'Lo que automatiza un vendedor virtual',
        bullets: ['Respuestas sobre precio, disponibilidad y variantes.', 'Envío de la información de pago que tú configures.', 'Seguimiento de clientes que preguntaron y no compraron.', 'Registro de cada conversación como oportunidad.'],
      },
      {
        h2: 'Para qué negocios funciona mejor',
        paragraphs: ['Funciona bien cuando vendes por WhatsApp con un catálogo que cambia poco a poco y recibes muchas preguntas repetidas: tiendas, comida, tecnología, servicios y negocios con citas.'],
      },
    ],
    faq: [
      { q: '¿Puedo mostrar precios en soles, pesos u otra moneda?', a: 'Sí. Eliges el país y la moneda de tu catálogo.' },
      { q: '¿Cuántas fotos de productos puedo subir?', a: 'Depende del plan. Cada plan indica su límite de fotos del catálogo.' },
    ],
    related: ['/agente-de-ventas-ia', '/sectores/tiendas-de-moda', '/sectores/restaurantes', '/sectores/comercio-minorista'],
    keywords: ['vendedor virtual', 'vendedor virtual por WhatsApp', 'vendedor automático para tienda online', 'catálogo de productos en WhatsApp con IA', 'cómo vender por WhatsApp sin estar conectado'],
  },
  {
    ...base,
    slug: 'asistente-virtual-whatsapp',
    label: 'Asistente virtual de WhatsApp',
    title: 'Asistente virtual de WhatsApp para atención y citas',
    description: 'Asistente virtual para WhatsApp que responde preguntas frecuentes, atiende clientes y agenda citas en Google Calendar. Menos mensajes repetidos para tu equipo.',
    h1: 'Asistente virtual de WhatsApp para atender y agendar',
    eyebrow: 'Asistente virtual',
    intro: 'No todo lo que llega al WhatsApp de un negocio es una venta: también hay consultas, horarios, reprogramaciones y dudas. Un asistente virtual las resuelve y deja registro de cada conversación.',
    quick: {
      q: '¿Para qué sirve un asistente virtual en WhatsApp?',
      a: 'Para responder de inmediato las consultas frecuentes de tus clientes, confirmar o proponer horarios y agendar citas en tu calendario, a cualquier hora. Lo que requiere atención humana pasa a tu equipo con todo el contexto de la conversación.',
    },
    sections: [
      {
        h2: 'Atención de consultas frecuentes',
        paragraphs: ['Cargas tus documentos, políticas y respuestas habituales, o los sincronizas desde Google Drive. El asistente responde con esa información en lugar de improvisar.'],
      },
      {
        h2: 'Citas y reuniones en tu calendario',
        steps: ['Conectas tu cuenta de Google Calendar.', 'El asistente consulta tu disponibilidad real.', 'Propone horarios al cliente y confirma el elegido.', 'La cita queda creada en tu calendario.'],
      },
      {
        h2: 'Cuándo pasa a una persona',
        paragraphs: ['Reclamos, casos delicados o decisiones que requieren criterio los toma tu equipo. En salud y servicios profesionales, el asistente coordina y informa, pero no reemplaza la atención profesional.'],
      },
    ],
    faq: [
      { q: '¿Funciona con mi Google Calendar actual?', a: 'Sí. Autorizas el acceso a tu calendario y el asistente consulta tu disponibilidad antes de proponer horarios.' },
      { q: '¿Puede responder fuera de horario?', a: 'Sí. Atiende a cualquier hora y deja las conversaciones registradas para tu equipo.' },
    ],
    related: ['/agente-whatsapp-ia', '/sectores/clinicas-y-salud', '/sectores/academias-y-educacion', '/guias/como-automatizar-ventas-por-whatsapp'],
    keywords: ['asistente virtual WhatsApp', 'asistente virtual para atención al cliente', 'agendar citas por WhatsApp automáticamente', 'asistente virtual con Google Calendar'],
  },
  {
    ...base,
    slug: 'crm-whatsapp',
    label: 'CRM para WhatsApp',
    title: 'CRM para WhatsApp: contactos, oportunidades y seguimiento',
    description: 'Un CRM para WhatsApp reúne tus contactos, conversaciones y oportunidades por etapas, con seguimiento automático y resultados por quincena o mes.',
    h1: 'CRM para WhatsApp: tus clientes y oportunidades en un solo panel',
    eyebrow: 'CRM WhatsApp',
    intro: 'Cuando las ventas viven en el celular de cada vendedor, nadie sabe qué se prometió ni a quién escribir hoy. Un CRM para WhatsApp ordena cada contacto y cada oportunidad en un lugar compartido.',
    quick: {
      q: '¿Qué es un CRM para WhatsApp?',
      a: 'Es un sistema que guarda los contactos y las conversaciones que llegan por WhatsApp, organiza cada oportunidad por etapas y recuerda cuándo dar seguimiento. En SABERO AI, además, el agente con IA alimenta el panel automáticamente mientras conversa con tus clientes.',
    },
    sections: [
      {
        h2: 'Qué incluye el panel',
        bullets: [
          'Contactos con su historial de conversaciones.',
          'Oportunidades en un tablero por etapas, desde la primera consulta hasta el cierre.',
          'Seguimientos para no dejar clientes sin respuesta.',
          'Resultados de ventas por quincena (1 al 15 y 16 al fin de mes) o por mes completo.',
        ],
      },
      {
        h2: 'Datos útiles, no acumulados sin sentido',
        paragraphs: ['El sistema limpia cada mes los contactos que no tuvieron avance, para que tu base refleje clientes reales y no datos viejos que estorban. Cada empresa trabaja con su propia base de datos, separada de las demás.'],
      },
      {
        h2: 'Qué cambia frente a una hoja de cálculo',
        paragraphs: ['El agente registra el contacto y la oportunidad mientras conversa, así que no depende de que alguien copie datos a mano. Tu equipo ve el estado real de cada negociación.'],
      },
    ],
    faq: [
      { q: '¿Tengo que usar otro sistema además de WhatsApp?', a: 'No. El panel de SABERO AI incluye los contactos, las oportunidades y los resultados, conectados a tu conversación de WhatsApp.' },
      { q: '¿Puedo ver cuánto vendí?', a: 'Sí. Los resultados se muestran por quincena o por mes completo.' },
    ],
    related: ['/automatizacion-de-ventas', '/agente-comercial-inteligente', '/sectores/inmobiliarias'],
    keywords: ['CRM WhatsApp', 'CRM para WhatsApp Business', 'CRM con inteligencia artificial', 'sistema para dar seguimiento a clientes por WhatsApp', 'CRM para pymes'],
  },
  {
    ...base,
    slug: 'automatizacion-de-ventas',
    label: 'Automatización de ventas',
    title: 'Automatización de ventas por WhatsApp: qué automatizar',
    description: 'Cómo automatizar tus ventas por WhatsApp: captura de clientes, calificación, seguimiento y reportes, sin perder el trato humano donde importa.',
    h1: 'Automatización de ventas: qué conviene automatizar y qué no',
    eyebrow: 'Automatización de ventas',
    intro: 'Automatizar no es dejar de atender: es quitar de tu equipo las tareas que se repiten para que dedique su tiempo a cerrar. La clave está en elegir bien qué automatizar.',
    quick: {
      q: '¿Cómo se automatizan las ventas por WhatsApp?',
      a: 'Se conecta el WhatsApp del negocio a un agente que responde de inmediato, registra cada contacto, califica al prospecto, agenda reuniones y da seguimiento a quienes no respondieron. Las decisiones que requieren criterio, como negociar o resolver reclamos, se dejan a una persona.',
    },
    sections: [
      {
        h2: 'Las cinco etapas que sí conviene automatizar',
        steps: [
          'Captura: responder al primer mensaje al instante.',
          'Calificación: preguntar lo necesario para saber si es un buen prospecto.',
          'Agenda: proponer y confirmar la reunión o visita.',
          'Seguimiento: retomar a quien no respondió.',
          'Reporte: registrar la oportunidad y medir los resultados.',
        ],
      },
      {
        h2: 'Lo que debería seguir haciendo una persona',
        bullets: ['Negociaciones y condiciones especiales.', 'Reclamos y situaciones delicadas.', 'Clientes de alto valor que esperan trato personal.'],
      },
      {
        h2: 'Cómo empezar sin complicarte',
        paragraphs: ['Empieza por una sola etapa, normalmente responder rápido y dar seguimiento, mide durante un mes y recién entonces suma más. Con la prueba gratis de 7 días puedes ver el efecto con tus propios clientes.'],
      },
    ],
    faq: [
      { q: '¿Pierdo el trato personal si automatizo?', a: 'Solo si automatizas lo que no corresponde. Tu equipo puede tomar cualquier conversación y debería hacerlo en los momentos que importan.' },
      { q: '¿Cuánto tiempo se ahorra?', a: 'Depende de tu volumen y de cuántas preguntas se repiten. Lo mejor es medirlo durante la prueba gratuita en lugar de confiar en promesas genéricas.' },
    ],
    related: ['/crm-whatsapp', '/agente-de-ventas-ia', '/guias/como-automatizar-ventas-por-whatsapp', '/guias/mensajes-de-seguimiento-por-whatsapp'],
    keywords: ['automatización de ventas', 'automatizar ventas por WhatsApp', 'automatización de ventas para pymes', 'cómo automatizar el seguimiento de clientes', 'herramientas para automatizar ventas'],
  },
  {
    ...base,
    slug: 'inteligencia-artificial-para-empresas',
    label: 'Inteligencia artificial para empresas',
    title: 'Inteligencia artificial para empresas: por dónde empezar',
    description: 'Cómo usar inteligencia artificial en tu empresa con control: casos de uso reales en ventas y atención, qué datos usar y cómo medir resultados.',
    h1: 'Inteligencia artificial para empresas: empieza por la atención y las ventas',
    eyebrow: 'IA para empresas',
    intro: 'La inteligencia artificial rinde más cuando se aplica a un problema concreto. Para muchas empresas, el punto de partida más claro es la conversación con los clientes.',
    quick: {
      q: '¿Cómo puede una empresa empezar a usar inteligencia artificial?',
      a: 'Lo más práctico es elegir un proceso que se repite, como responder consultas o dar seguimiento a prospectos, aplicar IA solo ahí, darle información de la propia empresa y medir el resultado antes de ampliar. Conviene mantener a una persona con capacidad de intervenir.',
    },
    sections: [
      {
        h2: 'Casos de uso con retorno visible',
        bullets: ['Atención de consultas frecuentes por WhatsApp.', 'Calificación de prospectos y agenda de reuniones.', 'Seguimiento de oportunidades que se enfrían.', 'Interpretación de fotos que envían los clientes.'],
      },
      {
        h2: 'Control y datos de tu empresa',
        paragraphs: [
          'Antes de adoptar una herramienta, pregunta dónde se guardan tus datos y quién puede verlos. En SABERO AI cada empresa trabaja con su propia base de datos, separada de las demás, y tú decides qué documentos usa el agente.',
          'Si prefieres, puedes conectar tu propia cuenta de OpenAI o Claude para la lectura de imágenes.',
        ],
      },
      {
        h2: 'Cómo medir si está funcionando',
        paragraphs: ['Define antes de empezar uno o dos números: tiempo de primera respuesta, citas agendadas u oportunidades abiertas. Compáralos tras unas semanas de uso.'],
      },
    ],
    faq: [
      { q: '¿Necesito conocimientos técnicos?', a: 'No. Conectas WhatsApp, cargas tu información y configuras el agente desde un panel.' },
      { q: '¿Es seguro para una empresa pequeña?', a: 'Puedes empezar con la prueba gratuita de 7 días, ver las conversaciones y ajustar las instrucciones antes de depender del agente.' },
    ],
    related: ['/agente-whatsapp-ia', '/automatizacion-de-ventas', '/guias/como-elegir-un-agente-de-ventas-con-ia'],
    keywords: ['inteligencia artificial para empresas', 'IA para pymes', 'cómo implementar inteligencia artificial en mi empresa', 'inteligencia artificial en ventas', 'IA para atención al cliente'],
  },
  {
    ...base,
    slug: 'bot-whatsapp-business',
    label: 'Bot de WhatsApp Business',
    title: 'Bot para WhatsApp Business: app o API, y cómo conectarlo',
    description: 'Qué necesitas para tener un bot en WhatsApp Business: diferencia entre la app y la plataforma oficial, plantillas, ventana de 24 horas y cómo conectarlo.',
    h1: 'Bot para WhatsApp Business: cómo conectarlo de forma oficial',
    eyebrow: 'Bot WhatsApp Business',
    intro: 'La app WhatsApp Business que usas en el celular no permite conectar un bot. Para eso existe la plataforma oficial de Meta, y conviene entender cómo funciona antes de empezar.',
    quick: {
      q: '¿Cómo puedo poner un bot en WhatsApp Business?',
      a: 'Para conectar un bot o un agente con IA de forma oficial se usa WhatsApp Business Platform, la plataforma de Meta para empresas. Se vincula tu número mediante un registro guiado de Meta y desde entonces los mensajes llegan al agente. SABERO AI incluye ese proceso dentro de la aplicación.',
    },
    sections: [
      {
        h2: 'App WhatsApp Business o plataforma oficial',
        table: {
          caption: 'Diferencias entre la app WhatsApp Business y WhatsApp Business Platform',
          head: ['Aspecto', 'App WhatsApp Business', 'WhatsApp Business Platform'],
          rows: [
            ['Dónde se usa', 'En el celular', 'Mediante software conectado a tu número'],
            ['Bots y agentes con IA', 'Solo respuestas rápidas básicas', 'Admite agentes y automatización'],
            ['Varios usuarios a la vez', 'Limitado', 'El software define el trabajo en equipo'],
            ['Mensajes fuera de la ventana de atención', 'Manuales', 'Requieren plantillas aprobadas'],
          ],
        },
      },
      {
        h2: 'Reglas que debes conocer',
        bullets: [
          'Cuando el cliente escribe, tienes una ventana de 24 horas para responder libremente.',
          'Para escribir primero o pasada esa ventana se usan plantillas de mensaje aprobadas por WhatsApp.',
          'Debes respetar a los clientes que no quieren recibir mensajes.',
        ],
      },
      {
        h2: 'Cómo lo conecta SABERO AI',
        steps: ['Inicias el registro integrado de Meta desde el panel.', 'Autorizas tu número de WhatsApp Business.', 'Los mensajes empiezan a llegar al agente.', 'Gestionas tus plantillas desde la misma aplicación.'],
      },
    ],
    faq: [
      { q: '¿Pierdo mi historial al pasar a la plataforma?', a: 'Depende de cómo migres el número. Antes de conectar, revisa las indicaciones de Meta sobre el uso de tu número y respalda lo que necesites conservar.' },
      { q: '¿Tiene costo de Meta?', a: 'Meta puede cobrar por ciertas conversaciones según su tarifa vigente. Consulta su lista de precios actual, porque cambia con el tiempo.' },
    ],
    related: ['/agente-whatsapp-ia', '/chatbot-whatsapp', '/guias/whatsapp-business-app-o-api'],
    keywords: ['bot WhatsApp Business', 'cómo conectar un bot a WhatsApp Business', 'WhatsApp Business API', 'diferencia entre WhatsApp Business y API', 'plantillas de WhatsApp Business'],
  },
  {
    ...base,
    slug: 'agente-comercial-inteligente',
    label: 'Agente comercial inteligente',
    title: 'Agente comercial inteligente que apoya a tu equipo de ventas',
    description: 'Un agente comercial inteligente atiende primero, registra cada oportunidad y pasa la conversación a tu equipo cuando es momento de cerrar.',
    h1: 'Agente comercial inteligente: apoyo para tu equipo de ventas',
    eyebrow: 'Agente comercial',
    intro: 'Un buen vendedor rinde más cuando no pierde horas respondiendo lo mismo. Un agente comercial inteligente hace de primera línea y le entrega al equipo conversaciones listas para avanzar.',
    quick: {
      q: '¿Qué es un agente comercial inteligente?',
      a: 'Es un agente con inteligencia artificial que cumple el papel de primera línea comercial: atiende, califica, registra la oportunidad y agenda el siguiente paso. Cuando el cliente está listo, la conversación pasa a una persona de tu equipo con todo el contexto.',
    },
    sections: [
      {
        h2: 'Cómo trabaja junto a tu equipo',
        steps: ['El agente atiende el primer contacto y descubre la necesidad.', 'Registra la oportunidad y la ubica en su etapa.', 'Agenda la reunión con el vendedor indicado.', 'Tu equipo toma la conversación cuando quiera, con el historial a la vista.'],
      },
      {
        h2: 'Supervisión en lugar de suposiciones',
        paragraphs: ['Puedes leer cada conversación, ajustar las instrucciones y ver los resultados del periodo. El agente trabaja dentro de los límites que tú le defines.'],
      },
      {
        h2: 'Para qué equipos es útil',
        paragraphs: ['Equipos pequeños que reciben más mensajes de los que pueden contestar, y empresas con ventas consultivas donde calificar bien al prospecto ahorra mucho tiempo, como inmobiliarias y servicios.'],
      },
    ],
    faq: [
      { q: '¿El agente cierra las ventas solo?', a: 'Puede llevar al cliente hasta el pedido o la reunión. En ventas complejas, el cierre suele quedar a cargo de una persona.' },
      { q: '¿Qué pasa si el cliente pide hablar con alguien?', a: 'Tu equipo toma la conversación desde el panel y el agente deja de intervenir.' },
    ],
    related: ['/agente-de-ventas-ia', '/crm-whatsapp', '/sectores/inmobiliarias'],
    keywords: ['agente comercial inteligente', 'asistente comercial con IA', 'primera línea comercial automática', 'apoyo para equipo de ventas con inteligencia artificial'],
  },
];
