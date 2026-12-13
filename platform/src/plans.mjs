// Plan catalogue edited by the platform administrator. Everything that sells or limits a plan reads it from here.
export const DEFAULT_PLANS = [
  { id: 'trial', name: 'Prueba gratis', price: 0, tagline: '7 días para probar todo lo del Básico', description: 'Activa tu agente sin tarjeta y prueba las funciones del Básico durante 7 días.', images: 50, contacts: 200, catalog_photos: 20, support_title: 'Soporte por correo', support_detail: 'Te ayudamos a configurar el agente y resolver tus dudas.', highlight: false, active: true, sort: 0 },
  { id: 'basic', name: 'Básico', price: 7, tagline: 'Empieza a vender con IA', description: 'Tu primer agente de ventas en WhatsApp, listo en minutos y sin complicaciones técnicas.', images: 50, contacts: 200, catalog_photos: 20, support_title: 'Soporte por correo', support_detail: 'Te ayudamos a configurar y resolver dudas por correo.', highlight: false, active: true, sort: 1 },
  { id: 'standard', name: 'Estándar', price: 12, tagline: 'Para negocios con consultas diarias', description: 'Más imágenes leídas para atender a clientes que te envían fotos de lo que quieren comprar.', images: 80, contacts: 400, catalog_photos: 30, support_title: 'Soporte por correo y ayuda guiada', support_detail: 'Respuestas del equipo y guías para sacarle más partido al agente.', highlight: false, active: true, sort: 2 },
  { id: 'pro', name: 'Pro', price: 20, tagline: 'Crece sin perder ni una venta', description: 'Pensado para negocios que venden todas las semanas y necesitan que ninguna foto quede sin respuesta.', images: 120, contacts: 600, catalog_photos: 40, support_title: 'Soporte prioritario por WhatsApp', support_detail: 'Escríbenos directo y pasa al frente de la fila.', highlight: true, active: true, sort: 3 },
  { id: 'business', name: 'Empresarial', price: 32, tagline: 'Para equipos que venden todos los días', description: 'Capacidad para un volumen alto de conversaciones con fotos, con acompañamiento al empezar.', images: 200, contacts: 1000, catalog_photos: 50, support_title: 'Soporte prioritario y acompañamiento', support_detail: 'Te acompañamos en la puesta en marcha de tu agente.', highlight: false, active: true, sort: 4 },
  { id: 'unlimited', name: 'Ilimitado', price: 45, tagline: 'Uso interno', description: 'Plan sin tope práctico para cuentas especiales.', images: 500, contacts: 5000, catalog_photos: 100, support_title: 'Soporte prioritario', support_detail: 'Atención directa del equipo.', highlight: false, active: false, sort: 5 },
];
export const PLAN_IDS = new Set(DEFAULT_PLANS.map(plan => plan.id));

export const planSchema = `CREATE TABLE IF NOT EXISTS platform_plans (
 id text PRIMARY KEY, name text NOT NULL, price numeric(10,2) NOT NULL DEFAULT 0, tagline text NOT NULL DEFAULT '',
 description text NOT NULL DEFAULT '', images int NOT NULL DEFAULT 0, contacts int NOT NULL DEFAULT 0, catalog_photos int NOT NULL DEFAULT 0,
 support_title text NOT NULL DEFAULT '', support_detail text NOT NULL DEFAULT '', highlight boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT true, sort int NOT NULL DEFAULT 0, updated_by text, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE platform_plans ADD COLUMN IF NOT EXISTS audio_enabled boolean NOT NULL DEFAULT true,
 ADD COLUMN IF NOT EXISTS audio_count integer,
 ADD COLUMN IF NOT EXISTS audio_minutes integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS audio_seconds integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS audio_manual boolean NOT NULL DEFAULT true;
UPDATE platform_plans SET audio_count=images WHERE audio_count IS NULL;`;
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const columns = 'id,name,price::float8 AS price,tagline,description,images,contacts,catalog_photos,audio_enabled,coalesce(audio_count,images) AS audio_count,audio_minutes,audio_seconds,audio_manual,support_title,support_detail,highlight,active,sort,updated_at';

let seeded = false;
async function seed(db) {
  if (seeded) return;
  // The table is created at deploy time; the runtime role may not be allowed to run DDL, which is fine when it already exists.
  await db.query(planSchema).catch(() => undefined);
  for (const plan of DEFAULT_PLANS) {
    await db.query(`INSERT INTO platform_plans(id,name,price,tagline,description,images,contacts,catalog_photos,support_title,support_detail,highlight,active,sort,audio_count)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$6) ON CONFLICT(id) DO NOTHING`,
    [plan.id, plan.name, plan.price, plan.tagline, plan.description, plan.images, plan.contacts, plan.catalog_photos, plan.support_title, plan.support_detail, plan.highlight, plan.active, plan.sort]);
  }
  seeded = true;
}

export async function listPlans(db) {
  await seed(db);
  const { rows } = await db.query(`SELECT ${columns} FROM platform_plans ORDER BY sort,id`);
  return rows;
}

export async function getPlan(db, id) {
  await seed(db);
  const { rows } = await db.query(`SELECT ${columns} FROM platform_plans WHERE id=$1`, [id]);
  // Falls back to the built-in catalogue if the table has no row yet, so selling never stops on a missing seed.
  return rows[0] || DEFAULT_PLANS.find(plan => plan.id === id) || null;
}

/** Price in cents for a plan someone can buy right now. */
export async function planAmount(db, id) {
  const plan = PLAN_IDS.has(id) ? await getPlan(db, id) : null;
  if (!plan || !plan.active || id === 'trial' || !(plan.price > 0)) fail('Ese plan no está disponible.', 409);
  return Math.round(plan.price * 100);
}

export function planInput(id, body) {
  if (!PLAN_IDS.has(id)) fail('Plan no válido.', 404);
  const text = (key, max, required = false) => {
    const value = typeof body[key] === 'string' ? body[key].trim().replace(/\s+/g, ' ') : '';
    if ((required && !value) || value.length > max) fail(`Revisa ${key}.`);
    return value;
  };
  const whole = (key, max) => {
    const value = Number(body[key]);
    if (!Number.isInteger(value) || value < 0 || value > max) fail(`Revisa ${key}.`);
    return value;
  };
  for (const key of ['audio_enabled','audio_manual']) {
    if (body[key] !== undefined && typeof body[key] !== 'boolean') fail('Revisa los permisos de audio.');
  }
  const price = Number(body.price);
  if (!Number.isFinite(price) || price < 0 || price > 100000) fail('Revisa el precio.');
  if (id === 'trial' && price !== 0) fail('La prueba gratis siempre cuesta 0.');
  if (id !== 'trial' && price <= 0) fail('Un plan de pago debe costar más de 0.');
  return {
    name: text('name', 40, true), price: Math.round(price * 100) / 100, tagline: text('tagline', 100), description: text('description', 300),
    images: whole('images', 100000), contacts: whole('contacts', 1000000), catalog_photos: whole('catalog_photos', 100000),
    audio_enabled: body.audio_enabled, audio_manual: body.audio_manual,
    audio_count: body.audio_count === undefined ? null : whole('audio_count', 100000),
    audio_minutes: body.audio_minutes === undefined ? null : whole('audio_minutes', 1000000),
    audio_seconds: body.audio_seconds === undefined ? null : whole('audio_seconds', 300),
    support_title: text('support_title', 80), support_detail: text('support_detail', 200),
    highlight: body.highlight === true, active: id === 'trial' ? true : body.active !== false,
  };
}

export async function savePlan(db, id, body, actor = 'admin') {
  const value = planInput(id, body);
  await seed(db);
  const { rows } = await db.query(`UPDATE platform_plans SET name=$2,price=$3,tagline=$4,description=$5,images=$6,contacts=$7,catalog_photos=$8,
    support_title=$9,support_detail=$10,highlight=$11,active=$12,updated_by=$13,
    audio_enabled=coalesce($14,audio_enabled),audio_count=coalesce($15,audio_count),
    audio_minutes=coalesce($16,audio_minutes),audio_seconds=coalesce($17,audio_seconds),
    audio_manual=coalesce($18,audio_manual),updated_at=now() WHERE id=$1 RETURNING ${columns}`,
  [id, value.name, value.price, value.tagline, value.description, value.images, value.contacts, value.catalog_photos, value.support_title, value.support_detail, value.highlight, value.active, String(actor).slice(0, 120), value.audio_enabled,value.audio_count,value.audio_minutes,value.audio_seconds,value.audio_manual]);
  return rows[0];
}
