import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {probe,project} from './video.mjs';

// Limpia claves pegadas con espacios, comillas o con "NOMBRE=" delante.
export function clean(key){
  let v=String(process.env[key]||'').trim().replace(new RegExp('^'+key+'\\s*=\\s*'),'').trim().replace(/^["']|["']$/g,'').trim();
  return v;
}
export function needed(key){
  const value=clean(key);
  if(!value)throw Error('Falta configurar '+key);
  return value;
}
async function api(service,url,options={},ms=65_000){
  let res;
  try {res=await fetch(url,{...options,signal:AbortSignal.timeout(ms)});}
  catch {throw Error(service+': conexión interrumpida');}
  if(!res.ok)throw Error(service+': HTTP '+res.status);
  try{return await res.json();}
  catch{throw Error(service+': respuesta inválida');}
}
function post(body,headers={}){
  return {method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)};
}
export async function claude(agent,input,max_tokens=6000){
  const system=await readFile(join(project,'prompts',agent+'.md'),'utf8');
  const result=await api('Claude','https://api.anthropic.com/v1/messages',post({
    model:needed('CLAUDE_MODEL'),max_tokens,system,
    messages:[{role:'user',content:JSON.stringify(input)}],
  },{'x-api-key':needed('ANTHROPIC_API_KEY'),'anthropic-version':'2023-06-01'}),180_000);
  if(!['end_turn','stop_sequence'].includes(result.stop_reason))throw Error('Claude: respuesta incompleta en '+agent+' ('+result.stop_reason+')');
  const raw=result.content.filter(x=>x.type==='text').map(x=>x.text).join('').trim();
  const parsed=JSON.parse(raw.replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('Claude: formato inválido en '+agent);
  return parsed;
}
export async function eleven(beats,folder,speed=.9){
  const text=beats.map(b=>b.text).join('\n');
  const voiceId=encodeURIComponent(needed('ELEVEN_VOICE_ID'));
  const result=await api('ElevenLabs','https://api.elevenlabs.io/v1/text-to-speech/'+voiceId+'/with-timestamps?output_format=mp3_44100_128',post({
    text,model_id:'eleven_multilingual_v2',voice_settings:{
      stability:.61,similarity_boost:.73,style:.14,use_speaker_boost:true,speed,
    },
  },{'xi-api-key':needed('ELEVEN_API_KEY')}));
  const alignment=result.alignment;
  if(alignment?.characters?.join('')!==text||!result.audio_base64)throw Error('Eco: marcas de caracteres incompletas');
  let cursor=0;
  const captions=beats.map(beat=>{
    const length=Array.from(beat.text).length;
    const start=alignment.character_start_times_seconds[cursor];
    const end=alignment.character_end_times_seconds[cursor+length-1];
    cursor+=length+1;
    return {...beat,start,end};
  });
  const audio=join(folder,'narration.mp3');
  await writeFile(audio,Buffer.from(result.audio_base64,'base64'));
  return {provider:'elevenlabs',captions,duration:Number((await probe(audio)).format.duration)};
}
const telegramEndpoint=method=>'https://api.telegram.org/bot'+needed('TELEGRAM_BOT_TOKEN')+'/'+method;
export const hasTelegram=()=>Boolean(process.env.TELEGRAM_BOT_TOKEN&&process.env.TELEGRAM_OWNER_ID&&process.env.TELEGRAM_CHAT_ID);
export async function telegram(method,body){
  const options=body instanceof FormData?{method:'POST',body}:post(body);
  const answer=await api('Telegram',telegramEndpoint(method),options);
  if(!answer.ok)throw Error('Telegram rechazó '+method);
  return answer.result;
}
export async function sendReview(file,episode,decision){
  const form=new FormData();
  form.set('chat_id',needed('TELEGRAM_CHAT_ID'));
  form.set('caption','Episodio '+episode.number+' · '+episode.title+'\n'+decision);
  form.set('supports_streaming','true');
  form.set('video',new Blob([await readFile(file)],{type:'video/mp4'}),'La_Cripta_'+episode.number+'.mp4');
  if(decision==='Pendiente de tu revisión'){
    form.set('reply_markup',JSON.stringify({inline_keyboard:[[
      {text:'Aprobar',callback_data:'approve:'+episode.id+':'+episode.reviewKey},
      {text:'Rechazar',callback_data:'reject:'+episode.id+':'+episode.reviewKey},
    ]]}));
  }
  return telegram('sendVideo',form);
}
async function graph(query,variables){
  const result=await api('Buffer','https://api.buffer.com',post({query,variables},{
    Authorization:'Bearer '+needed('BUFFER_API_KEY'),
  }));
  if(result.errors?.length||!result.data)throw Error('Buffer: consulta GraphQL rechazada: '+String(result.errors?.[0]?.message||'sin datos').slice(0,200));
  return result.data;
}
const organization=()=>needed('BUFFER_ORGANIZATION_ID');
const channelId=()=>needed('BUFFER_TIKTOK_CHANNEL_ID');
export async function bufferQueue(){
  const channel=await graph('query Channel($org: OrganizationId!) {channels(input:{organizationId:$org}){id service isQueuePaused}}',{org:organization()});
  const own=channel.channels.find(c=>c.id===channelId());
  if(own?.service?.toLowerCase()!=='tiktok'||own.isQueuePaused)throw Error('Farol: canal TikTok no disponible');
  const result=await graph(`query Queue($org:OrganizationId!,$ch:ChannelId!) {
    posts(first:10,input:{organizationId:$org,filter:{status:[scheduled],channelIds:[$ch]}}){edges{node{id}} pageInfo{hasNextPage}}
  }`,{org:organization(),ch:channelId()});
  return result.posts.pageInfo.hasNextPage?10:result.posts.edges.length;
}
export async function bufferUpload(path,id){
  const body=await readFile(path);
  const encode=s=>Buffer.from(s).toString('base64');
  const asset=await api('Buffer medios','https://uploads.buffer.com/uploads',{
    method:'POST',headers:{Authorization:'Bearer '+needed('BUFFER_API_KEY'),'Tus-Resumable':'1.0.0',
      'Content-Type':'application/offset+octet-stream','Upload-Length':String(body.length),
      'Upload-Metadata':'filename '+encode(id+'.mp4')+',organizationId '+encode(organization())},body,
  });
  if(asset.status!=='ready'||asset.type!=='video'||!asset.id)throw Error('Farol: medio no disponible');
  return asset.id;
}
export async function bufferCreate(asset,episode,mode='addToQueue',dueAt){
  const reply=await graph(`mutation Queue($input:CreatePostInput!) {
    createPost(input:$input){__typename ... on PostActionSuccess {post{id dueAt}} ... on MutationError {message}}
  }`,{input:{text:episode.caption+'\n\n'+episode.hashtags.join(' '),channelId:channelId(),schedulingType:'automatic',
    mode,...(dueAt?{dueAt}:{}),aiAssisted:true,metadata:{tiktok:{isAiGenerated:true}},
    assets:[{video:{id:asset,metadata:{thumbnailOffset:500}}}]}});
  if(!reply.createPost?.post?.id)throw Error('Farol: Buffer no confirmó la publicación'+(reply.createPost?.message?' ('+reply.createPost.message+')':''));
  return reply.createPost.post;
}
export async function tiktokCounters(ids,token){
  const fields='id,create_time,duration,view_count,like_count,share_count';
  const response=await api('TikTok Display API','https://open.tiktokapis.com/v2/video/query/?fields='+fields,post({
    filters:{video_ids:ids},
  },{Authorization:'Bearer '+token}));
  if(response.error?.code!=='ok'||!Array.isArray(response.data?.videos))throw Error('TikTok: consulta de videos rechazada');
  return response.data.videos;
}

export async function trendFeed(){
  const url=process.env.TIKTOK_TREND_FEED_URL;
  if(!url)return [];
  if(new URL(url).protocol!=='https:')throw Error('Vigía: usa un feed HTTPS autorizado');
  const token=process.env.TIKTOK_TREND_FEED_TOKEN;
  const result=await api('Vigía feed',url,{redirect:'error',headers:token?{Authorization:'Bearer '+token}:{}},12_000);
  if(!Array.isArray(result))throw Error('Vigía: el feed debe devolver una lista');
  return result.slice(0,50);
}
