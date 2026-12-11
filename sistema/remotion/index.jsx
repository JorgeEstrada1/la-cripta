import React from 'react';
import {AbsoluteFill, Audio, Composition, registerRoot, useCurrentFrame, useVideoConfig} from 'remotion';

const P = {black:'#100c18',deep:'#181123',violet:'#403050',edge:'#9a6f87',gold:'#eac087',rust:'#89586b',fog:'#cbb5c8'};
const px = {left:86,right:170};

function Room({scene,t}) {
  const horizon=590;
  const sweep=480+Math.sin(t*.65)*228;
  const contrasts={
    corridor:'#533a61', door:'#674650', radio:'#654554',
    stairs:'#3e4b58',window:'#4d406a',figure:'#593a57',
  };
  const light=contrasts[scene]||contrasts.corridor;
  return <svg viewBox="0 0 1080 1920" width="1080" height="1920">
    <defs>
      <pattern id="brick" width="152" height="66" patternUnits="userSpaceOnUse">
        <path d="M0 0 H152 M0 33H152 M76 0V33 M0 33V66" fill="none" stroke="#bd9aa5" strokeWidth="2" opacity=".32"/>
      </pattern>
      <radialGradient id="spot">
        <stop stopColor="#ffe0a3" stopOpacity=".70"/><stop offset=".43" stopColor="#c28d73" stopOpacity=".21"/><stop offset="1" stopColor="#c28d73" stopOpacity="0"/>
      </radialGradient>
      <radialGradient id="vignette">
        <stop offset=".32" stopColor="#090611" stopOpacity="0"/><stop offset="1" stopColor="#090611" stopOpacity=".94"/>
      </radialGradient>
    </defs>
    <rect width="1080" height="1920" fill={P.black}/>
    <g transform={`translate(${Math.round(Math.sin(t*.27)*14)} 0)`}>
      <rect x="0" y="375" width="1080" height="1055" fill={light}/>
      <rect x="0" y="375" width="1080" height="1055" fill="url(#brick)"/>
      <path d="M0 230L380 545V1220L0 1560Z M1080 230L700 545V1220L1080 1560Z" fill={P.black} opacity=".85"/>
      <path d={`M0 1550L385 1130H700L1080 1550V1920H0Z`} fill="#161120"/>
      {[0,1,2,3,4,5].map((k)=><path key={k} d={`M${k*240-60} 1760L${385+k*60} 1130`} stroke={P.violet} fill="none" strokeWidth="4"/>)}
      {[0,1,2,3,4].map(k=><path key={k} d={`M0 ${1220+k*k*40}H1080`} stroke={P.violet} fill="none" strokeWidth="3"/>)}
      <ellipse cx={sweep} cy={horizon+220+Math.cos(t*.8)*118} rx="484" ry="475" fill="url(#spot)"/>
      {(scene==='corridor'||scene==='door'||scene==='figure')&&<g>
        <path d="M365 1160V638Q365 523 480 523H591Q706 523 706 638V1160Z" fill={P.black} stroke={P.edge} strokeWidth="8"/>
        <path d="M394 1154V640Q394 552 482 552H590Q676 552 676 640V1154Z" fill={scene==='figure'?'#0a0812':'#292035'} stroke={P.violet} strokeWidth="9"/>
        <path d="M438 661H630V782H438Z M438 856H630V1080H438Z" fill="none" stroke="#503952" strokeWidth="8"/>
        <circle cx="611" cy="826" r="10" fill={P.gold}/>
        {scene==='door'&&<path d="M583 1156L655 1170L693 1170L673 1187L645 1182L589 1171Z" fill={P.gold}/>}
      </g>}
      {scene==='radio'&&<g>
        <path d="M133 1046H940L1018 1109H56Z M75 1134H1009V1180H75Z" fill="#4a2a41"/>
        <path d="M257 733H801L833 766V1041H227V766Z" fill="#252033" stroke={P.edge} strokeWidth="8"/>
        <path d="M480 735L655 493" stroke="#b998a0" strokeWidth="10"/>
        <rect x="268" y="797" width="468" height="91" fill="#211422" stroke="#b17d83" strokeWidth="7"/>
        <rect x="281" y="810" width="442" height="65" fill="#6c513e"/>
        {Array.from({length:23},(_,i)=><path key={i} d={`M${295+18*i} 818v${i%4===0?35:18}`} stroke={P.gold} strokeWidth="3" opacity=".63"/>)}
        <path d={`M${320+(Math.sin(t*3)+1)*155} 820v44`} stroke="#ffe7a1" strokeWidth="6"/>
        {[947,962,977,992].map(y=><path key={y} d={`M285 ${y}H596`} stroke={P.rust} strokeWidth="7"/>)}
        <circle cx="719" cy="961" r="44" fill="#654a55" stroke="#947083" strokeWidth="8"/>
        <circle cx="719" cy="961" r="10" fill={P.gold}/>
      </g>}
      {scene==='stairs'&&<g>
        {Array.from({length:10},(_,i)=>{
          const y=1170-i*58,left=110+i*38,right=970-i*40;
          return <path key={i} d={`M${left} ${y}H${right}L${right+40} ${y+57}H${left-40}Z`} fill={i%2?'#33243d':'#422b49'} stroke={P.edge} strokeWidth="4"/>;
        })}
        <path d="M430 649V498H635V649Z" fill="#130e1b" stroke={P.rust} strokeWidth="8"/>
      </g>}
      {scene==='window'&&<g>
        <path d="M315 1058V636Q530 408 756 636V1058Z" fill="#221b3b" stroke={P.edge} strokeWidth="12"/>
        <circle cx="550" cy="700" r="92" fill={P.gold}/><circle cx="588" cy="676" r="75" fill="#221b3b"/>
        <path d="M535 540V1055M320 820H749" stroke={P.rust} strokeWidth="13"/>
      </g>}
      {scene==='figure'&&<g transform={`translate(${Math.sin(t)*12} 0)`}>
        <path d="M437 1145L467 800L503 749L494 681L515 644H559L584 680L574 753L615 800L668 1145Z" fill="#110b18"/>
        <path d="M521 696h9m20 0h9" stroke={P.gold} strokeWidth="4"/>
      </g>}
      <rect width="1080" height="1920" fill="url(#vignette)"/>
    </g>
  </svg>;
}

function Episode({episode,voice,series}) {
  const frame=useCurrentFrame();
  const {fps}=useVideoConfig();
  const t=frame/fps;
  const active=voice.captions.find(b=>t>=b.start&&t<b.end);
  const beat=active ?? voice.captions.filter(b=>t>=b.start).at(-1) ?? voice.captions[0];
  const hook=t<2;
  const glitch=frame%287===0||frame%287===1;
  return <AbsoluteFill style={{background:P.black,color:'#f2dfd4',fontFamily:'sans-serif'}}>
    {!!voice.src&&<Audio src={voice.src}/>}
    <AbsoluteFill style={{transform:glitch?'translateX(6px)':'none'}}><Room scene={beat?.scene} t={t}/></AbsoluteFill>
    <AbsoluteFill style={{pointerEvents:'none',background:'repeating-linear-gradient(0deg, #09021127, #09021127 2px, transparent 2px, transparent 8px)'}}/>
    <div style={{position:'absolute',top:108,left:px.left,right:px.right,display:'flex',justifyContent:'space-between',alignItems:'center',borderTop:'2px solid #946980',paddingTop:17,color:P.gold,fontSize:23,fontFamily:'monospace',fontWeight:700,letterSpacing:4}}><span>LA CRIPTA</span><span>FICCIÓN</span></div>
    <div style={{position:'absolute',top:182,left:px.left,right:px.right,color:P.fog,fontSize:25,letterSpacing:4,textTransform:'uppercase',fontFamily:'monospace'}}>{series} / EP {String(episode.number).padStart(2,'0')}</div>
    {hook&&<div style={{position:'absolute',top:305,left:px.left,right:px.right,fontWeight:800,textTransform:'uppercase',fontSize:82,lineHeight:1.05,color:'#f2d8b0',textShadow:'5px 5px #422745',transform:`translateY(${Math.round(Math.max(0,1-t*6)*12)}px)`}}>{episode.hook}</div>}
    {!!active&&<div style={{position:'absolute',bottom:365,left:px.left,right:px.right,textAlign:'center',fontSize:53,lineHeight:1.17,fontWeight:750,textShadow:'0 3px 2px #090611'}}>
      <span style={{background:'#100c18d9',padding:'10px 19px',boxDecorationBreak:'clone',borderBottom:'2px solid #b88a76'}}>{active.text}</span>
    </div>}
    <div style={{position:'absolute',left:px.left,right:px.right,bottom:247,height:2,background:'#73536c'}}><div style={{height:2,width:`${Math.min(100,t/voice.duration*100)}%`,background:P.gold}}/></div>
  </AbsoluteFill>;
}

const defaults={episode:{number:1,title:'La radio sin cable',hook:'La radio dijo mi nombre.'},series:'Turno de medianoche',voice:{duration:2,captions:[{text:'La radio dijo mi nombre.',start:0,end:2,scene:'radio'}]}};
function Root(){
  return <Composition id="LaCripta" component={Episode} width={1080} height={1920} fps={30}
    durationInFrames={60} defaultProps={defaults}
    calculateMetadata={({props})=>({durationInFrames:Math.ceil(props.voice.duration*30)})}/>;
}
registerRoot(Root);
