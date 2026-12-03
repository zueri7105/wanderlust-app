import React, { useMemo, useRef, useState } from 'react';
import type { CountryGeoCollection } from '../data/countriesGeo';

/** Original SVG map renderer using the Equal Earth equal-area projection.
 * Geographic outlines are bundled Natural Earth 110m public-domain data.
 * No paid tiles, third-party map artwork or external map requests.
 */
const A1=1.340264, A2=-0.081106, A3=0.000893, A4=0.003796;
const M=Math.sqrt(3)/2;
const RAD=Math.PI/180;
const project=(lon:number,lat:number):[number,number]=>{
  const phi=Math.max(-90,Math.min(90,lat))*RAD;
  const theta=Math.asin(M*Math.sin(phi));
  const t2=theta*theta,t6=t2*t2*t2;
  const den=3*(A1+3*A2*t2+7*A3*t6+9*A4*t6*t2);
  const x=2*Math.sqrt(3)*(lon*RAD)*Math.cos(theta)/den;
  const y=A1*theta+A2*theta*t2+A3*theta*t6+A4*theta*t6*t2;
  return [500+x*79,252-y*104];
};
const ringPath=(ring:number[][])=>{
  // Close each polygon separately; the supplied Natural Earth dataset already
  // separates geometries crossing the antimeridian.
  return ring.map(([lon,lat],i)=>{
    const [x,y]=project(lon,lat);
    return `${i?'L':'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join(' ')+' Z';
};
const featurePath=(f:CountryGeoCollection['features'][number])=>{
  const g=f.geometry;
  const polygons=g.type==='Polygon'?[g.coordinates as number[][][]]:g.coordinates as number[][][][];
  return polygons.map(poly=>poly.map(ringPath).join(' ')).join(' ');
};
type Location={id:string;lat:number;lng:number;label:string;color:string;onSelect:()=>void};
type Props={countries:CountryGeoCollection;countryStyle:(feature:{properties:{name:string}})=>{fillColor:string;fillOpacity:number;color:string;weight:number;opacity?:number};locations:Location[];microstates:{key:string;lat:number;lng:number;color:string}[]};
export const WanderlustEqualEarthMap:React.FC<Props>=({countries,countryStyle,locations,microstates})=>{
  const [zoom,setZoom]=useState(1);
  const [pan,setPan]=useState({x:0,y:0});
  const [active,setActive]=useState<string|null>(null);
  const drag=useRef<{x:number;y:number;px:number;py:number}|null>(null);
  const paths=useMemo(()=>countries.features.map(f=>({name:f.properties.name,path:featurePath(f)})),[countries]);
  const zoomBy=(factor:number)=>setZoom(v=>Math.max(1,Math.min(7,v*factor)));
  return <div className="relative w-full h-full overflow-hidden bg-[#b9e2e8] dark:bg-[#101c34]" aria-label="Interactive Equal Earth travel footprint map">
    <svg viewBox="0 0 1000 510" preserveAspectRatio="xMidYMid meet" className="w-full h-full touch-none cursor-grab active:cursor-grabbing" role="img" aria-label="Equal-area world map with visited destinations"
      onWheel={e=>{e.preventDefault();zoomBy(e.deltaY<0?1.16:1/1.16);}}
      onPointerDown={e=>{drag.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};e.currentTarget.setPointerCapture(e.pointerId);}}
      onPointerMove={e=>{if(!drag.current)return;const r=e.currentTarget.getBoundingClientRect();setPan({x:drag.current.px+(e.clientX-drag.current.x)*1000/r.width,y:drag.current.py+(e.clientY-drag.current.y)*510/r.height});}}
      onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>
      <defs><clipPath id="wl-equal-earth-clip"><ellipse cx="500" cy="252" rx="489" ry="239"/></clipPath></defs>
      <ellipse cx="500" cy="252" rx="489" ry="239" fill="#b9e2e8" className="dark:fill-[#172a46]" stroke="#87c3cd" strokeWidth="1.5"/>
      <g clipPath="url(#wl-equal-earth-clip)">
        <g transform={`translate(${500+pan.x} ${252+pan.y}) scale(${zoom}) translate(-500 -252)`}>
          {[-120,-60,0,60,120].map(lon=><path key={lon} d={Array.from({length:85},(_,i)=>{const [x,y]=project(lon,-84+i*2);return `${i?'L':'M'}${x} ${y}`;}).join(' ')} fill="none" stroke="#7ab5c4" strokeOpacity=".23" strokeWidth=".7"/>)}
          {[-60,-30,0,30,60].map(lat=><path key={lat} d={Array.from({length:181},(_,i)=>{const [x,y]=project(-180+i*2,lat);return `${i?'L':'M'}${x} ${y}`;}).join(' ')} fill="none" stroke="#7ab5c4" strokeOpacity=".23" strokeWidth=".7"/>)}
          {paths.map(f=>{const style=countryStyle({properties:{name:f.name}});const visited=style.fillOpacity>0;return <path key={f.name} d={f.path} fill={visited?style.fillColor:'#fff9ed'} fillOpacity={visited?Math.max(.58,style.fillOpacity):1} stroke={visited?style.color:'#a2bfc5'} strokeWidth={visited?1.15:.55} strokeLinejoin="round" className={visited?'cursor-pointer':''}><title>{f.name}{visited?' · travel record':''}</title></path>;})}
          {microstates.map(d=>{const [x,y]=project(d.lng,d.lat);return <circle key={d.key} cx={x} cy={y} r={3.4/Math.sqrt(zoom)} fill={d.color} stroke="white" strokeWidth={1/zoom}><title>{d.key}</title></circle>;})}
          {locations.map(d=>{const [x,y]=project(d.lng,d.lat);return <g key={d.id} onPointerDown={e=>e.stopPropagation()} onClick={()=>{setActive(d.id);d.onSelect();}} className="cursor-pointer" role="button" aria-label={d.label}>
            <circle cx={x} cy={y} r={11/zoom} fill="transparent"/><circle cx={x} cy={y} r={5.1/zoom} fill={d.color} stroke="white" strokeWidth={2/zoom}/><circle cx={x} cy={y} r={1.6/zoom} fill="white"/>
            <title>{d.label}</title>
            {active===d.id&&<text x={x} y={y-10/zoom} fontSize={12/zoom} textAnchor="middle" fill="#132b45" stroke="white" strokeWidth={3/zoom} paintOrder="stroke" fontWeight="700">{d.label}</text>}
          </g>;})}
        </g>
      </g>
    </svg>
    <div className="absolute top-3 left-3 rounded-xl bg-white/90 dark:bg-[#101c34]/90 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-sm">WanderLust · Equal Earth</div>
    <div className="absolute bottom-3 right-3 flex gap-1"><button type="button" onClick={()=>zoomBy(1.35)} className="bg-white/95 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg px-3 py-2 shadow" aria-label="Zoom in">+</button><button type="button" onClick={()=>zoomBy(1/1.35)} className="bg-white/95 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg px-3 py-2 shadow" aria-label="Zoom out">−</button><button type="button" onClick={()=>{setZoom(1);setPan({x:0,y:0});}} className="bg-white/95 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg px-2 py-2 text-xs shadow">Reset</button></div>
    <div className="absolute bottom-2 left-3 text-[9px] text-slate-700 dark:text-slate-300 bg-white/75 dark:bg-slate-900/75 px-2 py-1 rounded">Natural Earth 110m · public domain · Equal Earth projection</div>
  </div>;
};
