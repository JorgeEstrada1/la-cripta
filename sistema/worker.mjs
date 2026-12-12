import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFile,mkdir,stat,writeFile} from 'node:fs/promises';
import {createReadStream,existsSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {fixture,localVoice,renderEpisode,project} from './video.mjs';
import {claude,eleven,hasTelegram,telegram,sendReview,bufferQueue,bufferUpload,bufferCreate,tiktokCounters,trendFeed,needed} from './providers.mjs';

const standalone=process.argv.includes('--demo');
// GitHub Actions: cada ejecución hace una sola tarea (--job produce|inbox|publish|close) y termina.
const jobName=process.argv.includes('--job')?process.argv[process.argv.indexOf('--job')+1]:null;
const live=!standalone&&process.env.MODE==='live';
const data=resolve(process.env.DATA_DIR||(standalone?'data-demo':'data'));
const timezone='America/La_Paz';
const localDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:timezone}).format(new Date());
const now=()=>new Date().toISOString();
// Varias series: el turno N del día produce la serie N (1→primera, 2→segunda…).
const seriesList=[].concat(await fixture('series'));
const seriesById=id=>seriesList.find(x=>x.id===id)||seriesList[0];
const seriesFor=row=>{
  if(row.results.seriesId)return seriesById(row.results.seriesId);
  // Episodios anteriores al 12-12-2026 pertenecen a la primera serie.
  if(row.id<'2026-12-12-2')return seriesList[0];
  const slot=Number(row.id.split('-').pop())||1;
  return seriesList[(slot-1)%seriesList.length];
};
const agents=['vigia','cuervo','eco','sombra','farol','oraculo','custodio'];
await mkdir(data,{recursive:true});
const db=new DatabaseSync(join(data,'cripta.sqlite'));
db.exec(`
  PRAGMA journal_mode=${jobName?'DELETE':'WAL'};
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS episodes(
    number INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, status TEXT NOT NULL,
    results TEXT NOT NULL, updated TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS states(id TEXT PRIMARY KEY,state TEXT NOT NULL,label TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, "from" TEXT NOT NULL, "to" TEXT NOT NULL,label TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS reports(day TEXT PRIMARY KEY,body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS metrics(post_id TEXT NOT NULL,observed TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(post_id,observed));
  CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY,value TEXT);
`);
db.prepare("UPDATE states SET state='idle',label='En espera' WHERE state IN ('working','moving')").run();
const all=()=>db.prepare('SELECT * FROM episodes ORDER BY number').all().map(row=>({...row,results:JSON.parse(row.results)}));
const item=id=>all().find(e=>e.id===id);
const storeConfig=(key,value)=>db.prepare('INSERT INTO config VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,String(value));
const getConfig=key=>db.prepare('SELECT value FROM config WHERE key=?').get(key)?.value;
const folder=id=>join(data,'episodes',id);
let dirty=true;
// Vista pública de los guiones: sin claves de revisión, ids de Telegram ni de Buffer.
const cut=(v,n)=>typeof v==='string'?v.slice(0,n):undefined;
function scripts(limit=12){
  return all().slice(-limit).reverse().map(e=>{
    const r=e.results||{},sc=r.script||{};
    return {id:e.id,number:e.number,status:e.status,updated:e.updated,series:seriesFor(e).title,chapter:r.chapter||null,publishAt:r.publishAt||null,
      premise:cut(r.trend?.selected,300),evidence:cut(r.trend?.evidenceStatus,20),
      title:cut(sc.title,110),hook:cut(sc.hook,80),caption:cut(sc.caption,500),
      hashtags:Array.isArray(sc.hashtags)?sc.hashtags.slice(0,5).map(h=>cut(String(h),40)):[],
      beats:Array.isArray(sc.beats)?sc.beats.slice(0,22).map(b=>({text:cut(b.text,90),scene:cut(b.scene,12)})):[],
      duration:Number.isFinite(r.voice?.duration)?Math.round(r.voice.duration):null,
      verdict:r.quality?{pass:r.quality.pass===true,reasons:(Array.isArray(r.quality.reasons)?r.quality.reasons:[]).slice(0,4).map(x=>cut(String(x),200))}:null,
      failure:cut(r.failure,200),published:Boolean(r.bufferPost),video:Boolean(r.tech)};
  });
}
function save(row,status=row.status){
  row.status=status;
  db.prepare('UPDATE episodes SET status=?,results=?,updated=? WHERE id=?').run(status,JSON.stringify(row.results),now(),row.id);
  dirty=true;
}
function state(id,s,label){
  dirty=true;
  db.prepare('INSERT INTO states VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,label=excluded.label').run(id,s,label);
}
function handoff(from,to,label){
  dirty=true;
  db.prepare('INSERT INTO events("from","to",label,at) VALUES (?,?,?,?)').run(from,to,label,now());
}
async function input(name){
  try {
    const rows=JSON.parse(await readFile(join(data,name+'.json'),'utf8'));
    if(!Array.isArray(rows))throw Error(name+'.json debe contener una lista');
    return rows;
  } catch(err){if(err.code==='ENOENT')return [];throw err;}
}
function office(){
  const result=Object.fromEntries(agents.map(id=>[id,{state:'idle',label:'En espera'}]));
  for(const {id,state:s,label} of db.prepare('SELECT * FROM states').all())result[id]={state:s,label};
  return {version:1,mode:live?'live':'demo',updatedAt:now(),agents:result,
    events:db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 16').all().reverse().map(e=>({...e,type:'handoff'}))};
}

const sceneTypes=new Set(['corridor','door','radio','stairs','window','figure','bus','street','house','basement','mirror','forest','phone']);
function repairEpisode(s,allowed){
  if(!s||typeof s!=='object')return s;
  if(Array.isArray(s.beats)&&allowed?.length)s.beats=s.beats.map(b=>b&&typeof b==='object'?{...b,
    scene:allowed.includes(String(b.scene||'').toLowerCase().trim())?String(b.scene).toLowerCase().trim():allowed[0]}:b);
  if(Array.isArray(s.beats))s.beats=s.beats.filter(b=>b&&typeof b.text==='string').map(b=>({...b,
    text:b.text.replace(/[\n\r]+/g,' ').replace(/\s+/g,' ').trim(),scene:String(b.scene||'').toLowerCase().trim()}));
  if(Array.isArray(s.beats)&&s.beats[0]&&s.beats[0].text.split(/\s+/).length<=6)s.hook=s.beats[0].text;
  if(typeof s.caption==='string'&&!s.caption.toLowerCase().includes('ficción'))s.caption=(s.caption.trim()+' Ficción.').slice(0,500);
  if(Array.isArray(s.hashtags))s.hashtags=s.hashtags.map(h=>'#'+String(h).replace(/^#+/,'').replace(/[^\p{L}\p{N}_]/gu,'').slice(0,38))
    .filter(h=>h.length>1).slice(0,5);
  return s;
}
function validateEpisode(s){
  const validBeats=Array.isArray(s.beats)&&s.beats.length>=12&&s.beats.length<=22&&s.beats.every(b=>
    b&&typeof b.text==='string'&&b.text.length<=85&&b.text.trim()===b.text&&b.text.trim()&&
    !/[\n\r]/.test(b.text)&&sceneTypes.has(b.scene));
  if(!validBeats||new Set(s.beats.map(b=>b.scene)).size<3||s.beats[0].text!==s.hook||
    s.hook.split(/\s+/).length>6||typeof s.title!=='string'||!s.title.trim()||s.title.length>110||
    typeof s.caption!=='string'||s.caption.length>500||!s.caption.toLowerCase().includes('ficción')||
    typeof s.canon!=='string'||!s.canon.trim()||s.canon.length>700||
    !Array.isArray(s.hashtags)||s.hashtags.length<3||s.hashtags.length>5||
    !s.hashtags.every(h=>typeof h==='string'&&/^#[\p{L}\p{N}_]{1,38}$/u.test(h))){
    throw Error('Cuervo: guion fuera del contrato editorial');
  }
  const words=s.beats.map(b=>b.text).join(' ').split(/\s+/).length;
  if(words<105||words>130)throw Error('Cuervo: el guion tiene '+words+' palabras');
  return s;
}

const sending=new Set();
async function notifyReview(row){
  if(!live||!hasTelegram()||row.results.telegramReviewId||sending.has(row.id))return;
  sending.add(row.id);
  try{await sendNotice(row);}finally{sending.delete(row.id);}
}
async function sendNotice(row){
  const decision=row.status==='review'?'Pendiente de tu revisión':row.status==='approved'?'Aprobado por Custodio':'Requiere ajustes editoriales';
  if(!row.results.reviewKey){
    row.results.reviewKey=randomBytes(6).toString('hex');
    save(row);
  }
  const reply=await sendReview(join(folder(row.id),'episode.mp4'),{...row.results.script,id:row.id,number:row.number,reviewKey:row.results.reviewKey},decision);
  row.results.telegramReviewId=reply.message_id;
  row.results.reviewSentAt=now();
  save(row);
}

async function stage(row,agent,key,label,run,to,deliveryLabel){
  if(row.results[key]!==undefined)return row.results[key];
  state(agent,'working',label);
  try{
    row.results[key]=await run();
    save(row);
    state(agent,'idle','Etapa terminada');
    if(to)handoff(agent,to,deliveryLabel);
    return row.results[key];
  }catch(err){state(agent,'error','Requiere revisión');throw err;}
}

async function production(row){
  if(['review','approved','rejected'].includes(row.status)){
    if(row.results.tech)await notifyReview(row);
    return;
  }
  if(['publishing','uncertain','queued'].includes(row.status))return;
  const show=seriesFor(row);
  row.results.seriesId=show.id;
  const sameSeries=e=>seriesFor(e).id===show.id;
  row.results.chapter=all().filter(e=>e.number<row.number&&sameSeries(e)&&['approved','publishing','uncertain','queued'].includes(e.status)).length+1;
  save(row,'running');
  const dir=folder(row.id);
  try{
    await mkdir(dir,{recursive:true});
    const feedback=db.prepare('SELECT body FROM reports ORDER BY day DESC LIMIT 1').get();
    const learn=feedback?JSON.parse(feedback.body):null;
    const signal=await stage(row,'vigia','trend','Evaluando tendencias',async()=>{
      if(!live)return {evidenceStatus:'hipótesis',selected:'Una radio desconectada que reconoce a su operadora',signals:[]};
      const sourceNotes=[];
      const remote=await trendFeed().catch(()=>{sourceNotes.push('El feed autorizado no respondió');return [];});
      const rows=[...await input('trends'),...remote];
      const observations=rows.filter(e=>e&&typeof e.url==='string'&&/^https:\/\//.test(e.url)&&
        Number.isFinite(Date.parse(e.observedAt))&&Date.parse(e.observedAt)>Date.now()-14*86_400_000)
        .slice(-50).map(e=>({url:e.url.slice(0,260),observedAt:e.observedAt,
          market:String(e.market||'').slice(0,80),format:String(e.format||'').slice(0,80),
          hook:String(e.hook||'').slice(0,160),notes:String(e.notes||'').slice(0,220),
          duration:Number.isFinite(e.duration)?e.duration:null,views:Number.isFinite(e.views)?e.views:null}));
      const result=await claude('vigia',{observations,sourceNotes,feedback:learn?.vigia,market:'Público hispanohablante, prioridad Bolivia y región andina'});
      // Claude a veces devuelve "hipotesis" sin tilde o la premisa como objeto: se normaliza antes de validar.
      const plain=String(result.evidenceStatus||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
      result.evidenceStatus=plain.startsWith('observ')?'observado':plain.startsWith('hipot')?'hipótesis':result.evidenceStatus;
      if(!observations.length)result.evidenceStatus='hipótesis';
      if(result.selected&&typeof result.selected==='object')
        result.selected=String(result.selected.premise||result.selected.premisa||result.selected.title||result.selected.titulo||JSON.stringify(result.selected));
      if(typeof result.selected!=='string'||!result.selected.trim()||!['hipótesis','observado'].includes(result.evidenceStatus))
        throw Error('Vigía: evidencia sin clasificar ('+String(plain).slice(0,30)+' / '+typeof result.selected+')');
      return result;
    },'cuervo','Informe editorial');
    const script=await stage(row,'cuervo','script','Escribiendo episodio '+row.number,async()=>{
      const canon=all().filter(e=>e.number<row.number&&sameSeries(e)&&['approved','publishing','uncertain','queued'].includes(e.status))
        .slice(-15).map(e=>({episodio:e.results.chapter||e.number,title:e.results.script.title,canon:e.results.script.canon}));
      if(!live)return validateEpisode(await fixture('episode'));
      // Hasta 3 intentos: arreglos menores automáticos y, si falla el contrato, Cuervo recibe el motivo.
      let problem=null;
      for(let attempt=1;;attempt++){
        try{
          const draft=repairEpisode(await claude('cuervo',{series:show,canon,number:row.results.chapter,signal,feedback:learn?.cuervo,
            ...(problem?{correccion:'El intento anterior fue rechazado: '+problem+'. Corrige eso y respeta todo el contrato.'}:{})}),show.scenes);
          return validateEpisode(draft);}
        catch(err){problem=err.message;if(attempt>=3)throw err;console.error('cuervo, intento',attempt,problem);}
      }
    },'eco','Guion del episodio');
    const voice=await stage(row,'eco','voice','Grabando narración',async()=>{
      // Si la voz queda corta o larga, Eco ajusta la velocidad (0,7 a 1,2) y graba otra vez, hasta 3 tomas.
      let speed=.9,result;
      for(let take=1;take<=3;take++){
        result=live?await eleven(script.beats,dir,speed):await localVoice(script.beats,dir);
        const d=result.duration,hook=result.captions[0]?.end;
        if(Number.isFinite(d)&&d>=45&&d<=75&&Number.isFinite(hook)&&hook<=2.5)return {...result,speed};
        if(!live||take===3)throw Error('Eco: duración '+(Number.isFinite(d)?d.toFixed(1):'?')+' s o gancho '+(Number.isFinite(hook)?hook.toFixed(2):'?')+' s fuera de rango');
        const target=d<45?50:d>75?68:d;
        speed=Math.min(1.2,Math.max(.7,Math.round(speed*d/target*100)/100));
        if(hook>2.5&&d>=45&&d<=75)speed=Math.min(1.2,speed+.1);
        console.error('Eco: toma',take,'duró',d,'s; nueva velocidad',speed);
      }
    },'sombra','Narración y subtítulos');
    const tech=await stage(row,'sombra','tech','Renderizando episodio '+row.number,()=>
      renderEpisode({...script,number:row.number,chapter:row.results.chapter},voice,dir,{title:show.title,id:show.id}),'custodio','Video renderizado');
    const quality=await stage(row,'custodio','quality','Revisando episodio '+row.number,async()=>{
      const decision=live?await claude('custodio',{script,tech,series:show}):{pass:true,reasons:['Verificación técnica de la demo']};
      if(typeof decision.pass!=='boolean'||!Array.isArray(decision.reasons))throw Error('Custodio: dictamen inválido');
      return decision;
    });
    delete row.results.failure;
    if(!quality.pass)save(row,'rejected');
    else if(live&&process.env.REQUIRE_REVIEW==='false'){
      save(row,'approved');
      handoff('custodio','farol','Aprobación editorial');
    }else save(row,'review');
    state('custodio','idle',row.status==='review'?'Esperando tu revisión':row.status==='approved'?'Episodio aprobado':'Episodio rechazado');
  }catch(err){
    row.results.failure=String(err.message).split('\n')[0].slice(0,350);
    save(row,'error');
    throw err;
  }
  await notifyReview(row);
}

async function pushSnapshot(){
  const repo=process.env.GITHUB_REPO||'JorgeEstrada1/la-cripta',branch=process.env.GITHUB_DATA_BRANCH||'datos';
  const api='https://api.github.com/repos/'+repo+'/contents/estado.json';
  const headers={Authorization:'Bearer '+process.env.GITHUB_TOKEN,'User-Agent':'la-cripta','Accept':'application/vnd.github+json'};
  const current=await fetch(api+'?ref='+branch,{headers,signal:AbortSignal.timeout(15000)});
  const sha=current.ok?(await current.json()).sha:undefined;
  const body={message:'Estado de la oficina',branch,sha,
    content:Buffer.from(JSON.stringify({...office(),episodes:scripts()})).toString('base64')};
  const put=await fetch(api,{method:'PUT',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  if(!put.ok)throw Error('GitHub: HTTP '+put.status);
}
let busy=null;
let inboxBusy=false;
function start(label,work){
  if(busy)return false;
  busy=label;
  Promise.resolve().then(work).catch(err=>console.error(label,String(err.message).split('\n')[0])).finally(()=>{busy=null;});
  return true;
}
function todayEpisode(slot){
  const id=localDay()+'-'+slot;
  const current=item(id);
  if(current)return current;
  const earlier=all().at(-1);
  // Varios episodios por día: solo bloquea si el anterior todavía se está produciendo.
  if(live&&earlier&&earlier.status==='running')throw Error('Hay un episodio en producción: '+earlier.id);
  db.prepare("INSERT INTO episodes(id,status,results,updated) VALUES (?,'new','{}',?)").run(id,now());
  return item(id);
}
function decide(id,approve,reviewKey){
  const row=item(id);
  if(row?.status!=='review'||row.results.quality?.pass!==true||(reviewKey!==undefined&&reviewKey!==row.results.reviewKey))return 'La revisión ya no está pendiente.';
  save(row,approve?'approved':'rejected');
  state('custodio','idle',approve?'Aprobado por ti':'Rechazado por ti');
  if(approve)handoff('custodio','farol','Episodio aprobado');
  return approve?'Episodio aprobado.':'Episodio rechazado.';
}
async function reviewInbox(){
  if(!live||!hasTelegram())return;
  for(const e of all().filter(row=>['review','approved','rejected'].includes(row.status)&&row.results.tech&&!row.results.telegramReviewId&&
    existsSync(join(folder(row.id),'episode.mp4'))).slice(-2)){
    await notifyReview(e);
  }
  const offset=Number(getConfig('telegram_offset')||0);
  const inbox=await telegram('getUpdates',{offset,timeout:0,allowed_updates:['callback_query']});
  for(const update of inbox){
    const cb=update.callback_query;
    if(cb&&String(cb.from.id)===process.env.TELEGRAM_OWNER_ID&&String(cb.message?.chat.id)===process.env.TELEGRAM_CHAT_ID){
      const match=/^(approve|reject):(\d{4}-\d\d-\d\d-[1-4]):([a-f0-9]{12})$/.exec(cb.data||'');
      const message=match?decide(match[2],match[1]==='approve',match[3]):'Acción no reconocida.';
      await telegram('answerCallbackQuery',{callback_query_id:cb.id,text:message}).catch(()=>{});
      // Confirmación visible en el propio mensaje: se quitan los botones y se escribe el resultado.
      if(cb.message?.message_id){
        const base=String(cb.message.caption||'').split('\n')[0];
        await telegram('editMessageCaption',{chat_id:cb.message.chat.id,message_id:cb.message.message_id,
          caption:(base+'\n'+message).slice(0,1000),reply_markup:{inline_keyboard:[]}}).catch(()=>{});
      }
    }
    storeConfig('telegram_offset',update.update_id+1);
  }
  // Si no respondes en AUTO_APPROVE_MINUTES (5 por defecto), el episodio aprobado por Custodio se aprueba solo.
  const wait=Number(process.env.AUTO_APPROVE_MINUTES??5);
  if(!(wait>0))return;
  for(const row of all().filter(e=>e.status==='review'&&e.results.quality?.pass===true)){
    const since=Date.parse(row.results.reviewSentAt||row.updated);
    if(!Number.isFinite(since)||Date.now()-since<wait*60_000)continue;
    decide(row.id,true);
    state('custodio','idle','Aprobado automáticamente');
    if(row.results.telegramReviewId>0)
      await telegram('editMessageCaption',{chat_id:process.env.TELEGRAM_CHAT_ID,message_id:row.results.telegramReviewId,
        caption:('Episodio '+row.number+' · '+(row.results.script?.title||'')+'\nAprobado automáticamente: sin respuesta en '+wait+' min.').slice(0,1000),
        reply_markup:{inline_keyboard:[]}}).catch(()=>{});
  }
}

// Horarios (hora de La Paz, UTC-4) en que se publica: Buffer guarda la fecha y publica aunque GitHub se atrase.
const hoursOf=(v,d)=>String(v||d).split(',').map(Number).filter(h=>h>=0&&h<24).sort((a,b)=>a-b);
function nextPublishTime(taken){
  const hours=hoursOf(process.env.PUBLISH_HOURS,'10,14,18,22');
  const gap=Math.max(30,Number(process.env.PUBLISH_GAP_MINUTES)||150)*60_000;
  const base=new Date(Date.now()-4*3600_000);
  for(let day=0;day<4;day++)for(const h of hours){
    const at=Date.UTC(base.getUTCFullYear(),base.getUTCMonth(),base.getUTCDate()+day,h+4);
    if(at<Date.now()+20*60_000)continue;
    if(taken.some(x=>Math.abs(x-at)<gap))continue;
    return at;
  }
  return null;
}
async function publish(now=false){
  if(!live||process.env.AUTO_PUBLISH!=='true'){state('farol','idle','Publicación en pausa');return;}
  if(all().some(e=>['uncertain','publishing'].includes(e.status))){
    state('farol','error','Conciliación requerida');return;
  }
  const gap=Math.max(30,Number(process.env.PUBLISH_GAP_MINUTES)||150)*60_000;
  for(const row of all().filter(e=>e.status==='approved')){
    try{
      state('farol','working','Preparando '+(row.results.script?.title||row.id));
      if(!row.results.bufferAsset){
        row.results.bufferAsset=await bufferUpload(join(folder(row.id),'episode.mp4'),row.id);
        save(row);
      }
      const times=all().map(e=>Date.parse(e.results.publishAt||'')).filter(Number.isFinite);
      const last=Math.max(0,...times.filter(x=>x<=Date.now()));
      const pending=times.filter(x=>x>Date.now());
      const hour=new Date(Date.now()-4*3600_000).getUTCHours();
      // Publica ya si lo pediste o si hace rato que no sale nada (de 07:00 a 23:00); si no, toma el próximo horario libre.
      const immediate=now||(!pending.length&&Date.now()-last>gap&&hour>=7&&hour<23);
      const at=immediate?null:nextPublishTime(times);
      save(row,'publishing');
      let post;
      try{post=await bufferCreate(row.results.bufferAsset,row.results.script,at?'customScheduled':'shareNow',at?new Date(at).toISOString():undefined);}
      catch(err){
        if(!at||!/^Buffer: consulta GraphQL rechazada/.test(err.message))throw err;
        console.error('Buffer rechazó la fecha programada, se publica ya:',err.message);
        post=await bufferCreate(row.results.bufferAsset,row.results.script,'shareNow');
      }
      row.results.bufferPost=post;
      row.results.publishAt=new Date(at||Date.now()).toISOString();
      delete row.results.publishError;
      save(row,'queued');
      state('farol','idle',at?'Programado para '+new Date(at-4*3600_000).toISOString().slice(11,16):'Publicado en TikTok');
      handoff('farol','oraculo',at?'Episodio programado':'Episodio publicado');
    }catch(err){
      // Un rechazo de validación GraphQL significa que Buffer no creó nada: se puede reintentar sin duplicar.
      if(row.status==='publishing')save(row,/^Buffer: consulta GraphQL rechazada/.test(err.message)?'approved':'uncertain');
      row.results.publishError=String(err.message).slice(0,300);save(row);
      state('farol','error',row.status==='uncertain'?'Conciliación requerida':'Error de Buffer');
      throw err;
    }
  }
}

async function metrics(){
  const observe=now();
  const manual=await input('metrics');
  const base=manual.filter(m=>typeof m.postId==='string'&&Number.isFinite(Date.parse(m.observedAt)));
  const ids=(await input('tiktok-posts')).map(x=>x.id).filter(x=>typeof x==='string'&&/^\d+$/.test(x)).slice(-100);
  const auth=process.env.TIKTOK_ACCESS_TOKEN;
  const notes=[];
  if(live&&auth&&ids.length){
    for(let i=0;i<ids.length;i+=20){
      const results=await tiktokCounters(ids.slice(i,i+20),auth).catch(()=>null);
      if(!results){notes.push('Revisar token o conexión de TikTok Display API');break;}
      for(const v of results)base.push({source:'TikTok Display API',postId:v.id,observedAt:observe,
        ageHours:(Date.parse(observe)-v.create_time*1000)/3_600_000,duration:v.duration,
        views:v.view_count,likes:v.like_count,shares:v.share_count});
    }
  }
  const insert=db.prepare('INSERT INTO metrics VALUES (?,?,?) ON CONFLICT(post_id,observed) DO UPDATE SET body=excluded.body');
  const count=m=>Number.isFinite(m)&&m>=0?m:null;
  for(const m of base){
    const body={postId:m.postId,observedAt:m.observedAt,source:m.source||'TikTok Studio'};
    for(const key of ['ageHours','duration','views','likes','shares','averageWatchSeconds','completionPct'])body[key]=count(m[key]);
    body.likesPerView=body.views>0&&body.likes!==null?body.likes/body.views:null;
    body.sharesPerView=body.views>0&&body.shares!==null?body.shares/body.views:null;
    insert.run(m.postId,m.observedAt,JSON.stringify(body));
  }
  const samples=db.prepare('SELECT body FROM metrics ORDER BY observed DESC LIMIT 65').all().map(m=>JSON.parse(m.body));
  return {samples,notes};
}
async function closeDay(){
  const day=localDay();
  state('oraculo','working','Revisando las métricas');
  try{
    const stored=db.prepare('SELECT body FROM reports WHERE day=?').get(day);
    let result;
    if(stored)result=JSON.parse(stored.body);
    else{
      const {samples,notes}=await metrics();
      result=samples.length&&live?await claude('oraculo',{samples,notes},4000):{
        summary:['Sin muestra real comparable para el cierre.',...notes].join(' '),
        vigia:'Registrar ejemplos recientes del mismo mercado y formato.',
        cuervo:'Mantener el gancho de una frase y observar la finalización.',
        cadenceAdvice:'Mantener 1 episodio al día.',
      };
      if(typeof result.summary!=='string'||typeof result.vigia!=='string'||typeof result.cuervo!=='string')throw Error('Oráculo: informe incompleto');
      db.prepare('INSERT INTO reports VALUES (?,?)').run(day,JSON.stringify(result));
      handoff('oraculo','vigia','Recomendaciones de tendencias');
      handoff('oraculo','cuervo','Recomendación de guion');
    }
    state('oraculo','idle','Informe de cierre listo');
    if(live&&hasTelegram()&&getConfig('summary_day')!==day){
      const episodes=all().filter(e=>e.id.startsWith(day)).map(e=>'Ep. '+e.number+' · '+e.status).join('\n')||'Ningún episodio generado hoy.';
      const pending=all().some(e=>['publishing','uncertain'].includes(e.status))?'\nBuffer requiere conciliación.':'';
      await telegram('sendMessage',{chat_id:needed('TELEGRAM_CHAT_ID'),
        text:('LA CRIPTA · '+day+'\n'+episodes+pending+'\n\n'+result.summary+'\nVigía · '+result.vigia+'\nCuervo · '+result.cuervo).slice(0,3900)});
      storeConfig('summary_day',day);
    }
  }catch(err){state('oraculo','error','Cierre pendiente');throw err;}
}

if(jobName){
  // Un trabajo anterior que se cortó deja episodios "running": se marcan para reintentar.
  for(const e of all().filter(e=>e.status==='running')){e.results.failure='Producción interrumpida';save(e,'error');}
  dirty=false;
  try{
    if(jobName==='produce'){
      const cap=Math.min(4,Math.max(1,Number(process.env.DAILY_EPISODES)||1));
      const slot=[1,2,3,4].slice(0,cap).find(n=>{const r=item(localDay()+'-'+n);return !r||['new','error'].includes(r.status);});
      if(!slot)console.log('Cupo diario completo ('+cap+' episodios)');
      else{
        const row=todayEpisode(slot);
        // Los archivos de un intento anterior no se conservan entre ejecuciones: voz y video se rehacen.
        if(!existsSync(join(folder(row.id),'narration.mp3'))){for(const k of ['voice','tech','quality'])delete row.results[k];save(row);}
        await production(row);
        // El video se deja subido en Buffer (sin publicar) para que Farol lo publique después sin el archivo.
        if(row.results.tech&&!row.results.bufferAsset&&process.env.BUFFER_API_KEY&&['review','approved'].includes(row.status)){
          row.results.bufferAsset=await bufferUpload(join(folder(row.id),'episode.mp4'),row.id);save(row);
        }
        console.log('Episodio',row.id,row.status);
      }
    }else if(jobName==='auto'){
      // Cada ejecución se pone al día: botones, publicación y todos los turnos que ya tocaban (aunque GitHub se haya atrasado).
      const extra=process.env.EXTRA_EPISODE==='1';
      await reviewInbox();
      await publish(false).catch(err=>console.error('publicación',err.message));
      const cap=Math.min(4,Math.max(1,Number(process.env.DAILY_EPISODES)||1));
      const hours=hoursOf(process.env.PRODUCE_HOURS,'8,12,16,20');
      const hour=new Date(Date.now()-4*3600_000).getUTCHours();
      const open=n=>{const r=item(localDay()+'-'+n);return !r||['new','error'].includes(r.status);};
      const slots=[1,2,3,4].slice(0,cap).filter(n=>open(n)&&hour>=hours[n-1]);
      if(extra&&!slots.length){const n=[1,2,3,4].slice(0,cap).find(open);if(n)slots.push(n);}
      let made=0;
      for(const slot of slots){
        const row=todayEpisode(slot);
        if(!existsSync(join(folder(row.id),'narration.mp3'))){for(const k of ['voice','tech','quality'])delete row.results[k];save(row);}
        try{await production(row);}catch(err){console.error('producción',row.id,err.message);process.exitCode=1;continue;}
        if(row.results.tech&&!row.results.bufferAsset&&process.env.BUFFER_API_KEY&&['review','approved'].includes(row.status)){
          row.results.bufferAsset=await bufferUpload(join(folder(row.id),'episode.mp4'),row.id);save(row);
        }
        made++;console.log('Episodio',row.id,row.status);
      }
      const wait=Number(process.env.AUTO_APPROVE_MINUTES??5);
      if(made&&wait>0){
        console.log('Esperando',wait,'min por tu respuesta en Telegram…');
        await new Promise(r=>setTimeout(r,(wait*60+40)*1000));
        await reviewInbox();
        await publish(extra);
      }
    }else if(jobName==='inbox'){
      await reviewInbox();
      if(all().some(e=>e.status==='approved'))await publish();
    }else if(jobName==='publish')await publish(process.argv.includes('--now'));
    else if(jobName==='close')await closeDay();
    else throw Error('Trabajo desconocido: '+jobName);
  }catch(err){console.error(jobName,String(err.message).split('\n')[0]);process.exitCode=1;}
  finally{
    if(dirty||!existsSync(join(data,'estado.json')))
      await writeFile(join(data,'estado.json'),JSON.stringify({...office(),episodes:scripts()}));
    db.close();
  }
}else if(standalone){
  const row=todayEpisode(1);
  await production(row);
  console.log(JSON.stringify({id:row.id,status:row.status,video:join(folder(row.id),'episode.mp4'),checks:row.results.tech},null,2));
}else{
  if(live)needed('WORKER_TOKEN');
  const json=(res,code,body)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
  function authorized(req){
    if(!process.env.WORKER_TOKEN)return false;
    const expected=Buffer.from('Bearer '+process.env.WORKER_TOKEN);
    const given=Buffer.from(req.headers.authorization||'');
    return given.length===expected.length&&timingSafeEqual(given,expected);
  }
  const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.mp4':'video/mp4'};
  async function serve(res,file){
    const size=(await stat(file)).size;
    res.writeHead(200,{'Content-Type':mime[extname(file)],'Content-Length':size,'X-Content-Type-Options':'nosniff'});
    createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }
  // Página pública: cada 3 min, si hubo cambios, sube oficina + guiones a la rama "datos" del repo la-cripta.
  let lastPush=0;
  setInterval(()=>{
    if(!dirty||!process.env.GITHUB_TOKEN||Date.now()-lastPush<180_000)return;
    dirty=false;lastPush=Date.now();
    pushSnapshot().catch(err=>{dirty=true;console.error('página',String(err.message).split('\n')[0]);});
  },30_000);
  // Respaldo: el worker revisa los botones de Telegram cada 20 s aunque n8n no lo llame.
  setInterval(()=>{
    if(inboxBusy||!live)return;
    inboxBusy=true;
    reviewInbox().catch(err=>console.error('decisiones',String(err.message).split('\n')[0])).finally(()=>{inboxBusy=false;});
  },20_000);
  createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://local');
      const path=url.pathname;
      if(req.method==='GET'&&path==='/api/office')return json(res,200,office());
      if(req.method==='GET'&&path==='/health')return json(res,200,{ok:true});
      if(req.method==='GET'&&path==='/api/guiones')return json(res,200,{updatedAt:now(),episodes:scripts()});
      const pv=/^\/api\/video\/(\d{4}-\d\d-\d\d-[1-4])$/.exec(path);
      if(req.method==='GET'&&pv&&item(pv[1])?.results?.tech)return await serve(res,join(folder(pv[1]),'episode.mp4'));
      const asset=/^\/(?:index\.html|style\.css|office\.js|guiones\.js|cast\.json|Agentes_La_Cripta\.png|sprites\/[a-z]+\.png)$/;
      if(req.method==='GET'&&(path==='/'||asset.test(path)))return await serve(res,join(project,'office',path==='/'?'index.html':path.slice(1)));
      if(!path.startsWith('/control/'))return json(res,404,{error:'Ruta desconocida'});
      if(!authorized(req))return json(res,401,{error:'Credencial requerida'});
      const match=/^\/control\/episodes\/(\d{4}-\d\d-\d\d-[1-4])(?:\/(video|approve|reject|buffer-confirm|buffer-reset|rewrite))?$/.exec(path);
      if(match&&req.method==='GET'&&item(match[1])){
        if(match[2]==='video')return await serve(res,join(folder(match[1]),'episode.mp4'));
        if(!match[2])return json(res,200,item(match[1]));
      }
      if(req.method!=='POST')return json(res,405,{error:'Método inválido'});
      // Las decisiones de Telegram corren aparte: no esperan a que termine un render.
      if(path==='/control/inbox'){
        if(inboxBusy)return json(res,202,{accepted:false,busy:'decisiones'});
        inboxBusy=true;
        reviewInbox().catch(err=>console.error('decisiones',String(err.message).split('\n')[0])).finally(()=>{inboxBusy=false;});
        return json(res,202,{accepted:true});
      }
      if(busy)return json(res,409,{busy});
      if(match&&item(match[1])){
        const row=item(match[1]);
        if(['approve','reject'].includes(match[2]))return json(res,200,{result:decide(row.id,match[2]==='approve')});
        if(match[2]==='rewrite'&&['rejected','error'].includes(row.status)){
          const history=row.results.revisions||[];
          history.push({script:row.results.script,quality:row.results.quality,failure:row.results.failure});
          row.results={trend:row.results.trend,revisions:history.slice(-3)};
          save(row,'new');
          return json(res,202,{accepted:start('producción',()=>production(row)),id:row.id});
        }
        if(['publishing','uncertain'].includes(row.status)&&match[2]==='buffer-reset'){
          save(row,'approved');return json(res,200,{status:row.status});
        }
        if(['publishing','uncertain'].includes(row.status)&&match[2]==='buffer-confirm'&&/^[a-zA-Z0-9_-]{6,100}$/.test(url.searchParams.get('postId')||'')){
          row.results.bufferPost={id:url.searchParams.get('postId'),reconciled:true};
          save(row,'queued');return json(res,200,{status:row.status});
        }
      }
      if(path==='/control/produce'){
        const cap=Math.min(4,Math.max(1,Number(process.env.DAILY_EPISODES)||1));
        let slot=url.searchParams.get('slot')||'auto';
        // "auto": el primer turno del día que falte o que haya fallado (se reintenta sin duplicar).
        if(slot==='auto'){
          slot=[1,2,3,4].slice(0,cap).find(n=>{const r=item(localDay()+'-'+n);return !r||['new','error'].includes(r.status);});
          if(!slot)return json(res,409,{error:'Cupo diario completo ('+cap+' episodios)'});
        }
        slot=Number(slot);
        if(![1,2,3,4].includes(slot)||slot>cap)return json(res,409,{error:'Turno deshabilitado'});
        const row=todayEpisode(slot);
        return json(res,202,{accepted:start('producción',()=>production(row)),id:row.id});
      }
      const jobs={'/control/publish':['publicación',()=>publish(url.searchParams.get('now')==='1')],'/control/close':['cierre',closeDay]};
      if(jobs[path])return json(res,202,{accepted:start(...jobs[path])});
      return json(res,404,{error:'Acción desconocida'});
    }catch(err){json(res,err.code==='ENOENT'?404:409,{error:String(err.message).split('\n')[0]});}
  }).listen(Number(process.env.PORT||8787),process.env.BIND_HOST||'127.0.0.1',()=>console.log('La Cripta · modo '+(live?'real':'demo')));
}
