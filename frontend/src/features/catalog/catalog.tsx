'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import type { AgentSettings } from '@/lib/types';
import { Button, Panel } from '@/components/ui';
import { Pagination, usePagination } from '@/components/list-controls';
import { useActionConfirmation } from '@/components/action-confirmation';
import { CSV_TEMPLATE, productsFromCsv } from './csv';

type Product = { id: string; sku: string | null; name: string; description: string | null; price: number; currency: string; stock: number | null; variants: string | null; keywords: string | null; active: boolean };
type Form = { sku: string; name: string; description: string; price: string; currency: string; stock: string; variants: string; keywords: string; active: boolean };
const EMPTY: Form = { sku: '', name: '', description: '', price: '', currency: 'USD', stock: '', variants: '', keywords: '', active: true };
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
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try { setItems((await apiRequest<{ items: Product[] }>('/catalog')).items); setError(''); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cargar el catálogo.'); setItems([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (items || []).filter(item => !term || [item.name, item.sku, item.keywords, item.variants].some(value => value?.toLowerCase().includes(term)));
  }, [items, search]);
  const pagination = usePagination(visible, search);

  const edit = (item: Product) => { setEditing(item.id); setError(''); setForm({ sku: item.sku || '', name: item.name, description: item.description || '', price: String(item.price), currency: item.currency, stock: item.stock === null ? '' : String(item.stock), variants: item.variants || '', keywords: item.keywords || '', active: item.active }); };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await apiRequest(editing ? `/catalog/${editing}` : '/catalog', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(form) });
      setForm(null); setEditing(null);
      setNotice(editing ? 'Producto actualizado.' : 'Producto agregado.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el producto.'); }
    finally { setBusy(false); }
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
      const { rows, missing } = productsFromCsv(await file.text());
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
    link.href = URL.createObjectURL(new Blob(['\uFEFF' + CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    link.download = 'plantilla-catalogo.csv'; link.click(); URL.revokeObjectURL(link.href);
  }

  const set = (key: keyof Form) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(current => current && { ...current, [key]: event.target.value });

  return (
    <div className="grid gap-6">
      <Panel>
        <h1 className="text-3xl font-black text-sabero-navy">Catálogo</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Tus productos, prendas o platos del menú con precio e inventario. Cuando un cliente envía una foto, el agente la reconoce, busca aquí el producto y responde con el precio y el stock reales para cerrar la venta. Si un producto no está, no inventa: avisa que lo confirmará.</p>
        {canEdit && <div className="mt-5 flex flex-wrap gap-3">
          <Button onClick={() => { setEditing(null); setForm({ ...EMPTY }); setError(''); }} disabled={busy}><Plus className="mr-2 h-4 w-4" />Agregar producto</Button>
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-sabero-navy hover:border-sabero-electric"><Upload className="mr-2 h-4 w-4" />Importar archivo CSV<input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importFile(file); }} /></label>
          <Button variant="ghost" onClick={template}><Download className="mr-2 h-4 w-4" />Plantilla de ejemplo</Button>
        </div>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{notice}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
      </Panel>

      {form && canEdit && (
        <Panel>
          <h2 className="text-xl font-bold text-sabero-navy">{editing ? 'Editar producto' : 'Nuevo producto'}</h2>
          <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Nombre<input required maxLength={120} value={form.name} onChange={set('name')} className={fieldClass} placeholder="Vestido rojo largo" /></label>
            <label className="text-sm font-semibold text-slate-700">Precio<input required inputMode="decimal" value={form.price} onChange={set('price')} className={fieldClass} placeholder="45.00" /></label>
            <label className="text-sm font-semibold text-slate-700">Moneda<input required maxLength={3} value={form.currency} onChange={set('currency')} className={fieldClass} placeholder="USD, PEN, MXN…" /></label>
            <label className="text-sm font-semibold text-slate-700">Stock (vacío si no llevas inventario)<input inputMode="numeric" value={form.stock} onChange={set('stock')} className={fieldClass} placeholder="8" /></label>
            <label className="text-sm font-semibold text-slate-700">Código (opcional)<input maxLength={60} value={form.sku} onChange={set('sku')} className={fieldClass} placeholder="V001" /></label>
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Opciones: tallas, colores, sabores…<input maxLength={300} value={form.variants} onChange={set('variants')} className={fieldClass} placeholder="S, M, L · rojo, negro" /></label>
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Palabras para reconocerlo en una foto<input maxLength={300} value={form.keywords} onChange={set('keywords')} className={fieldClass} placeholder="vestido fiesta largo rojo" /></label>
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Descripción (opcional)<textarea maxLength={500} rows={2} value={form.description} onChange={set('description')} className={fieldClass} /></label>
            <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" checked={form.active} onChange={event => setForm(current => current && { ...current, active: event.target.checked })} className="h-5 w-5" />Disponible para ofrecer</label>
            <div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar producto'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => { setForm(null); setEditing(null); }}>Cancelar</Button></div>
          </form>
        </Panel>
      )}

      <Panel>
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2"><Search aria-hidden="true" className="h-4 w-4 text-slate-500" /><input aria-label="Buscar producto" value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar por nombre, código u opción" className="w-full bg-transparent text-sm outline-none" /></label>
        {items === null && <p className="mt-4 text-sm text-slate-600">Cargando catálogo…</p>}
        {items && !items.length && !error && <p className="mt-4 text-sm leading-6 text-slate-600">Aún no tienes productos. {canEdit ? 'Agrega el primero o importa tu lista con la plantilla CSV.' : 'El propietario puede agregarlos.'}</p>}
        <ul className="mt-4 divide-y divide-slate-100">
          {pagination.items.map(item => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-bold text-sabero-navy">{item.name}{!item.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">Oculto</span>}</p>
                <p className="text-sm text-slate-600">{item.currency} {item.price.toFixed(2)} · {item.stock === null ? 'sin control de stock' : item.stock === 0 ? <span className="font-semibold text-red-700">agotado</span> : `${item.stock} en stock`}{item.variants ? ` · ${item.variants}` : ''}{item.sku ? ` · ${item.sku}` : ''}</p>
              </div>
              {canEdit && <div className="flex gap-2"><Button variant="ghost" aria-label={`Editar ${item.name}`} onClick={() => edit(item)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" aria-label={`Eliminar ${item.name}`} onClick={() => void remove(item)}><Trash2 className="h-4 w-4" /></Button></div>}
            </li>
          ))}
        </ul>
        <Pagination {...pagination} label="productos" />
      </Panel>
    </div>
  );
}
