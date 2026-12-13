'use client';

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Bot, CalendarClock, Check, ChevronLeft, ChevronRight, Download, FileText, Hand, MessageCircle, MoreHorizontal, Paperclip, RefreshCw, Search, Send, Sparkles, Users, Video, X } from 'lucide-react';
import { apiBase, apiRequest, authFetch, getToken, SessionUser } from '@/lib/api';
import { RecordPermissions, DeleteRecordButton } from '@/components/list-controls';
import { Button } from '@/components/ui';
import { useActionConfirmation, useUnsavedChanges } from '@/components/action-confirmation';
import styles from './contacts.module.css';
import { MessageText } from './message-text';
import { VoicePlayer } from './voice-player';
import { VoiceRecorder } from './voice-recorder';
import { MessageDelivery } from '@/components/message-delivery';

type Attention={mode:'auto'|'human';assignee_id?:string};
type Contact={id:string;name:string|null;whatsapp_number:string;commercial_stage:string;first_contact_at:string;last_message_at:string|null;last_message:string|null;assignee_email?:string;attention:Attention;conversation_id?:string;opportunity_id?:string;awaiting_reply?:boolean;needs_followup?:boolean;qualification?:Record<string,unknown>};
type Message={delivery_status?:string;delivery_status_at?:string;provider_message_id?:string;id:string;conversation_id:string;direction:string;text_body?:string;created_at:string;message_type:string;presentation?:{sender:'ai'|'human'|'contact'|'system';sender_name?:string;attachment?:{kind:string;filename?:string;mime_type?:string}}};
type Activity={id:string;activity_type:string;content:string;created_at:string};
type Workspace={interventions?:{id:string;action:string;created_at:string;actor_email?:string}[];contact:Contact&{created_at:string};conversation_id:string|null;conversations:{id:string;created_at:string;attention:Attention}[];attention:Attention;opportunity:null|{id:string;stage:string;assignee_id?:string;next_action?:string;service_interest?:string;activities:Activity[];score_signals?:{classification_reason?:string;manual_stage?:boolean}};meetings:{id:string;title:string;start_time:string;end_time:string;status:string;meet_link?:string}[];followups:{id:string;message:string;scheduled_at:string;status:string}[];configuration:{mode:'services'|'products';stages:{id:string;label:string}[]};calendar:{enabled:boolean;connected:boolean;timezone:string};first_contact_at:string;last_contact_at:string|null;window_open:boolean};
type Template={name:string;language:string;header_image_ready?:boolean;components:{type:string;text?:string;format?:string;buttons?:{url?:string}[]}[]};
type SavedVideo={id:string;title:string;description:string;when:string;url?:string;uploaded:boolean};
const stageLabels:Record<string,string>={nuevo:'Nuevo',calificado:'En conversación',interesado:'Interesado',seguimiento:'En seguimiento',reunion_propuesta:'Reunión pendiente',reunion_agendada:'Reunión agendada',propuesta_enviada:'Propuesta enviada',propuesta:'Negociación',ganado:'Cliente ganado',perdido:'Perdido',reservado:'Reservado',pagado:'Pagado',en_envio:'En envío'};
const stageColor=(stage:string)=>['ganado','pagado'].includes(stage)?'green':['perdido'].includes(stage)?'gray':['reunion_propuesta','seguimiento','reservado'].includes(stage)?'amber':['reunion_agendada','en_envio'].includes(stage)?'teal':'blue';
const date=(value?:string|null)=>value?new Date(value).toLocaleString('es-PE',{timeZone:'America/Lima',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'Sin mensajes';
const errorText=(error:unknown)=>error instanceof Error?error.message:'No se pudo completar la acción.';
function zonedTime(value:string,timezone:string){
  const guess=new Date(`${value}:00Z`);if(!Number.isFinite(guess.getTime()))throw new Error('Selecciona una fecha válida.');
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(guess);
  const part=(type:string)=>parts.find(item=>item.type===type)!.value;
  const rendered=Date.parse(`${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}:${part('second')}Z`);
  return new Date(guess.getTime()-(rendered-guess.getTime())).toISOString();
}
function mergeMessages(previous:Message[],incoming:Message[]){const items=new Map(previous.map(item=>[item.id,item]));
  for(const item of incoming)items.set(item.id,item);
  return [...items.values()].sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));}

export function Contacts({onOpportunity,manualAudio}:{manualAudio?:boolean;onOpportunity?:(id:string)=>void}){
  const { confirmDiscard } = useActionConfirmation();
  const user=useContext(RecordPermissions);
  const canOperate=!!user&&['owner','admin'].includes(user.role);
  const [contacts,setContacts]=useState<Contact[]>([]),[users,setUsers]=useState<SessionUser[]>([]);
  const [search,setSearch]=useState(''),[stageFilter,setStageFilter]=useState(''),[assigneeFilter,setAssigneeFilter]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
  const [page,setPage]=useState(1),[total,setTotal]=useState(0),[pages,setPages]=useState(1);
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [queued,setQueued]=useState<string|null>(null);
  const [selected,setSelected]=useState<string|null>(null),[workspace,setWorkspace]=useState<Workspace|null>(null),[messages,setMessages]=useState<Message[]>([]),[cursor,setCursor]=useState<string|null>(null),[conversationId,setConversationId]=useState('');
  const [draft,setDraft]=useState(''),[attachment,setAttachment]=useState<{id:string;filename:string}|null>(null);
  const [templates,setTemplates]=useState<Template[]>([]),[showTemplates,setShowTemplates]=useState(false),[templateKey,setTemplateKey]=useState(''),[parameters,setParameters]=useState<string[]>([]);
  const [savedVideos,setSavedVideos]=useState<SavedVideo[]>([]),[showSavedVideos,setShowSavedVideos]=useState(false),[videosLoading,setVideosLoading]=useState(false);
  const [note,setNote]=useState(''),[nextAction,setNextAction]=useState(''),[followupText,setFollowupText]=useState(''),[followupDate,setFollowupDate]=useState('');
  const [meetingDate,setMeetingDate]=useState(''),[duration,setDuration]=useState('30'),[meetingEmail,setMeetingEmail]=useState(''),[calendars,setCalendars]=useState<{id:string;label:string}[]>([]),[calendarId,setCalendarId]=useState('');
  const [mobileInfo,setMobileInfo]=useState(false);
  const [calendarIssue,setCalendarIssue]=useState('');
  const hasContactDraft=Boolean(queued||draft.trim()||attachment||note.trim()||nextAction.trim()||followupText.trim()||followupDate||meetingDate||templateKey||parameters.some(value=>value.trim()));
  useUnsavedChanges('contact-workspace', hasContactDraft);
  const composerRef=useRef<HTMLTextAreaElement>(null);
  const uploadRef=useRef<HTMLInputElement>(null),bottom=useRef<HTMLDivElement>(null),pendingSend=useRef<{signature:string;id:string}|null>(null),meetingRequest=useRef<{signature:string;id:string}|null>(null);
  const activeRef=useRef<string|null>(selected);activeRef.current=selected;

  const query=new URLSearchParams({page:String(page),...(search?{search}:{}),...(stageFilter?{stage:stageFilter}:{}),...(assigneeFilter?{assignee:assigneeFilter}:{}),...(from?{from}:{}),...(to?{to}:{})}).toString();
  const loadList=useCallback(async()=>{
    const result=await apiRequest<{items:Contact[];total:number;pages:number;page:number}>(`/leads/roster?${query}`);
    setContacts(result.items);setTotal(result.total);setPages(result.pages);setPage(result.page);
  },[query]);
  useEffect(()=>{let active=true;setLoading(true);const timer=setTimeout(()=>{apiRequest<{items:Contact[];total:number;pages:number;page:number}>(`/leads/roster?${query}`).then(result=>{if(active){setContacts(result.items);setTotal(result.total);setPages(result.pages);setPage(result.page);setError('');}}).catch(err=>{if(active)setError(errorText(err));}).finally(()=>{if(active)setLoading(false);});},250);return()=>{active=false;clearTimeout(timer);};},[query]);
  useEffect(()=>{if(canOperate)apiRequest<SessionUser[]>('/auth/users').then(setUsers).catch(()=>{});},[canOperate]);
  useEffect(()=>{const timer=setInterval(()=>{if(document.visibilityState==='visible'&&!busy)void loadList().catch(()=>{});},15000);return()=>clearInterval(timer);},[loadList,busy]);

  const refreshWorkspace=useCallback(async(id:string)=>{
    const result=await apiRequest<Workspace>(`/leads/${id}/workspace`);
    if(activeRef.current===id)setWorkspace(result);
    return result;
  },[]);
  useEffect(()=>{
    setQueued(null);setWorkspace(null);setMessages([]);setCursor(null);setConversationId('');setDraft('');setAttachment(null);setNote('');setNextAction('');setShowTemplates(false);setShowSavedVideos(false);setSavedVideos([]);setTemplateKey('');setMeetingDate('');setCalendars([]);setCalendarId('');setCalendarIssue('');setFollowupDate('');setFollowupText('');setMobileInfo(false);setError('');setNotice('');pendingSend.current=null;
    if(!selected)return;
    let active=true;
    refreshWorkspace(selected).then(async result=>{
      if(!active)return;
      setConversationId(result.conversation_id||'');
      setMeetingEmail(String(result.contact.qualification?.email||''));
    }).catch(err=>{if(active)setError(errorText(err));});
    return()=>{active=false;};
  },[selected,refreshWorkspace]);
  useEffect(()=>{
    if(!selected||!conversationId)return;
    let active=true;setMessages([]);setCursor(null);
    apiRequest<{items:Message[];next_cursor:string|null}>(`/leads/${selected}/messages?conversation_id=${encodeURIComponent(conversationId)}`).then(result=>{if(active){setMessages(result.items);setCursor(result.next_cursor);setTimeout(()=>bottom.current?.scrollIntoView({block:'nearest'}),100);}}).catch(err=>{if(active)setError(errorText(err));});
    const timer=setInterval(()=>{if(document.visibilityState!=='visible')return;void Promise.all([apiRequest<{items:Message[]}>(`/leads/${selected}/messages?conversation_id=${encodeURIComponent(conversationId)}`),apiRequest<Workspace>(`/leads/${selected}/workspace`)]).then(([page,detail])=>{if(active){setMessages(old=>mergeMessages(old,page.items));setWorkspace(detail);}}).catch(()=>{if(active)setError('Se interrumpió la actualización. El historial sigue visible; pulsa Actualizar para reconectar.');});},4000);
    return()=>{active=false;clearInterval(timer);};
  },[selected,conversationId]);

  async function action(work:()=>Promise<unknown>,success?:string){setBusy(true);setError('');try{await work();if(selected)await refreshWorkspace(selected);await loadList();if(success)setNotice(success);return true;}catch(err){setError(errorText(err));return false;}finally{setBusy(false);}}
  async function older(){if(!selected||!cursor)return;await action(async()=>{const result=await apiRequest<{items:Message[];next_cursor:string|null}>(`/leads/${selected}/messages?conversation_id=${encodeURIComponent(conversationId)}&cursor=${encodeURIComponent(cursor)}`);setMessages(old=>mergeMessages(old,result.items));setCursor(result.next_cursor);});}
  const current=user&&workspace?.attention.mode==='human'&&workspace.attention.assignee_id===user.id;
  const latest=!!workspace&&conversationId===workspace.conversation_id;
  const canWrite=canOperate&&current&&latest;
  useEffect(()=>{if(canWrite&&!busy&&workspace?.window_open)composerRef.current?.focus();},[canWrite,busy,workspace?.window_open]);
  async function changeAttention(){
    if(!selected||!workspace)return;
    const taking=workspace.attention.mode==='auto';
    if(!taking&&!await confirmDiscard())return;
    const changed=await action(()=>apiRequest(`/leads/${selected}/attention`,{method:'PATCH',body:JSON.stringify({mode:taking?'human':'auto'})}),taking?'Ahora respondes tú. La IA está pausada para este contacto.':'La IA atenderá los próximos mensajes.');
  }
  const template=templates.find(item=>`${item.name}:${item.language}`===templateKey);
  const templateBody=template?.components.find(item=>item.type==='BODY')?.text||'';
  const templateCount=Math.max(0,...[...templateBody.matchAll(/\{\{(\d+)\}\}/g)].map(match=>Number(match[1])));
  async function fetchTemplates(){setShowTemplates(true);await action(async()=>{const result=await apiRequest<Template[]>('/leads/templates');setTemplates(result.filter(item=>!item.components.some(component=>(component.type==='HEADER'&&(component.format==='IMAGE'?!item.header_image_ready:(component.format!=='TEXT'||/\{\{/.test(component.text||''))))||(component.type==='BUTTONS'&&component.buttons?.some(button=>/\{\{/.test(button.url||''))))));});}
  async function fetchSavedVideos(){
    setShowSavedVideos(true);setVideosLoading(true);setError('');
    try { const result=await apiRequest<{videos:SavedVideo[]}>('/agent-settings/videos');setSavedVideos(result.videos); }
    catch(err){setError(errorText(err));}
    finally{setVideosLoading(false);}
  }
  async function sendSavedVideo(video:SavedVideo){
    if(!selected||!canWrite||!workspace?.window_open)return;
    const payload={video_id:video.id};
    const signature=JSON.stringify(payload);if(pendingSend.current?.signature!==signature)pendingSend.current={signature,id:crypto.randomUUID()};
    await action(async()=>{
      await apiRequest(`/leads/${selected}/messages`,{method:'POST',body:JSON.stringify({...payload,request_id:pendingSend.current!.id})});
      pendingSend.current=null;setShowSavedVideos(false);
      const page=await apiRequest<{items:Message[]}>(`/leads/${selected}/messages?conversation_id=${encodeURIComponent(conversationId)}`);
      setMessages(old=>mergeMessages(old,page.items));setTimeout(()=>bottom.current?.scrollIntoView({behavior:'smooth',block:'nearest'}),100);
    },`Video "${video.title}" enviado.`);
  }
  async function send(event:React.FormEvent){
    event.preventDefault();if(!selected||!canWrite||blocked)return;
    if(!template&&!attachment){
      setQueued(draft.trim());setDraft('');setNotice('');setError('');
      setTimeout(()=>bottom.current?.scrollIntoView({block:'nearest'}),50);
      return;
    }
    const payload={...(template?{template_name:template.name,language:template.language,parameters}:{}),...(!template?{text:draft,...(attachment?{media_id:attachment.id}:{})}:{})};
    const signature=JSON.stringify(payload);if(pendingSend.current?.signature!==signature)pendingSend.current={signature,id:crypto.randomUUID()};
    await action(async()=>{
      await apiRequest(`/leads/${selected}/messages`,{method:'POST',body:JSON.stringify({...payload,request_id:pendingSend.current!.id})});
      setDraft('');setAttachment(null);setTemplateKey('');setParameters([]);setShowTemplates(false);pendingSend.current=null;
      const page=await apiRequest<{items:Message[]}>(`/leads/${selected}/messages?conversation_id=${encodeURIComponent(conversationId)}`);setMessages(old=>mergeMessages(old,page.items));setTimeout(()=>bottom.current?.scrollIntoView({behavior:'smooth',block:'nearest'}),100);
    },'WhatsApp confirmó la recepción del mensaje para enviarlo.');
  }
  const voiceUpload=useRef<{request:string;media:string}|null>(null);

  async function sendVoice(file:File,request:string){
    if(!selected || !canWrite || busy || !workspace?.window_open) return false;
    return action(async()=>{
      if(voiceUpload.current?.request!==request){
        const form=new FormData();
        form.append('file',file);
        const response=await authFetch(`${apiBase()}/leads/${selected}/media`,{method:'POST',credentials:'include',headers:{'X-CSRF-Token':getToken()||''},body:form});
        const result=await response.json();
        if(!response.ok || !result.id)throw new Error(result.message||'No se pudo preparar el audio.');
        voiceUpload.current={request,media:result.id};
      }
      await apiRequest(`/leads/${selected}/messages`,{method:'POST',body:JSON.stringify({request_id:request,media_id:voiceUpload.current.media})});
      const page=await apiRequest<{items:Message[]}>(`/leads/${selected}/messages?conversation_id=${encodeURIComponent(conversationId)}`);
      if(activeRef.current===selected)setMessages(old=>mergeMessages(old,page.items));
    },'WhatsApp recibió el audio.');
  }
  async function upload(file:File){if(!selected)return;await action(async()=>{const form=new FormData();form.append('file',file);const response=await authFetch(`${apiBase()}/leads/${selected}/media`,{method:'POST',credentials:'include',headers:{'X-CSRF-Token':getToken()||''},body:form});const result=await response.json();if(!response.ok)throw new Error(result.message||'No se pudo adjuntar el archivo.');setAttachment(result);});}
  async function download(message:Message){if(!selected)return;await action(async()=>{const response=await authFetch(`${apiBase()}/leads/${selected}/attachments/${message.id}?conversation_id=${encodeURIComponent(conversationId)}`,{credentials:'include'});if(!response.ok)throw new Error('El archivo no está disponible en WhatsApp.');const url=URL.createObjectURL(await response.blob());const anchor=document.createElement('a');anchor.href=url;anchor.download=message.presentation?.attachment?.filename||(message.message_type==='audio'?'audio.ogg':'Archivo');anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});}
  async function openCalendar(){
    if(!selected)return;
    const contactId=selected;
    setCalendarIssue('');setCalendars([]);
    await action(async()=>{
      try {
        const items=await apiRequest<{id:string;label:string}[]>(`/leads/${contactId}/calendars`);
        if(activeRef.current!==contactId)return;
        if(!items.length)throw new Error('Google no devolvió calendarios donde puedas crear reuniones. Revisa los permisos de la cuenta en Conexiones.');
        setCalendars(items);setCalendarId(items[0].id);
      } catch(error) {
        if(activeRef.current===contactId)setCalendarIssue(errorText(error));
        throw error;
      }
    });
  }
  async function book(event:React.FormEvent){event.preventDefault();if(!selected||!workspace)return;const payload={start_time:zonedTime(meetingDate,workspace.calendar.timezone),duration:Number(duration),calendar_id:calendarId,email:meetingEmail};const signature=JSON.stringify(payload);if(meetingRequest.current?.signature!==signature)meetingRequest.current={signature,id:crypto.randomUUID()};if(await action(()=>apiRequest(`/leads/${selected}/meetings`,{method:'POST',body:JSON.stringify({...payload,request_id:meetingRequest.current!.id})}),'Reunión creada. Puedes copiar su enlace o prepararlo en el chat.')){setMeetingDate('');meetingRequest.current=null;}}
  async function closeContact(){if(!await confirmDiscard())return;setSelected(null);}

  const stages=workspace?.configuration.stages||Object.entries(stageLabels).map(([id,label])=>({id,label}));
  const blocked=!!queued||busy||!canWrite||(!workspace?.window_open&&!template)||(!template&&!draft.trim()&&!attachment)||(!!template&&parameters.filter(value=>value?.trim()).length!==templateCount);
  return <div className={styles.page}>
    {!selected?<>
      <header className={styles.heading}><div><div className={styles.eyebrow}><span/> TU CENTRO DE ATENCIÓN</div><h2>Cada conversación, una oportunidad<span>.</span></h2><p>Tu agente atiende. Tu equipo acompaña cuando hace falta.</p></div><Button variant="ghost" disabled={busy||loading} onClick={()=>void action(loadList)}><RefreshCw size={15}/>Actualizar</Button></header>
      <div className={styles.roster}>
        <header className={styles.rosterHeader}><div><Users size={19}/><h3>Contactos de tu empresa</h3><span>{total}</span></div><span className={styles.live}><i/> Actualización automática</span></header>
        <div className={styles.filters}><label className={styles.search}><Search size={16}/><input aria-label="Buscar contactos" placeholder="Buscar nombre, WhatsApp o estado…" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><select aria-label="Filtrar por estado" value={stageFilter} onChange={e=>{setStageFilter(e.target.value);setPage(1);}}><option value="">Todos los estados</option>{Object.entries(stageLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select><select aria-label="Filtrar por responsable" value={assigneeFilter} onChange={e=>{setAssigneeFilter(e.target.value);setPage(1);}}><option value="">Todos los responsables</option><option value="ai">Agente de IA</option>{users.map(item=><option key={item.id} value={item.id}>{item.email}</option>)}</select><label className={styles.dateFilter}>Desde<input aria-label="Desde fecha de primer contacto" type="date" value={from} onChange={e=>{setFrom(e.target.value);setPage(1);}}/></label><label className={styles.dateFilter}>Hasta<input aria-label="Hasta fecha de primer contacto" type="date" min={from||undefined} value={to} onChange={e=>{setTo(e.target.value);setPage(1);}}/></label></div>
        {error&&<p className={styles.error} role="alert">{error}</p>}
        {loading?<p className={styles.empty} role="status">Cargando contactos…</p>:contacts.length?<div className={styles.tableScroll}><table><thead><tr><th>Contacto</th><th>Estado comercial</th><th>Último mensaje</th><th>Responsable</th><th>Primer contacto</th><th>Último contacto</th><th><span className="sr-only">Acciones</span></th></tr></thead><tbody>{contacts.map(contact=><tr key={contact.id}><td><button className={styles.person} onClick={()=>setSelected(contact.id)}><ContactAvatar contact={contact}/><span><strong>{contact.name||'Contacto de WhatsApp'}</strong><small>+{contact.whatsapp_number.replace(/^\+/,'')}</small>{contact.awaiting_reply?<small className={styles.waiting}>Cliente respondió</small>:contact.needs_followup?<small className={styles.waiting}>Cliente sin responder</small>:null}</span></button></td><td><span className={`${styles.stage} ${styles[stageColor(contact.commercial_stage)]}`}>{stageLabels[contact.commercial_stage]||contact.commercial_stage}</span></td><td><p className={styles.preview}>{contact.last_message||'Abre el historial para ver los mensajes'}</p></td><td><span className={styles.owner}>{contact.attention?.mode==='human'?<Hand size={13}/>:<Bot size={14}/>}<span>{contact.attention?.mode==='human'?'Atención humana':'Agente de IA'}<small>{contact.assignee_email||'Sin asesor asignado'}</small></span></span></td><td><time>{date(contact.first_contact_at)}</time></td><td><time>{date(contact.last_message_at)}</time></td><td><div className={styles.contactActions}><button className={styles.openChat} aria-label={`Abrir chat de ${contact.name||contact.whatsapp_number}`} onClick={()=>setSelected(contact.id)}><MessageCircle size={15}/><ChevronRight size={15}/></button><DeleteRecordButton resource="contacts" id={contact.id} name={contact.name||contact.whatsapp_number} reload={loadList} iconOnly/></div></td></tr>)}</tbody></table></div>:<div className={styles.empty}><div><MessageCircle size={29}/></div><h3>{search||stageFilter||from||to||assigneeFilter?'No encontramos coincidencias':'Aquí empieza la relación con tus clientes'}</h3><p>{search||stageFilter||from||to||assigneeFilter?'Prueba con otro filtro o búsqueda.':'Los contactos que escriban al agente aparecerán aquí con su historial real.'}</p></div>}
        <footer className={styles.pagination}><span>{total ? (page-1)*10+1 : 0}–{Math.min(page*10,total)} de {total} contactos · Página {page} de {pages}</span><div><button aria-label="Página anterior de contactos" disabled={page<=1} onClick={()=>setPage(page-1)}><ChevronLeft size={17}/></button><button aria-label="Página siguiente de contactos" disabled={page>=pages} onClick={()=>setPage(page+1)}><ChevronRight size={17}/></button></div></footer>
      </div>
    </>:<>
      {error&&<div className={styles.error} role="alert">{error}<button aria-label="Cerrar error" onClick={()=>setError('')}><X size={15}/></button></div>}{notice&&<div className={styles.notice} role="status"><Check size={15}/>{notice}<button aria-label="Cerrar aviso" onClick={()=>setNotice('')}><X size={15}/></button></div>}
      {!workspace?<p className={styles.empty} role="status">Cargando conversación e información comercial…</p>:<div className={styles.workspace}>
        <section className={styles.chat} aria-label="Conversación del contacto"><header className={styles.chatHeader}><button className={styles.chatBack} aria-label="Volver a contactos" title="Volver a contactos" onClick={()=>void closeContact()}><ArrowLeft size={20}/></button><ContactAvatar contact={workspace.contact}/><div><h3>{workspace.contact.name||'Contacto de WhatsApp'}</h3><p>+{workspace.contact.whatsapp_number.replace(/^\+/,'')} <span>· WhatsApp</span></p></div><Button variant="ghost" className={styles.chatRefresh} aria-label="Actualizar historial" title="Actualizar historial" disabled={busy} onClick={()=>void action(async()=>{await refreshWorkspace(selected);if(conversationId){const page=await apiRequest<{items:Message[]}>(`/leads/${selected}/messages?conversation_id=${conversationId}`);setMessages(old=>mergeMessages(old,page.items));}})}><RefreshCw size={16}/></Button><button className={styles.infoToggle} onClick={()=>setMobileInfo(!mobileInfo)} aria-label="Mostrar información comercial"><MoreHorizontal size={21}/></button></header>
          <div className={styles.attention} data-mode={workspace.attention.mode}><span>{workspace.attention.mode==='auto'?<Bot size={16}/>:<Hand size={16}/>}<strong>{workspace.attention.mode==='auto'?'El agente está atendiendo':'Atención humana activa'}</strong></span>{canOperate&&latest&&<button disabled={busy||(workspace.attention.mode==='human'&&!current)} onClick={()=>void changeAttention()} >{workspace.attention.mode==='auto'?'Tomar conversación':current?'Devolver a IA':'En atención por otro asesor'}</button>}</div>
          {workspace.conversations.length>1&&<label className={styles.conversationSelect}>Historial<select disabled={!!queued} aria-label="Elegir conversación" value={conversationId} onChange={e=>setConversationId(e.target.value)}>{workspace.conversations.map((item,index)=><option key={item.id} value={item.id}>{index===0?'Conversación actual':'Conversación anterior'} · {date(item.created_at)}</option>)}</select></label>}
          <div className={styles.messages} role="log" aria-label="Historial de mensajes" aria-live="polite" aria-relevant="additions">{cursor&&<button className={styles.older} disabled={busy} onClick={()=>void older()}>Cargar mensajes anteriores</button>}{messages.length===0&&<p className={styles.empty}>No hay mensajes en esta conversación todavía.</p>}{messages.map(message=><article key={message.id} className={`${styles.message} ${message.direction==='outbound'?styles.outbound:''} ${message.presentation?.sender==='human'?styles.humanMessage:''}`}><span className={styles.messageSender}>{message.direction==='inbound'?<Users size={11}/>:message.presentation?.sender==='human'?<Hand size={11}/>:<Bot size={12}/>} {message.direction==='inbound'?workspace.contact.name||'Cliente':message.presentation?.sender==='human'?`Asesor · ${message.presentation.sender_name||'Tu equipo'}`:'Agente de IA'}</span>{message.message_type==='audio'&&message.presentation?.attachment&&<VoicePlayer lead={selected} chat={conversationId} id={message.id} createdAt={message.created_at} mime={message.presentation.attachment.mime_type}/>}{message.text_body&&<p>{message.text_body}</p>}
            {message.message_type!=='audio'&&message.presentation?.attachment&&<button className={styles.attachment} disabled={busy} onClick={()=>void download(message)}><FileText size={19}/><span>{message.presentation.attachment.filename||`Archivo ${message.presentation.attachment.kind}`}</span><Download size={15}/></button>}{!message.text_body&&!message.presentation?.attachment&&<p className={styles.mediaFallback}>Mensaje de tipo {message.message_type}</p>}<time>{date(message.created_at)}{message.direction==='outbound'&&<MessageDelivery status={message.delivery_status} confirmedSend={!!message.provider_message_id} at={message.delivery_status_at}/>}</time></article>)}{queued&&<article className={`${styles.message} ${styles.outbound} ${styles.humanMessage}`}>
              <MessageText text={queued} cancel={()=>setQueued(null)} send={async text=>{
                if(!canWrite||!workspace.window_open){setQueued(null);setDraft(text);setError('La atención cambió. El mensaje no se envió.');return;}
                const signature=JSON.stringify({text});
                if(pendingSend.current?.signature!==signature)pendingSend.current={signature,id:crypto.randomUUID()};
                const id=pendingSend.current.id;
                try{
                  await apiRequest(`/leads/${selected}/messages`,{method:'POST',body:JSON.stringify({text,request_id:id})});
                  if(activeRef.current!==selected)return;
                  pendingSend.current=null;setQueued(null);
                  const page=await apiRequest<{items:Message[]}>(`/leads/${selected}/messages?conversation_id=${encodeURIComponent(conversationId)}`);
                  if(activeRef.current===selected)setMessages(old=>mergeMessages(old,page.items));
                }catch(err){
                  if(activeRef.current!==selected)return;
                  if(pendingSend.current?.id===id)setDraft(text);
                  setQueued(null);setError(errorText(err));
                }
              }}/>
            </article>}<div ref={bottom}/></div>
          {queued?<div className={styles.composerHint}>Mantén abierto el chat hasta el envío.</div>:<form className={styles.composer} onSubmit={e=>void send(e)}>
            {canWrite&&<div className={styles.manualCaption}><Hand size={14}/><strong>Respondes tú</strong><span>IA pausada para este contacto</span></div>}
            {!canWrite?<div className={styles.composerHint}>{!canOperate?'Tu acceso permite consultar este historial.':!latest?'Estás consultando una conversación anterior.':workspace.attention.mode==='auto'?<><Sparkles size={15}/>La IA sigue atendiendo. Toma la conversación cuando quieras responder.</>:'Otro asesor está atendiendo este contacto.'}</div>:<>
              {!workspace.window_open&&<p className={styles.windowNotice}>La ventana de atención está cerrada. Para escribir, selecciona una plantilla aprobada.</p>}
              {showTemplates&&<div className={styles.templateBox}><label>Plantilla aprobada<select aria-label="Plantilla aprobada" value={templateKey} onChange={e=>{setTemplateKey(e.target.value);setParameters([]);}}><option value="">Selecciona una plantilla</option>{templates.map(item=><option key={`${item.name}:${item.language}`} value={`${item.name}:${item.language}`}>{item.name} · {item.language}{item.header_image_ready?' · con imagen':''}</option>)}</select></label>{templates.length===0&&<small>No hay plantillas disponibles. Créalas en Plantillas y espera la aprobación de Meta.</small>}{template&&<><span className={styles.previewLabel}>Así lo verá el cliente</span><p className={styles.templatePreview}>{templateBody.replace(/\{\{(\d+)\}\}/g,(_,index)=>parameters[Number(index)-1]||`[${index}]`)}</p>{Array.from({length:templateCount},(_,index)=><input key={index} aria-label={`Valor ${index+1} de plantilla`} placeholder={`Valor ${index+1}`} value={parameters[index]||''} maxLength={1000} onChange={e=>setParameters(old=>Array.from({length:templateCount},(_,i)=>i===index?e.target.value:old[i]||''))}/>)}</>}</div>}
              {attachment&&<div className={styles.attached}><FileText size={15}/>{attachment.filename}<button type="button" aria-label="Quitar archivo adjunto" onClick={()=>setAttachment(null)}><X size={14}/></button></div>}
              {showSavedVideos&&!template&&<div className={styles.savedVideos} role="region" aria-label="Videos guardados para envío manual">
                {videosLoading?<p role="status">Cargando biblioteca…</p>:savedVideos.length?savedVideos.map(video=><button type="button" key={video.id} disabled={busy||!canWrite||!workspace.window_open} onClick={()=>void sendSavedVideo(video)}><span><strong>{video.title}</strong><small>{video.description||video.when}</small></span><span>Enviar</span></button>):<p>No hay videos guardados. Configúralos en Ajustes del agente → Biblioteca de videos.</p>}
              </div>}
              {!template&&<div className={styles.whatsappComposer}>
                {canWrite&&workspace.window_open&&<button type="button" className={styles.videoComposerButton} aria-label={showSavedVideos?'Cerrar videos guardados':'Elegir video guardado'} title={showSavedVideos?'Cerrar videos guardados':'Elegir video guardado'} disabled={busy} onClick={()=>showSavedVideos?setShowSavedVideos(false):void fetchSavedVideos()}><Video size={20}/></button>}
                <textarea ref={composerRef} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();if(!blocked)event.currentTarget.form?.requestSubmit();}}} aria-label="Mensaje al cliente" placeholder={workspace.window_open?'Escribe tu respuesta…':'Ventana cerrada: elige una plantilla para poder escribir'} maxLength={4096} disabled={busy||!workspace.window_open} value={draft} onChange={e=>setDraft(e.target.value)}/>
                {manualAudio&&workspace.window_open&&<VoiceRecorder key={conversationId} compact busy={busy} send={sendVoice}/>}
              </div>}
              <div className={styles.composerTools}><input ref={uploadRef} type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.mp4,.doc,.docx,.xls,.xlsx" onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value='';}}/><button type="button" aria-label="Adjuntar archivo, imagen o video" disabled={busy||!workspace.window_open||!!template} onClick={()=>uploadRef.current?.click()}><Paperclip size={17}/></button><button type="button" disabled={busy} onClick={()=>showTemplates?(setShowTemplates(false),setTemplateKey('')):void fetchTemplates()}>Plantillas</button><span>Enter para enviar / Shift + Enter: nueva línea. Solo el mensaje se envía al cliente</span><Button type="submit" disabled={blocked}><Send size={15}/>Enviar</Button></div>
            </>}
          </form>}
        </section>
        <aside className={`${styles.information} ${mobileInfo?styles.showInfo:''}`} aria-label="Información comercial"><header><h3>Información comercial</h3><button className={styles.infoToggle} aria-label="Cerrar información comercial" onClick={()=>setMobileInfo(false)}><X size={19}/></button></header>
          <div className={styles.field}><label>Estado comercial<select aria-label="Estado comercial del contacto" value={workspace.opportunity?.stage||'nuevo'} disabled={!canOperate||busy} onChange={e=>void action(()=>apiRequest(`/leads/${selected}/stage`,{method:'PATCH',body:JSON.stringify({stage:e.target.value})}),'Estado actualizado también en Oportunidades.')}>{stages.map(stage=><option key={stage.id} value={stage.id}>{stageLabels[stage.id]||stage.label}</option>)}</select></label></div>
          <div className={styles.field}><label>Asesor responsable<select aria-label="Asignar asesor responsable" value={workspace.opportunity?.assignee_id||''} disabled={!canOperate||busy} onChange={e=>{if(e.target.value)void action(()=>apiRequest(`/leads/${selected}/assignee`,{method:'PATCH',body:JSON.stringify({assignee_id:e.target.value})}),'Asesor asignado.');}}><option value="">Sin asesor asignado</option>{users.filter(item=>item.active!==false&&['owner','admin'].includes(item.role)).map(item=><option key={item.id} value={item.id}>{item.email}</option>)}</select></label></div>
          {workspace.opportunity&&onOpportunity&&<button className={styles.opportunityLink} onClick={()=>onOpportunity(workspace.opportunity!.id)}>Ver en Oportunidades <ArrowUpRight size={14}/></button>}
          <dl className={styles.contactDates}><div><dt>Primer contacto</dt><dd>{date(workspace.first_contact_at)}</dd></div><div><dt>Último contacto</dt><dd>{date(workspace.last_contact_at)}</dd></div><div><dt>Correo</dt><dd>{String(workspace.contact.qualification?.email||'Pendiente de confirmar')}</dd></div></dl>
          <section className={styles.summary}><div><Sparkles size={14}/><h4>Lo que sabemos del cliente</h4></div><p>{String(workspace.contact.qualification?.need||workspace.contact.qualification?.scope||workspace.opportunity?.score_signals?.classification_reason||'El agente irá identificando su necesidad durante la conversación.')}</p>{workspace.opportunity?.service_interest&&<small>Interés: {workspace.opportunity.service_interest}</small>}<span>PRÓXIMO PASO</span><p>{workspace.opportunity?.next_action||'Continuar descubriendo su necesidad.'}</p></section>
          <details className={styles.section} open><summary><FileText size={15}/>Notas internas <span>Solo tu equipo</span></summary>{canOperate&&<form onSubmit={e=>{e.preventDefault();void action(async()=>{await apiRequest(`/leads/${selected}/notes`,{method:'POST',body:JSON.stringify({content:note,next_action:nextAction||undefined})});setNote('');setNextAction('');},'Nota interna guardada.');}}><textarea aria-label="Nota interna del contacto" value={note} maxLength={2000} onChange={e=>setNote(e.target.value)} placeholder="Acuerdos, dudas o detalles para tu equipo…"/><input aria-label="Próxima acción del contacto" placeholder="Próxima acción (opcional)" maxLength={500} value={nextAction} onChange={e=>setNextAction(e.target.value)}/><Button type="submit" variant="ghost" disabled={busy||!note.trim()}>Guardar nota</Button></form>}{workspace.opportunity?.activities.filter(item=>item.activity_type==='opportunity.note').slice(0,6).map(item=><article className={styles.note} key={item.id}><p>{item.content}</p><time>{date(item.created_at)}</time></article>)}</details>
          <details className={styles.section}><summary><CalendarClock size={15}/>Seguimientos <span>{workspace.followups.filter(item=>item.status==='scheduled').length}</span></summary>{canOperate&&<form onSubmit={e=>{e.preventDefault();void action(async()=>{await apiRequest(`/leads/${selected}/followups`,{method:'POST',body:JSON.stringify({message:followupText,scheduled_at:zonedTime(followupDate,workspace.calendar.timezone)})});setFollowupText('');setFollowupDate('');},'Seguimiento programado.');}}><textarea aria-label="Mensaje de seguimiento" placeholder="Mensaje que se enviará en el seguimiento" maxLength={2000} value={followupText} onChange={e=>setFollowupText(e.target.value)}/><label>Fecha y hora · {workspace.calendar.timezone}<input aria-label="Fecha de seguimiento" type="datetime-local" required value={followupDate} onChange={e=>setFollowupDate(e.target.value)}/></label><small>Se envía si la ventana de atención y el permiso del contacto lo permiten.</small><Button type="submit" variant="ghost" disabled={busy||!followupDate||!followupText.trim()}>Programar seguimiento</Button></form>}{workspace.followups.map(item=><article key={item.id} className={styles.note}><p>{item.message}</p><time>{date(item.scheduled_at)} · {({scheduled:'Programado',sent:'Enviado',blocked:'Bloqueado',cancelled:'Cancelado'} as Record<string,string>)[item.status]||item.status}</time></article>)}</details>
          {workspace.calendar.enabled&&<details className={styles.section}><summary><CalendarClock size={15}/>Reuniones <span>{workspace.meetings.length}</span></summary>{workspace.calendar.connected&&canOperate?<><button className={styles.opportunityLink} disabled={busy} onClick={()=>void openCalendar()}>Agendar reunión con Google Meet <PlusIcon/></button>{calendarIssue&&<p role="alert">{calendarIssue}</p>}{calendars.length>0&&<form onSubmit={e=>void book(e)}><label>Calendario<select aria-label="Calendario de reunión" value={calendarId} onChange={e=>setCalendarId(e.target.value)}>{calendars.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label><label>Fecha y hora · {workspace.calendar.timezone}<input aria-label="Fecha de reunión" type="datetime-local" required value={meetingDate} onChange={e=>setMeetingDate(e.target.value)}/></label><label>Duración<select aria-label="Duración de reunión" value={duration} onChange={e=>setDuration(e.target.value)}>{[15,30,45,60,90,120].map(value=><option key={value} value={value}>{value} min</option>)}</select></label><input aria-label="Correo de invitación" required type="email" placeholder="Correo del contacto" value={meetingEmail} onChange={e=>setMeetingEmail(e.target.value)}/><small>Se comprobará la disponibilidad antes de crear la reunión y su invitación.</small><Button type="submit" disabled={busy||!meetingDate||!meetingEmail}>Consultar y agendar</Button></form>}</>:<p className={styles.muted}>La agenda aún no está disponible. Puedes coordinar la reunión y registrar el acuerdo en una nota.</p>}{workspace.meetings.map(item=><article key={item.id} className={styles.meeting}><strong>{item.title}</strong><time>{date(item.start_time)}</time>{item.meet_link?<div><button onClick={()=>void action(()=>navigator.clipboard.writeText(item.meet_link!),'Enlace copiado.')}>Copiar enlace</button><button disabled={!canWrite||!workspace.window_open} onClick={()=>{setDraft(`Te comparto el enlace de nuestra reunión: ${item.meet_link}`);setTemplateKey('');setShowTemplates(false);bottom.current?.scrollIntoView({block:'nearest'});}}>Preparar en el chat</button></div>:<button disabled={busy} onClick={()=>void action(()=>apiRequest(`/leads/${selected}/meetings/${item.id}/link`))}>Consultar enlace de Meet</button>}</article>)}</details>}
          <details className={styles.section}><summary><RefreshCw size={14}/>Actividad comercial</summary>{workspace.interventions?.map(item=><article key={item.id} className={styles.note}><p>{({'conversation.taken':'Un asesor tomó la conversación','conversation.returned_to_ai':'Conversación devuelta a la IA','contact.message_sent':'Mensaje enviado por asesor','contact.followup_scheduled':'Seguimiento programado','contact.meeting_booked':'Reunión creada por asesor'} as Record<string,string>)[item.action]||item.action}</p><time>{item.actor_email||'Tu equipo'} · {date(item.created_at)}</time></article>)}{workspace.opportunity?.activities.slice(0,20).map(item=><article key={item.id} className={styles.note}><p>{item.content}</p><time>{date(item.created_at)}</time></article>)}</details>
        </aside>
      </div>}
    </>}
  </div>;
}
function PlusIcon(){return <span aria-hidden="true">+</span>;}

function ContactAvatar({contact}:{contact:Contact}){
  const [failed,setFailed]=useState(false);
  const source=typeof contact.qualification?.profile_photo_url==='string'&&contact.qualification.profile_photo_url.startsWith('https://')?contact.qualification.profile_photo_url:null;
  useEffect(()=>setFailed(false),[source]);
  return <span className={styles.avatar}>{source&&!failed?<img src={source} alt="" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:contact.name?.slice(0,2).toUpperCase()||<MessageCircle size={19}/>}</span>;
}
