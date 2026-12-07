'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, ImageIcon, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { apiBase, apiRequest, authFetch } from '@/lib/api';
import type { AgentSettings } from '@/lib/types';
import { Button, Panel } from '@/components/ui';
import { Pagination, usePagination } from '@/components/list-controls';
import { useActionConfirmation } from '@/components/action-confirmation';
import { csvTemplate, productsFromCsv } from './csv';

type Product = { id: string; sku: string | null; name: string; description: string | null; price: number; currency: string; stock: number | null; variants: string | null; keywords: string | null; active: boolean; image_url: string | null; attributes?: Record<string, string> | null };
type Field = { key: string; label: string; placeholder: string };
type BusinessType = { id: string; label: string; hint: string; stockLabel: string; fields: Field[] };
type Country = { code: string; name: string; currency: string };
type Settings = { configured: boolean; business_type: string; country: string; currency: string };
type Photos = { enabled: boolean; used: number; limit: number };
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
/** Small square copy served by Cloudinary, so the list loads fast even with many photos. */
const thumb = (url: string) => url;
type Form = { sku: string; name: string; description: string; price: string; currency: string; stock: string; variants: string; keywords: string; active: boolean; attributes: Record<string, string> };
const EMPTY: Form = { sku: '', name: '', description: '', price: '', currency: 'USD', stock: '', variants: '', keywords: '', active: true, attributes: {} };
const money = (value: number, currency: string) => { try { return new Intl.NumberFormat('es', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 2 }).format(value); } catch { return `${currency} ${value.toFixed(2)}`; } };
const fieldClass = 'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm';

/** Switch in «Agente comercial»: the catalog only exists for companies that choose to use it. */
export function CatalogToggle({ settings, companyId, reload, pushLog }: { settings: AgentSettings | null; companyId: string; reload: (id?: string) => Promise<void>; pushLog: (m: string) => void }) {
  const saved = Boolean(settings?.settings?.catalog_enabled);
  const [enabled, setEnabled] = useState(saved);
  const [saving, setSaving] = useState(false);
  useEffect(() => setEnabled(saved), [saved]);
  async function save() {
    setSaving(true);
    try {
      await apiRequest('/agent-settings', { method: 'PATCH', body: JSON.stringify({ catalog_enabled: enabled }) });
      await reload(companyId);
      pushLog(enabled ? 'Catálogo activado: el agente usará tus precios e inventario.' : 'Catálogo desactivado.');
    } catch { pushLog('No se pudo guardar el catálogo. Vuelve a intentarlo.'); }
    finally { setSaving(false); }
  }
  return (
    <Panel>
      <h2 className="text-xl font-bold text-sabero-navy">¿Vendes productos, ropa o platos de un menú?</h2>
      <p className="mt-2 text-sm text-slate-500">Opcional. Con el catálogo, cuando un cliente envía una foto o pregunta por un producto, el agente responde con tu precio e inventario reales y avanza a cerrar la venta. Si no lo activas, no aparece en tu menú.</p>
      <label className="my-5 flex items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} className="h-5 w-5" />Usar catálogo de productos</label>
      <Button onClick={() => void save()} disabled={!settings || saving || enabled === saved}>{saving ? 'Guardando…' : 'Guardar catálogo'}</Button>
    </Panel>
  );
}

export function Catalog({ canEdit }: { canEdit: boolean }) {
  const { confirm } = useActionConfirmation();
  const [items, setItems] = useState<Product[] | null>(null);
  const [photos, setPhotos] = useState<Photos | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [types, setTypes] = useState<BusinessType[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [setup, setSetup] = useState<{ business_type: string; country: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [step, setStep] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try { const data = await apiRequest<{ items: Product[]; photos: Photos; settings: Settings; types: BusinessType[]; countries: Country[] }>('/catalog'); setItems(data.items); setPhotos(data.photos); setSettings(data.settings); setTypes(data.types); setCountries(data.countries); setError(''); if (!data.settings.configured) setSetup(current => current || { business_type: data.settings.business_type, country: data.settings.country }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cargar el catálogo.'); setItems([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (items || []).filter(item => !term || [item.name, item.sku, item.keywords, item.variants].some(value => value?.toLowerCase().includes(term)));
  }, [items, search]);
  const pagination = usePagination(visible, search);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const closeForm = () => { setForm(null); setEditing(null); setFile(null); setPreview(null); setRemovePhoto(false); };
  const pick = (picked: File | undefined) => {
    if (!picked) return;
    if (!/^image\/(jpeg|png|webp)$/.test(picked.type)) { setError('La foto debe ser JPG, PNG o WebP.'); return; }
    if (picked.size > MAX_PHOTO_BYTES) { setError('La foto pesa más de 8 MB. Elige una más liviana.'); return; }
    setError(''); setFile(picked); setRemovePhoto(false); setPreview(URL.createObjectURL(picked));
  };
  const editing_product = items?.find(item => item.id === editing) || null;
  const type = types.find(item => item.id === settings?.business_type) || null;
  const country = countries.find(item => item.code === settings?.country) || null;
  const currencies = [...new Set([country?.currency || 'USD', 'USD'])];

  async function saveSetup() {
    if (!setup) return;
    setBusy(true); setError(''); setNotice('');
    try { await apiRequest('/catalog/settings', { method: 'PUT', body: JSON.stringify(setup) }); setSetup(null); setNotice('Listo: el catálogo ya usa los campos y la moneda de tu negocio.'); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar.'); }
    finally { setBusy(false); }
  }

  /** Shrinks the photo in the browser (a phone photo is several MB) and sends it to our server, which stores it. */
  async function uploadPhoto(picked: File) {
    const bitmap = await createImageBitmap(picked).catch(() => null);
    if (!bitmap) throw new Error('No pudimos leer esa foto. Prueba con otra.');
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No pudimos preparar la foto.');
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error('No pudimos preparar la foto.');
    const body = new FormData();
    body.append('file', blob, 'producto.jpg');
    const response = await authFetch(`${apiBase()}/catalog/photo`, { method: 'POST', body, signal: AbortSignal.timeout(60000) }, '/catalog/photo');
    const data = await response.json().catch(() => null) as { image_url?: string; image_public_id?: string; message?: string | string[] } | null;
    if (!response.ok || !data?.image_url || !data.image_public_id) throw new Error((Array.isArray(data?.message) ? data?.message.join('. ') : data?.message) || 'No se pudo subir la foto. Inténtalo de nuevo.');
    return { image_url: data.image_url, image_public_id: data.image_public_id };
  }

  const edit = (item: Product) => { setEditing(item.id); setError(''); setFile(null); setPreview(null); setRemovePhoto(false); setForm({ attributes: { ...(item.attributes || {}) }, sku: item.sku || '', name: item.name, description: item.description || '', price: String(item.price), currency: item.currency, stock: item.stock === null ? '' : String(item.stock), variants: item.variants || '', keywords: item.keywords || '', active: item.active }); };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const photo = file ? (setStep('Subiendo la foto…'), await uploadPhoto(file)) : {};
      setStep(file ? 'Analizando la foto…' : 'Guardando…');
      await apiRequest(editing ? `/catalog/${editing}` : '/catalog', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify({ ...form, ...photo, ...(removePhoto && !file ? { remove_image: true } : {}) }) });
      closeForm();
      setNotice(editing ? 'Producto actualizado.' : 'Producto agregado.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el producto.'); }
    finally { setBusy(false); setStep(''); }
  }

  async function remove(item: Product) {
    const accepted = await confirm({ title: `¿Eliminar «${item.name}»?`, description: 'El agente dejará de ofrecerlo. Si solo está agotado, mejor pon su stock en 0.', confirmLabel: 'Sí, eliminar', cancelLabel: 'Conservarlo', tone: 'danger' });
    if (!accepted) return;
    try { await apiRequest(`/catalog/${item.id}`, { method: 'DELETE' }); setNotice('Producto eliminado.'); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo eliminar.'); }
  }

  async function importFile(file: File) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { rows, missing } = productsFromCsv(await file.text(), type?.fields || []);
      if (missing.length) throw new Error(`Al archivo le faltan las columnas: ${missing.join(', ')}. Descarga la plantilla de ejemplo.`);
      if (!rows.length) throw new Error('El archivo no tiene productos.');
      const result = await apiRequest<{ created: number; updated: number; failed: number; errors: { row: number; message: string }[] }>('/catalog/import', { method: 'POST', body: JSON.stringify({ rows }) });
      setNotice(`Importación lista: ${result.created} nuevos, ${result.updated} actualizados${result.failed ? `, ${result.failed} con errores (${result.errors.slice(0, 3).map(item => `fila ${item.row}: ${item.message}`).join(' · ')})` : ''}.`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo importar el archivo.'); }
    finally { setBusy(false); }
  }

  function template() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF' + csvTemplate(type?.fields || [], settings?.currency || 'USD')], { type: 'text/csv;charset=utf-8' }));
    link.download = 'plantilla-catalogo.csv'; link.click(); URL.revokeObjectURL(link.href);
  }

  const setDetail = (key: string) => (event: React.ChangeEvent<HTMLInputElement>) => setForm(current => current && { ...current, attributes: { ...current.attributes, [key]: event.target.value } });
  const set = (key: Exclude<keyof Form, 'attributes'>) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(current => current && { ...current, [key]: event.target.value });

  const attributeChips = (item: Product) => Object.values(item.attributes || {}).filter(Boolean).slice(0, 3);
  const photoReady = Boolean(photos?.enabled);

  if (canEdit && setup) {
    return (
      <div className="mx-auto grid w-full max-w-4xl min-w-0 gap-5">
        <button type="button" onClick={() => setSetup(null)} disabled={busy} className="flex w-fit items-center gap-2 text-sm font-semibold text-slate-600 hover:text-sabero-navy"><ArrowLeft className="h-4 w-4" />Volver al catálogo</button>
        <Panel>
          <h2 className="text-xl font-bold text-sabero-navy">¿Qué vendes y en qué país?</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Según tu negocio, el catálogo te pide los datos que tu agente necesita (tallas y colores, ingredientes, marca y garantía…). Con tu país usamos tu moneda.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {types.map(option => (
              <label key={option.id} className={`cursor-pointer rounded-2xl border bg-white p-4 ${setup.business_type === option.id ? 'border-sabero-navy ring-2 ring-sabero-navy/15' : 'border-slate-200'}`}>
                <input type="radio" name="business_type" className="sr-only" checked={setup.business_type === option.id} onChange={() => setSetup({ ...setup, business_type: option.id })} />
                <span className="block font-bold text-sabero-navy">{option.label}</span>
                <span className="mt-1 block text-xs text-slate-600">{option.hint}</span>
              </label>
            ))}
          </div>
          <label className="mt-4 block text-sm font-semibold text-slate-700">País y moneda
            <select value={setup.country} onChange={event => setSetup({ ...setup, country: event.target.value })} className={fieldClass}>
              {countries.map(option => <option key={option.code} value={option.code}>{option.name} · {option.currency}</option>)}
            </select>
          </label>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
          <div className="mt-5 flex gap-3"><Button onClick={() => void saveSetup()} disabled={busy}>{busy ? 'Guardando…' : 'Guardar y continuar'}</Button><Button variant="ghost" disabled={busy} onClick={() => setSetup(null)}>Ahora no</Button></div>
        </Panel>
      </div>
    );
  }

  if (canEdit && form) {
    return (
      <div className="mx-auto grid w-full max-w-5xl min-w-0 gap-5">
        <button type="button" onClick={closeForm} disabled={busy} className="flex w-fit items-center gap-2 text-sm font-semibold text-slate-600 hover:text-sabero-navy"><ArrowLeft className="h-4 w-4" />Volver al catálogo</button>
        <Panel>
          <h2 className="text-xl font-bold text-sabero-navy">{editing ? 'Editar producto' : 'Nuevo producto'}</h2>
          <form onSubmit={save} className="mt-5 grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-700">Foto del producto</p>
              <div className="mt-2 aspect-square w-full max-w-[250px] overflow-hidden rounded-2xl bg-slate-50 ring-1 ring-slate-200">
                {(preview || (editing_product?.image_url && !removePhoto)) ? <img src={preview || thumb(editing_product!.image_url!)} alt="Foto del producto" className="h-full w-full object-cover" /> : <span aria-hidden="true" className="grid h-full w-full place-items-center text-slate-300"><ImageIcon className="h-10 w-10" /></span>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <label className={`inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-sabero-navy ${photoReady && !busy ? 'cursor-pointer hover:border-sabero-navy' : 'cursor-not-allowed opacity-50'}`}><Upload className="mr-2 h-4 w-4" />{preview || editing_product?.image_url ? 'Cambiar' : 'Subir foto'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!photoReady || busy} onChange={event => { pick(event.target.files?.[0]); event.target.value = ''; }} /></label>
                {(preview || (editing_product?.image_url && !removePhoto)) && <Button type="button" variant="ghost" className="!min-h-10" disabled={busy} onClick={() => { setFile(null); setPreview(null); setRemovePhoto(Boolean(editing_product?.image_url)); }}>Quitar</Button>}
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-500">Con la foto, el agente reconoce el producto cuando el cliente envía una imagen.</p>
              {!photoReady && <p className="mt-2 text-xs text-amber-800">La subida de fotos aún no está habilitada en el servidor.</p>}
            </div>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Nombre<input required maxLength={120} value={form.name} onChange={set('name')} className={fieldClass} placeholder="Vestido rojo largo" /></label>
              <label className="text-sm font-semibold text-slate-700">Precio<input required inputMode="decimal" value={form.price} onChange={set('price')} className={fieldClass} placeholder="45.00" /></label>
              <label className="text-sm font-semibold text-slate-700">Moneda<select required value={form.currency} onChange={event => setForm(current => current && { ...current, currency: event.target.value })} className={fieldClass}>{[...new Set([...currencies, form.currency])].map(code => <option key={code} value={code}>{code}</option>)}</select></label>
              <label className="text-sm font-semibold text-slate-700">{type?.stockLabel || 'Stock'}<input inputMode="numeric" value={form.stock} onChange={set('stock')} className={fieldClass} placeholder="Vacío si no llevas inventario" /></label>
              <label className="text-sm font-semibold text-slate-700">Código (opcional)<input maxLength={60} value={form.sku} onChange={set('sku')} className={fieldClass} placeholder="V001" /></label>
              {type?.fields.map(field => <label key={field.key} className="text-sm font-semibold text-slate-700">{field.label}<input maxLength={200} value={form.attributes[field.key] || ''} onChange={setDetail(field.key)} className={fieldClass} placeholder={field.placeholder} /></label>)}
              {form.variants && <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Otras opciones<input maxLength={300} value={form.variants} onChange={set('variants')} className={fieldClass} /></label>}
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Palabras para reconocerlo en una foto<input maxLength={300} value={form.keywords} onChange={set('keywords')} className={fieldClass} placeholder="vestido fiesta largo rojo" /></label>
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Descripción (opcional)<textarea maxLength={500} rows={2} value={form.description} onChange={set('description')} className={fieldClass} /></label>
              <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" checked={form.active} onChange={event => setForm(current => current && { ...current, active: event.target.checked })} className="h-5 w-5" />Disponible para ofrecer</label>
              {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800 sm:col-span-2">{error}</p>}
              <div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? step || 'Guardando…' : 'Guardar producto'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={closeForm}>Cancelar</Button></div>
            </div>
          </form>
        </Panel>
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-5">
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-black tracking-tight text-sabero-navy sm:text-2xl">Catálogo de productos</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Cuando un cliente envía una foto o pregunta por un producto, tu agente lo reconoce y responde con tu precio y stock reales para cerrar la venta. Si no lo encuentra, no inventa: avisa que lo confirmará.</p>
            {settings?.configured && type && country && <p className="mt-2 text-sm font-semibold text-slate-600">{type.label} · {country.name} ({country.currency}){canEdit && <button type="button" className="ml-2 text-sabero-electric underline" onClick={() => setSetup({ business_type: settings.business_type, country: settings.country })}>Cambiar</button>}</p>}
          </div>
          {canEdit && <div className="flex flex-wrap gap-2">
            <Button onClick={() => { closeForm(); setForm({ ...EMPTY, currency: settings?.currency || 'USD', attributes: {} }); setError(''); }} disabled={busy || Boolean(setup)}><Plus className="mr-2 h-4 w-4" />Agregar producto</Button>
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-sabero-navy hover:border-sabero-electric"><Upload className="mr-2 h-4 w-4" />Importar CSV<input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={event => { const picked = event.target.files?.[0]; event.target.value = ''; if (picked) void importFile(picked); }} /></label>
            <Button variant="ghost" onClick={template}><Download className="mr-2 h-4 w-4" />Plantilla</Button>
          </div>}
        </div>
        {photos && <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-slate-600">
          <span className="flex items-center gap-2"><ImageIcon aria-hidden="true" className="h-4 w-4 text-sabero-electric" />Fotos: {photos.used} de {photos.limit} de tu plan</span>
          <span className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-sabero-electric" style={{ width: `${Math.min(100, photos.limit ? (photos.used / photos.limit) * 100 : 0)}%` }} /></span>
          {photos.used >= photos.limit && <span className="text-xs text-slate-500">Elimina una foto o sube de plan para agregar más.</span>}
        </div>}
        {photos && !photoReady && <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">El almacenamiento de fotos aún no está conectado en el servidor. Puedes cargar productos sin foto; la subida de fotos se habilitará en cuanto se configure.</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{notice}</p>}
        {error && !form && !setup && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
      </Panel>

      <div className="min-w-0">
        <label className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 shadow-sm focus-within:border-sabero-navy"><Search aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" /><input aria-label="Buscar producto" value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar por nombre, código o detalle" className="w-full min-w-0 bg-transparent text-sm outline-none" /></label>
        {items === null && <p className="mt-5 text-sm text-slate-600">Cargando catálogo…</p>}
        {items && !items.length && !error && (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <span aria-hidden="true" className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white text-sabero-electric shadow-sm"><ImageIcon className="h-7 w-7" /></span>
            <p className="mt-3 font-bold text-sabero-navy">Aún no tienes productos</p>
            <p className="mt-1 text-sm text-slate-600">{canEdit ? 'Agrega el primero con su foto, precio y stock, o importa tu lista con la plantilla CSV.' : 'El propietario puede agregarlos.'}</p>
          </div>
        )}
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {pagination.items.map(item => {
            const soldOut = item.stock !== null && item.stock <= 0;
            return (
              <li key={item.id} className={`group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_rgba(15,23,42,0.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_14px_32px_rgba(15,23,42,0.10)] ${item.active ? '' : 'opacity-70'}`}>
                <div className="relative aspect-square overflow-hidden bg-slate-50">
                  {item.image_url ? <img src={thumb(item.image_url)} alt={item.name} loading="lazy" className="h-full w-full object-cover" /> : <span aria-hidden="true" className="grid h-full w-full place-items-center text-slate-300"><ImageIcon className="h-10 w-10" /></span>}
                  {soldOut && <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Agotado</span>}
                  {!item.active && <span className="absolute left-2 top-2 rounded-full bg-slate-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Oculto</span>}
                  {canEdit && <div className="absolute right-2 top-2 flex gap-1.5">
                    <button type="button" aria-label={`Editar ${item.name}`} onClick={() => edit(item)} className="grid h-8 w-8 place-items-center rounded-full bg-white/95 text-sabero-navy shadow hover:text-sabero-electric"><Pencil className="h-4 w-4" /></button>
                    <button type="button" aria-label={`Eliminar ${item.name}`} onClick={() => void remove(item)} className="grid h-8 w-8 place-items-center rounded-full bg-white/95 text-sabero-navy shadow hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </div>}
                </div>
                <div className="flex flex-1 flex-col p-3">
                  <p className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-sabero-navy">{item.name}</p>
                  <p className="mt-1.5 text-lg font-black tracking-tight text-sabero-crimson">{money(item.price, item.currency)}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{item.stock === null ? 'Sin control de stock' : soldOut ? 'Sin stock' : `${item.stock} disponibles`}{item.sku ? ` · ${item.sku}` : ''}</p>
                  {attributeChips(item).length > 0 && <div className="mt-2 flex flex-wrap gap-1">{attributeChips(item).map((chip, index) => <span key={index} className="max-w-full truncate rounded-full bg-sabero-mist px-2 py-0.5 text-[11px] font-medium text-sabero-navy">{chip}</span>)}</div>}
                </div>
              </li>
            );
          })}
        </ul>
        <Pagination {...pagination} label="productos" />
      </div>

    </div>
  );
}
