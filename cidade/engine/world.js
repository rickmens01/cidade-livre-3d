import * as THREE from 'three';

/**
 * Procedural coastal city. +Z is forward; negative Y rotation turns right.
 * Static render data is grouped into 80 m chunks. getColliders() intentionally
 * returns the complete, preloaded collider set, including hidden render chunks.
 * Textures are borrowed from the caller and are never disposed or mutated here.
 */
export function createWorld(scene, textures = {}, options = {}) {
  if (!scene || typeof scene.add !== 'function') throw new TypeError('createWorld requires a THREE.Scene.');
  const CHUNK = 80, GRID = 80, LIMIT = 480, ROAD_W = 22, SIDE_W = 5;
  const root = new THREE.Group(); root.name = 'rick-mens-world'; scene.add(root);
  const ownedGeometries = new Set(), ownedMaterials = new Set();
  const geom = (g) => (ownedGeometries.add(g), g);
  const mat = (m) => (ownedMaterials.add(m), m);
  const extTex = (keys) => { for (const k of keys) if (textures?.[k]?.isTexture) return textures[k]; return null; };
  const asphalt = extTex(['asphalt', 'road', 'roadTexture']);
  const sidewalk = extTex(['sidewalk', 'sidewalkTexture']);
  const grass = extTex(['grass', 'grassTexture']);
  const M = {
    road: mat(new THREE.MeshStandardMaterial({ color: asphalt ? 0xffffff : 0x34383b, map: asphalt, roughness: .97 })),
    walk: mat(new THREE.MeshStandardMaterial({ color: 0xd1d0c8, map: sidewalk, roughness: .98 })),
    grass: mat(new THREE.MeshStandardMaterial({ color: grass ? 0xffffff : 0x477a3d, map: grass, roughness: 1 })),
    sand: mat(new THREE.MeshStandardMaterial({ color: 0xd5c28e, roughness: .97 })),
    water: mat(new THREE.MeshStandardMaterial({ color: 0x2c9bb5, roughness: .3, metalness: .08, transparent: true, opacity: .9 })),
    building: mat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8 })),
    leaves: mat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 })),
    trunk: mat(new THREE.MeshStandardMaterial({ color: 0x705039, roughness: 1 })),
    metal: mat(new THREE.MeshStandardMaterial({ color: 0x46545b, metalness: .45, roughness: .58 })),
    lamp: mat(new THREE.MeshStandardMaterial({ color: 0xffe9b7, emissive: 0xd8a94c, emissiveIntensity: .4 })),
    cross: mat(new THREE.MeshStandardMaterial({ color: 0xf0e9d6, roughness: .9 })),
    bench: mat(new THREE.MeshStandardMaterial({ color: 0x81543a, roughness: .8 })),
    sign: mat(new THREE.MeshStandardMaterial({ color: 0x20728a, roughness: .55 })),
    neon: mat(new THREE.MeshStandardMaterial({ color: 0xe344be, emissive: 0xb81a89, emissiveIntensity: .28 })),
    ramp: mat(new THREE.MeshStandardMaterial({ color: 0x55595c, roughness: .86 })),
    service: mat(new THREE.MeshStandardMaterial({ color: 0xe3e6df, roughness: .76 })),
    wall: mat(new THREE.MeshStandardMaterial({ color: 0xb8b7a9, roughness: .92 })),
    glass: mat(new THREE.MeshStandardMaterial({ color: 0x4a9cad, emissive: 0x123c4a, emissiveIntensity: .55, metalness: .12, roughness: .25 })),
    garageDoor: mat(new THREE.MeshStandardMaterial({ color: 0x344b58, roughness: .55, metalness: .2 })),
    neonCyan: mat(new THREE.MeshStandardMaterial({ color: 0x22f0e7, emissive: 0x00bdc6, emissiveIntensity: 1.6, roughness: .3 })),
    neonAmber: mat(new THREE.MeshStandardMaterial({ color: 0xffc34d, emissive: 0xb96b08, emissiveIntensity: 1.25, roughness: .34 })),
    shop: mat(new THREE.MeshStandardMaterial({ color: 0xb34d3d, roughness: .7 })),
  };
  const G = {
    road: geom(new THREE.BoxGeometry(ROAD_W, .10, CHUNK)), walk: geom(new THREE.BoxGeometry(SIDE_W, .16, CHUNK)),
    lot: geom(new THREE.BoxGeometry(GRID, .12, GRID)), apron: geom(new THREE.BoxGeometry(2.35,.16,CHUNK)), building: geom(new THREE.BoxGeometry(1, 1, 1)),
    trunk: geom(new THREE.CylinderGeometry(.22, .34, 1, 7)), leaves: geom(new THREE.SphereGeometry(.5, 8, 6)),
    pole: geom(new THREE.CylinderGeometry(.10, .15, 1, 6)), head: geom(new THREE.BoxGeometry(1.4, .18, .5)),
    stripe: geom(new THREE.BoxGeometry(2, .035, .62)), bench: geom(new THREE.BoxGeometry(1.8, .16, .55)),
    leg: geom(new THREE.BoxGeometry(.12, .55, .14)), signPole: geom(new THREE.CylinderGeometry(.07, .1, 1, 6)),
    sign: geom(new THREE.BoxGeometry(2.2, 1.05, .16)), wall: geom(new THREE.BoxGeometry(1,1,1)), facade: geom(new THREE.BoxGeometry(1,1,1)), stage: geom(new THREE.BoxGeometry(1,1,1)), glyphH: geom(new THREE.BoxGeometry(.27,.055,.035)), glyphV: geom(new THREE.BoxGeometry(.055,.21,.035)), pump: geom(new THREE.BoxGeometry(.8, 1.55, .7)),
  };
  const buckets = new Map(), colliders = [], pois = [], ramps = [], roadSegments = [], trafficNodes = [];
  const signals = [], waterMeshes = [];
  let disposed = false, elapsed = 0, lastChunk = '', lastPreset = '', currentPreset = 'medium';
  const seed = Number.isFinite(options.seed) ? options.seed >>> 0 : 84017;
  let rng = seed || 1;
  const rand = () => ((rng = (rng * 1664525 + 1013904223) >>> 0) / 4294967296);
  const ckey = (x, z) => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
  function bucket(x, z) { const k = ckey(x, z); if (!buckets.has(k)) buckets.set(k, new Map()); return buckets.get(k); }
  function inst(kind, material, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, color = null) {
    const b = bucket(x, z), key = `${kind}:${Object.keys(M).find(k => M[k] === material) || 'm'}`;
    if (!b.has(key)) b.set(key, { geometry: G[kind], material, entries: [] });
    b.get(key).entries.push({ x, y, z, sx, sy, sz, ry, color });
  }
  const addPoi = (id, type, label, x, y, z, radius, extra = {}) => { const p = { id, type, label, x, y, z, radius, ...extra }; pois.push(p); return p; };
  function addBuilding(x, z, w, h, d, color, label = 'Edifício') {
    inst('building', M.building, x, h / 2 - .02, z, w, h, d, 0, new THREE.Color(color));
    colliders.push({ type: 'building', label, minX: x-w/2, maxX: x+w/2, minY: 0, maxY: h, minZ: z-d/2, maxZ: z+d/2, x, y: h/2, z });
  }
  function district(x, z) {
    if (x >= 280 && Math.abs(z) <= 200) return 'beach';
    if (x >= 80 && z >= -80 && z <= 200) return 'neon';
    if (x <= -80 && z >= -80 && z <= 200) return 'residential';
    if (x < 40 && z > 0) return 'financial';
    if (x >= 0 && x < 120 && z < 0) return 'services';
    return 'mixed';
  }
  const colors = {
    financial: [0x8295a5,0xa2afb4,0x667d8b,0x9b9b92], residential: [0xd1ad86,0xb98f78,0xa9b9aa,0xe0d2b1],
    neon: [0x575b72,0x795b82,0x486979,0x98687d], beach: [0xe4d5b4,0xd4c2a2,0xa7c4c5],
    services: [0xa9a59a,0x7e8c8a,0xb8b5a9], mixed: [0x9caaa8,0xb9ad9b,0x72898b,0xc3beb1],
  };

  // Connected road grid. Every segment is exactly one chunk long and shares endpoints.
  for (let line = -400; line <= 400; line += GRID) for (let seg = -440; seg <= 440; seg += CHUNK) {
    const mid = seg + CHUNK / 2;
    inst('road', M.road, line, -.005, mid); inst('road', M.road, mid, -.005, line, 1, 1, 1, Math.PI/2);
    roadSegments.push({ axis: 'z', x: line, z: mid, width: ROAD_W, length: CHUNK }, { axis: 'x', x: mid, z: line, width: ROAD_W, length: CHUNK, bridge: line===0 && mid===480 });
    const sideOffset = ROAD_W/2 + SIDE_W/2 + 2.35;
    for (const s of [-1, 1]) {
      inst('walk', M.walk, line+s*sideOffset, -.045, mid);
      inst('walk', M.walk, mid, -.045, line+s*sideOffset, 1, 1, 1, Math.PI/2);
      const apronOffset=ROAD_W/2+2.35/2;
      inst('apron', M.walk, line+s*apronOffset, -.045, mid);
      inst('apron', M.walk, mid, -.045, line+s*apronOffset, 1, 1, 1, Math.PI/2);
    }
  }

  const reservedSites=[[-40,40,26],[40,40,24],[40,-40,26],[0,120,22],[120,120,38],[-120,40,38],[320,40,52],[360,0,56],[320,-120,38],[42,43,28],[42,-43,28]];
  for (let gx = -400; gx <= 400; gx += GRID) for (let gz = -400; gz <= 400; gz += GRID) {
    const x = gx+40, z = gz+40;
    if (Math.abs(x) > LIMIT-8 || Math.abs(z) > LIMIT-8) continue;
    const area = district(x,z);
    if (area === 'beach') {
      if(x<440) inst('lot', M.sand, x, -.10, z);
      if(x<440) for (let i=0; i<2; i++) { const tx=x+(i?1:-1)*(10+rand()*5), tz=z+(rand()-.5)*20;
        inst('trunk',M.trunk,tx,2.0,tz,1,4,1); inst('leaves',M.leaves,tx,4.2,tz,4,3.7,4,0,new THREE.Color(0x397d59)); }
      continue;
    }
    inst('lot', M.grass, x, -.10, z);
    const palette = colors[area], n = area === 'residential' ? 3 : 2;
    for(let i=0;i<n;i++) {
      const a=i/n*Math.PI*2+rand()*.2, radius=(area==='residential'?13:10)+rand()*4;
      let bx=x+Math.cos(a)*radius, bz=z+Math.sin(a)*radius;
      const w=area==='residential'?9+rand()*5:12+rand()*5, d=area==='residential'?9+rand()*5:12+rand()*4;
      const sidewalkOuter=ROAD_W/2+SIDE_W/2+2.35+SIDE_W/2;
      const maxX=GRID/2-sidewalkOuter-w/2-1, maxZ=GRID/2-sidewalkOuter-d/2-1;
      bx=THREE.MathUtils.clamp(bx,x-maxX,x+maxX); bz=THREE.MathUtils.clamp(bz,z-maxZ,z+maxZ);
      const h=area==='financial'?22+rand()*33:area==='neon'?14+rand()*31:area==='residential'?6+rand()*8:9+rand()*17;
      if (!reservedSites.some(([rx,rz,rr]) => Math.hypot(bx-rx,bz-rz) < rr + Math.max(w,d)*.55)) addBuilding(bx,bz,w,h,d,palette[(rand()*palette.length)|0], `${area} building`);
    }
    if(rand()>.3) { const tx=x+(rand()>.5?1:-1)*20,tz=z+(rand()-.5)*30;
      inst('trunk',M.trunk,tx,1.9,tz,1,3.8,1); inst('leaves',M.leaves,tx,3.9,tz,3.3,3.4,3.3,0,new THREE.Color(area==='neon'?0x4b7753:0x4d8a4c)); }
    if(rand()>.84) { inst('bench',M.bench,x,.72,z+18); for(const dx of [-.65,.65]) inst('leg',M.bench,x+dx,.34,z+18); }
  }
  // Instanced streetlights, with a restrained count for phones.
  for(let line=-400;line<=400;line+=GRID) for(let seg=-400;seg<=400;seg+=CHUNK) {
    const v=seg+40, off=ROAD_W/2+SIDE_W+1.8;
    for(const s of [-1,1]) {
      const x=line+s*off; inst('pole',M.metal,x,3,v,1,6,1); inst('head',M.lamp,x-s*.65,6.05,v);
      const z=line+s*off; inst('pole',M.metal,v,3,z,1,6,1); inst('head',M.lamp,v,6.05,z-s*.65,1,1,1,Math.PI/2);
    }
  }

  // Custom physical ramps. Their collider gives a linear y-height along local +Z.
  function rampGeometry(width, length, height) {
    const x=width/2, z=length/2;
    const vertices=[-x,0,-z, x,0,-z, x,0,z, -x,0,z, -x,height,z, x,height,z];
    const indices=[0,1,2,0,2,3, 0,5,1,0,4,5, 0,3,4, 1,5,2, 3,2,5,3,5,4];
    const g=geom(new THREE.BufferGeometry()); g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3)); g.setIndex(indices); g.computeVertexNormals(); return g;
  }
  currentPreset = ['low','medium','high'].includes(String(options.qualityPreset || '').toLowerCase()) ? String(options.qualityPreset).toLowerCase() : 'medium';
  const rampSpecs=[{x:0,z:120,width:10,length:22,height:2.4,label:'Rampa turbo'},{x:160,z:0,width:9,length:18,height:1.8,label:'Rampa da orla'}];
  for(const r of rampSpecs) {
    const mesh=new THREE.Mesh(rampGeometry(r.width,r.length,r.height),M.ramp); mesh.position.set(r.x,.06,r.z); mesh.castShadow=true; mesh.receiveShadow=true; root.add(mesh);
    const rec={type:'ramp',label:r.label,x:r.x,z:r.z,width:r.width,length:r.length,height:r.height,minX:r.x-r.width/2,maxX:r.x+r.width/2,minY:0,maxY:r.height,minZ:r.z-r.length/2,maxZ:r.z+r.length/2,
      heightAt:(x,z)=>THREE.MathUtils.clamp(((z-(r.z-r.length/2))/r.length)*r.height,0,r.height)};
    ramps.push(rec); colliders.push(rec);
  }

  // Curated services and attractions close to the spawn and along the connected grid.
  const glyphs={P:'abfge',O:'abcdef',S:'afgcd',T:'fge',B:'fgcde',A:'abcefg',N:'abcef',K:'fge',C:'afed',I:'bc',U:'fedcb',R:'abfge',Y:'fgbcd',M:'abcef',L:'fed',H:'febcg',E:'afged',F:'afge'};
  function addReadableSign(text,x,y,z) {
    const clean=text.toUpperCase().replaceAll(' ','').slice(0,6), gap=.34, left=x-(clean.length-1)*gap/2;
    const segs={a:[0,.25,0,'h'],g:[0,0,0,'h'],d:[0,-.25,0,'h'],f:[-.14,.125,0,'v'],b:[.14,.125,0,'v'],e:[-.14,-.125,0,'v'],c:[.14,-.125,0,'v']};
    clean.split('').forEach((ch,i)=>{for(const key of (glyphs[ch]||'abcdef').replaceAll(' ','').split('')) { const [ox,oy,oz,kind]=segs[key]; inst(kind==='h'?'glyphH':'glyphV',M.cross,left+i*gap+ox,y+oy,z+oz,.82,.82,.82); }});
  }

  const services=[
    {id:'finance-plaza',type:'bank',label:'Banco Central',x:-40,z:31,radius:8},
    {id:'atm',type:'atm',label:'Caixa eletrônico',x:-24,z:40,radius:8},
    {id:'corner-shop',type:'shop',label:'Loja de bairro',x:-40,z:-40,radius:16},
    {id:'gas-station',type:'fuel',label:'Posto Rick',x:40,z:40,radius:16},
    {id:'workshop',type:'garage',label:'Oficina Turbo',x:40,z:-40,radius:18},
    {id:'turbo-ramp',type:'ramp',label:'Rampa turbo',x:0,z:120,radius:18},
    {id:'neon-party',type:'party',label:'Festa Neon',x:120,z:120,radius:32},
    {id:'homes',type:'safehouse',label:'Casa segura',x:-120,z:40,radius:30},
    {id:'beach',type:'landmark',label:'Praia',x:320,z:40,radius:40},
    {id:'pier',type:'landmark',label:'Pier',x:360,z:0,radius:46},
    {id:'pier-party',type:'party',label:'Festa no Pier',x:320,z:-120,radius:30},
    {id:'photo-overlook',type:'landmark',label:'Mirante fotográfico',x:280,z:120,radius:20,photoSpot:true},
    {id:'photo-pier',type:'landmark',label:'Foto no Pier',x:400,z:0,radius:18,photoSpot:true},
    {id:'photo-neon',type:'landmark',label:'Foto Neon',x:160,z:120,radius:18,photoSpot:true},
  ];
  for(const p of services) addPoi(p.id,p.type,p.label,p.x,0,p.z,p.radius);
  // A small station, workshop, signboards, pumps and service-building AABBs.
  addBuilding(-40,43,20,10,16,0x8195a0,'Banco Central');
  addBuilding(42,43,17,7,14,0xe4e1d6,'Posto Rick');
  for(const dx of [-5,0,5]) { inst('pump',M.sign,31+dx,1.55,52,1,1,1); colliders.push({type:'solid',label:'Bomba de combustível',minX:30+dx,maxX:32+dx,minY:0,maxY:3.1,minZ:51.6,maxZ:52.4,x:31+dx,y:1.55,z:52}); }
  addBuilding(42,-43,18,8,16,0x7e898b,'Oficina Turbo');
  addBuilding(-40,-43,18,9,16,0xa75f4d,'Loja de bairro');
  addBuilding(-120,43,12,7,12,0xd1ad86,'Casa segura');
  for(const x of [-123,-117]) inst('facade',M.glass,x,3.1,49.1,2.1,1.8,.12);
  inst('facade',M.garageDoor,-108,1.5,44,5.5,3,.18);
  // Low boundary walls and a split front gate enclose the house without occupying its approach.
  for(const x of [-131,-127,-123,-117,-113,-109]) { inst('wall',M.wall,x,.75,31,3.7,1.5,.35); inst('wall',M.wall,x,.75,55,3.7,1.5,.35); }
  for(const z of [35,39,43,47,51]) { inst('wall',M.wall,-132,.75,z,.35,1.5,3.7); inst('wall',M.wall,-108,.75,z,.35,1.5,3.7); }
  inst('wall',M.metal,-120,.95,31,1.6,1.9,.24); inst('wall',M.metal,-120,.95,55,1.6,1.9,.24);
  inst('pump',M.service,-24,1.2,51,1.2,1.2,1.2); inst('sign',M.sign,-24,3.25,51, .9,.8,1); addReadableSign('ATM',-24,3.25,51.1); colliders.push({type:'solid',label:'Caixa eletrônico',minX:-24.8,maxX:-23.2,minY:0,maxY:2.4,minZ:50.5,maxZ:51.5,x:-24,y:1.2,z:51});
  for(const x of [33,51]) { inst('signPole',M.metal,x,2,-33,1,4,1); inst('sign',M.sign,x,4,-33); }
  inst('sign',M.sign,40,7,53,1.15,1,1); addReadableSign('POSTO',40,7,53.1);
  addReadableSign('OFIC',42,4,-32.8);
  // Bank and shop use illuminated storefront panes on their avenue-facing (+Z) façades.
  for(const x of [-47,-40,-33]) inst('facade',M.glass,x,5.6,51.15,2.7,2.4,.12);
  inst('facade',M.garageDoor,-40,2.1,51.2,2.0,3.8,.14);
  for(const x of [-46,-40,-34]) inst('facade',M.glass,x,5.4,-34.75,2.8,2.2,.12);
  inst('facade',M.garageDoor,-40,2.0,-34.7,2.0,3.5,.14); inst('sign',M.shop,-40,8,-34.5,1.5,.7,1); addReadableSign('SHOP',-40,8,-34.35);
  // Workshop shutter and glowing turbo label face the avenue.
  inst('facade',M.garageDoor,42,2.1,-34.75,7.8,3.8,.18); inst('sign',M.neon,42,6.4,-34.6,1.6,.7,1); addReadableSign('TURBO',42,6.4,-34.4);
  inst('facade',M.neon,42,4.3,-34.55,8.5,.18,.12); inst('facade',M.neonAmber,42,1.05,-34.53,8.5,.16,.12);
  inst('signPole',M.metal,-40,2,52,1,4,1); inst('sign',M.sign,-40,4,52); addReadableSign('BANCO',-40,4,52.1);
  addReadableSign('FESTA',120,10,119.1);
  inst('stage',M.metal,120,.45,134,14,.8,9);
  for(const x of [114,126]) { inst('pole',M.neonCyan,x,3.3,130,1,6.4,1); inst('pole',M.neonCyan,x,3.3,138,1,6.4,1); }
  inst('head',M.neonCyan,120,6.35,134,12,1,1);
  inst('head',M.neon,120,5.7,129.8,10,.65,1); inst('head',M.neonAmber,120,2.4,129.5,11,.45,1);
  inst('head',M.neonCyan,114,2.1,134,1.2,.35,6); inst('head',M.neonAmber,126,2.1,134,1.2,.35,6);
  colliders.push({type:'solid',label:'Palco Festa Neon',minX:113,maxX:127,minY:0,maxY:.9,minZ:129.5,maxZ:138.5,x:120,y:.45,z:134});
  for(const [px,pz] of [[280,120],[400,0],[160,120]]) {
    inst('pole',M.neon,px-1.7,1.5,pz,1,3,1); inst('pole',M.neon,px+1.7,1.5,pz,1,3,1);
    inst('head',M.neon,px,3.05,pz,2.7,1,1); addReadableSign('FOTO',px,3.7,pz+.3);
  }
  // Neon marker; a material pulse is tied to the night cycle below.
  inst('signPole',M.neon,116,5,118,1,10,1); inst('sign',M.neon,116,10,118,1,1,1);
  // Beach sand promenade, connected pier deck and sea to the east.
  const promenade=new THREE.Mesh(geom(new THREE.BoxGeometry(80,.18,18)),M.sand); promenade.position.set(320,.02,0); promenade.receiveShadow=true; root.add(promenade);
  const pier=new THREE.Mesh(geom(new THREE.BoxGeometry(100,.45,12)),M.metal); pier.position.set(365,.18,0); pier.receiveShadow=true; pier.castShadow=true; root.add(pier);
  colliders.push({type:'solid',label:'Pier',minX:315,maxX:415,minY:0,maxY:.4,minZ:-6,maxZ:6,x:365,y:.2,z:0});
  const sea=new THREE.Mesh(geom(new THREE.BoxGeometry(150,.12,420)),M.water); sea.position.set(515,-.15,0); sea.receiveShadow=true; root.add(sea); waterMeshes.push(sea);
  // Bridge viaduct on the z=0 avenue: deck stays at road grade, with barriers/piers over water.
  // The existing avenue forms the bridge deck; do not overlay a coplanar mesh.
  for(const side of [-1,1]) {
    const rail=new THREE.Mesh(geom(new THREE.BoxGeometry(80,1.25,.28)),M.metal); rail.position.set(480,.66,side*(ROAD_W/2-.05)); rail.castShadow=true; root.add(rail);
    colliders.push({type:'solid',label:'Proteção lateral da ponte',minX:440,maxX:520,minY:0,maxY:1.3,minZ:side>0?10.7:-11.0,maxZ:side>0?11.0:-10.7,x:480,y:.65,z:side*10.85});
    for(const px of [444,480,516]) { const pierLeg=new THREE.Mesh(geom(new THREE.BoxGeometry(2,3.2,1.4)),M.metal); pierLeg.position.set(px,-1.65,side*9.2); pierLeg.receiveShadow=true; root.add(pierLeg); }
  }
  // Attraction and services have explicit walk-up space; only actual building/pier solids block.

  // Traffic graph on every grid intersection; links are connected 80 m segments.
  for(let x=-400;x<=400;x+=GRID) for(let z=-400;z<=400;z+=GRID) {
    const node={id:`n${x}_${z}`,x,y:0,z,links:[],kind:(x===0&&z===0)?'spawn':'intersection'}; trafficNodes.push(node);
  }
  // East terminal node sits on the bridge and connects the existing avenue graph.
  trafficNodes.push({id:'bridge-480-0',x:480,y:0,z:0,links:[],kind:'bridge'});
  const nodeBy=(x,z)=>trafficNodes.find(n=>n.x===x&&n.z===z);
  for(const n of trafficNodes) for(const [dx,dz] of [[GRID,0],[-GRID,0],[0,GRID],[0,-GRID]]) { const next=nodeBy(n.x+dx,n.z+dz); if(next)n.links.push(next.id); }

  // Procedural crosswalks at spawn and major POI junctions.
  for(const [x,z] of [[0,0],[0,80],[80,80],[-80,0],[320,0]]) for(const side of [-1,1]) {
    for(let i=0;i<4;i++) {
      const p=(i-1.5)*2.8;
      inst('stripe',M.cross,x+side*(ROAD_W/2-1),.065,z+p,1,1,1,Math.PI/2);
      inst('stripe',M.cross,x+p,.065,z+side*(ROAD_W/2-1));
    }
  }

  // Actual compact signal heads at the spawn intersection and the neon junction.
  const redMat=mat(new THREE.MeshBasicMaterial({color:0xff2520}));
  const yellowMat=mat(new THREE.MeshBasicMaterial({color:0xffc928}));
  const greenMat=mat(new THREE.MeshBasicMaterial({color:0x31e977}));
  const signalGeo=geom(new THREE.SphereGeometry(.24,8,6));
  for(const [sx,sz] of [[0,0],[80,80]]) for(const side of [-1,1]) {
    const housing=new THREE.Mesh(geom(new THREE.BoxGeometry(.68,1.9,.52)),M.metal); housing.position.set(sx+side*13,4.1,sz-13); root.add(housing);
    const bulbs=[];
    for(let i=0;i<3;i++) { const bulb=new THREE.Mesh(signalGeo,[redMat,yellowMat,greenMat][i]); bulb.position.set(sx+side*13,4.72-i*.62,sz-12.7); root.add(bulb); bulbs.push(bulb); }
    signals.push(bulbs);
  }

  // Materialize each bucket as one InstancedMesh per geometry/material pair.
  const chunks=new Map();
  const dummy=new THREE.Object3D();
  for(const [key,items] of buckets) {
    const group=new THREE.Group(); group.name=`world-chunk-${key}`; group.visible=false; root.add(group); chunks.set(key,group);
    for(const item of items.values()) {
      if(!item.entries.length)continue;
      const mesh=new THREE.InstancedMesh(item.geometry,item.material,item.entries.length);
      mesh.name=`${key}-${item.geometry.type}`; mesh.castShadow=true; mesh.receiveShadow=true;
      mesh.userData.detail=[G.leaves,G.bench,G.leg,G.stripe,G.head].includes(item.geometry);
      item.entries.forEach((e,i)=>{ dummy.position.set(e.x,e.y,e.z); dummy.rotation.set(0,e.ry,0); dummy.scale.set(e.sx,e.sy,e.sz); dummy.updateMatrix(); mesh.setMatrixAt(i,dummy.matrix); if(e.color&&mesh.setColorAt)mesh.setColorAt(i,e.color); });
      mesh.instanceMatrix.needsUpdate=true; if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true; group.add(mesh);
    }
  }

  // Core-owned lighting only: gentle cycle, no per-object point-light load.
  const hemi=new THREE.HemisphereLight(0xd8edff,0x665b4c,1.15); root.add(hemi);
  const sun=new THREE.DirectionalLight(0xffe9c7,1.55); sun.position.set(-60,90,35); sun.castShadow=true; sun.shadow.mapSize.set(768,768); sun.shadow.camera.left=-85; sun.shadow.camera.right=85; sun.shadow.camera.top=85; sun.shadow.camera.bottom=-85; sun.shadow.camera.far=220; root.add(sun); root.add(sun.target);
  const fog=scene.fog;
  if(!fog) scene.fog=new THREE.FogExp2(0xbcd8e0,.0038);
  const worldFog=scene.fog;
  const originalFogColor=worldFog?.color?.clone?.() || null;
  const initialBackground=scene.background;
  const originalBackground=initialBackground?.isColor ? initialBackground.clone() : null;

  function refreshChunks(pos,preset) {
    const cx=Math.floor((Number(pos?.x)||0)/CHUNK), cz=Math.floor((Number(pos?.z)||0)/CHUNK);
    const state=`${cx},${cz}:${preset}`; if(state===lastChunk)return; lastChunk=state;
    const radius={low:1,medium:2,high:3}[preset]||2;
    for(const [key,group] of chunks) { const [x,z]=key.split(',').map(Number); group.visible=Math.abs(x-cx)<=radius&&Math.abs(z-cz)<=radius;
      const distance=Math.max(Math.abs(x-cx),Math.abs(z-cz));
      for(const mesh of group.children) mesh.visible=group.visible&&!(preset==='low'&&mesh.userData.detail)&&!(preset==='medium'&&mesh.userData.detail&&distance>1); }
  }
  function update(dt,playerPos={x:0,z:0},qualityPreset=currentPreset) {
    if(disposed)return;
    const raw=Number.isFinite(dt)?dt:0; const frame=Math.max(0,Math.min(raw,.05));
    elapsed+=frame; currentPreset=String(qualityPreset||'medium').toLowerCase();
    if(!['low','medium','high'].includes(currentPreset))currentPreset='medium';
    refreshChunks(playerPos,currentPreset);
    if(lastPreset!==currentPreset) {
      lastPreset=currentPreset; sun.castShadow=currentPreset!=='low';
      const shadowSize=currentPreset==='high'?1024:currentPreset==='medium'?768:512;
      sun.shadow.mapSize.set(shadowSize,shadowSize);
      for(const group of chunks.values()) for(const mesh of group.children) mesh.castShadow=currentPreset==='high';
    }
    // Slow 180 s day/night loop, leaving enough ambient light for mobile driving.
    const phase=(elapsed/180)*Math.PI*2-Math.PI/2, daylight=.18+.82*(.5+.5*Math.sin(phase));
    sun.intensity=.22+1.55*daylight; hemi.intensity=.38+1.12*daylight;
    sun.position.set(-60,35+65*daylight,35); sun.target.position.set(Number(playerPos?.x)||0,0,Number(playerPos?.z)||0);
    if(worldFog?.color) worldFog.color.setRGB(.24+.52*daylight,.34+.5*daylight,.43+.48*daylight);
    if(initialBackground?.isColor && scene.background===initialBackground) initialBackground.setRGB(.035+.18*daylight,.055+.28*daylight,.11+.38*daylight);
    M.lamp.emissiveIntensity=.18+(1-daylight)*1.4; M.neon.emissiveIntensity=.15+(1-daylight)*2.25;
    for(const mesh of waterMeshes) mesh.position.y=-.15+Math.sin(elapsed*1.25)*.018;
    const phaseSec=elapsed%18, state=phaseSec<8?0:phaseSec<9?1:phaseSec<17?2:1;
    for(const bulbs of signals) bulbs.forEach((b,i)=>{ b.visible=i===state; });
  }

  const waterBounds={minX:440,maxX:590,minZ:-210,maxZ:210,height:-.09};
  function getGroundInfo(a=0,b=0) {
    const x=typeof a==='object'?(Number(a?.x)||0):(Number(a)||0);
    const z=typeof a==='object'?(Number(a?.z)||0):(Number(b)||0);
    const info=(type,surface,height,traction,speedFactor,inWater=false)=>({height,y:height,type,surface,traction,grip:traction,speedFactor,inWater});
    for(const r of ramps) if(x>=r.minX&&x<=r.maxX&&z>=r.minZ&&z<=r.maxZ) return info('ramp','asphalt',r.heightAt(x,z)+.06,.9,.94);
    const dx=Math.abs(x/GRID-Math.round(x/GRID))*GRID, dz=Math.abs(z/GRID-Math.round(z/GRID))*GRID;
    const sidewalkOuter=ROAD_W/2+SIDE_W/2+2.35+SIDE_W/2;
    const sidewalkInner=ROAD_W/2;
    const alongZ=z>=-440&&z<=520&&Math.abs(x)<=GRID*5+sidewalkOuter;
    const alongX=x>=-440&&x<=520&&Math.abs(z)<=GRID*5+sidewalkOuter;
    const roadAlongZ=alongZ&&dx<=ROAD_W/2, roadAlongX=alongX&&dz<=ROAD_W/2;
    if(roadAlongZ||roadAlongX) return info('road','asphalt',0,1,1);
    if((alongZ&&dx>=sidewalkInner&&dx<=sidewalkOuter)||(alongX&&dz>=sidewalkInner&&dz<=sidewalkOuter)) return info('sidewalk','sidewalk',0,.88,.82);
    if(x>=waterBounds.minX&&x<=waterBounds.maxX&&z>=waterBounds.minZ&&z<=waterBounds.maxZ) return info('water','water',waterBounds.height+Math.sin(elapsed*1.25)*.018,.22,.38,true);
    if(x>=280&&x<440&&Math.abs(z)<210) return info('sand','sand',0,.72,.70);
    return x>280?info('sand','sand',0,.72,.70):info('grass','grass',0,.76,.74);
  }

  const minimap={bounds:{minX:-LIMIT,maxX:LIMIT,minZ:-LIMIT,maxZ:LIMIT},chunkSize:CHUNK,roads:roadSegments,pointsOfInterest:pois,ramps:ramps.map(r=>({x:r.x,z:r.z,width:r.width,length:r.length})),water:{...waterBounds},avenue:{x:0,axis:'z',forward:'+Z'}};
  function dispose() {
    if(disposed)return; disposed=true;
    scene.remove(root);
    for(const g of ownedGeometries)g.dispose();
    for(const m of ownedMaterials)m.dispose();
    // MeshStandardMaterial.dispose() does not dispose its map; external textures stay caller-owned.
    if(scene.fog===worldFog) { if(!fog) scene.fog=null; else if(originalFogColor&&worldFog.color) worldFog.color.copy(originalFogColor); }
    if(originalBackground&&scene.background===initialBackground) scene.background.copy(originalBackground);
    chunks.clear(); ownedGeometries.clear(); ownedMaterials.clear();
  }
  refreshChunks({x:0,z:0},currentPreset);
  return { update, getColliders:()=>colliders, getPointsOfInterest:()=>pois, getGroundInfo, getTrafficNodes:()=>trafficNodes, getMinimapData:()=>minimap, dispose };
}
