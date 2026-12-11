import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const [manifest, output, audio] = process.argv.slice(2);
if (!manifest || !output || !audio) throw Error('Uso: node remotion/render.mjs manifest.json video.mp4 audio.mp3');
const props=JSON.parse(await readFile(manifest,'utf8'));
props.voice.src='data:audio/mpeg;base64,'+(await readFile(audio)).toString('base64');
const serveUrl=await bundle({entryPoint:fileURLToPath(new URL('./index.jsx',import.meta.url)),onProgress:()=>{}});
const browserExecutable=process.env.CHROMIUM_PATH||undefined;
const composition=await selectComposition({serveUrl,id:'LaCripta',inputProps:props,browserExecutable});
await renderMedia({
  composition,serveUrl,codec:'h264',audioCodec:'aac',inputProps:props,
  outputLocation:resolve(output),browserExecutable,concurrency:Number(process.env.RENDER_THREADS||1),
  crf:29,x264Preset:'veryfast',timeoutInMilliseconds:60000,
});
