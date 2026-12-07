'use client';

import {useEffect,useMemo,useState} from 'react';
import {Target,TrendingUp,Users,Wallet} from 'lucide-react';
import {ColumnChart,DonutChart,LineAreaChart} from '@/components/charts';
import {formatMoney} from '@/lib/format';
import {apiRequest} from '@/lib/api';
import type {DashboardSummary,Opportunity} from '@/lib/types';
import {Panel} from '@/components/ui';

const localKey=(value:string|Date)=>{const date=typeof value==='string'?new Date(value):value;return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;};
const stageLabels:Record<string,string>={nuevo:'Nuevas',calificado:'Calificadas',interesado:'Con interés',seguimiento:'En seguimiento',reunion_propuesta:'Reunión propuesta',reunion_agendada:'Reunión agendada',propuesta_enviada:'Propuesta enviada',propuesta:'Negociación',reservado:'Reservadas',pagado:'Pagadas',en_envio:'En entrega',ganado:'Ganadas',perdido:'Perdidas'};

function ChartHeading({eyebrow,title,description,aside}:{eyebrow:string;title:string;description?:string;aside?:React.ReactNode}){
  return <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="chart-eyebrow">{eyebrow}</p><h2 className="chart-title">{title}</h2>{description&&<p className="chart-description">{description}</p>}</div>{aside}</div>;
}

const PERIODS=[['q1','1.ª quincena','Del 1 al 15'],['q2','2.ª quincena','Del 16 al fin de mes'],['month','Mes completo','Todo el mes']] as const;

export function Analytics({summary,opportunities}:{summary:DashboardSummary|null;opportunities:Opportunity[]}){
  const [period,setPeriod]=useState<(typeof PERIODS)[number][0]>('month');
  const [periodSummary,setPeriodSummary]=useState<DashboardSummary|null>(null);
  const [loadingPeriod,setLoadingPeriod]=useState(false);
  useEffect(()=>{
    if(period==='month'){setPeriodSummary(null);return;}
    let alive=true;
    setLoadingPeriod(true);
    apiRequest<DashboardSummary>(`/dashboard/summary?period=${period}`).then(data=>{if(alive)setPeriodSummary(data);}).catch(()=>{if(alive)setPeriodSummary(null);}).finally(()=>{if(alive)setLoadingPeriod(false);});
    return()=>{alive=false;};
  },[period]);
  const periodLabel=PERIODS.find(item=>item[0]===period)!;
  const sales=(period==='month'?summary:periodSummary??summary)?.sales;
  const openOpportunities=opportunities.filter(item=>!['ganado','perdido'].includes(item.stage)).length;
  const kpis=[
    {label:'Valor en pipeline',value:formatMoney(sales?.pipeline_value||0),detail:'negocios activos',Icon:Wallet},
    {label:'Valor ganado',value:formatMoney(sales?.won_value||0),detail:'durante este mes',Icon:TrendingUp},
    {label:'Contactos',value:summary?.metrics.leads??0,detail:'personas registradas',Icon:Users},
    {label:'Oportunidades abiertas',value:openOpportunities,detail:'requieren seguimiento',Icon:Target},
  ];
  const funnel=[['Creadas',sales?.created||0],['Calificadas',sales?.qualified||0],['Reuniones',sales?.meetings||0],['Propuestas',sales?.proposals||0],['Ganadas',sales?.won||0]] as const;
  const activity=useMemo(()=>{const today=new Date();const days=Array.from({length:14},(_,index)=>{const date=new Date(today.getFullYear(),today.getMonth(),today.getDate()-(13-index));return {key:localKey(date),label:date.toLocaleDateString('es-PE',{day:'2-digit',month:'short'}).replace('.',''),value:0};});const index=new Map(days.map((day,position)=>[day.key,position]));for(const event of summary?.recent_events||[]){const position=index.get(localKey(event.created_at));if(position!==undefined)days[position].value++;}return days;},[summary]);
  const serviceSegments=useMemo(()=>{const rows=(sales?.by_service||[]).map(row=>({label:row.label||'Sin servicio',value:row.count})).sort((a,b)=>b.value-a.value);if(rows.length<=6)return rows;return [...rows.slice(0,5),{label:'Otros servicios',value:rows.slice(5).reduce((sum,row)=>sum+row.value,0)}];},[sales]);
  const assignees=useMemo(()=>[...(sales?.by_assignee||[])].sort((a,b)=>b.count-a.count).slice(0,6),[sales]);
  const stageCounts=useMemo(()=>{const map=new Map<string,number>();for(const opportunity of opportunities)map.set(opportunity.stage,(map.get(opportunity.stage)||0)+1);return Array.from(map.entries()).sort((a,b)=>b[1]-a[1]);},[opportunities]);
  return <div className="grid gap-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="tablist" aria-label="Periodo del tablero" className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {PERIODS.map(([key,label,hint])=><button key={key} role="tab" type="button" aria-selected={period===key} title={hint} onClick={()=>setPeriod(key)} className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition ${period===key?'bg-sabero-navy text-white shadow-sm':'text-slate-600 hover:text-sabero-navy'}`}>{label}</button>)}
      </div>
      <p className="text-xs text-slate-500">{periodLabel[2]}{loadingPeriod?' · actualizando…':''} · Los contactos sin avance de meses anteriores se eliminan por completo.</p>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{kpis.map(({label,value,detail,Icon})=><Panel key={label} className="chart-kpi chart-card-enter relative overflow-hidden p-5"><div className="flex items-start justify-between gap-4"><div><p className="text-sm text-slate-500">{label}</p><strong className="mt-2 block text-2xl font-semibold tracking-tight text-sabero-navy">{value}</strong><p className="mt-1 text-xs text-slate-400">{detail}</p></div><span className="grid h-10 w-10 place-items-center rounded-xl bg-sabero-mist text-sabero-electric ring-1 ring-sabero-electric/20"><Icon className="h-5 w-5" strokeWidth={1.7}/></span></div></Panel>)}</div>

    <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
      <Panel className="chart-panel"><ChartHeading eyebrow="Recorrido comercial" title={period==="month"?"Embudo del mes":`Embudo · ${periodLabel[1]}`} description="Cómo avanzan las oportunidades entre cada etapa." aside={<span className="rounded-md bg-sabero-mist px-3 py-1.5 text-xs font-bold text-sabero-electric ring-1 ring-sabero-electric/25">{sales?.conversion.won||0}% de cierre</span>}/><div className="mt-7"><ColumnChart ariaLabel="Embudo del mes por etapa" items={funnel.map(([label,value])=>({label,value}))}/></div></Panel>
      <Panel className="chart-panel"><ChartHeading eyebrow="Composición" title="Interés por solución" description="Distribución de las oportunidades abiertas por servicio."/><div className="mt-7"><DonutChart segments={serviceSegments}/>{serviceSegments.length===1&&/definir|sin servicio/i.test(serviceSegments[0].label)&&<p className="mt-5 rounded-lg border border-sabero-electric/25 bg-sabero-mist/70 px-4 py-3 text-xs leading-5 text-slate-600">Tus oportunidades todavía no tienen un servicio asignado. Asígnalo en cada oportunidad, o crea tus servicios en <strong>Agente comercial</strong>, y aquí verás cuál genera más interés.</p>}</div></Panel>
    </div>

    <Panel className="chart-panel"><ChartHeading eyebrow="Tendencia" title="Actividad reciente" description="Eventos comerciales registrados durante los últimos catorce días." aside={<span className="text-sm tabular-nums text-slate-500"><strong className="font-semibold text-slate-700">{activity.reduce((sum,day)=>sum+day.value,0)}</strong> eventos</span>}/><div className="mt-5"><LineAreaChart points={activity} ariaLabel="Actividad comercial de los últimos catorce días"/></div></Panel>

    <div className="grid gap-6 lg:grid-cols-2">
      <Panel className="chart-panel"><ChartHeading eyebrow="Equipo" title="Carga por responsable" description="Oportunidades abiertas y valor asociado."/><div className="mt-7">{assignees.length?<ColumnChart ariaLabel="Oportunidades abiertas por responsable" items={assignees.map(row=>({label:row.label||'Sin asignar',value:row.count}))}/>:<p className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-400">Aún no hay oportunidades asignadas.</p>}</div></Panel>
      <Panel className="chart-panel"><ChartHeading eyebrow="Pipeline" title="Oportunidades por etapa" description="Vista comparativa del estado actual de los negocios."/><div className="mt-7">{stageCounts.length?<ColumnChart ariaLabel="Oportunidades por etapa" items={stageCounts.slice(0,8).map(([stage,count])=>({label:stageLabels[stage]||stage,value:count}))}/>:<p className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-400">Sin oportunidades registradas.</p>}</div></Panel>
    </div>
  </div>;
}
