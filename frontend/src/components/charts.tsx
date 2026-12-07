'use client';

import {useEffect,useId,useMemo,useRef,useState} from 'react';
import type {CSSProperties} from 'react';

export const CHART_PALETTE=['#1087FF','#38D5FF','#0A2A5C','#E11D35','#7C9CD6','#94A3B8'];
export const FUNNEL_COLORS=['#0A2A5C','#1087FF','#2E9BFF','#38D5FF','#10B981'];

const compact=(value:number)=>value.toLocaleString('es-PE',{notation:value>=10000?'compact':'standard',maximumFractionDigits:1});

export function ChartBar({value,max,color=CHART_PALETTE[0],delay=0,size='sm'}:{value:number;max:number;color?:string;delay?:number;size?:'sm'|'md'}){
  const width=value>0?Math.max(3,Math.min(100,value/Math.max(1,max)*100)):0;
  return <div className={`${size==='md'?'h-2':'h-1.5'} overflow-hidden rounded-full bg-slate-100`}><div className="chart-bar-fill h-full rounded-full" style={{'--chart-width':`${width}%`,'--chart-color':color,animationDelay:`${delay}ms`} as CSSProperties}/></div>;
}

export function ChartEmpty({children}:{children:string}){
  return <div className="grid min-h-52 place-items-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-6 text-center text-sm text-slate-400">{children}</div>;
}

/** Smooth curve through the points that never dips below the data (monotone cubic interpolation). */
function smoothPath(points: Array<{ x: number; y: number }>) {
  const n = points.length;
  if (!n) return '';
  if (n === 1) return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  const dx: number[] = [], slope: number[] = [], tangent: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { dx[i] = points[i + 1].x - points[i].x; slope[i] = (points[i + 1].y - points[i].y) / dx[i]; }
  tangent[0] = slope[0];
  tangent[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) { tangent[i] = 0; tangent[i + 1] = 0; continue; }
    const a = tangent[i] / slope[i], b = tangent[i + 1] / slope[i], h = Math.hypot(a, b);
    if (h > 3) { const s = 3 / h; tangent[i] = s * a * slope[i]; tangent[i + 1] = s * b * slope[i]; }
  }
  let path = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const c1x = points[i].x + dx[i] / 3, c1y = points[i].y + tangent[i] * dx[i] / 3;
    const c2x = points[i + 1].x - dx[i] / 3, c2y = points[i + 1].y - tangent[i + 1] * dx[i] / 3;
    path += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${points[i + 1].x.toFixed(1)},${points[i + 1].y.toFixed(1)}`;
  }
  return path;
}

/** Whole-number ticks (a count never reads "2.5"). */
function niceTicks(max: number) {
  if (max <= 4) return Array.from({ length: Math.max(1, Math.ceil(max)) + 1 }, (_, index) => index);
  const step = Math.ceil(max / 4);
  return [0, 1, 2, 3, 4].map(index => index * step);
}

export function LineAreaChart({points,ariaLabel,valueLabel='eventos',formatValue=compact}:{points:Array<{key:string;label:string;value:number}>;ariaLabel:string;valueLabel?:string;formatValue?:(value:number)=>string}){
  const wrap=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(640);
  const [active,setActive]=useState<number|null>(null);
  const rawId=useId(),id=rawId.replaceAll(':','');
  useEffect(()=>{
    const node=wrap.current;
    if(!node)return;
    const update=()=>setWidth(Math.max(260,Math.floor(node.clientWidth)));
    update();
    if(typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(update);
    observer.observe(node);
    return()=>observer.disconnect();
  },[]);
  // Drawn at the real pixel size, so lines and labels stay fine on any screen.
  const height=230,left=34,right=10,top=14,bottom=30;
  const chartWidth=width-left-right,chartHeight=height-top-bottom;
  const hasData=points.some(point=>point.value>0);
  const ticks=niceTicks(Math.max(1,...points.map(point=>point.value)));
  const max=ticks[ticks.length-1]||1;
  const x=(index:number)=>left+(points.length===1?chartWidth/2:index*chartWidth/Math.max(1,points.length-1));
  const y=(value:number)=>top+chartHeight-value/max*chartHeight;
  const coords=points.map((point,index)=>({x:x(index),y:y(point.value)}));
  const line=smoothPath(coords);
  const area=line?`${line} L${x(points.length-1).toFixed(1)},${top+chartHeight} L${x(0).toFixed(1)},${top+chartHeight} Z`:'';
  const selected=active===null?null:points[active];
  const labelEvery=Math.max(1,Math.ceil(points.length/Math.max(2,Math.floor(chartWidth/90))));
  const animationKey=useMemo(()=>points.map(point=>point.value).join('-'),[points]);
  if(!points.length)return <ChartEmpty>Sin datos disponibles.</ChartEmpty>;
  const step=chartWidth/Math.max(1,points.length-1);
  return <div ref={wrap} className="relative">
    <div className="mb-1 flex min-h-6 items-center gap-2 text-xs text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-[#1087FF]"/>{selected?<><strong className="font-semibold text-slate-700">{selected.label}</strong><span>· {formatValue(selected.value)} {valueLabel}</span></>:<span>Pasa el cursor sobre la gráfica para ver cada día.</span>}</div>
    <svg key={animationKey} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block max-w-full" role="img" aria-label={ariaLabel} onMouseLeave={()=>setActive(null)}>
      <defs><linearGradient id={`chart-fill-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1087FF" stopOpacity=".16"/><stop offset="100%" stopColor="#1087FF" stopOpacity="0"/></linearGradient></defs>
      {ticks.map(tick=>{const gridY=y(tick);return <g key={tick}><line x1={left} x2={width-right} y1={gridY} y2={gridY} stroke={tick===0?'#D7E3F5':'#E9EFF8'} strokeWidth="1" strokeDasharray={tick===0?undefined:'3 4'}/><text x={left-8} y={gridY+3.5} textAnchor="end" fill="#94A3B8" fontSize="10.5">{formatValue(tick)}</text></g>;})}
      {selected&&active!==null&&<line x1={x(active)} x2={x(active)} y1={top} y2={top+chartHeight} stroke="#1087FF" strokeOpacity=".35" strokeWidth="1"/>}
      {hasData&&<><path d={area} fill={`url(#chart-fill-${id})`} className="chart-area-reveal"/><path d={line} pathLength="1" fill="none" stroke="#1087FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="chart-line-draw"/></>}
      {!hasData&&<path d={line} fill="none" stroke="#C9D8EE" strokeWidth="2" strokeLinecap="round"/>}
      {selected&&active!==null&&<circle cx={x(active)} cy={y(selected.value)} r="4.5" fill="#fff" stroke="#1087FF" strokeWidth="2"/>}
      {points.map((point,index)=>(index%labelEvery===0||index===points.length-1)?<text key={point.key} x={x(index)} y={height-9} textAnchor={index===0?'start':index===points.length-1?'end':'middle'} fill="#94A3B8" fontSize="10.5">{point.label}</text>:null)}
      {!hasData&&<text x={left+chartWidth/2} y={top+chartHeight/2-12} textAnchor="middle" fill="#94A3B8" fontSize="12">Aún no hay actividad en este periodo</text>}
      {points.map((point,index)=><rect key={point.key} x={x(index)-step/2} y={top} width={Math.max(8,step)} height={chartHeight} fill="transparent" onMouseEnter={()=>setActive(index)} onFocus={()=>setActive(index)} onTouchStart={()=>setActive(index)}/>)}
    </svg>
  </div>;
}

/** Ordered categorical colours: blue, deep blue, green first (the reference look), then softer accents. */
export const CATEGORICAL=['#1A73F0','#0F4FB8','#16A36A','#38BDF8','#F59E0B','#94A3B8'];

/** Vertical columns with soft grid lines; each column is named and valued underneath, like a report card. */
export function ColumnChart({items,ariaLabel,format=compact,height=220,colors=CATEGORICAL}:{items:Array<{label:string;value:number}>;ariaLabel:string;format?:(value:number)=>string;height?:number;colors?:string[]}){
  if(!items.length)return <ChartEmpty>Sin datos disponibles.</ChartEmpty>;
  const ticks=niceTicks(Math.max(1,...items.map(item=>item.value)));
  const max=ticks[ticks.length-1]||1;
  return <div role="img" aria-label={ariaLabel} className="relative min-w-0 pl-11">
    <div aria-hidden="true" className="pointer-events-none absolute left-0 right-0 top-0" style={{height}}>
      {ticks.map(tick=><div key={tick} className="absolute inset-x-0" style={{bottom:`${tick/max*100}%`}}><span className="absolute -translate-y-1/2 text-[11px] tabular-nums text-slate-400" style={{left:0}}>{format(tick)}</span><span className={`absolute left-11 right-0 border-t ${tick===0?'border-slate-300':'border-dashed border-slate-200'}`}/></div>)}
    </div>
    <div className="relative flex min-w-0 gap-2 sm:gap-4">
      {items.map((item,index)=>{
        const color=colors[index%colors.length],pct=item.value>0?Math.max(2,item.value/max*100):0;
        return <div key={`${item.label}-${index}`} className="group flex min-w-0 flex-1 flex-col items-center">
          <div className="relative flex w-full items-end justify-center" style={{height}}>
            <span className="pointer-events-none absolute z-10 -translate-y-1 whitespace-nowrap rounded-lg bg-sabero-navy px-2.5 py-1 text-xs font-semibold text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100" style={{bottom:`calc(${pct}% + 6px)`}}>{item.label}: {format(item.value)}</span>
            <div className="chart-col w-full max-w-[64px] rounded-t-xl transition-[filter] group-hover:brightness-110" style={{height:`${pct}%`,background:color,animationDelay:`${index*70}ms`}}/>
          </div>
          <div className="mt-3 flex w-full min-w-0 flex-col items-center gap-1 text-center">
            <span aria-hidden="true" className="h-2 w-2 rounded-[2px]" style={{background:color}}/>
            <span className="w-full truncate text-xs text-slate-600" title={item.label}>{item.label}</span>
            <strong className="text-xs font-bold tabular-nums text-sabero-electric">{format(item.value)}</strong>
          </div>
        </div>;
      })}
    </div>
  </div>;
}

/** Thick ring with the total in the middle and a legend that names and counts every slice. */
export function DonutChart({segments,centerLabel='oportunidades',unit='',colors=CATEGORICAL}:{segments:Array<{label:string;value:number}>;centerLabel?:string;unit?:string;colors?:string[]}){
  const total=segments.reduce((sum,item)=>sum+item.value,0),radius=62,stroke=26,circumference=2*Math.PI*radius;
  if(!total)return <ChartEmpty>Sin datos suficientes para mostrar la distribución.</ChartEmpty>;
  let offset=0;
  const arcs=segments.map((segment,index)=>{
    const length=segment.value/total*circumference,visible=Math.max(0,length-(segments.length>1?2:0));
    const arc=<circle key={`${segment.label}-${index}`} cx="88" cy="88" r={radius} fill="none" stroke={colors[index%colors.length]} strokeWidth={stroke} strokeDasharray={`${visible} ${circumference-visible}`} strokeDashoffset={-offset} transform="rotate(-90 88 88)" className="chart-ring-segment" style={{animationDelay:`${index*90}ms`}}><title>{`${segment.label}: ${segment.value}`}</title></circle>;
    offset+=length;
    return arc;
  });
  return <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
    <div className="relative h-44 w-44 shrink-0">
      <svg viewBox="0 0 176 176" className="h-full w-full" role="img" aria-label={`${total} ${centerLabel} en total`}><circle cx="88" cy="88" r={radius} fill="none" stroke="#EEF2F7" strokeWidth={stroke}/>{arcs}</svg>
      <div className="pointer-events-none absolute inset-0 grid place-content-center text-center"><strong className="text-2xl font-bold leading-none tabular-nums text-sabero-navy">{total}{unit}</strong><span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{centerLabel}</span></div>
    </div>
    <ul className="grid w-full min-w-0 gap-2.5">
      {segments.map((segment,index)=><li key={`${segment.label}-${index}`} className="flex min-w-0 items-center gap-3 text-sm">
        <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-[3px]" style={{background:colors[index%colors.length]}}/>
        <span className="min-w-0 flex-1 truncate text-slate-600" title={segment.label}>{segment.label}</span>
        <strong className="shrink-0 tabular-nums text-sabero-navy">{segment.value}</strong>
      </li>)}
    </ul>
  </div>;
}
