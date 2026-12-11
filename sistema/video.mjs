import espeak from 'espeak-ng';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,writeFile,rename,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const exec=promisify(execFile);
export const project=fileURLToPath(new URL('.',import.meta.url));
export const fixture=async name=>JSON.parse(await readFile(join(project,'fixtures',name+'.json'),'utf8'));

export async function probe(file){
  const {stdout}=await exec('ffprobe',['-v','error','-show_format','-show_streams','-of','json',file]);
  return JSON.parse(stdout);
}

export async function localVoice(beats,folder){
  const wave=[];
  const captions=[];
  let elapsed=0;
  const gap=.2;
  for(const [idx,beat] of beats.entries()){
    const engine=await espeak({arguments:['-b','1','-v','es','-p','32','-s',idx===0?'180':'130','-w','voice.wav',beat.text]});
    const bytes=Buffer.from(engine.FS.readFile('voice.wav'));
    const size=bytes.readUInt32LE(40);
    if(bytes.toString('ascii',36,40)!=='data'||size!==bytes.length-44)throw Error('Formato WAV local inesperado');
    const rate=bytes.readUInt32LE(24);
    if(rate!==22050||bytes.readUInt16LE(22)!==1||bytes.readUInt16LE(34)!==16)throw Error('Parámetros PCM inesperados');
    const duration=size/2/rate;
    captions.push({...beat,start:elapsed,end:elapsed+Math.max(.12,duration-.15)});
    elapsed+=duration+gap;
    wave.push(bytes.subarray(44),Buffer.alloc(Math.round(rate*gap)*2));
  }
  wave.push(Buffer.alloc(22050*2));
  const pcm=join(folder,'voice.pcm');
  await writeFile(pcm,Buffer.concat(wave));
  await exec('ffmpeg',['-v','error','-y','-f','s16le','-ar','22050','-ac','1','-i',pcm,
    '-af','highpass=f=75,acompressor=threshold=0.12:ratio=2,volume=0.88','-codec:a','libmp3lame','-q:a','4',join(folder,'narration.mp3')]);
  return {provider:'espeak-ng',captions,duration:Number((await probe(join(folder,'narration.mp3'))).format.duration)};
}

// Detecta cuadros "en mosaico": un fallo intermitente de Chrome al renderizar con varias pestañas
// que repite franjas de la imagen. Devuelve los índices de cuadros sospechosos.
export async function frameIntegrity(file){
  const W=135,H=240;
  const {stdout}=await exec('ffmpeg',['-v','error','-i',file,'-vf',`scale=${W}:${H},format=gray`,'-f','rawvideo','-'],
    {encoding:'buffer',maxBuffer:W*H*4000});
  const bad=[];
  for(let f=0;f*W*H<stdout.length;f++){
    const px=stdout.subarray(f*W*H,(f+1)*W*H);
    let sum=0,sq=0;for(const v of px){sum+=v;sq+=v*v;}
    const mean=sum/px.length,sd=Math.sqrt(Math.max(0,sq/px.length-mean*mean));
    if(sd<8)continue; // cuadros casi uniformes (negros, fundidos) no se evalúan
    let best=Infinity;
    for(let shift=25;shift<120;shift++){
      let diff=0;const n=(H-shift)*W;
      for(let i=0;i<n;i++)diff+=Math.abs(px[i+shift*W]-px[i]);
      best=Math.min(best,diff/n);
    }
    if(best/sd<0.12)bad.push(f);
  }
  return bad;
}

export async function renderEpisode(episode,voice,folder,series){
  await mkdir(folder,{recursive:true});
  const manifest=join(folder,'manifest.json');
  const tmp=join(folder,'rendering.mp4');
  const video=join(folder,'episode.mp4');
  await writeFile(manifest,JSON.stringify({episode,voice,series},null,2));
  const render=threads=>exec(process.execPath,[join(project,'remotion','render.mjs'),manifest,tmp,join(folder,'narration.mp3')],{
    maxBuffer:2_000_000,timeout:25*60_000,env:{...process.env,REMOTION_DISABLE_TELEMETRY:'1',RENDER_THREADS:String(threads)},
  });
  await render(Math.max(1,Number(process.env.RENDER_THREADS)||1));
  // Chrome a veces entrega cuadros en mosaico; se reintenta una vez con una sola pestaña.
  let broken=await frameIntegrity(tmp);
  if(broken.length){await render(1);broken=await frameIntegrity(tmp);}
  const report=await probe(tmp);
  const v=report.streams.find(s=>s.codec_type==='video');
  const a=report.streams.find(s=>s.codec_type==='audio');
  const duration=Number(report.format.duration);
  const bytes=Number(report.format.size);
  const timed=voice.captions.length===episode.beats.length&&voice.captions.every((b,i)=>
    Number.isFinite(b.start)&&Number.isFinite(b.end)&&b.start>=0&&b.start>=((voice.captions[i-1]?.end??0)-.025)&&b.end>b.start&&b.end<=duration+.15);
  if(v?.width!==1080||v.height!==1920||v.codec_name!=='h264'||v.r_frame_rate!=='30/1'||a?.codec_name!=='aac'||
    duration<45||duration>75||bytes>49_000_000||!timed||!voice.captions[0]||voice.captions[0].end>2.5){
    throw Error('Control técnico fallido: '+JSON.stringify({duration,bytes,first:voice.captions[0],width:v?.width,height:v?.height,video:v?.codec_name,audio:a?.codec_name,timed}));
  }
  if(broken.length)throw Error('Control técnico fallido: '+broken.length+' cuadros dañados (primero en '+broken[0]+')');
  await rename(tmp,video);
  return {duration,bytes,videoCodec:v.codec_name,audioCodec:a.codec_name,width:v.width,height:v.height,fps:30,damagedFrames:0};
}
