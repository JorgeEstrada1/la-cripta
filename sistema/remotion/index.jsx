import React from 'react';
import {AbsoluteFill, Audio, Composition, registerRoot, useCurrentFrame, useVideoConfig} from 'remotion';

// ── Utilidades deterministas (Remotion exige el mismo cuadro en cada render) ──
const hash = n => {const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x);};
const wave = (t, s = 1) => Math.sin(t * 1.7 * s + 1.3) * .5 + Math.sin(t * 2.9 * s + 4.1) * .3 + Math.sin(t * 5.3 * s) * .2;
const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
const lerp = (a, b, k) => a + (b - a) * k;
const flicker = (t, seed = 0) => {const v = wave(t * 3 + seed, 2.3); return v > .72 ? .25 : .85 + v * .15;};

const PALETTES = {
  'turno-de-medianoche': {bg:'#0f0b17', wall:'#3d2c4c', far:'#251a33', edge:'#9a6f87', accent:'#eac087', light:'#ffd9a0', fog:'#cbb5c8', text:'#f2d8b0'},
  'el-ultimo-micro':     {bg:'#08101a', wall:'#1d3040', far:'#132433', edge:'#5f8ea3', accent:'#f2b84b', light:'#ffe2a1', fog:'#9fb8c7', text:'#f5e3b5'},
  'la-casa-de-abajo':    {bg:'#120c08', wall:'#3e2a1f', far:'#2a1c14', edge:'#a3785a', accent:'#e8a25c', light:'#ffd08f', fog:'#cdb39c', text:'#f6dcbf'},
  'senal-en-el-cerro':   {bg:'#07110c', wall:'#1b3326', far:'#11241a', edge:'#6f9b7c', accent:'#9fe0a8', light:'#e2ffd9', fog:'#a9c7b2', text:'#e3f5dc'},
};

// ── Escenas: cada una tiene movimiento continuo propio; p = avance dentro del bloque (0→1) ──
function Corridor({t, p, c, s}) {
  const vx = 540, vy = 800, walk = (t * .35) % 1;
  const depth = k => 1 / (1 + (k - walk) * .55);
  const lamps = [0, 1, 2, 3, 4, 5].map(k => {
    const d = depth(k); const y = vy - 700 * d; const w = 120 * d;
    return <g key={k} opacity={flicker(t, k * 3.1 + s) * Math.min(1, d * 1.4)}>
      <rect x={vx - w / 2} y={y} width={w} height={10 * d} fill={c.light}/>
      <path d={`M${vx - w / 2} ${y} L${vx - w * 2.2} ${y + 900 * d} H${vx + w * 2.2} L${vx + w / 2} ${y}Z`} fill={c.light} opacity=".07"/>
    </g>;
  });
  const doors = [0, 1, 2, 3, 4].flatMap(k => {
    const d = depth(k + .5), h = 760 * d, w = 150 * d;
    return [-1, 1].map(side => <rect key={k + '' + side} x={side < 0 ? vx - 520 * d : vx + 520 * d - w} y={vy - h * .55} width={w} height={h}
      fill={c.far} stroke={c.edge} strokeWidth={4 * d} opacity={.9}/>);
  });
  const near = ease(p * 1.2 - .1);
  return <g>
    <rect width="1080" height="1920" fill={c.wall}/>
    <path d={`M0 0 L${vx - 60} ${vy - 90} H${vx + 60} L1080 0Z`} fill={c.far}/>
    <path d={`M0 1920 L${vx - 60} ${vy + 90} H${vx + 60} L1080 1920Z`} fill={c.bg}/>
    {[0, 1, 2, 3, 4, 5, 6, 7].map(k => {const d = depth(k * .7); return <path key={k} d={`M${vx - 600 * d} ${vy + 760 * d}H${vx + 600 * d}`} stroke={c.edge} strokeWidth={3 * d} opacity=".35"/>;})}
    {doors}{lamps}
    <g transform={`translate(${vx} ${vy + 40}) scale(${.25 + near * .55})`} opacity={.35 + near * .65}>
      <path d="M-60 260 L-40 -60 L-18 -110 L-24 -170 Q0 -200 24 -170 L18 -110 L40 -60 L60 260Z" fill="#050308"/>
      <circle cx="-9" cy="-150" r="3" fill={c.accent} opacity={flicker(t * 2, 9)}/><circle cx="9" cy="-150" r="3" fill={c.accent} opacity={flicker(t * 2, 9)}/>
    </g>
  </g>;
}

function Door({t, p, c, s}) {
  const open = ease(p * 1.1) * .55 + wave(t, .6) * .02;
  const knock = Math.max(0, Math.sin(t * 9)) ** 12 * (p < .5 ? 6 : 0);
  const panelW = 420 * (1 - open * .85);
  const shadow = 540 + Math.sin(t * .9 + s) * 130;
  return <g transform={`translate(${knock} 0)`}>
    <rect width="1080" height="1920" fill={c.wall}/>
    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => <path key={k} d={`M0 ${300 + k * 140}H1080`} stroke={c.far} strokeWidth="6" opacity=".6"/>)}
    <rect x="300" y="520" width="480" height="900" fill="#020103"/>
    <rect x="300" y="520" width="480" height="900" fill={c.light} opacity={open * .55 * flicker(t, 4)}/>
    <g transform={`translate(330 540) skewY(${open * -14})`}>
      <rect width={panelW} height="860" fill={c.far} stroke={c.edge} strokeWidth="8"/>
      <rect x={panelW * .12} y="80" width={panelW * .76} height="300" fill="none" stroke={c.edge} strokeWidth="6" opacity=".7"/>
      <rect x={panelW * .12} y="470" width={panelW * .76} height="300" fill="none" stroke={c.edge} strokeWidth="6" opacity=".7"/>
      <g transform={`translate(${panelW - 48} 440) rotate(${Math.sin(t * 2) * 25 * (1 - p)})`}><rect x="-6" y="-6" width="40" height="12" rx="6" fill={c.accent}/></g>
    </g>
    <rect x="290" y="1418" width="500" height="12" fill={c.light} opacity={.6 * flicker(t, 2)}/>
    <ellipse cx={shadow} cy="1424" rx="50" ry="9" fill="#000"/>
    <rect x="270" y="500" width="540" height="940" fill="none" stroke={c.edge} strokeWidth="14"/>
  </g>;
}

function Radio({t, p, c, s}) {
  const needle = 320 + (Math.sin(t * 1.3 + s) * .5 + .5) * 400;
  const bars = Array.from({length: 18}, (_, i) => 20 + Math.abs(wave(t * 4 + i * .7, 1.5)) * 150);
  const pts = Array.from({length: 60}, (_, i) => `${250 + i * 10},${1180 + Math.sin(i * .6 + t * 9) * 30 * (0.4 + Math.abs(wave(t, 2)))}`).join(' ');
  const pulse = 1 + Math.max(0, Math.sin(t * 6)) * .05;
  return <g>
    <rect width="1080" height="1920" fill={c.wall}/>
    <path d="M0 1350 H1080 V1920 H0Z" fill={c.far}/>
    <path d="M60 1340 H1020 L1080 1400 H0Z" fill={c.edge} opacity=".4"/>
    <g transform={`translate(0 ${Math.sin(t * .8) * 6})`}>
      <rect x="180" y="700" width="720" height="640" rx="28" fill={c.bg} stroke={c.edge} strokeWidth="10"/>
      <path d={`M300 700 L${380 + Math.sin(t * .7) * 40} 330`} stroke={c.edge} strokeWidth="8"/>
      <rect x="240" y="760" width="600" height="110" fill="#1a1410" stroke={c.accent} strokeWidth="5"/>
      {Array.from({length: 30}, (_, i) => <path key={i} d={`M${256 + i * 19.5} 780v${i % 5 ? 22 : 44}`} stroke={c.accent} strokeWidth="3" opacity=".6"/>)}
      <rect x={needle} y="768" width="7" height="94" fill="#ff6a4a"/>
      <circle cx="350" cy="1010" r={95 * pulse} fill="#120d10" stroke={c.edge} strokeWidth="8"/>
      {[30, 55, 80].map(r => <circle key={r} cx="350" cy="1010" r={r * pulse} fill="none" stroke={c.edge} strokeWidth="3" opacity=".6"/>)}
      {bars.map((h, i) => <rect key={i} x={520 + i * 17} y={1080 - h} width="11" height={h} fill={c.accent} opacity={.45 + (h / 170) * .5}/>)}
      <polyline points={pts} fill="none" stroke={c.light} strokeWidth="4" opacity=".8"/>
      <circle cx="820" cy="1270" r="12" fill="#ff4b3a" opacity={Math.sin(t * 7) > 0 ? 1 : .2}/>
    </g>
  </g>;
}

function Stairs({t, p, c, s}) {
  const scroll = (t * 70 + s * 50) % 120;
  return <g>
    <rect width="1080" height="1920" fill={c.wall}/>
    {Array.from({length: 16}, (_, i) => {
      const y = 200 + i * 120 + scroll, k = (y - 200) / 1800, x0 = 260 - k * 220, x1 = 820 + k * 220;
      return <g key={i}><rect x={x0} y={y} width={x1 - x0} height="60" fill={c.far}/><rect x={x0} y={y + 60} width={x1 - x0} height="60" fill={c.bg}/>
        <path d={`M${x0} ${y}H${x1}`} stroke={c.edge} strokeWidth="4"/></g>;
    })}
    <path d={`M120 1920 L${330 + Math.sin(t) * 4} 200`} stroke={c.edge} strokeWidth="18"/>
    <path d={`M960 1920 L${750 + Math.sin(t) * 4} 200`} stroke={c.edge} strokeWidth="18"/>
    <rect x="0" y="0" width="1080" height="420" fill={c.bg} opacity=".85"/>
    <g opacity={ease(p * 1.4 - .3)} transform={`translate(540 ${420 - p * 60})`}>
      <path d="M-40 0 L-28 -170 Q0 -215 28 -170 L40 0Z" fill="#050308"/>
    </g>
    <circle cx="540" cy="420" r="18" fill={c.light} opacity={flicker(t, 5)}/>
  </g>;
}

function Window({t, p, c, s}) {
  const flash = Math.max(0, Math.sin(t * .9 + s) - .93) * 14;
  const passer = lerp(-200, 1280, ease(p));
  return <g>
    <rect width="1080" height="1920" fill={c.wall}/>
    <rect x="200" y="420" width="680" height="900" fill={c.far}/>
    <rect x="200" y="420" width="680" height="900" fill={c.light} opacity={Math.min(.85, flash)}/>
    <circle cx={700 - t * 6} cy="560" r="70" fill={c.fog} opacity=".75"/>
    {[0, 1, 2].map(k => <ellipse key={k} cx={(t * (20 + k * 9) + k * 300) % 1100 - 100} cy={520 + k * 70} rx="200" ry="40" fill={c.wall} opacity=".55"/>)}
    <path d={`M200 1320 Q${360 + Math.sin(t * .8) * 40} 1000 ${300 + Math.sin(t * .8) * 60} 700`} stroke="#040306" strokeWidth="22" fill="none"/>
    <g transform={`translate(${passer} 1000)`} opacity=".9"><path d="M-35 320 L-25 0 Q0 -40 25 0 L35 320Z" fill="#050308"/></g>
    {Array.from({length: 46}, (_, i) => {const x = 210 + hash(i + s) * 660, y = 420 + ((t * 900 + hash(i * 3) * 900) % 900);
      return <path key={i} d={`M${x} ${y} l-10 46`} stroke={c.fog} strokeWidth="2" opacity=".45"/>;})}
    <rect x="200" y="420" width="680" height="900" fill="none" stroke={c.edge} strokeWidth="22"/>
    <path d="M540 420V1320 M200 870H880" stroke={c.edge} strokeWidth="14"/>
    <path d={`M140 360 Q${200 + Math.sin(t * 1.1) * 40} 900 ${150 + Math.sin(t * 1.3) * 60} 1420 L60 1420 L60 360Z`} fill={c.bg} opacity=".95"/>
    <path d={`M940 360 Q${880 + Math.sin(t * 1.2 + 1) * 40} 900 ${930 + Math.sin(t * 1.4) * 60} 1420 L1020 1420 L1020 360Z`} fill={c.bg} opacity=".95"/>
  </g>;
}

function Figure({t, p, c, s}) {
  const breathe = 1 + Math.sin(t * 1.6) * .015;
  const scale = .7 + ease(p) * .55;
  const blink = (t * 1.3 + s) % 4 > 3.85 ? .1 : 1;
  return <g>
    <rect width="1080" height="1920" fill={c.bg}/>
    {[0, 1, 2, 3].map(k => <ellipse key={k} cx={((t * (25 + k * 12) + k * 270) % 1400) - 160} cy={900 + k * 160} rx="420" ry="90" fill={c.fog} opacity=".09"/>)}
    <g transform={`translate(540 1500) scale(${scale * breathe}) rotate(${Math.sin(t * .7) * 2.5})`}>
      <path d="M-150 0 L-110 -520 Q-160 -540 -190 -470 L-230 -260 M150 0 L110 -520 Q160 -540 190 -470 L230 -260" stroke="#030205" strokeWidth={26 + ease(p) * 10} fill="none"/>
      <path d="M-120 0 L-95 -560 Q-60 -640 0 -650 Q60 -640 95 -560 L120 0Z" fill="#030205"/>
      <g transform={`rotate(${Math.sin(t * .9) * 8} 0 -700)`}>
        <ellipse cx="0" cy="-720" rx="62" ry="80" fill="#030205"/>
        <ellipse cx="-22" cy="-730" rx="9" ry={7 * blink} fill={c.accent}/><ellipse cx="22" cy="-730" rx="9" ry={7 * blink} fill={c.accent}/>
      </g>
    </g>
    <rect width="1080" height="1920" fill={c.light} opacity={(1 - flicker(t, 7)) * .25}/>
  </g>;
}

function Bus({t, p, c, s}) {
  const shake = Math.sin(t * 13) * 3 + Math.sin(t * 7.1) * 2;
  const lights = Array.from({length: 4}, (_, i) => ((t * 520 + i * 470 + s * 90) % 1880) - 400);
  return <g transform={`translate(0 ${shake})`}>
    <rect width="1080" height="1920" fill={c.wall}/>
    <path d="M0 330 L380 760 H700 L1080 330Z" fill={c.far}/>
    {[0, 1].map(side => <g key={side}>
      {[0, 1, 2].map(k => {const x = side ? 720 + k * 120 : 180 - k * 120 + 120, w = 90 + k * 40;
        return <g key={k}><rect x={side ? x : x - w} y={520 - k * 90} width={w} height={300 + k * 100} fill="#081017" stroke={c.edge} strokeWidth="5"/>
          {lights.map((lx, j) => <rect key={j} x={side ? x + ((lx / 1880) * w) : x - w + ((lx / 1880) * w)} y={520 - k * 90} width="18" height={300 + k * 100} fill={c.light} opacity=".22"/>)}</g>;})}
    </g>)}
    <path d="M380 760 L120 1920 H960 L700 760Z" fill={c.bg}/>
    {[0, 1, 2, 3, 4].map(k => {const d = 1 / (1 + k * .55), y = 760 + 1160 * d, w = 300 * d, h = 260 * d;
      return [-1, 1].map(side => <g key={k + '' + side}>
        <path d={`M${540 + side * (80 + 360 * d)} ${y} v${-h} q0 ${-30 * d} ${side * w * .15} ${-30 * d} h${side * w * .7} q${side * w * .15} 0 ${side * w * .15} ${30 * d} v${h}Z`}
          fill={c.far} stroke={c.edge} strokeWidth={4 * d}/></g>);})}
    {[0, 1, 2, 3, 4].map(k => {const x = 300 + k * 120, a = Math.sin(t * 2.2 + k * .6) * 14;
      return <g key={k} transform={`translate(${x} 380) rotate(${a})`}><path d="M0 0V90" stroke={c.edge} strokeWidth="4"/><circle cx="0" cy="110" r="20" fill="none" stroke={c.accent} strokeWidth="6"/></g>;})}
    <g transform="translate(540 820)"><path d="M-70 0 Q-60 -110 0 -120 Q60 -110 70 0Z" fill="#020407"/><circle cx="0" cy="-150" r="38" fill="#020407"/></g>
    <rect x="380" y="640" width="320" height="120" fill={c.light} opacity={.08 + Math.max(0, Math.sin(t * 3)) * .06}/>
  </g>;
}

function Street({t, p, c, s}) {
  const posts = Array.from({length: 5}, (_, i) => ((i * 300 - t * 240 + s * 40) % 1500 + 1500) % 1500 - 200);
  const head = ease(p);
  return <g>
    <rect width="1080" height="1920" fill={c.bg}/>
    {Array.from({length: 9}, (_, i) => {const x = ((i * 150 - t * 30) % 1350 + 1350) % 1350 - 150, h = 260 + hash(i + 3) * 360;
      return <g key={i}><rect x={x} y={1050 - h} width="140" height={h} fill={c.far}/>
        {[0, 1, 2].map(r => <rect key={r} x={x + 25 + r * 35} y={1080 - h + 40} width="18" height="26" fill={c.light} opacity={hash(i * 7 + r) > .6 ? .6 * flicker(t, i + r) : .05}/>)}</g>;})}
    <path d="M0 1050 H1080 V1920 H0Z" fill={c.wall}/>
    {Array.from({length: 8}, (_, i) => {const y = 1060 + ((i * 120 + t * 260) % 960); const w = 8 + (y - 1050) * .06;
      return <rect key={i} x={540 - w / 2} y={y} width={w} height={20 + (y - 1050) * .1} fill={c.accent} opacity=".7"/>;})}
    {posts.map((x, i) => <g key={i}><path d={`M${x} 1500 V700 H${x + 70}`} stroke="#020306" strokeWidth="14" fill="none"/>
      <ellipse cx={x + 70} cy="710" rx="24" ry="10" fill={c.light} opacity={flicker(t, i)}/>
      <path d={`M${x + 50} 715 L${x - 80} 1500 H${x + 220}Z`} fill={c.light} opacity=".06"/></g>)}
    <g opacity={.25 + head * .75} transform={`translate(540 ${1130 + head * 60}) scale(${.3 + head * .9})`}>
      <path d="M-170 60 V-20 Q-150 -90 -90 -100 H90 Q150 -90 170 -20 V60Z" fill="#020306"/>
      <ellipse cx="-110" cy="0" rx="34" ry="20" fill={c.light}/><ellipse cx="110" cy="0" rx="34" ry="20" fill={c.light}/>
      <path d="M-140 10 L-520 700 H-60Z M140 10 L520 700 H60Z" fill={c.light} opacity=".1"/></g>
    <rect width="1080" height="1920" fill={c.fog} opacity=".06"/>
  </g>;
}

function House({t, p, c, s}) {
  const lit = k => (Math.floor(t * .8 + k * 1.7 + s) % 4) === 0;
  return <g>
    <rect width="1080" height="1920" fill={c.bg}/>
    <circle cx={260 + t * 4} cy="380" r="90" fill={c.fog} opacity=".8"/>
    {[0, 1].map(k => <ellipse key={k} cx={((t * (18 + k * 10) + k * 500) % 1400) - 200} cy={330 + k * 90} rx="260" ry="45" fill={c.far} opacity=".8"/>)}
    <path d="M190 1400 V820 L540 520 L890 820 V1400Z" fill={c.far} stroke={c.edge} strokeWidth="6"/>
    {[[280, 900], [700, 900], [280, 1130], [700, 1130]].map(([x, y], k) =>
      <rect key={k} x={x} y={y} width="110" height="140" fill={lit(k) ? c.light : '#06040a'} opacity={lit(k) ? .85 * flicker(t, k) : 1} stroke={c.edge} strokeWidth="5"/>)}
    <rect x="480" y="1150" width="120" height="250" fill="#020103" stroke={c.edge} strokeWidth="6"/>
    <rect x="480" y="1150" width={20 + ease(p) * 50} height="250" fill={c.light} opacity=".35"/>
    <path d={`M850 1500 Q${830 + Math.sin(t) * 30} 1100 ${880 + Math.sin(t * 1.1) * 50} 760`} stroke="#020103" strokeWidth="30" fill="none"/>
    <path d="M0 1400 H1080 V1920 H0Z" fill={c.wall}/>
    {Array.from({length: 14}, (_, i) => {const x = ((i * 90 - t * 12) % 1260 + 1260) % 1260 - 90; return <path key={i} d={`M${x} 1560 V1440 l20 -30 l20 30 V1560`} fill="#020103"/>;})}
  </g>;
}

function Basement({t, p, c, s}) {
  const swing = Math.sin(t * 1.4 + s) * 22;
  const bx = 540 + Math.sin(swing * Math.PI / 180) * 420;
  return <g>
    <rect width="1080" height="1920" fill={c.bg}/>
    <path d={`M${bx} 820 L${bx - 520} 1920 H${bx + 520}Z`} fill={c.light} opacity={.13 * flicker(t, 3)}/>
    {[0, 1, 2, 3].map(k => <g key={k}><rect x="80" y={900 + k * 180} width="260" height="14" fill={c.edge}/>
      {[0, 1, 2].map(j => <rect key={j} x={100 + j * 80} y={840 + k * 180} width="46" height="60" rx="8" fill={c.wall} opacity=".9"/>)}</g>)}
    <g transform={`translate(840 ${700})`}>{Array.from({length: 7}, (_, i) => <rect key={i} x={-i * 40} y={i * 90} width="240" height="22" fill={c.wall}/>)}</g>
    <rect x="760" y="420" width="200" height="200" fill={c.light} opacity={.2 + (p > .6 ? .5 : 0)}/>
    <path d={`M540 0 L${bx} 790`} stroke="#000" strokeWidth="4"/>
    <circle cx={bx} cy="810" r="26" fill={c.light} opacity={flicker(t, 3)}/>
    <ellipse cx={1080 - bx * .6} cy="1500" rx="140" ry="380" fill="#000" opacity=".45"/>
    <circle cx="300" cy={700 + ((t * 300) % 900)} r="6" fill={c.fog} opacity=".7"/>
  </g>;
}

function Mirror({t, p, c, s}) {
  const lag = Math.sin((t - .6) * 1.1) * 30, me = Math.sin(t * 1.1) * 30;
  const crack = ease(p * 1.2);
  return <g>
    <rect width="1080" height="1920" fill={c.wall}/>
    {Array.from({length: 12}, (_, i) => <path key={i} d={`M0 ${i * 170}H1080`} stroke={c.far} strokeWidth="5"/>)}
    <rect x="240" y="420" width="600" height="900" rx="30" fill={c.far} stroke={c.edge} strokeWidth="14"/>
    <g opacity=".9"><path d={`M${470 + lag} 1320 L${490 + lag} 1000 Q${540 + lag} 930 ${590 + lag} 1000 L${610 + lag} 1320Z`} fill="#050308"/>
      <circle cx={540 + lag} cy="900" r="60" fill="#050308"/></g>
    <path d={`M${540 + me} 1920 L${560 + me} 1500 Q${600 + me} 1420 ${640 + me} 1500 L${660 + me} 1920Z`} fill="#000" opacity=".95"/>
    <path d={`M560 520 l40 ${120 * crack} l-50 ${90 * crack} l70 ${140 * crack} M600 640 l${80 * crack} ${40 * crack} M550 730 l${-90 * crack} ${70 * crack}`} stroke={c.fog} strokeWidth="4" fill="none" opacity={crack}/>
    <rect x="240" y="420" width="600" height="900" rx="30" fill={c.light} opacity={(1 - flicker(t, 11)) * .4}/>
    <rect x="200" y="1360" width="680" height="60" fill={c.edge}/>
  </g>;
}

function Forest({t, p, c, s}) {
  const layer = (n, speed, y, h, w, col, seed) => Array.from({length: n}, (_, i) => {
    const x = ((i * (1300 / n) - t * speed + seed) % 1300 + 1300) % 1300 - 110, hh = h * (.8 + hash(i + seed) * .4);
    return <path key={i} d={`M${x} ${y} L${x + w / 2} ${y - hh} L${x + w} ${y}Z`} fill={col}/>;});
  const beam = Math.sin(t * .8 + s) * 35;
  return <g>
    <rect width="1080" height="1920" fill={c.bg}/>
    <circle cx="760" cy="360" r="80" fill={c.fog} opacity=".7"/>
    {layer(9, 8, 1100, 520, 180, c.far, 7)}
    <rect x="0" y="900" width="1080" height="300" fill={c.fog} opacity=".08"/>
    {layer(7, 20, 1400, 760, 240, c.wall, 31)}
    <path d={`M540 1700 L${540 + Math.sin(beam * Math.PI / 180) * 900 - 160} 900 H${540 + Math.sin(beam * Math.PI / 180) * 900 + 160}Z`} fill={c.light} opacity=".12"/>
    {Array.from({length: 6}, (_, i) => {const on = Math.sin(t * 2 + i * 2.3) > .6; return on && <g key={i}>
      <circle cx={150 + hash(i + 2) * 780} cy={1000 + hash(i + 9) * 300} r="5" fill={c.accent}/><circle cx={168 + hash(i + 2) * 780} cy={1000 + hash(i + 9) * 300} r="5" fill={c.accent}/></g>;})}
    {layer(5, 45, 1920, 1100, 360, '#010302', 53)}
  </g>;
}

function Phone({t, p, c, s}) {
  const buzz = Math.sin(t * 40) * (Math.sin(t * 1.3 + s) > .7 ? 6 : 0);
  const shown = Math.floor(ease(p) * 5) + 1;
  return <g>
    <rect width="1080" height="1920" fill={c.bg}/>
    <ellipse cx="540" cy="1000" rx="520" ry="700" fill={c.light} opacity=".08"/>
    <g transform={`translate(${280 + buzz} 420) rotate(${-4 + Math.sin(t * .6) * 2})`}>
      <rect width="520" height="1020" rx="60" fill="#050608" stroke={c.edge} strokeWidth="10"/>
      <rect x="28" y="80" width="464" height="860" rx="20" fill={c.far}/>
      {Array.from({length: shown}, (_, i) => {const mine = i % 2; const w = 180 + hash(i + s) * 180;
        return <rect key={i} x={mine ? 470 - w : 50} y={120 + i * 140} width={w} height="90" rx="26" fill={mine ? c.accent : c.wall} opacity=".9"/>;})}
      <g transform={`translate(70 ${130 + shown * 140})`}>{[0, 1, 2].map(i => <circle key={i} cx={i * 30} cy="20" r="9" fill={c.fog} opacity={.3 + Math.max(0, Math.sin(t * 6 - i)) * .7}/>)}</g>
      <rect x="380" y="30" width="70" height="26" rx="6" fill="none" stroke={c.fog} strokeWidth="3"/><rect x="384" y="34" width={12 + Math.max(0, 1 - p) * 40} height="18" fill="#ff5a4a"/>
    </g>
    <path d="M200 1500 Q300 1350 420 1420 L520 1920 H160Z" fill="#020203"/>
  </g>;
}

const SCENES = {corridor: Corridor, door: Door, radio: Radio, stairs: Stairs, window: Window, figure: Figure,
  bus: Bus, street: Street, house: House, basement: Basement, mirror: Mirror, forest: Forest, phone: Phone};

// Cada bloque recibe un plano distinto (acercamiento, alejamiento, paneo, inclinación) para que nada se repita.
function camera(i, p) {
  const r = hash(i * 13 + 5), kind = Math.floor(r * 4);
  const k = ease(p);
  if (kind === 0) return {z: lerp(1.02, 1.2, k), x: 0, y: lerp(0, -40, k), a: 0};
  if (kind === 1) return {z: lerp(1.22, 1.04, k), x: 0, y: 0, a: 0};
  if (kind === 2) return {z: 1.12, x: lerp(-70, 70, k) * (hash(i) > .5 ? 1 : -1), y: 0, a: 0};
  return {z: lerp(1.06, 1.16, k), x: 0, y: 0, a: lerp(-2.5, 2.5, k) * (hash(i + 3) > .5 ? 1 : -1)};
}

function Shot({beat, index, t, c, opacity = 1}) {
  const Scene = SCENES[beat.scene] || Corridor;
  const span = Math.max(.5, beat.end - beat.start), local = t - beat.start, p = Math.min(1, Math.max(0, local / span));
  const cam = camera(index, p);
  return <svg viewBox="0 0 1080 1920" width="1080" height="1920" style={{position: 'absolute', inset: 0, opacity}}>
    <g transform={`translate(540 960) rotate(${cam.a}) scale(${cam.z}) translate(${-540 + cam.x} ${-960 + cam.y})`}>
      <Scene t={t} p={p} c={c} s={index * 1.7}/>
    </g>
  </svg>;
}

function Atmosphere({t, c}) {
  const motes = Array.from({length: 34}, (_, i) => {
    const x = (hash(i) * 1080 + Math.sin(t * .3 + i) * 40 + t * 8 * (hash(i + 7) - .5)) % 1080;
    const y = ((hash(i + 11) * 1920 - t * (12 + hash(i + 5) * 22)) % 1920 + 1920) % 1920;
    return <circle key={i} cx={x} cy={y} r={1.5 + hash(i + 2) * 3} fill={c.fog} opacity={.15 + hash(i + 4) * .35}/>;
  });
  return <svg viewBox="0 0 1080 1920" width="1080" height="1920" style={{position: 'absolute', inset: 0}}>
    <defs><radialGradient id="vig"><stop offset=".35" stopColor="#000" stopOpacity="0"/><stop offset="1" stopColor="#000" stopOpacity=".92"/></radialGradient></defs>
    {[0, 1].map(k => <ellipse key={k} cx={((t * (30 + k * 20) + k * 600) % 1700) - 300} cy={1300 + k * 260} rx="700" ry="120" fill={c.fog} opacity=".07"/>)}
    {motes}
    <rect width="1080" height="1920" fill="url(#vig)"/>
  </svg>;
}

function Subtitle({beat, t, c}) {
  const words = beat.text.split(' ');
  const span = Math.max(.4, beat.end - beat.start);
  const shown = Math.min(words.length, Math.ceil(((t - beat.start) / span) * words.length * 1.35) + 1);
  return <div style={{position: 'absolute', bottom: 360, left: 86, right: 86, textAlign: 'center', fontSize: 56, lineHeight: 1.2, fontWeight: 800, color: '#fff3e6', textShadow: '0 4px 6px #000, 0 0 18px #000'}}>
    {words.map((w, i) => <span key={i} style={{opacity: i < shown ? 1 : 0, color: i === shown - 1 ? c.text : '#fff3e6', marginRight: 14, display: 'inline-block',
      transform: `translateY(${i === shown - 1 ? 4 : 0}px)`}}>{w}</span>)}
  </div>;
}

function Episode({episode, voice, series}) {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const info = typeof series === 'string' ? {title: series, id: 'turno-de-medianoche'} : (series || {});
  const c = PALETTES[info.id] || PALETTES['turno-de-medianoche'];
  const caps = voice.captions;
  let idx = caps.findIndex(b => t >= b.start && t < b.end);
  if (idx < 0) idx = Math.max(0, caps.filter(b => t >= b.start).length - 1);
  const beat = caps[idx];
  const prev = idx > 0 ? caps[idx - 1] : null;
  const fade = prev ? Math.min(1, (t - beat.start) / .45) : 1;
  const cut = prev && t - beat.start < .1 && beat.scene !== prev.scene;
  const hook = t < 2.2;
  return <AbsoluteFill style={{background: c.bg, fontFamily: 'sans-serif', overflow: 'hidden'}}>
    {!!voice.src && <Audio src={voice.src}/>}
    {prev && fade < 1 && <Shot beat={prev} index={idx - 1} t={t} c={c} opacity={1 - fade}/>}
    <Shot beat={beat} index={idx} t={t} c={c} opacity={fade}/>
    <Atmosphere t={t} c={c}/>
    {cut && <AbsoluteFill style={{background: c.light, opacity: .35, transform: 'translateX(10px)'}}/>}
    <AbsoluteFill style={{background: 'repeating-linear-gradient(0deg,#00000022,#00000022 2px,transparent 2px,transparent 6px)'}}/>
    <div style={{position: 'absolute', top: 108, left: 86, right: 86, display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${c.edge}`, paddingTop: 17,
      color: c.accent, fontSize: 23, fontFamily: 'monospace', fontWeight: 700, letterSpacing: 4}}><span>LA CRIPTA</span><span>FICCIÓN</span></div>
    <div style={{position: 'absolute', top: 182, left: 86, right: 86, color: c.fog, fontSize: 25, letterSpacing: 4, textTransform: 'uppercase', fontFamily: 'monospace'}}>
      {info.title} / EP {String(episode.chapter || episode.number).padStart(2, '0')}</div>
    {hook && <div style={{position: 'absolute', top: 300, left: 86, right: 86, fontWeight: 900, textTransform: 'uppercase', fontSize: 84, lineHeight: 1.04, color: c.text,
      textShadow: '5px 5px #000', opacity: Math.min(1, t * 5, (2.2 - t) * 4), transform: `scale(${1 + Math.max(0, .3 - t) * .4})`}}>{episode.hook}</div>}
    {!!beat && !hook && <Subtitle beat={beat} t={t} c={c}/>}
    <div style={{position: 'absolute', left: 86, right: 86, bottom: 247, height: 3, background: '#ffffff22'}}>
      <div style={{height: 3, width: `${Math.min(100, t / voice.duration * 100)}%`, background: c.accent}}/></div>
  </AbsoluteFill>;
}

const defaults = {episode: {number: 1, title: 'Prueba', hook: 'La radio dijo mi nombre.'}, series: {title: 'Turno de medianoche', id: 'turno-de-medianoche'},
  voice: {duration: 2, captions: [{text: 'La radio dijo mi nombre.', start: 0, end: 2, scene: 'radio'}]}};
function Root() {
  return <Composition id="LaCripta" component={Episode} width={1080} height={1920} fps={30}
    durationInFrames={60} defaultProps={defaults}
    calculateMetadata={({props}) => ({durationInFrames: Math.ceil(props.voice.duration * 30)})}/>;
}
registerRoot(Root);
