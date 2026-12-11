// Revisa las claves de GitHub Secrets sin mostrar ningún carácter de ellas. Escribe verificacion.txt (rama datos).
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {clean} from '../providers.mjs';
const lines=['La Cripta · verificación '+new Date().toISOString()];
const formats={ANTHROPIC_API_KEY:/^sk-ant-/,ELEVEN_API_KEY:/^(sk_)?[A-Za-z0-9]+$/,TELEGRAM_BOT_TOKEN:/^\d+:[\w-]+$/,BUFFER_API_KEY:/^\S+$/};
for(const [k,re] of Object.entries(formats)){
  const v=clean(k);
  lines.push(k+': '+(v?'presente, formato '+(re.test(v)?'correcto':'INCORRECTO')+((process.env[k]||'')!==v?' (tenía espacios o comillas de más)':''):'VACÍA'));
}
async function check(name,fn){try{lines.push('OK     '+name+' · '+await fn());}catch(err){lines.push('FALLA  '+name+' · '+String(err.message).slice(0,120));}}
const get=async(url,headers={},opts={})=>{const r=await fetch(url,{headers,signal:AbortSignal.timeout(20000),...opts});let b=null;try{b=await r.json();}catch{}return {status:r.status,body:b};};
await check('Claude',async()=>{const r=await get('https://api.anthropic.com/v1/models?limit=100',{'x-api-key':clean('ANTHROPIC_API_KEY'),'anthropic-version':'2023-06-01'});
  if(r.status!==200)throw Error('respuesta HTTP '+r.status);
  return (r.body.data||[]).some(m=>m.id===process.env.CLAUDE_MODEL)?'clave válida y modelo disponible':'clave válida, falta el modelo configurado';});
await check('ElevenLabs',async()=>{const r=await get('https://api.elevenlabs.io/v1/voices/'+process.env.ELEVEN_VOICE_ID,{'xi-api-key':clean('ELEVEN_API_KEY')});
  if(r.status!==200)throw Error('respuesta HTTP '+r.status);return 'clave válida y voz disponible';});
await check('Telegram',async()=>{const r=await get('https://api.telegram.org/bot'+clean('TELEGRAM_BOT_TOKEN')+'/getMe');
  if(!r.body?.ok)throw Error('respuesta HTTP '+r.status);return 'bot conectado';});
await check('Buffer',async()=>{const r=await get('https://api.buffer.com',{Authorization:'Bearer '+clean('BUFFER_API_KEY'),'Content-Type':'application/json'},
  {method:'POST',body:JSON.stringify({query:'query { account { organizations { id } } }'})});
  if(r.status!==200||r.body?.errors)throw Error('respuesta HTTP '+r.status);
  return r.body.data.account.organizations.some(o=>o.id===process.env.BUFFER_ORGANIZATION_ID)?'clave válida':'clave válida, pero de otra organización';});
console.log(lines.join('\n'));
await writeFile(join(process.env.DATA_DIR||'.','verificacion.txt'),lines.join('\n')+'\n');
