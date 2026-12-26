const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const html = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
const code = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
function setup({position=true}={}) {
  class El {
    constructor(tag='DIV') {
      this.tagName=tag.toUpperCase(); this.hidden=false; this.children=[]; this.style={setProperty(){}};
      const set=new Set(); this.classList={add:k=>set.add(k),remove:k=>set.delete(k),contains:k=>set.has(k),toggle:(k,v)=>(v??!set.has(k))?(set.add(k),true):(set.delete(k),false)};
      this.attrs={};this.events={};this.dataset={}; this.value='';this.textContent='';
    }
    appendChild(n){this.children.push(n);return n} append(...nodes){this.children.push(...nodes)} replaceChildren(){this.children=[]}
    addEventListener(k,f){(this.events[k]??=[]).push(f)} setAttribute(k,v){this.attrs[k]=v} blur(){} select(){}
    get innerHTML(){return ''} set innerHTML(v){this.children=[]} getBoundingClientRect(){return {bottom:58,left:10,width:250}}
  }
  const ids={}; for(const m of html.matchAll(/<([a-z0-9]+)[^>]*\bid="([^"]+)"[^>]*>/gi)){ids[m[2]]=new El(m[1]);ids[m[2]].hidden=/\shidden[\s>]/.test(m[0]);}
  const modeButtons=['car','bike','foot'].map(mode=>{let e=new El('button');e.dataset.mode=mode;return e});
  const body=new El('body'), root=new El('html'), events={};
  const document={body, documentElement:root,activeElement:body, visibilityState:'visible',fullscreenElement:null,
    getElementById:id=>ids[id]||null, createElement:t=>new El(t), querySelectorAll:()=>modeButtons,querySelector:()=>new El(),
    addEventListener(k,f){(events[k]??=[]).push(f)}};
  let instance;
  class MockMap {
    constructor(options){instance=this;this.mapEvents={};this.layers=new Map(options.style.layers.map(l=>[l.id,l]));this.sources=new Map();this.lastEase={};this.canvas={style:{}};this.hits=[];}
    on(e,f){(this.mapEvents[e]??=[]).push(f)} once(e,f){this.on(e,f)} emit(e,arg){for(const f of this.mapEvents[e]||[]) f(arg)}
    addControl(){} getZoom(){return 15} getCenter(){return {lng:2.35,lat:48.85}}
    getBounds(){return {getSouth:()=>48.8,getNorth:()=>48.9,getWest:()=>2.3,getEast:()=>2.4}}
    addSource(id,src){this.sources.set(id,{...src,setData(d){this.data=d}})} getSource(id){return this.sources.get(id)}
    addLayer(l){this.layers.set(l.id,l)} getLayer(id){return this.layers.get(id)}
    setPaintProperty(id,p,v){(this.layers.get(id).paint??={})[p]=v} setLayoutProperty(id,p,v){(this.layers.get(id).layout??={})[p]=v}
    getContainer(){return {clientHeight:780}} getCanvas(){return this.canvas} queryRenderedFeatures(){return this.hits}
    easeTo(o){this.lastEase=o} flyTo(o){this.lastEase=o} fitBounds(b,o){this.lastEase=o} resize(){} getBearing(){return 0}
  }
  class Marker {setLngLat(c){this.c=c;return this} addTo(){return this} remove(){} setRotation(){}}
  class Bounds {extend(){return this}}
  const syntheticRoutes = [{distance:1000,duration:120,geometry:{coordinates:[[2.35,48.85],[2.36,48.85]]}},{distance:1500,duration:180,geometry:{coordinates:[[2.35,48.85],[2.36,48.86],[2.36,48.85]]}}];
  let routeHandler = async () => ({ok:true,json:async()=>({routes:syntheticRoutes})});
  const requests=[];
  const fetch=async (url,options={})=>{
    if(url.includes('valhalla')) {requests.push(decodeURIComponent(url));throw Error('fixture fallback');}
    if(url.includes('routing.openstreetmap')) {requests.push(url);return routeHandler(url,options);}
    return {json:async()=>({elements:[]})};
  };
  let watch;
  const navigator={geolocation:{watchPosition:f=>{watch=f},getCurrentPosition:(ok,fail)=>position?ok({coords:{longitude:2.35,latitude:48.85}}):fail(new Error())}};
  const mem={};const localStorage={getItem:k=>mem[k]??null,setItem:(k,v)=>mem[k]=v};
  const c={console,document,navigator,localStorage,fetch,AbortController,requestAnimationFrame:f=>f(),window:{addEventListener(){}},innerHeight:780,innerWidth:390,setTimeout,clearTimeout, maplibregl:{Map:MockMap,Marker,LngLatBounds:Bounds,NavigationControl:class{}}};
  vm.createContext(c);vm.runInContext(code,c);instance.emit('load');
  if(position)watch({coords:{longitude:2.35,latitude:48.85,accuracy:10,heading:0,speed:0}});
  return {c,ids,body,root,instance,requests,modeButtons,run:s=>vm.runInContext(s,c), handler:f=>routeHandler=f};
}
const tick=()=>new Promise(r=>setImmediate(r));
test('17 themes, route casing, lightweight glow, false traffic hidden',()=>{
  const x=setup();
  assert.equal(x.run('Object.keys(THEMES).length'),17);
  for(const name of x.run('Object.keys(THEMES)')) {
    x.run('applyTheme('+JSON.stringify(name)+')');assert.equal(x.root.dataset.theme,name);
  }
  x.run('applyTheme("oled")');
  assert.equal(x.instance.getLayer('glow').layout.visibility,'none');
  assert.equal(x.instance.getLayer('traffic').layout.visibility,'none');
});
test('destination automatically previews and route click immediately selects alternate and hides planner',async()=>{
  const x=setup();x.run('choose("q",[2.36,48.85],"Test")');await tick();await tick();
  assert.equal(x.run('routes.length'),2); assert.equal(x.ids.info.hidden,false);
  assert.equal(x.instance.getSource('alts').data.features[0].properties.routeIndex,1);
  x.instance.hits=[{properties:{routeIndex:1}}];x.instance.emit('click',{point:{x:50,y:50}});
  assert.equal(x.run('selIdx'),1);assert.equal(x.ids.info.hidden,true);assert.equal(x.ids['nav-hud'].hidden,false);
  assert.equal(x.instance.getSource('alts').data.features.length,0);
  x.ids['nav-edit'].onclick();assert.equal(x.ids.info.hidden,false);assert.equal(x.ids['nav-hud'].hidden,true);
  x.ids.route.onclick();assert.equal(x.ids.info.hidden,true);
  x.ids['nav-end'].onclick();assert.equal(x.run('dest'),null);assert.equal(x.run('routes.length'),0);
});
test('fullscreen immediately hides app UI, even without native fullscreen; exits cleanly',async()=>{
  const x=setup();await x.ids.fs.onclick();assert.equal(x.body.classList.contains('immersive'),true);assert.equal(x.ids['exit-fs'].hidden,false);
  await x.ids['exit-fs'].onclick();assert.equal(x.body.classList.contains('immersive'),false);assert.equal(x.ids['exit-fs'].hidden,true);
});
test('pedestrian mode changes map pitch and requests pedestrian costing/profile',async()=>{
  const x=setup();x.ids.walk.onclick();assert.equal(x.run('mode'),'foot');assert.equal(x.run('is3D'),false);
  x.run('choose("q",[2.36,48.85],"Test")');await tick();await tick();
  assert.ok(x.requests.some(r=>r.includes('"costing":"pedestrian"')));assert.ok(x.requests.some(r=>r.includes('routed-foot')));
  x.ids.route.onclick();assert.equal(x.instance.lastEase.pitch,0);
});
test('clearing while route request is pending prevents its stale response from resurfacing',async()=>{
  const x=setup();let resolve; x.handler(()=>new Promise(r=>resolve=r));
  x.run('choose("q",[2.36,48.85],"Test")');await tick();
  x.ids.clear.onclick();resolve({ok:true,json:async()=>({routes:[{distance:1000,duration:120,geometry:{coordinates:[[2.35,48.85],[2.36,48.85]]}}]})});
  await tick();await tick();assert.equal(x.run('routes.length'),0);assert.equal(x.ids.info.hidden,true);
});
test('off-route calculation measures segment not vertex',()=>{
  const x=setup();const progress = x.run('routeProgress([[2,48],[2.02,48]],[2.01,48])');assert.ok(progress.distance<1);assert.ok(progress.left>500);
});
test('without GPS a manual origin can still calculate the trip',async()=>{
  const x=setup({position:false}); x.run('choose("q",[2.36,48.85],"Test")');
  assert.equal(x.run('routes.length'),0); x.run('choose("q0",[2.35,48.85],"Start")');await tick();await tick();
  assert.equal(x.run('routes.length'),2);x.ids.route.onclick();assert.equal(x.run('navigation'),true);assert.equal(x.run('follow'),false);
});
test('original building palettes and saturated opacity remain in all 17 themes',()=>{
  const x=setup();
  const originalColors={night:'#ff1744',eva:'#ff6a00',matrix:'#0a7a1f',zelda:'#7a5230',namek:'#f4f7d9',sumie:'#3a3a3a',minecraft:'#8d8d8d',gameboy:'#306230',gta5:'#3a3b3c',gta6:'#bfcfdc',hollow:'#e8e6dc',blueprint:'#ffffff'};
  for(const name of x.run('Object.keys(THEMES)')) {
    x.run('applyTheme('+JSON.stringify(name)+')');
    const extruded=x.instance.getLayer('buildings'), flat=x.instance.getLayer('building-flat');
    assert.equal(extruded.paint['fill-extrusion-opacity'],1);
    assert.equal(flat.paint['fill-opacity'],.96);
    assert.equal(extruded.layout.visibility,'visible',name);
    assert.equal(flat.layout.visibility,'none',name);
    if(originalColors[name]) assert.equal(extruded.paint['fill-extrusion-color'],originalColors[name],name);
  }
  for(const name of ['vapor','thermal']) assert.equal(x.run('THEMES.'+name+'.map.build[0]'),'interpolate');
  x.run('applyTheme("oled")');
  x.ids.tilt.onclick({target:x.ids.tilt});
  assert.equal(x.instance.getLayer('buildings').layout.visibility,'none');
  assert.equal(x.instance.getLayer('building-flat').layout.visibility,'visible');
  x.ids.tilt.onclick({target:x.ids.tilt});
  assert.equal(x.instance.getLayer('buildings').layout.visibility,'visible');
});
