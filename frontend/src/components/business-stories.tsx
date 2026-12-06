'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { ArrowRight, Star } from 'lucide-react';
import type { PublicGo } from './public-home';
import { Button } from './ui';
import { apiRequest } from '@/lib/api';

type Story = { code: string; name: string; country: string; trade: string; rating: number; story: string };

// Reseñas de ejemplo que se muestran siempre. Las reseñas reales de visitantes se guardan aparte y caducan a los 7 días.
const stories: Story[] = [
  { code: 'pe', name: 'Carla', country: 'Perú', trade: 'Pastelería en Lima', rating: 5, story: 'Hace unos meses casi no tenía ventas: las consultas de tortas llegaban de noche y yo ya estaba cerrando. Empecé con la prueba gratis y el agente respondió sabores y tamaños, pidió la fecha del evento y me dejó cada pedido listo para confirmar. Recuperé conversaciones que antes se enfriaban.' },
  { code: 'co', name: 'Andrés', country: 'Colombia', trade: 'Inmobiliaria en Medellín', rating: 5, story: 'Yo repetía todo el día los mismos mensajes de ubicación y precio. Con la prueba gratis, el agente pregunta presupuesto y zona, comparte opciones y ofrece horarios de visita. Ahora me dedico a mostrar inmuebles.' },
  { code: 'gt', name: 'Mariela', country: 'Guatemala', trade: 'Boutique de moda', rating: 4, story: 'Mis clientas me mandan capturas de prendas a cualquier hora. El agente propone tallas, colores y alternativas del catálogo, y yo confirmo los apartados mientras atiendo en el local.' },
  { code: 'ni', name: 'Josué', country: 'Nicaragua', trade: 'Barbería en Managua', rating: 5, story: 'Antes contestaba el teléfono entre corte y corte. Conecté la agenda en la prueba gratis y ahora el agente ofrece horas y registra la elegida. Ya no me quedan consultas para el final del día.' },
  { code: 'sv', name: 'Daniela', country: 'El Salvador', trade: 'Restaurante en San Salvador', rating: 4, story: 'Los fines de semana se me perdían mensajes entre la cocina y el salón. El agente comparte el menú y pide horario y número de personas, así reviso las reservas con todo a la mano.' },
  { code: 'mx', name: 'Fernanda', country: 'México', trade: 'Florería en Guadalajara', rating: 5, story: 'Cada pedido eran varios mensajes por fechas y dedicatorias. Ahora el agente junta esos datos y propone arreglos del catálogo. Pierdo menos tiempo aclarando y cierro más pedidos a tiempo.' },
  { code: 'bo', name: 'Rodrigo', country: 'Bolivia', trade: 'Mueblería en Santa Cruz', rating: 4, story: 'Me llegaban fotos de salas sin medidas. El agente pregunta por el espacio y el presupuesto antes de mostrar modelos, y yo recibo consultas con lo necesario para cotizar.' },
  { code: 'cl', name: 'Camila', country: 'Chile', trade: 'Clínica dental en Santiago', rating: 5, story: 'Usamos el agente para responder horarios y coordinar evaluaciones. En recepción encuentro las solicitudes ordenadas y confirmo más citas sin interrumpir la atención presencial.' },
  { code: 'ar', name: 'Matías', country: 'Argentina', trade: 'Taller de bicicletas en Córdoba', rating: 4, story: 'Los ciclistas me mandan fotos de la avería. El agente pide modelo y problema y ofrece un turno de revisión, así llego con el diagnóstico preparado.' },
  { code: 'ec', name: 'Paola', country: 'Ecuador', trade: 'Cafetería en Quito', rating: 5, story: 'Recibía encargos de desayunos fuera de horario. El agente comparte las opciones y recoge cantidades, fecha y dirección. Al abrir ya sé qué pedidos puedo confirmar.' },
  { code: 'pa', name: 'Luis', country: 'Panamá', trade: 'Academia de baile', rating: 5, story: 'Respondía varias veces al día por niveles y horarios. El agente presenta los grupos y ofrece reservar una clase de introducción; más conversaciones terminan en visitas al estudio.' },
];

type Review = { id: string; name: string; country: string; business: string | null; rating: number; comment: string };

function Stars({ value, size = 'h-4 w-4' }: { value: number; size?: string }) {
  return (
    <span role="img" aria-label={`${value} de 5 estrellas`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map(n => <Star key={n} aria-hidden="true" className={`${size} ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />)}
    </span>
  );
}

function ReviewForm({ onSent }: { onSent: () => void }) {
  const [rating, setRating] = useState(0);
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [business, setBusiness] = useState('');
  const [comment, setComment] = useState('');
  const [website, setWebsite] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!rating) { setError('Elige de 1 a 5 estrellas.'); return; }
    setError(''); setState('sending');
    try {
      await apiRequest('/platform/reviews', { method: 'POST', body: JSON.stringify({ name, country, business, rating, comment, website }) });
      setState('done'); onSent();
    } catch (e) {
      setState('idle');
      setError(e instanceof Error && e.message ? e.message : 'No se pudo enviar tu reseña. Inténtalo de nuevo.');
    }
  }

  if (state === 'done') return <p role="status" className="rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">¡Gracias! Tu reseña ya aparece arriba y se borrará sola en 7 días.</p>;
  const field = 'mt-1 w-full rounded-xl border border-sabero-line bg-white px-3 py-2 text-sm';
  return (
    <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <span className="text-sm font-semibold text-slate-700" id="rating-label">Calificación</span>
        <div role="radiogroup" aria-labelledby="rating-label" className="mt-1 flex gap-1">
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} ${n === 1 ? 'estrella' : 'estrellas'}`} onClick={() => setRating(n)} className="rounded p-0.5">
              <Star aria-hidden="true" className={`h-7 w-7 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
            </button>
          ))}
        </div>
      </div>
      <label className="text-sm font-semibold text-slate-700">Tu nombre<input required maxLength={60} value={name} onChange={e => setName(e.target.value)} className={field} /></label>
      <label className="text-sm font-semibold text-slate-700">País<input required maxLength={60} value={country} onChange={e => setCountry(e.target.value)} className={field} /></label>
      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Tu negocio (opcional)<input maxLength={80} value={business} onChange={e => setBusiness(e.target.value)} className={field} /></label>
      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Tu comentario<textarea required minLength={10} maxLength={500} rows={4} value={comment} onChange={e => setComment(e.target.value)} className={field} /></label>
      <input type="text" name="website" value={website} onChange={e => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {error && <p role="alert" className="text-sm font-semibold text-red-700 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2"><Button type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Enviando…' : 'Publicar reseña'}</Button></div>
    </form>
  );
}

export function BusinessStories({ go }: { go: PublicGo }) {
  const [featured, ...others] = stories;
  const [reviews, setReviews] = useState<Review[]>([]);

  const load = () => apiRequest<{ reviews: Review[] }>('/platform/reviews').then(r => setReviews(r.reviews)).catch(() => undefined);
  useEffect(() => { void load(); }, []);

  return (
    <section className="bg-[#f4f8f7]">
      <header className="bg-sabero-navy px-5 py-14 text-center text-white sm:py-20">
        <h1 className="mx-auto max-w-3xl text-balance text-4xl font-black tracking-[-0.04em] sm:text-6xl">Historias de negocios por WhatsApp</h1>
        <p className="mx-auto mt-4 max-w-xl text-pretty leading-7 text-blue-100">Así cuentan su experiencia los negocios que empiezan con la prueba gratis.</p>
      </header>
      <div className="border-b border-sabero-line bg-white px-5 py-6 text-center">
        <h2 className="text-xl font-black text-sabero-navy">Somos Latinoamérica</h2>
        <ul className="mx-auto mt-4 flex max-w-7xl flex-wrap justify-center gap-2">
          {stories.map(({ code, country }) => (
            <li key={code} className="flex items-center gap-2 rounded-full border border-sabero-line px-3 py-1.5 text-xs font-semibold text-slate-700">
              <Image src={`/flags/${code}.png`} alt="" width={23} height={16} className="h-4 w-6 rounded-sm object-cover" />{country}
            </li>
          ))}
        </ul>
      </div>
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
        <p className="mb-4 text-sm text-slate-600">Los testimonios de abajo son ejemplos ilustrativos de situaciones habituales de cada rubro. Las reseñas con la etiqueta «Reseña real» las escriben visitantes.</p>
        <article className="grid overflow-hidden rounded-[1.75rem] border border-sabero-line bg-white md:grid-cols-2">
          <Image src="/caso-pasteleria-lima.webp" alt="Escena ilustrativa de una pastelera preparando un pedido" width={1400} height={788} priority sizes="(max-width: 767px) 100vw, 50vw" className="aspect-video h-full w-full object-cover md:aspect-auto" />
          <div className="p-6 sm:p-8 lg:p-10">
            <p className="text-sm font-bold text-sabero-electric">Soy {featured.name}, de {featured.country} · {featured.trade}</p>
            <div className="mt-2"><Stars value={featured.rating} size="h-5 w-5" /></div>
            <blockquote className="mt-4 text-lg leading-8 text-slate-700">«{featured.story}»</blockquote>
            <Button className="mt-6" onClick={() => void go('acceso', 'register', 'trial')}>Prueba gratis 7 días<ArrowRight aria-hidden="true" className="ml-2 h-4 w-4" /></Button>
          </div>
        </article>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {others.map(story => (
            <article key={story.code} className="rounded-3xl border border-sabero-line bg-white p-6">
              <Stars value={story.rating} />
              <blockquote className="mt-3 text-sm leading-6 text-slate-600">«{story.story}»</blockquote>
              <p className="mt-4 flex items-center gap-2 text-sm font-bold text-sabero-electric"><Image src={`/flags/${story.code}.png`} alt="" width={23} height={16} className="h-4 w-6 rounded-sm object-cover" />Soy {story.name}, de {story.country} · {story.trade}</p>
            </article>
          ))}
          {reviews.map(review => (
            <article key={review.id} className="rounded-3xl border border-emerald-200 bg-white p-6">
              <div className="flex items-center justify-between"><Stars value={review.rating} /><span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800">Reseña real</span></div>
              <blockquote className="mt-3 whitespace-pre-line break-words text-sm leading-6 text-slate-600">«{review.comment}»</blockquote>
              <p className="mt-4 text-sm font-bold text-sabero-electric">Soy {review.name}, de {review.country}{review.business ? ` · ${review.business}` : ''}</p>
            </article>
          ))}
        </div>
        <section className="mt-10 rounded-3xl border border-sabero-line bg-white p-6 sm:p-8" aria-labelledby="review-title">
          <h2 id="review-title" className="text-2xl font-black tracking-tight text-sabero-navy">Deja tu reseña</h2>
          <p className="mt-1 text-sm text-slate-600">Cuéntanos cómo te va. Tu reseña se publica de inmediato y se elimina automáticamente a los 7 días.</p>
          <ReviewForm onSent={() => void load()} />
        </section>
      </div>
    </section>
  );
}
