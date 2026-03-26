// ═══════════════════════════════════════════════════════════════════════════
//  TERMINAL TOWN — Pixel-art RPG for your running processes
//  Buildings = your projects, Citizens = your processes
// ═══════════════════════════════════════════════════════════════════════════

const TILE = 16, SCALE = 3, TS = TILE * SCALE;
const COLS = 48, ROWS = 36;
const WORLD_W = COLS * TS, WORLD_H = ROWS * TS;

// ── Color palette ──────────────────────────────────────────────────────────
const PAL = {
  grass1:'#2d5a27',grass2:'#3a6b34',grass3:'#336130',
  path:'#8b7355',pathEdge:'#6b5744',
  water1:'#1a4a6b',water2:'#1f5580',water3:'#245f90',
  wallBase:'#4a4a5a',wallTop:'#5a5a6e',doorA:'#3a2a1a',doorB:'#6b4226',
  shadow:'rgba(0,0,0,0.25)',
  ai:{main:'#9b59b6',light:'#c39bd3',dark:'#6c3483',glow:'#d8b4fe'},
  server:{main:'#e67e22',light:'#f5b041',dark:'#b45309',glow:'#fde68a'},
  docker:{main:'#2e86c1',light:'#5dade2',dark:'#1a5276',glow:'#bae6fd'},
  container:{main:'#2e86c1',light:'#5dade2',dark:'#1a5276',glow:'#bae6fd'},
  terminal:{main:'#27ae60',light:'#58d68d',dark:'#1e8449',glow:'#bbf7d0'},
  worker:{main:'#e74c3c',light:'#ec7063',dark:'#922b21',glow:'#fecdd3'},
  town_hall:{main:'#d4a017',light:'#f0d060',dark:'#9a7b0a',glow:'#ffeebb'},
  tavern:{main:'#b8860b',light:'#daa520',dark:'#8b6914',glow:'#ffe4b5'},
};
// Seasonal grass colors
const SEASON_GRASS = {
  spring:['#3a7a34','#4a8b44','#3f8038'], summer:['#2d5a27','#3a6b34','#336130'],
  fall:['#7a6a34','#8b7a3a','#6a5a2a'], winter:['#5a6a7a','#6a7a8a','#556875'],
};
function getSeason(){const m=new Date().getMonth();if(m>=2&&m<=4)return'spring';if(m>=5&&m<=7)return'summer';if(m>=8&&m<=10)return'fall';return'winter';}

// ── Canvas ─────────────────────────────────────────────────────────────────
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const mmCanvas = document.getElementById('minimap-canvas');
const mmCtx = mmCanvas.getContext('2d');
let W, H;
function resize(){W=canvas.width=window.innerWidth;H=canvas.height=window.innerHeight;}
window.addEventListener('resize',resize); resize();

// ── Camera + Zoom ──────────────────────────────────────────────────────────
const camera={x:WORLD_W/2-W/2,y:WORLD_H/2-H/2};
let isDragging=false,dragStart={x:0,y:0},camStart={x:0,y:0};
const mouseWorld={x:0,y:0}; let zoom=1.0;
canvas.addEventListener('mousedown',e=>{if(e.button===0){isDragging=true;dragStart={x:e.clientX,y:e.clientY};camStart={...camera};}});
canvas.addEventListener('mousemove',e=>{if(isDragging){camera.x=camStart.x-(e.clientX-dragStart.x)/zoom;camera.y=camStart.y-(e.clientY-dragStart.y)/zoom;clampCamera();}mouseWorld.x=e.clientX/zoom+camera.x;mouseWorld.y=e.clientY/zoom+camera.y;});
canvas.addEventListener('mouseup',e=>{if(isDragging&&Math.abs(e.clientX-dragStart.x)<5&&Math.abs(e.clientY-dragStart.y)<5)handleClick(e.clientX/zoom+camera.x,e.clientY/zoom+camera.y);isDragging=false;});
canvas.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();const o=zoom;zoom=Math.max(0.4,Math.min(2.5,zoom-e.deltaY*0.002));camera.x+=(e.clientX/o-e.clientX/zoom);camera.y+=(e.clientY/o-e.clientY/zoom);clampCamera();unlock('zoomer');}else{camera.x+=e.deltaX*0.5/zoom;camera.y+=e.deltaY*0.5/zoom;clampCamera();}},{passive:false});
function clampCamera(){camera.x=Math.max(0,Math.min(WORLD_W-W/zoom,camera.x));camera.y=Math.max(0,Math.min(WORLD_H-H/zoom,camera.y));}

// ── Keyboard + Input Mode ──────────────────────────────────────────────────
const keys={};let inputMode='game';
document.addEventListener('keydown',e=>{
  keys[e.key]=true;
  if(inputMode==='terminal'){if(e.key==='Escape')closeTerminal();return;}
  if(inputMode==='search'){
    if(e.key==='Escape')closeSearch();
    else if(e.key==='ArrowDown'){searchIdx=Math.min(searchIdx+1,searchResults.length-1);renderSearchResults();}
    else if(e.key==='ArrowUp'){searchIdx=Math.max(searchIdx-1,0);renderSearchResults();}
    else if(e.key==='Enter'&&searchResults.length){selectSearchResult(searchResults[searchIdx]);closeSearch();}
    return;
  }
  if(e.key==='/'||(e.key==='f'&&(e.ctrlKey||e.metaKey))){e.preventDefault();openSearch();}
  else if(e.key==='Tab'){e.preventDefault();cycleSelection(e.shiftKey?-1:1);}
  else if(e.key==='Enter'&&selectedId)focusSelected();
  else if(e.key==='Escape'){if(selectedId){if(citizens[selectedId])citizens[selectedId].selected=false;selectedId=null;hidePanel();}}
  else if(e.key==='p'||e.key==='P')exportScreenshot();
  else if(e.key==='n'||e.key==='N')openNewspaper();
  else if(e.key==='d'||e.key==='D')openStats();
  else if(e.key==='t'||e.key==='T')openTree();
  else if(e.key==='q'||e.key==='Q')openQR();
});
document.addEventListener('keyup',e=>{keys[e.key]=false;});
function cycleSelection(dir){const a=Object.values(citizens).sort((a,b)=>a.worldY-b.worldY);if(!a.length)return;let i=a.findIndex(c=>c.id===selectedId);i=(i+dir+a.length)%a.length;if(selectedId&&citizens[selectedId])citizens[selectedId].selected=false;const c=a[i];c.selected=true;selectedId=c.id;camera.x=c.worldX-W/zoom/2;camera.y=c.worldY-H/zoom/2;clampCamera();showPanel(c);}

// ── Search ─────────────────────────────────────────────────────────────────
let searchResults=[],searchIdx=0;
function openSearch(){inputMode='search';document.getElementById('search-overlay').classList.add('visible');const inp=document.getElementById('search-input');inp.value='';inp.focus();inp.oninput=()=>doSearch(inp.value);searchResults=[];searchIdx=0;unlock('searcher');}
function closeSearch(){inputMode='game';document.getElementById('search-overlay').classList.remove('visible');}
function doSearch(q){q=q.toLowerCase();searchResults=Object.values(citizens).filter(c=>c.name.toLowerCase().includes(q)||(c.projectDisplay||'').toLowerCase().includes(q)||c.type.includes(q)||(c.cmd||'').toLowerCase().includes(q)).slice(0,10);searchIdx=0;renderSearchResults();}
function renderSearchResults(){document.getElementById('search-results').innerHTML=searchResults.map((c,i)=>`<div class="search-result ${i===searchIdx?'active':''}" onclick="selectSearchResult(searchResults[${i}]);closeSearch()"><span class="sr-name">${c.name}</span><span class="sr-project">${c.projectDisplay||c.project} (${c.type})</span></div>`).join('');}
function selectSearchResult(c){if(selectedId&&citizens[selectedId])citizens[selectedId].selected=false;c.selected=true;selectedId=c.id;camera.x=c.worldX-W/zoom/2;camera.y=c.worldY-H/zoom/2;clampCamera();showPanel(c);}

// ── Town History (localStorage persistence) ────────────────────────────────
const townHistory={
  deaths:JSON.parse(localStorage.getItem('tt_deaths')||'[]'),
  events:JSON.parse(localStorage.getItem('tt_events')||'[]'),
  snapshots:JSON.parse(localStorage.getItem('tt_snaps')||'[]'),
};
function recordDeath(c,cause){
  const epitaphs={ai:['Recursed too deep','Last words: "I think, therefore..."','Neural pathways... fading...','Tokens exhausted'],server:['Served faithfully','502 Bad Gateway to heaven','Connection: close','Port closed forever'],terminal:['$ exit','Logged out for the last time','Shell shocked','End of line'],worker:['Build failed','Task complete... permanently','npm stop','Segfault in the great beyond'],docker:['Decomposed, not just containerized','docker rm -f life','Pod evicted','Image pulled... from this world'],container:['Decomposed, not just containerized','docker rm -f life','Pod evicted','Image pulled... from this world']};
  const pool=epitaphs[c.type]||['Gone but not forgotten','RIP','Process terminated'];
  const d={id:c.id,name:c.name,type:c.type,project:c.projectDisplay||c.project,cause,timestamp:Date.now(),level:c.level,epitaph:pool[Math.floor(Math.random()*pool.length)]};
  townHistory.deaths.unshift(d);if(townHistory.deaths.length>100)townHistory.deaths.length=100;
  localStorage.setItem('tt_deaths',JSON.stringify(townHistory.deaths));
  townHistory.events.unshift({type:'death',data:`${c.name} (${c.projectDisplay}) ${cause}`,ts:Date.now()});
  if(townHistory.events.length>200)townHistory.events.length=200;localStorage.setItem('tt_events',JSON.stringify(townHistory.events));
}
function recordSnapshot(){
  townHistory.snapshots.push({t:Date.now(),n:Object.keys(citizens).length,c:summary.total_cpu,m:summary.total_memory});
  if(townHistory.snapshots.length>1440)townHistory.snapshots.shift();
  localStorage.setItem('tt_snaps',JSON.stringify(townHistory.snapshots));
}

// ── World map ──────────────────────────────────────────────────────────────
const map=Array.from({length:ROWS},()=>new Uint8Array(COLS));
const buildings=[];
const BUILDING_PLOTS=[
  {r:3,c:3},{r:3,c:10},{r:3,c:16},{r:3,c:26},{r:3,c:33},{r:3,c:40},
  {r:10,c:3},{r:10,c:10},{r:10,c:16},{r:10,c:26},{r:10,c:33},{r:10,c:40},
  {r:21,c:3},{r:21,c:10},{r:21,c:16},{r:21,c:26},{r:21,c:33},{r:21,c:40},
  {r:28,c:3},{r:28,c:10},{r:28,c:16},{r:28,c:26},{r:28,c:33},{r:28,c:40},
];
const projectBuildings={};let knownProjects=new Set();
let tavernBldg=null, graveyardArea={x:2,y:29,w:6,h:5};

function generateTerrain(){
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++)map[r][c]=0;
  for(let r=26;r<33;r++)for(let c=34;c<44;c++)if(Math.hypot(r-29,c-39)<5.5)map[r][c]=2;
  // Graveyard area (dark ground)
  for(let r=graveyardArea.y;r<graveyardArea.y+graveyardArea.h&&r<ROWS;r++)for(let c=graveyardArea.x;c<graveyardArea.x+graveyardArea.w&&c<COLS;c++)map[r][c]=5;
  const rH=17,rV=23;
  for(let c=1;c<COLS-1;c++){map[rH][c]=1;map[rH+1][c]=1;}
  for(let r=1;r<ROWS-1;r++){map[r][rV]=1;map[r][rV+1]=1;}
  for(let c=1;c<22;c++){map[8][c]=1;map[19][c]=1;map[27][c]=1;}
  for(let c=25;c<COLS-1;c++){map[8][c]=1;map[19][c]=1;map[27][c]=1;}
  for(const col of[1,9,15,25,32,39])for(let r=1;r<ROWS-1;r++)if(map[r][col]===0)map[r][col]=1;
  addBuilding(14,20,6,4,'town_hall','Terminal Town');
  tavernBldg=addBuilding(14,10,4,3,'tavern','The Idle Flagon');
}
function addBuilding(row,col,w,h,type,label){for(let r=row;r<row+h&&r<ROWS;r++)for(let c=col;c<col+w&&c<COLS;c++)map[r][c]=r<row+h-1?4:3;const b={x:col,y:row,w,h,type,label};buildings.push(b);return b;}
function updateProjectBuildings(projects){
  if(!projects)return;let dirty=false;
  const sorted=Object.entries(projects).filter(([k])=>k!=='System').sort((a,b)=>b[1].count-a[1].count);
  if(projects['System'])sorted.push(['System',projects['System']]);
  for(const[pk,pd]of sorted){
    if(projectBuildings[pk]||knownProjects.has(pk))continue;
    const used=new Set(Object.values(projectBuildings).map(b=>`${b.y}_${b.x}`));
    const plot=BUILDING_PLOTS.find(p=>!used.has(`${p.r}_${p.c}`)&&map[p.r]&&map[p.r][p.c]!==2&&map[p.r][p.c]!==5);
    if(!plot)continue;
    const tier=Math.min(3,Math.floor((pd.totalUptime||0)/28800));// tier every 8h
    const b=addBuilding(plot.r,plot.c,pd.count>4?6:5,3,pd.dominantType||'terminal',pd.displayName);
    b.tier=tier; projectBuildings[pk]=b;knownProjects.add(pk);dirty=true;
  }
  if(dirty)worldDirty=true;
}
generateTerrain();

// ── Sprites ────────────────────────────────────────────────────────────────
const spriteCache={};
function createCharSprite(type,frame){
  const key=`${type}_${frame}`;if(spriteCache[key])return spriteCache[key];
  const s=document.createElement('canvas');s.width=s.height=16;const c=s.getContext('2d'),pal=PAL[type]||PAL.terminal;
  c.fillStyle='#ffd5b0';c.fillRect(5,1,6,5);c.fillStyle='#222';c.fillRect(6,3,1,1);c.fillRect(10,3,1,1);
  if(type==='ai'){c.fillStyle=pal.dark;c.fillRect(4,0,8,2);c.fillStyle=pal.light;c.fillRect(7,0,2,1);c.fillStyle='#bb88ff';c.fillRect(6,3,1,1);c.fillRect(10,3,1,1);}
  else if(type==='server'){c.fillStyle=pal.main;c.fillRect(4,0,8,2);c.fillStyle=pal.light;c.fillRect(5,0,6,1);}
  else if(type==='docker'||type==='container'){c.fillStyle=pal.main;c.fillRect(4,0,8,2);c.fillStyle='#fff';c.fillRect(6,0,4,1);}
  else if(type==='worker'){c.fillStyle=pal.main;c.fillRect(4,0,8,2);c.fillStyle=pal.dark;c.fillRect(4,1,1,1);c.fillRect(11,1,1,1);}
  else if(type==='town_crier'){c.fillStyle='#daa520';c.fillRect(4,0,8,2);c.fillRect(5,0,1,3);c.fillStyle='#ffd700';c.fillRect(6,0,4,1);}
  else{c.fillStyle='#555';c.fillRect(5,0,6,2);}
  c.fillStyle=pal.main;c.fillRect(4,6,8,5);c.fillStyle=pal.light;c.fillRect(7,7,2,3);
  c.fillStyle=pal.dark;if(frame===0){c.fillRect(2,7,2,4);c.fillRect(12,7,2,4);}else{c.fillRect(2,6,2,4);c.fillRect(12,8,2,4);}
  c.fillStyle='#ffd5b0';c.fillRect(2,frame===0?11:10,2,1);c.fillRect(12,frame===0?11:12,2,1);
  c.fillStyle='#334';if(frame===0){c.fillRect(5,11,3,4);c.fillRect(8,11,3,4);}else{c.fillRect(4,11,3,4);c.fillRect(9,11,3,4);}
  c.fillStyle='#222';c.fillRect(frame===0?5:4,15,3,1);c.fillRect(frame===0?8:9,15,3,1);
  if(type==='ai'){c.fillStyle='rgba(155,89,182,0.3)';c.fillRect(3,5,1,7);c.fillRect(12,5,1,7);}
  spriteCache[key]=s;return s;
}

// ── Citizen ────────────────────────────────────────────────────────────────
class Citizen {
  constructor(data){
    this.id=data.id;this.project=data.project||'System';this.projectDisplay=data.projectDisplay||this.project;
    this.update(data);
    let bldg=projectBuildings[this.project]||buildings.find(b=>b.type==='town_hall')||buildings[0];
    this.homeBldg=bldg; this.atTavern=false;
    this.worldX=(bldg.x+Math.random()*bldg.w)*TS;this.worldY=(bldg.y+bldg.h+0.5+Math.random()*2)*TS;
    this.targetX=this.worldX;this.targetY=this.worldY;
    this.frame=0;this.frameTimer=0;this.moveTimer=Math.random()*200;this.isMoving=false;
    this.selected=false;this.bubbleText='';this.bubbleTimer=0;this.spawnAnim=1.0;
    this.banishing=false;this.banishTimer=0;
    this.showBubble(this.subtitle||this.name);
  }
  update(d){this.pid=d.pid;this.name=d.name;this.subtitle=d.subtitle;this.type=d.type;this.project=d.project||this.project;this.projectDisplay=d.projectDisplay||this.projectDisplay;this.cwd=d.cwd||this.cwd||'';this.cmd=d.cmd;this.cpu=d.cpu;this.memory=d.memory;this.level=d.level;this.uptime=d.uptime;this.status=d.status;this.hp=d.hp;this.mp=d.mp;this.ppid=d.ppid||0;}
  showBubble(t){this.bubbleText=t;this.bubbleTimer=180;}
  tick(){
    if(this.spawnAnim>0)this.spawnAnim-=0.02;
    if(this.banishing){this.banishTimer++;return;}
    if(this.bubbleTimer>0)this.bubbleTimer--;
    this.frameTimer++;if(this.frameTimer>20){this.frameTimer=0;if(this.isMoving)this.frame=(this.frame+1)%2;}
    // Idle processes migrate to tavern
    if(tavernBldg&&this.cpu===0&&this.status==='sleeping'&&!this.atTavern){this.homeBldg=tavernBldg;this.atTavern=true;}
    else if(this.atTavern&&this.cpu>0){this.homeBldg=projectBuildings[this.project]||buildings.find(b=>b.type==='town_hall')||buildings[0];this.atTavern=false;}
    this.moveTimer--;if(this.moveTimer<=0){this.pickTarget();this.moveTimer=100+Math.random()*200;}
    const dx=this.targetX-this.worldX,dy=this.targetY-this.worldY,dist=Math.hypot(dx,dy);
    if(dist>2){const sp=0.8+(this.cpu/100)*0.5;this.worldX+=dx/dist*sp;this.worldY+=dy/dist*sp;this.isMoving=true;}else this.isMoving=false;
  }
  pickTarget(){const b=this.homeBldg,rng=6;this.targetX=Math.max(TS,Math.min(WORLD_W-TS*2,(b.x+b.w/2+(Math.random()-0.5)*rng*2)*TS));this.targetY=Math.max(TS,Math.min(WORLD_H-TS*2,(b.y+b.h+1+Math.random()*rng)*TS));}
  draw(c,cx2,cy2){
    let sx=this.worldX-cx2,sy=this.worldY-cy2;
    if(sx<-TS*2||sx>W/zoom+TS*2||sy<-TS*2||sy>H/zoom+TS*2)return;
    if(this.atTavern)sy+=Math.sin(gameTime*3+this.worldX)*2;// tavern bounce
    const hovered=!this.selected&&this.hitTest(mouseWorld.x,mouseWorld.y),detailed=this.selected||hovered,pal=PAL[this.type]||PAL.terminal,cX=sx+TS/2;
    c.save();
    if(this.banishing){const p=Math.min(1,this.banishTimer/40);c.globalAlpha=1-p;c.translate(cX,sy+TS/2);c.rotate(p*Math.PI*4);c.scale(1-p,1-p);c.translate(-cX,-(sy+TS/2));}
    if(this.spawnAnim>0){const s=1+this.spawnAnim*0.5;c.globalAlpha=1-this.spawnAnim;c.translate(cX,sy+TS);c.scale(s,s);c.translate(-cX,-(sy+TS));}
    c.fillStyle=PAL.shadow;c.beginPath();c.ellipse(cX,sy+TS-2,TS/3,TS/8,0,0,Math.PI*2);c.fill();
    c.imageSmoothingEnabled=false;c.drawImage(createCharSprite(this.type,this.frame),sx,sy-TS*0.2,TS,TS);
    let lY=sy-TS*0.28;
    c.font='bold 10px monospace';c.textAlign='center';const nW=c.measureText(this.name).width;
    lY-=14;c.fillStyle='rgba(0,0,0,0.7)';c.fillRect(cX-nW/2-4,lY,nW+8,14);c.fillStyle=pal.glow;c.fillText(this.name,cX,lY+11);
    if(detailed){
      if(this.projectDisplay&&this.projectDisplay!=='System'){c.font='9px monospace';const pW=c.measureText(this.projectDisplay).width;lY-=13;c.fillStyle='rgba(0,0,0,0.6)';c.fillRect(cX-pW/2-3,lY,pW+6,12);c.fillStyle='#ccc';c.fillText(this.projectDisplay,cX,lY+9);}
      const bW=TS*0.7,bH=4;lY-=(bH+3)*2+4;
      c.fillStyle='#111';c.fillRect(cX-bW/2-1,lY,bW+2,bH+2);c.fillStyle=this.hp>60?'#44ff44':this.hp>30?'#ffaa00':'#ff4444';c.fillRect(cX-bW/2,lY+1,bW*this.hp/100,bH);
      c.fillStyle='#111';c.fillRect(cX-bW/2-1,lY+bH+3,bW+2,bH+2);c.fillStyle='#4488ff';c.fillRect(cX-bW/2,lY+bH+4,bW*this.mp/100,bH);
      c.fillStyle='rgba(0,0,0,0.8)';c.fillRect(sx+TS+2,sy,22,14);c.fillStyle='#ffd700';c.font='bold 10px monospace';c.fillText(`L${this.level}`,sx+TS+13,sy+11);
      if(this.selected){c.strokeStyle=pal.glow;c.lineWidth=2;c.setLineDash([4,3]);c.beginPath();c.ellipse(cX,sy+TS-2,TS/2.2,TS/5,0,0,Math.PI*2);c.stroke();c.setLineDash([]);}
    }
    if(this.atTavern){c.fillStyle='#8b6914';c.fillRect(cX+TS*0.3,sy+TS*0.4,6,8);c.fillStyle='#fff';c.fillRect(cX+TS*0.3,sy+TS*0.35,6,3);}// mug
    if(this.bubbleTimer>0&&!detailed){const a=this.bubbleTimer<30?this.bubbleTimer/30:1;c.globalAlpha=a;c.font='9px monospace';const bT=this.bubbleText,bw=c.measureText(bT).width+10,bx=cX-bw/2,by=lY-22;c.fillStyle='rgba(255,255,255,0.9)';roundRect(c,bx,by,bw,16,3);c.fill();c.beginPath();c.moveTo(cX-3,by+16);c.lineTo(cX+3,by+16);c.lineTo(cX,by+20);c.closePath();c.fill();c.fillStyle='#222';c.textAlign='center';c.fillText(bT,cX,by+12);c.globalAlpha=1;}
    c.restore();
  }
  hitTest(wx,wy){return wx>=this.worldX&&wx<=this.worldX+TS&&wy>=this.worldY-TS*0.3&&wy<=this.worldY+TS;}
}
function roundRect(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.quadraticCurveTo(x+w,y,x+w,y+r);c.lineTo(x+w,y+h-r);c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);c.lineTo(x+r,y+h);c.quadraticCurveTo(x,y+h,x,y+h-r);c.lineTo(x,y+r);c.quadraticCurveTo(x,y,x+r,y);c.closePath();}

// ── Town Crier NPC ─────────────────────────────────────────────────────────
const townCrier={worldX:22*TS,worldY:19*TS,frame:0,timer:0,dir:1,bubbleText:'',bubbleTimer:0,commitQueue:[]};
function tickCrier(){townCrier.timer++;if(townCrier.timer%30===0)townCrier.frame=(townCrier.frame+1)%2;townCrier.worldX+=townCrier.dir*0.3;if(townCrier.worldX>25*TS)townCrier.dir=-1;if(townCrier.worldX<20*TS)townCrier.dir=1;if(townCrier.bubbleTimer>0)townCrier.bubbleTimer--;if(townCrier.bubbleTimer<=0&&townCrier.commitQueue.length){const msg=townCrier.commitQueue.shift();townCrier.bubbleText=msg.length>30?msg.slice(0,28)+'..':msg;townCrier.bubbleTimer=200;}}
function drawCrier(c,cx2,cy2){
  const sx=townCrier.worldX-cx2,sy=townCrier.worldY-cy2;if(sx<-TS*2||sx>W/zoom+TS*2)return;
  c.imageSmoothingEnabled=false;c.drawImage(createCharSprite('town_crier',townCrier.frame),sx,sy,TS,TS);
  c.font='bold 9px monospace';c.textAlign='center';c.fillStyle='rgba(0,0,0,0.7)';const nw=c.measureText('Town Crier').width;c.fillRect(sx+TS/2-nw/2-3,sy-12,nw+6,12);c.fillStyle='#ffe4b5';c.fillText('Town Crier',sx+TS/2,sy-2);
  if(townCrier.bubbleTimer>0){const a=Math.min(1,townCrier.bubbleTimer/30),t=townCrier.bubbleText;c.globalAlpha=a;c.font='8px monospace';const bw=c.measureText(t).width+8,bx=sx+TS/2-bw/2,by=sy-28;c.fillStyle='rgba(255,255,200,0.95)';roundRect(c,bx,by,bw,14,3);c.fill();c.fillStyle='#333';c.fillText(t,sx+TS/2,by+10);c.globalAlpha=1;}
}

// ── Particles ──────────────────────────────────────────────────────────────
const particles=[];
function spawnParticles(x,y,color,count=8){for(let i=0;i<count;i++)particles.push({x,y,vx:(Math.random()-0.5)*3,vy:-Math.random()*3-1,life:40+Math.random()*20,maxLife:60,color,size:2+Math.random()*3});}
function tickParticles(){for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx;p.y+=p.vy;p.vy+=0.05;p.life--;if(p.life<=0)particles.splice(i,1);}}
function drawParticles(c,cx2,cy2){for(const p of particles){c.globalAlpha=p.life/p.maxLife;c.fillStyle=p.color;c.fillRect(p.x-cx2,p.y-cy2,p.size,p.size);}c.globalAlpha=1;}

// ── Seasonal particles ─────────────────────────────────────────────────────
const seasonParts=[];
function tickSeason(){
  const s=getSeason();
  if(s==='winter'&&Math.random()<0.3)seasonParts.push({x:Math.random()*WORLD_W,y:camera.y-10,vx:Math.sin(gameTime)*0.3,vy:0.5+Math.random()*0.3,life:200,color:'#fff',size:2});
  if(s==='fall'&&Math.random()<0.15)seasonParts.push({x:Math.random()*WORLD_W,y:camera.y-10,vx:Math.sin(gameTime+Math.random()*5)*0.5,vy:0.8+Math.random()*0.4,life:180,color:['#cc6633','#dd8844','#bb5522'][Math.floor(Math.random()*3)],size:3});
  if(s==='spring'&&Math.random()<0.05)seasonParts.push({x:Math.random()*WORLD_W,y:camera.y+H/zoom,vx:(Math.random()-0.5)*0.3,vy:-0.3-Math.random()*0.2,life:120,color:['#ffaacc','#ffccdd','#fff'][Math.floor(Math.random()*3)],size:2});
  for(let i=seasonParts.length-1;i>=0;i--){const p=seasonParts[i];p.x+=p.vx;p.y+=p.vy;p.life--;if(p.life<=0)seasonParts.splice(i,1);}
}
function drawSeason(c,cx2,cy2){for(const p of seasonParts){c.globalAlpha=Math.min(1,p.life/30)*0.7;c.fillStyle=p.color;c.fillRect(p.x-cx2,p.y-cy2,p.size,p.size);}c.globalAlpha=1;}

// ── Fireflies ──────────────────────────────────────────────────────────────
const fireflies=[];for(let i=0;i<30;i++)fireflies.push({x:Math.random()*WORLD_W,y:Math.random()*WORLD_H,phase:Math.random()*Math.PI*2,speed:0.2+Math.random()*0.3,radius:1.5+Math.random()*2});
function drawFireflies(c,cx2,cy2,t){if(weather.type==='rain'||weather.type==='storm')return;for(const f of fireflies){const sx=f.x+Math.sin(t*f.speed+f.phase)*20-cx2,sy=f.y+Math.cos(t*f.speed*0.7+f.phase)*15-cy2;if(sx<-10||sx>W/zoom+10||sy<-10||sy>H/zoom+10)continue;c.globalAlpha=0.2+(Math.sin(t*2+f.phase)+1)/2*0.5;c.fillStyle='#ffffaa';c.shadowColor='#ffffaa';c.shadowBlur=6;c.beginPath();c.arc(sx,sy,f.radius,0,Math.PI*2);c.fill();}c.shadowBlur=0;c.globalAlpha=1;}

// ── Weather ────────────────────────────────────────────────────────────────
const weather={type:'clear',intensity:0,raindrops:[],lightning:0,cloudX:0};
function updateWeather(sys){if(!sys)return;const l=(sys.load_avg?sys.load_avg[0]:0)/(sys.cpu_count||1);weather.type=l<0.3?'clear':l<0.6?'cloudy':l<0.9?'rain':'storm';weather.intensity=Math.min(1,l);}
function tickWeather(){weather.cloudX+=0.3;if(weather.type==='rain'||weather.type==='storm'){const n=weather.type==='storm'?15:6;for(let i=0;i<n;i++)weather.raindrops.push({x:Math.random()*W/zoom+camera.x,y:camera.y-10,vy:8+Math.random()*4,life:60});}for(let i=weather.raindrops.length-1;i>=0;i--){const d=weather.raindrops[i];d.y+=d.vy;d.x+=1.5;d.life--;if(d.life<=0||d.y>camera.y+H/zoom)weather.raindrops.splice(i,1);}if(weather.lightning>0)weather.lightning--;if(weather.type==='storm'&&Math.random()<0.005)weather.lightning=4;}
function drawWeather(c,cx2,cy2){if(weather.type==='cloudy'||weather.type==='rain'||weather.type==='storm'){c.fillStyle='rgba(60,60,80,0.3)';for(let i=0;i<5;i++){const cx=((weather.cloudX*0.5+i*200)%(W/zoom+300))-150;c.beginPath();c.arc(cx,30+i*15,50+i*10,0,Math.PI*2);c.arc(cx+40,25+i*15,40+i*8,0,Math.PI*2);c.fill();}}if(weather.type==='rain'||weather.type==='storm'){c.strokeStyle='rgba(150,180,255,0.3)';c.lineWidth=1;for(const d of weather.raindrops){const sx=d.x-cx2,sy=d.y-cy2;c.beginPath();c.moveTo(sx,sy);c.lineTo(sx+3,sy+8);c.stroke();}}if(weather.lightning>0){c.fillStyle=`rgba(255,255,255,${weather.lightning*0.08})`;c.fillRect(0,0,W/zoom,H/zoom);}}

// ── Smoke ──────────────────────────────────────────────────────────────────
const smokeParticles=[];
function tickSmoke(){for(const[pk,bldg]of Object.entries(projectBuildings)){const pcs=Object.values(citizens).filter(c=>c.project===pk),cpu=pcs.reduce((s,c)=>s+c.cpu,0);if(!pcs.some(c=>c.type==='server')||cpu<1)continue;if(Math.random()<cpu/150)smokeParticles.push({x:(bldg.x+bldg.w/2)*TS+(Math.random()-0.5)*10,y:bldg.y*TS-10,vx:(Math.random()-0.5)*0.3,vy:-0.5-Math.random()*0.5,life:60+Math.random()*40,maxLife:100,size:4+Math.random()*4});}for(let i=smokeParticles.length-1;i>=0;i--){const p=smokeParticles[i];p.x+=p.vx;p.y+=p.vy;p.size+=0.05;p.life--;if(p.life<=0)smokeParticles.splice(i,1);}}
function drawSmoke(c,cx2,cy2){for(const p of smokeParticles){c.globalAlpha=p.life/p.maxLife*0.4;c.fillStyle='#666';c.beginPath();c.arc(p.x-cx2,p.y-cy2,p.size,0,Math.PI*2);c.fill();}c.globalAlpha=1;}

// ── Connections ────────────────────────────────────────────────────────────
function drawConnections(c,cx2,cy2,t){const byP={};for(const ci of Object.values(citizens)){if(!byP[ci.project])byP[ci.project]=[];byP[ci.project].push(ci);}for(const[,grp]of Object.entries(byP)){if(grp.length<2)continue;const pal=PAL[grp[0].type]||PAL.terminal;c.strokeStyle=pal.glow;c.globalAlpha=Math.sin(t*2)*0.05+0.1;c.lineWidth=1;c.setLineDash([4,6]);for(let i=0;i<grp.length-1;i++){c.beginPath();c.moveTo(grp[i].worldX+TS/2-cx2,grp[i].worldY+TS/2-cy2);c.lineTo(grp[i+1].worldX+TS/2-cx2,grp[i+1].worldY+TS/2-cy2);c.stroke();}c.setLineDash([]);}c.globalAlpha=1;}

// ── World rendering ────────────────────────────────────────────────────────
let worldCanvas,worldCtx,worldDirty=true,lastSeason='';
function renderWorldToCache(){
  const season=getSeason(),sg=SEASON_GRASS[season];
  worldCanvas=document.createElement('canvas');worldCanvas.width=WORLD_W;worldCanvas.height=WORLD_H;worldCtx=worldCanvas.getContext('2d');const c=worldCtx;
  for(let r=0;r<ROWS;r++)for(let col=0;col<COLS;col++){const x=col*TS,y=r*TS,t=map[r][col];
    if(t===0){c.fillStyle=(r+col)%3===0?sg[0]:(r+col)%3===1?sg[1]:sg[2];c.fillRect(x,y,TS,TS);if((r*7+col*13)%5===0){c.fillStyle=season==='winter'?'#8a9aaa':'#4a8b3f';c.fillRect(x+8,y+6,2,6);}}
    else if(t===1){c.fillStyle=PAL.path;c.fillRect(x,y,TS,TS);c.fillStyle=PAL.pathEdge;c.fillRect(x,y,TS,2);c.fillRect(x,y+TS-2,TS,2);}
    else if(t===2){c.fillStyle=season==='winter'?'#5a7a9a':PAL.water1;c.fillRect(x,y,TS,TS);}
    else if(t===3){c.fillStyle='#5a5a5a';c.fillRect(x,y,TS,TS);c.fillStyle='#636363';c.fillRect(x+2,y+2,TS-4,TS-4);}
    else if(t===4){c.fillStyle=PAL.wallBase;c.fillRect(x,y,TS,TS);c.fillStyle=PAL.wallTop;c.fillRect(x+2,y+2,TS-4,TS-4);}
    else if(t===5){c.fillStyle='#2a2a35';c.fillRect(x,y,TS,TS);c.fillStyle='#333340';c.fillRect(x+2,y+2,TS-4,TS-4);}// graveyard
  }
  // Buildings
  for(const b of buildings){const bx=b.x*TS,by=b.y*TS,bw=b.w*TS,bh=b.h*TS,pal=PAL[b.type]||PAL.terminal;
    c.fillStyle=pal.dark||'#444';c.fillRect(bx-4,by-8,bw+8,12);c.fillStyle=pal.main||'#666';c.fillRect(bx-2,by-6,bw+4,8);
    // Tier decorations
    if(b.tier>=2){c.fillStyle=pal.light||'#888';c.fillRect(bx-2,by-14,8,8);c.fillRect(bx+bw-6,by-14,8,8);}// turrets
    if(b.tier>=3){c.fillStyle='#ffd700';c.fillRect(bx+bw/2-2,by-20,4,12);}// flag pole
    const dx=bx+bw/2-TS/3,dy=by+bh-TS;c.fillStyle=PAL.doorA;c.fillRect(dx,dy,TS*0.6,TS);c.fillStyle=PAL.doorB;c.fillRect(dx+3,dy+3,TS*0.6-6,TS-3);
    for(let wr=0;wr<b.h-1;wr++)for(let wc=0;wc<b.w;wc++){if(wc===Math.floor(b.w/2)&&wr===b.h-2)continue;const wx=bx+wc*TS+TS*0.2,wy=by+wr*TS+TS*0.2;c.fillStyle='#1a1a3a';c.fillRect(wx,wy,TS*0.55,TS*0.55);}
    c.font='bold 11px monospace';c.textAlign='center';const sT=b.label,sW=c.measureText(sT).width+14;c.fillStyle='rgba(0,0,0,0.85)';c.fillRect(bx+bw/2-sW/2,by-24,sW,16);c.strokeStyle=pal.main;c.lineWidth=1;c.strokeRect(bx+bw/2-sW/2,by-24,sW,16);c.fillStyle=pal.glow||'#fff';c.fillText(sT,bx+bw/2,by-12);
  }
  // Graveyard tombstones
  const deaths=townHistory.deaths.slice(0,20);
  for(let i=0;i<deaths.length;i++){
    const gx=(graveyardArea.x+i%6)*TS+TS*0.3,gy=(graveyardArea.y+Math.floor(i/6))*TS+TS*0.2;
    c.fillStyle='#667';c.fillRect(gx,gy+TS*0.3,TS*0.4,TS*0.5);c.fillRect(gx+TS*0.05,gy+TS*0.1,TS*0.3,TS*0.3);
    c.fillStyle='#889';c.font='6px monospace';c.textAlign='center';c.fillText('RIP',gx+TS*0.2,gy+TS*0.35);
  }
  // Fountain
  const fx=24*TS,fy=16*TS;c.fillStyle='#556';c.beginPath();c.arc(fx,fy,TS*1.2,0,Math.PI*2);c.fill();c.fillStyle=PAL.water2;c.beginPath();c.arc(fx,fy,TS*0.9,0,Math.PI*2);c.fill();
  lastSeason=season;worldDirty=false;
}
function drawWorld(c){if(worldDirty||!worldCanvas||getSeason()!==lastSeason)renderWorldToCache();const sx=Math.max(0,Math.floor(camera.x)),sy=Math.max(0,Math.floor(camera.y)),sw=Math.min(WORLD_W-sx,W/zoom+1),sh=Math.min(WORLD_H-sy,H/zoom+1);c.drawImage(worldCanvas,sx,sy,sw,sh,0,0,sw,sh);}
let waterTime=0;
function drawWaterAnim(c,cx2,cy2){waterTime+=0.02;const sC=Math.max(0,Math.floor(cx2/TS)),eC=Math.min(COLS,Math.ceil((cx2+W/zoom)/TS)),sR=Math.max(0,Math.floor(cy2/TS)),eR=Math.min(ROWS,Math.ceil((cy2+H/zoom)/TS));for(let r=sR;r<eR;r++)for(let cl=sC;cl<eC;cl++){if(map[r][cl]!==2)continue;const x=cl*TS-cx2,y=r*TS-cy2;c.fillStyle=`rgba(100,180,255,${0.08+Math.sin(waterTime+r*0.5+cl*0.3)*0.15})`;c.fillRect(x,y,TS,TS);}}

// ── State ──────────────────────────────────────────────────────────────────
let citizens={},selectedId=null,summary={total:0,by_type:{},total_cpu:0,total_memory:0};
let frameCount=0,connected=false,gameTime=0,systemData=null;

// ── Reputation ─────────────────────────────────────────────────────────────
const reputation={score:parseInt(localStorage.getItem('tt_rep')||'50')};
function updateReputation(d){reputation.score=Math.max(0,Math.min(100,reputation.score+d));localStorage.setItem('tt_rep',reputation.score);document.getElementById('stat-rep').textContent=reputation.score;}

// ── Achievements ───────────────────────────────────────────────────────────
const ACHIEVEMENTS=[{id:'night_owl',name:'Night Owl',desc:'Processes running past midnight',icon:'🦉'},{id:'full_stack',name:'Full Stack',desc:'Server+container+terminal active',icon:'🏗️'},{id:'marathon',name:'Marathon',desc:'Process with 24h+ uptime',icon:'🏃'},{id:'crowded',name:'Crowded Town',desc:'15+ citizens at once',icon:'🏘️'},{id:'ghost',name:'Ghost Town',desc:'Only 1 citizen left',icon:'👻'},{id:'banisher',name:'The Banisher',desc:'Banish your first process',icon:'⚔️'},{id:'ai_army',name:'AI Uprising',desc:'5+ Claude instances',icon:'🤖'},{id:'docker_fleet',name:'Docker Fleet',desc:'3+ containers',icon:'🐳'},{id:'battler',name:'First Blood',desc:'Win a battle',icon:'🏆'},{id:'searcher',name:'Detective',desc:'Use search',icon:'🔍'},{id:'zoomer',name:'Eagle Eye',desc:'Use zoom',icon:'🔭'},{id:'musician',name:'DJ',desc:'Enable music',icon:'🎵'},{id:'photographer',name:'Photographer',desc:'Take a screenshot',icon:'📸'},{id:'gravekeeper',name:'Gravekeeper',desc:'Visit the graveyard (10+ tombstones)',icon:'⚰️'}];
const unlocked=new Set(JSON.parse(localStorage.getItem('tt_ach')||'[]'));
function unlock(id){if(unlocked.has(id))return;unlocked.add(id);localStorage.setItem('tt_ach',JSON.stringify([...unlocked]));const a=ACHIEVEMENTS.find(x=>x.id===id);if(a)showToast(`Achievement: ${a.icon} ${a.name}!`,'spawn');spawnParticles(W/2,H/2,'#ffd700',20);updateReputation(5);}
function checkAchievements(){const all=Object.values(citizens),h=new Date().getHours();if(h>=0&&h<5&&all.length>0)unlock('night_owl');if(all.some(c=>c.type==='server')&&all.some(c=>c.type==='container')&&all.some(c=>c.type==='terminal'))unlock('full_stack');if(all.some(c=>c.uptime>86400))unlock('marathon');if(all.length>=15)unlock('crowded');if(all.length===1)unlock('ghost');if(all.filter(c=>c.type==='ai').length>=5)unlock('ai_army');if(all.filter(c=>c.type==='container').length>=3)unlock('docker_fleet');if(townHistory.deaths.length>=10)unlock('gravekeeper');}
function toggleAchievements(){const el=document.getElementById('achievements-panel');el.classList.toggle('visible');if(el.classList.contains('visible'))document.getElementById('ach-list').innerHTML=ACHIEVEMENTS.map(a=>`<div class="ach-item ${unlocked.has(a.id)?'':'locked'}"><span class="ach-icon">${a.icon}</span><div class="ach-info"><div class="ach-name">${a.name}</div><div class="ach-desc">${a.desc}</div></div></div>`).join('');}

// ── Data fetching ──────────────────────────────────────────────────────────
function connectWS(){const ws=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/ws`);ws.onopen=()=>{connected=true;};ws.onclose=()=>{connected=false;setTimeout(connectWS,3000);};ws.onerror=()=>{ws.close();};ws.onmessage=e=>{try{processUpdate(JSON.parse(e.data));}catch(err){}};}
async function pollFallback(){try{const r=await fetch('/api/citizens');processUpdate(await r.json());}catch(e){}if(!connected)setTimeout(pollFallback,3000);}
function processUpdate(data){
  const nc=data.citizens||[];summary=data.summary||summary;
  if(data.projects)updateProjectBuildings(data.projects);
  if(data.system){systemData=data.system;updateWeather(systemData);}
  if(data.git_activity){updateTicker(data.git_activity);data.git_activity.forEach(g=>townCrier.commitQueue.push(`[${g.project}] ${g.message}`));}
  if(data.quests)updateQuests(data.quests);
  // Desktop notifications for crashes
  if(data.alerts&&Notification.permission==='granted')data.alerts.forEach(a=>{if(a.type==='server_crash')new Notification('Terminal Town',{body:`Server crashed!`});});
  const newIds=new Set(nc.map(c=>c.id));
  for(const cd of nc){if(citizens[cd.id])citizens[cd.id].update(cd);else{citizens[cd.id]=new Citizen(cd);showToast(`${cd.name} joined ${cd.projectDisplay||''}`.trim(),'spawn');spawnParticles(citizens[cd.id].worldX,citizens[cd.id].worldY,(PAL[cd.type]||PAL.terminal).glow,12);updateReputation(1);townHistory.events.unshift({type:'spawn',data:`${cd.name} joined`,ts:Date.now()});}}
  for(const id of Object.keys(citizens)){if(!newIds.has(id)){const c=citizens[id];showToast(`${c.name} left ${c.projectDisplay||''}`,'despawn');spawnParticles(c.worldX,c.worldY,'#ff4444',8);recordDeath(c,c.banishing?'banished':'departed');delete citizens[id];if(selectedId===id){selectedId=null;hidePanel();}updateReputation(-2);worldDirty=true;}}
  document.getElementById('stat-total').textContent=summary.total;document.getElementById('stat-cpu').textContent=summary.total_cpu.toFixed(1)+'%';document.getElementById('stat-mem').textContent=summary.total_memory.toFixed(1)+'%';document.getElementById('stat-rep').textContent=reputation.score;
}

// ── Quests ──────────────────────────────────────────────────────────────────
function updateQuests(quests){
  const el=document.getElementById('quest-list');if(!quests||!quests.length){el.innerHTML='<div class="quest-item"><span style="color:#555">All clear!</span></div>';return;}
  el.innerHTML=quests.map(q=>{
    const icon=q.type==='alert'?'❗':q.type==='warning'?'⚠️':q.type==='story'?'📜':'ℹ️';
    let bar='';if(q.type==='story'&&q.target)bar=`<div class="quest-progress"><div class="quest-fill" style="width:${Math.min(100,(q.progress||0)/q.target*100)}%"></div></div>`;
    return`<div class="quest-item ${q.type}"><span class="qi-icon">${icon}</span><div><div class="qi-title">${q.title}</div><div>${q.desc}</div>${bar}</div></div>`;
  }).join('');
}
function updateTicker(a){if(!a||!a.length)return;document.getElementById('ticker-content').textContent=a.map(x=>`[${x.project}] ${x.hash}: ${x.message} — ${x.time}`).join('   ●   ');}

// ── Toasts ─────────────────────────────────────────────────────────────────
function showToast(text,type='spawn'){const el=document.createElement('div');el.className=`toast ${type}`;el.textContent=(type==='spawn'?'+ ':'- ')+text;document.getElementById('toasts').appendChild(el);setTimeout(()=>el.remove(),4000);}

// ── Info panel ─────────────────────────────────────────────────────────────
function showPanel(c){document.getElementById('panel-name').textContent=`${c.name}  Lv.${c.level}`;const te=document.getElementById('panel-type');te.textContent=c.type.toUpperCase();te.className=`citizen-type type-${c.type}`;document.getElementById('panel-subtitle').textContent=`${c.projectDisplay||c.project} — ${c.subtitle}`;document.getElementById('panel-hp').style.width=c.hp+'%';document.getElementById('panel-hp-val').textContent=c.hp+'/100';document.getElementById('panel-mp').style.width=c.mp+'%';document.getElementById('panel-mp-val').textContent=c.mp+'/100';document.getElementById('panel-cmd').textContent=c.cmd;const uH=Math.floor(c.uptime/3600),uM=Math.floor((c.uptime%3600)/60);document.getElementById('panel-meta').innerHTML=`<span>PID:${c.pid}</span><span>CPU:${c.cpu}%</span><span>MEM:${c.memory}%</span><span>${uH}h${uM}m</span><span>${c.status}</span>`;document.getElementById('info-panel').classList.add('visible');}
function hidePanel(){document.getElementById('info-panel').classList.remove('visible');}

// ── Click ──────────────────────────────────────────────────────────────────
let battleMode=false;
function handleClick(wx,wy){let hit=null;for(const c of Object.values(citizens))if(c.hitTest(wx,wy)){hit=c;break;}if(selectedId&&citizens[selectedId])citizens[selectedId].selected=false;if(battleMode&&hit&&selectedId){runBattle(citizens[selectedId]||hit,hit);battleMode=false;canvas.style.cursor='crosshair';return;}if(hit){hit.selected=true;selectedId=hit.id;showPanel(hit);hit.showBubble(hit.subtitle||'Hello!');spawnParticles(hit.worldX+TS/2,hit.worldY,(PAL[hit.type]||PAL.terminal).glow,6);}else{selectedId=null;hidePanel();}}

// ── Minimap ────────────────────────────────────────────────────────────────
function drawMinimap(){const mw=160,mh=120,sx=mw/COLS,sy=mh/ROWS;mmCtx.clearRect(0,0,mw,mh);for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){mmCtx.fillStyle=[,'#5a4a30','#1a3a5a','#3a3a3a','#4a4a55','#2a2a35'][map[r][c]]||'#1a3a15';mmCtx.fillRect(c*sx,r*sy,sx+.5,sy+.5);}for(const c of Object.values(citizens)){mmCtx.fillStyle=(PAL[c.type]||PAL.terminal).main;mmCtx.fillRect((c.worldX/WORLD_W)*mw-1,(c.worldY/WORLD_H)*mh-1,3,3);}mmCtx.strokeStyle='rgba(255,255,255,0.5)';mmCtx.lineWidth=1;mmCtx.strokeRect((camera.x/WORLD_W)*mw,(camera.y/WORLD_H)*mh,(W/zoom/WORLD_W)*mw,(H/zoom/WORLD_H)*mh);}
mmCanvas.addEventListener('click',e=>{const r=mmCanvas.getBoundingClientRect();camera.x=((e.clientX-r.left)/r.width)*WORLD_W-W/zoom/2;camera.y=((e.clientY-r.top)/r.height)*WORLD_H-H/zoom/2;clampCamera();});

// ── Day/night + clock ──────────────────────────────────────────────────────
function getDayNight(){const t=new Date().getHours()+new Date().getMinutes()/60;if(t>=21||t<5)return'rgba(10,10,40,0.35)';if(t>=5&&t<7)return`rgba(40,20,10,${0.2-(t-5)*0.1})`;if(t>=19&&t<21)return`rgba(40,15,10,${(t-19)*0.15})`;return'rgba(0,0,0,0)';}
function updateClock(){const n=new Date();document.getElementById('clock').textContent=String(n.getHours()).padStart(2,'0')+':'+String(n.getMinutes()).padStart(2,'0');}

// ── Focus terminal ─────────────────────────────────────────────────────────
async function focusSelected(){if(!selectedId||!citizens[selectedId])return;const c=citizens[selectedId];showToast(`Switching to ${c.name}...`,'spawn');try{const r=await fetch('/api/focus',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pid:c.pid})});const d=await r.json();if(d.ok)showToast(`Focused in ${d.app}`,'spawn');else showToast(d.error||'Not found','despawn');}catch(e){showToast('Focus failed','despawn');}}

// ── Kill / Banish ──────────────────────────────────────────────────────────
async function banishSelected(){if(!selectedId||!citizens[selectedId])return;const c=citizens[selectedId];if(!confirm(`Banish ${c.name} (PID ${c.pid})?`))return;c.banishing=true;c.banishTimer=0;spawnParticles(c.worldX+TS/2,c.worldY,'#ff4444',20);try{await fetch('/api/kill',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pid:c.pid})});showToast(`${c.name} banished!`,'despawn');unlock('banisher');updateReputation(-3);}catch(e){showToast('Banish failed','despawn');c.banishing=false;}}

// ── Logs viewer ────────────────────────────────────────────────────────────
function openLogsForSelected(){if(!selectedId||!citizens[selectedId])return;const c=citizens[selectedId];openTerminal(c.cwd||'',`Logs @ ${c.projectDisplay||c.project}`);setTimeout(()=>{if(activeTermWs&&activeTermWs.readyState===WebSocket.OPEN)activeTermWs.send('tail -f *.log 2>/dev/null || ls -la\n');},500);}

// ── Terminal (PTY) ─────────────────────────────────────────────────────────
let activeTerm=null,activeTermWs=null,activeTermFit=null;
function openTerminalForSelected(){if(!selectedId||!citizens[selectedId])return;const c=citizens[selectedId];openTerminal(c.cwd||'',`${c.name} @ ${c.projectDisplay||c.project}`);}
function openTerminal(cwd,label){closeTerminal();inputMode='terminal';const panel=document.getElementById('terminal-panel'),container=document.getElementById('terminal-container');container.innerHTML='';document.getElementById('terminal-title').textContent=`> ${label||'Shell'} — ${cwd}`;panel.classList.add('visible');canvas.style.height='55vh';resize();const term=new Terminal({theme:{background:'#0a0a1a',foreground:'#e0e0e0',cursor:'#4ae04a'},fontSize:13,fontFamily:"'Courier New','Menlo',monospace",cursorBlink:true,scrollback:5000});const fit=new FitAddon.FitAddon();term.loadAddon(fit);term.open(container);setTimeout(()=>{fit.fit();const ws=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/ws/terminal?cwd=${encodeURIComponent(cwd)}`);ws.binaryType='arraybuffer';ws.onopen=()=>{ws.send(`\x01resize:${term.rows},${term.cols}`);};ws.onmessage=e=>{if(e.data instanceof ArrayBuffer)term.write(new Uint8Array(e.data));else term.write(e.data);};ws.onclose=()=>{term.write('\r\n\x1b[33m[ended]\x1b[0m\r\n');};term.onData(d=>{if(ws.readyState===WebSocket.OPEN)ws.send(d);});term.onResize(({rows,cols})=>{if(ws.readyState===WebSocket.OPEN)ws.send(`\x01resize:${rows},${cols}`);});activeTerm=term;activeTermWs=ws;activeTermFit=fit;window.addEventListener('resize',_tr);term.focus();},50);}
function _tr(){if(activeTermFit)try{activeTermFit.fit();}catch(e){}resize();}
function closeTerminal(){if(activeTermWs){activeTermWs.close();activeTermWs=null;}if(activeTerm){activeTerm.dispose();activeTerm=null;}activeTermFit=null;window.removeEventListener('resize',_tr);document.getElementById('terminal-panel').classList.remove('visible');document.getElementById('terminal-container').innerHTML='';canvas.style.height='';resize();inputMode='game';}

// ── Battle ─────────────────────────────────────────────────────────────────
function startBattle(){if(!selectedId||!citizens[selectedId])return;battleMode=true;canvas.style.cursor='url("data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'32\' height=\'32\'><text y=\'24\' font-size=\'24\'>⚔️</text></svg>") 16 16, crosshair';showToast('Click another citizen to battle!','spawn');}
function runBattle(c1,c2){const ov=document.getElementById('battle-overlay');ov.classList.add('visible');document.getElementById('battle-name-l').textContent=`${c1.name} (${c1.projectDisplay})`;document.getElementById('battle-name-r').textContent=`${c2.name} (${c2.projectDisplay})`;for(const[s,c]of[['l',c1],['r',c2]]){const el=document.getElementById(`battle-sprite-${s}`);el.innerHTML='';el.appendChild(createCharSprite(c.type,0));}let hp1=c1.hp,hp2=c2.hp;const log=document.getElementById('battle-log');log.innerHTML='';const a1=['Neural Blast','Code Strike','Memory Leak','Stack Overflow','Recursion Loop'],a2=['Byte Punch','Kernel Panic','Buffer Overflow','Seg Fault','Fork Bomb'];let turn=0;function bt(){if(hp1<=0||hp2<=0||turn>20){log.innerHTML+=`<div class="crit">${hp1>hp2?c1.name:c2.name} WINS!</div>`;log.scrollTop=log.scrollHeight;unlock('battler');return;}const atk=c1.cpu+c1.level+Math.random()*20,def=c2.mp/5+Math.random()*10,dmg=Math.max(1,Math.round(atk-def));hp2=Math.max(0,hp2-dmg);log.innerHTML+=`<div class="hit">${c1.name} uses ${a1[turn%a1.length]}! ${dmg} dmg!</div>`;document.getElementById('battle-hp-r').style.width=hp2+'%';if(hp2<=0){log.innerHTML+=`<div class="crit">${c1.name} WINS!</div>`;log.scrollTop=log.scrollHeight;unlock('battler');return;}setTimeout(()=>{const atk2=c2.cpu+c2.level+Math.random()*20,def2=c1.mp/5+Math.random()*10,dmg2=Math.max(1,Math.round(atk2-def2));hp1=Math.max(0,hp1-dmg2);log.innerHTML+=`<div class="hit">${c2.name} uses ${a2[turn%a2.length]}! ${dmg2} dmg!</div>`;document.getElementById('battle-hp-l').style.width=hp1+'%';log.scrollTop=log.scrollHeight;turn++;if(hp1<=0)log.innerHTML+=`<div class="crit">${c2.name} WINS!</div>`;else setTimeout(bt,600);},600);}document.getElementById('battle-hp-l').style.width='100%';document.getElementById('battle-hp-r').style.width='100%';setTimeout(bt,500);}
function closeBattle(){document.getElementById('battle-overlay').classList.remove('visible');}

// ── Chiptune ───────────────────────────────────────────────────────────────
let audioCtx=null,musicPlaying=false,musicInterval=null;
const PENTA=[262,294,330,392,440,524,588,660];
function toggleMusic(){if(!audioCtx)audioCtx=new(window.AudioContext||window.webkitAudioContext)();musicPlaying=!musicPlaying;const btn=document.getElementById('btn-music');if(musicPlaying){btn.textContent='♪ ON';btn.classList.add('active');unlock('musician');musicInterval=setInterval(()=>{const h=new Date().getHours(),tempo=h>=7&&h<18?200:h>=18&&h<21?350:500,wave=h>=21||h<7?'sine':h>=18?'triangle':'square';if(Math.random()<(h>=21||h<7?0.3:0.7)){const freq=PENTA[Math.floor(Math.random()*PENTA.length)]*(h>=21||h<7?0.5:1),osc=audioCtx.createOscillator(),gain=audioCtx.createGain();osc.type=wave;osc.frequency.value=freq;gain.gain.setValueAtTime(0.08,audioCtx.currentTime);gain.gain.exponentialRampToValueAtTime(0.001,audioCtx.currentTime+tempo/1000);osc.connect(gain);gain.connect(audioCtx.destination);osc.start();osc.stop(audioCtx.currentTime+tempo/1000);}},200);}else{btn.textContent='♪ OFF';btn.classList.remove('active');if(musicInterval){clearInterval(musicInterval);musicInterval=null;}}}

// ── Screenshot export ──────────────────────────────────────────────────────
function exportScreenshot(){canvas.toBlob(blob=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`terminal-town-${Date.now()}.png`;a.click();URL.revokeObjectURL(a.href);showToast('Screenshot saved!','spawn');unlock('photographer');},'image/png');}

// ── Voice lines ────────────────────────────────────────────────────────────
const VOICE_LINES={ai:['Processing neural pathways','I think, therefore I code','Generating response...','Analyzing your codebase'],server:['Serving requests faithfully','Listening on all ports','Request received, processing','Routes are my domain'],terminal:['Ready for commands','Awaiting your input','Shell standing by','At your service'],worker:['Building in progress','Compiling assets','Running tasks','Almost done...'],docker:['Containers up and running','Images pulled and ready','Orchestrating services','Pods healthy'],container:['Container healthy','Running in isolation','Image loaded']};
function speakCitizen(c){if(!('speechSynthesis' in window))return;speechSynthesis.cancel();const lines=VOICE_LINES[c.type]||['Hello!'];const u=new SpeechSynthesisUtterance(lines[Math.floor(Math.random()*lines.length)]);u.rate=0.85;u.pitch=c.type==='ai'?1.2:c.type==='docker'?0.7:1.0;u.volume=0.5;speechSynthesis.speak(u);}

// ── Newspaper ──────────────────────────────────────────────────────────────
async function openNewspaper(){try{const r=await fetch('/api/newspaper');const d=await r.json();document.getElementById('np-date').textContent=d.date||'';document.getElementById('np-headlines').innerHTML=(d.headlines||[]).map(h=>`<div>● ${h}</div>`).join('');document.getElementById('newspaper-overlay').classList.add('visible');}catch(e){showToast('Paper not available','despawn');}}
function closeNewspaper(){document.getElementById('newspaper-overlay').classList.remove('visible');}

// ── Stats dashboard ────────────────────────────────────────────────────────
function openStats(){document.getElementById('stats-overlay').classList.add('visible');drawSparklines();}
function closeStats(){document.getElementById('stats-overlay').classList.remove('visible');}
function drawSparklines(){
  const snaps=townHistory.snapshots.slice(-120);if(!snaps.length)return;
  for(const[canvasId,key,color]of[['chart-pop','n','#ffd700'],['chart-cpu-hist','c','#44ff44'],['chart-mem-hist','m','#5dade2']]){
    const cv=document.getElementById(canvasId);if(!cv)continue;const c=cv.getContext('2d'),w=cv.width,h=cv.height;
    c.clearRect(0,0,w,h);const vals=snaps.map(s=>s[key]),max=Math.max(...vals,1),min=Math.min(...vals,0);
    c.strokeStyle=color;c.lineWidth=2;c.beginPath();
    vals.forEach((v,i)=>{const x=i/(vals.length-1)*w,y=h-(v-min)/(max-min+0.001)*h*0.9-h*0.05;i===0?c.moveTo(x,y):c.lineTo(x,y);});
    c.stroke();c.fillStyle=color;c.font='10px monospace';c.fillText(`max:${Math.round(max)}`,5,12);c.fillText(`now:${Math.round(vals[vals.length-1])}`,5,h-5);
  }
  document.getElementById('stats-summary').innerHTML=`<span>Snapshots: ${townHistory.snapshots.length}</span> | <span>Deaths: ${townHistory.deaths.length}</span> | <span>Events: ${townHistory.events.length}</span>`;
}

// ── Process tree ───────────────────────────────────────────────────────────
async function openTree(){
  document.getElementById('tree-overlay').classList.add('visible');
  try{const r=await fetch('/api/tree');const data=await r.json();drawTree(data);}catch(e){showToast('Tree unavailable','despawn');}
}
function closeTree(){document.getElementById('tree-overlay').classList.remove('visible');}
function drawTree(cits){
  const cv=document.getElementById('tree-canvas');if(!cv)return;const c=cv.getContext('2d');c.clearRect(0,0,cv.width,cv.height);
  const byPid={};cits.forEach(ci=>byPid[ci.pid]=ci);
  // Group by project
  const byProj={};cits.forEach(ci=>{const p=ci.projectDisplay||ci.project||'System';(byProj[p]||(byProj[p]=[])).push(ci);});
  let x=20,y=30;c.font='11px monospace';
  for(const[proj,group]of Object.entries(byProj)){
    c.fillStyle='#ffd700';c.fillText(`── ${proj} ──`,x,y);y+=18;
    group.forEach(ci=>{const pal=PAL[ci.type]||PAL.terminal;c.fillStyle=pal.glow;c.fillText(`  ${ci.name}`,x,y);c.fillStyle='#666';c.fillText(`PID:${ci.pid} ${ci.subtitle}`,x+100,y);y+=15;if(y>cv.height-20){y=30;x+=380;}});
    y+=10;
  }
}

// ── QR / Mobile spectate ───────────────────────────────────────────────────
async function openQR(){
  try{const r=await fetch('/api/qr');const d=await r.json();
    document.getElementById('qr-url').textContent=d.url;
    if(typeof qrcode!=='undefined'){const qr=qrcode(0,'L');qr.addData(d.url);qr.make();document.getElementById('qr-container').innerHTML=qr.createSvgTag(5);}
    else{document.getElementById('qr-container').innerHTML=`<div style="padding:20px;border:1px dashed #444;color:#888">Open: ${d.url}</div>`;}
    document.getElementById('qr-overlay').classList.add('visible');
  }catch(e){showToast('QR unavailable','despawn');}
}
function closeQR(){document.getElementById('qr-overlay').classList.remove('visible');}

// ── Game loop ──────────────────────────────────────────────────────────────
function gameLoop(){
  frameCount++;gameTime+=0.016;
  if(inputMode==='game'){if(keys['w']||keys['ArrowUp'])camera.y-=8/zoom;if(keys['s']||keys['ArrowDown'])camera.y+=8/zoom;if(keys['a']||keys['ArrowLeft'])camera.x-=8/zoom;if(keys['d']||keys['ArrowRight'])camera.x+=8/zoom;if(keys['w']||keys['s']||keys['a']||keys['d']||keys['ArrowUp']||keys['ArrowDown']||keys['ArrowLeft']||keys['ArrowRight'])clampCamera();}
  for(const c of Object.values(citizens))c.tick();
  tickParticles();tickWeather();tickSmoke();tickSeason();tickCrier();
  if(frameCount%120===0)checkAchievements();
  if(frameCount%3600===0)recordSnapshot();// every ~60s
  ctx.save();ctx.scale(zoom,zoom);
  drawWorld(ctx);drawWaterAnim(ctx,camera.x,camera.y);drawSmoke(ctx,camera.x,camera.y);drawConnections(ctx,camera.x,camera.y,gameTime);
  const sorted=Object.values(citizens).sort((a,b)=>a.worldY-b.worldY);for(const c of sorted)c.draw(ctx,camera.x,camera.y);
  drawCrier(ctx,camera.x,camera.y);
  drawParticles(ctx,camera.x,camera.y);drawFireflies(ctx,camera.x,camera.y,gameTime);drawSeason(ctx,camera.x,camera.y);drawWeather(ctx,camera.x,camera.y);
  ctx.fillStyle=getDayNight();ctx.fillRect(0,0,W/zoom,H/zoom);
  ctx.restore();
  if(frameCount%10===0)drawMinimap();if(frameCount%60===0)updateClock();
  if(selectedId&&citizens[selectedId]&&frameCount%30===0)showPanel(citizens[selectedId]);
  requestAnimationFrame(gameLoop);
}

// ── Boot ───────────────────────────────────────────────────────────────────
if('Notification' in window&&Notification.permission==='default')Notification.requestPermission();
updateClock();connectWS();setTimeout(pollFallback,1000);gameLoop();
document.getElementById('stat-rep').textContent=reputation.score;
console.log('%c Terminal Town loaded!','font-size:16px;color:#ffd700;');
console.log('%cWASD=pan /=search Tab=cycle P=screenshot N=newspaper D=stats T=tree Q=QR Ctrl+scroll=zoom','color:#888;');
