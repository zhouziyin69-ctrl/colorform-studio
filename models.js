/* Parametric, original templates. Coordinates and normals also feed the GLB exporter. */
const PACKS = [
  {id:'radio', name:'复古收音机', en:'Retro Radio', roles:['机身与格栅','面板与提手','调频旋钮'], colors:['#68826C','#F0E6CB','#D77B48'], yaw:0.43, fit:4.8},
  {id:'lamp', name:'蘑菇台灯', en:'Mushroom Lamp', roles:['灯罩','灯柱','底座饰环'], colors:['#CC7457','#F3DDB9','#795744'], yaw:0.38, fit:4.35},
  {id:'camera', name:'胶片相机', en:'Film Camera', roles:['机身蒙皮','顶盖与底盖','快门与饰条'], colors:['#536A79','#DCD7C7','#CD834D'], yaw:0.42, fit:4.45}
];
function buildPack(pack) {
  const groups=new Map();
  function vertex(mat,p,n){
    if(!groups.has(mat))groups.set(mat,{mat,p:[],n:[]});
    const g=groups.get(mat);g.p.push(...p);g.n.push(...n);
  }
  function quad(mat,a,b,c,d){for(const v of [a,b,c,a,c,d])vertex(mat,v[0],v[1]);}
  function box(mat,center,size,r){
    const half=size.map(n=>n/2);r=Math.min(r,...half)*0.999;
    const grid=half.map(h=>{const values=[];for(let k=0;k<=4;k++)values.push(-h+r*k/4);
      for(let k=0;k<=4;k++)values.push(h-r+r*k/4);return values;});
    function point(v){
      const inner=v.map((x,i)=>Math.max(-half[i]+r,Math.min(half[i]-r,x)));
      const delta=v.map((x,i)=>x-inner[i]),len=Math.hypot(...delta)||1,n=delta.map(x=>x/len);
      return [inner.map((x,i)=>center[i]+x+n[i]*r),n];
    }
    for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
      const u=(axis+1)%3,w=(axis+2)%3;
      function at(i,j){const p=[0,0,0];p[axis]=sign*half[axis];p[u]=grid[u][i];p[w]=grid[w][j];return point(p);}
      for(let i=0;i<grid[u].length-1;i++)for(let j=0;j<grid[w].length-1;j++){
        const a=at(i,j),b=at(i+1,j),c=at(i+1,j+1),d=at(i,j+1);
        if(sign>0)quad(mat,a,b,c,d);else quad(mat,a,d,c,b);
      }
    }
  }
  // A profile runs from the front/bottom axis around the outside to the opposite axis.
  function lathe(mat,center,profile,axis='y',segments=64){
    function ring(i,theta,slope){
      const [r,h]=profile[i],co=Math.cos(theta),si=Math.sin(theta);
      const radial=slope[0],axial=slope[1];
      const p=axis==='y'?[r*co,h,-r*si]:[r*co,r*si,h];
      const n=axis==='y'?[radial*co,axial,-radial*si]:[radial*co,radial*si,axial];
      return [p.map((v,j)=>v+center[j]),n];
    }
    for(let i=0;i<profile.length-1;i++){
      const dr=profile[i+1][0]-profile[i][0],dh=profile[i+1][1]-profile[i][1],l=Math.hypot(dr,dh);
      const normal=[dh/l,-dr/l];
      for(let k=0;k<segments;k++){
        const a=k*2*Math.PI/segments,b=(k+1)*2*Math.PI/segments;
        quad(mat,ring(i,a,normal),ring(i,b,normal),ring(i+1,b,normal),ring(i+1,a,normal));
      }
    }
  }
  function wheel(mat,pos,r,depth,axis='z'){
    const b=Math.min(0.035,r*0.15,depth*0.25),d=depth/2;
    lathe(mat,pos,[[0,-d],[r-b,-d],[r,-d+b],[r,d-b],[r-b,d],[0,d]],axis);
  }
  const ink='#343C36',metal='#B8B5A2';
  if(pack.id==='radio'){
    box(0,[0,-0.12,0],[3.62,2.27,1.13],0.25);
    box(1,[0,-0.12,0.525],[3.36,2.01,0.16],0.15);
    for(const x of [-1.21,1.21]){
      box(ink,[x,-1.29,0],[0.48,0.18,0.67],0.075);
      box(2,[x,0.995,0],[0.31,0.12,0.34],0.045);
      box(1,[x,1.25,0],[0.18,0.53,0.23],0.085);
    }
    box(1,[0,1.51,0],[2.60,0.2,0.24],0.093);
    wheel(0,[-0.55,-0.12,0.625],0.848,0.065);
    wheel(ink,[-0.55,-0.12,0.672],0.785,0.043);
    for(let i=-7;i<=7;i++){
      const y=i*0.099,w=2*Math.sqrt(0.79**2-y*y);
      box(0,[-0.55,y-0.12,0.711],[w,0.063,0.067],0.029);
    }
    box(ink,[0.999,0.42,0.63],[0.91,0.28,0.072],0.052);
    for(let i=0;i<11;i++)box(i===7?2:1,[0.637+i*0.071,0.41,0.674],[0.014,i===7?0.153:i%2?0.052:0.079,0.013],0.005);
    wheel(ink,[1,-0.14,0.653],0.346,0.096);
    wheel(2,[1,-0.14,0.735],0.295,0.16);
    box(1,[1,-0.008,0.817],[0.033,0.154,0.012],0.005);
    for(let i=0;i<3;i++)box(i===2?2:0,[0.72+i*0.27,-0.69,0.65],[0.20,0.083,0.095],0.032);
    for(let i=0;i<6;i++)box(ink,[1.804,-0.35+i*0.105,-0.035],[0.012,0.034,0.53],0.005);
  }else if(pack.id==='lamp'){
    lathe(1,[0,0,0],[[0,-1.55],[0.83,-1.55],[0.92,-1.49],[0.94,-1.39],[0.9,-1.33],[0.53,-1.28],[0.29,-1.15],[0.22,-1.0],[0.22,0.58],[0,0.58]]);
    wheel(2,[0,-1.38,0],0.943,0.063,'y');
    const dome=[[0,0.22],[1.47,0.22],[1.52,0.26]];
    for(let i=0;i<=30;i++){const t=i*Math.PI/60;dome.push([1.52*Math.cos(t),0.31+1.22*Math.sin(t)]);}
    lathe(0,[0,0,0],dome);wheel(1,[0,0.22,0],1.46,0.042,'y');
    wheel(2,[0,-0.63,0.225],0.103,0.075);
  }else{
    box(0,[0,-0.16,0],[3.24,1.81,0.94],0.18);
    box(1,[0,0.66,0],[3.25,0.42,0.96],0.12);
    box(1,[0,-1.01,0],[3.21,0.22,0.94],0.095);
    box(1,[0.19,0.87,0],[1.02,0.42,0.78],0.13);
    box(ink,[0.19,0.91,0.392],[0.60,0.22,0.07],0.055);
    wheel(2,[0.13,-0.15,0.495],0.75,0.11);
    wheel(ink,[0.13,-0.15,0.65],0.688,0.27);
    wheel(metal,[0.13,-0.15,0.80],0.62,0.064);
    wheel(ink,[0.13,-0.15,0.88],0.576,0.16);
    wheel('#39535A',[0.13,-0.15,0.97],0.423,0.043);
    wheel('#233B42',[0.13,-0.15,0.995],0.31,0.04);
    wheel(2,[1.05,0.935,0],0.225,0.16,'y');
    wheel(ink,[-1.03,0.91,0],0.30,0.15,'y');
    box(ink,[-1.1,0.61,0.48],[0.45,0.20,0.06],0.044);
    box(2,[1.17,0.23,0.47],[0.32,0.060,0.048],0.022);
    for(let i=0;i<5;i++)box(0,[-1.44+i*0.1,-0.21,0.47],[0.045,1.02,0.07],0.020);
  }
  return [...groups.values()].map(g=>({...g,p:new Float32Array(g.p),n:new Float32Array(g.n)}));
}
