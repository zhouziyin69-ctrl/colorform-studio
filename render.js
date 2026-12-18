const rgb = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hex = values => '#'+values.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('').toUpperCase();
const meshCache=new Map();
function meshFor(pack){
  if(pack.imported)return pack.groups;
  if(!meshCache.has(pack.id))meshCache.set(pack.id,buildPack(pack));
  return meshCache.get(pack.id);
}
function textureCoord(v,wrap){
  if(wrap===33071)return Math.min(1,Math.max(0,v));
  if(wrap===33648){const t=v-2*Math.floor(v/2);return t<=1?t:2-t;}
  return v-Math.floor(v);
}
// Orthographic rendering with a depth buffer. Works offline, including without WebGL.
function drawModel(canvas,pack,colors,yaw,pitch,zoom=1){
  const bounds=canvas.getBoundingClientRect();
  if(!bounds.width||!bounds.height)return;
  const ratio=Math.min(Math.max(window.devicePixelRatio||1,1.5),2,1500/bounds.width);
  const w=Math.round(bounds.width*ratio),h=Math.round(bounds.height*ratio);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(w,h),pix=im.data;
  const depth=new Float32Array(w*h);depth.fill(-Infinity);
  const cy=Math.cos(yaw),sy=Math.sin(yaw),ce=Math.cos(pitch),se=Math.sin(pitch);
  const scale=Math.min(w/(pack.fit*1.16),h/(pack.fit*0.82))*zoom;
  for(const part of meshFor(pack)){
    const role=part.material?.role??part.mat;
    const useOriginal=part.material&&(role<0||colors===pack.colors);
    const base=rgb(useOriginal?part.material.base:typeof role==='number'?colors[role]:role),p=part.p,n=part.n;
    const X=[0,0,0],Y=[0,0,0],Z=[0,0,0],L=[0,0,0];
    for(let i=0;i<p.length;i+=9){
      for(let k=0;k<3;k++){
        const j=i+k*3,x=p[j],y=p[j+1],z=p[j+2],forward=sy*x+cy*z;
        X[k]=w*0.5+(cy*x-sy*z)*scale;Y[k]=h*0.50-(ce*y-se*forward)*scale;
        Z[k]=ce*forward+se*y;
        const nx=n[j],ny=n[j+1],nz=n[j+2];
        const left=nx*cy-nz*sy,front=nx*sy+nz*cy;
        L[k]=0.67+0.29*Math.max(0,-0.52*left+0.72*ny+0.46*front)+0.115*(ny+1)/2+0.065*Math.max(0,front);
      }
      const ax=X[1]-X[0],ay=Y[1]-Y[0],bx=X[2]-X[0],by=Y[2]-Y[0],area=ax*by-ay*bx;
      if(Math.abs(area)<0.00001||(!part.doubleSided&&area>0))continue;
      const minX=Math.max(0,Math.ceil(Math.min(...X)-0.5)),maxX=Math.min(w-1,Math.floor(Math.max(...X)-0.5));
      const minY=Math.max(0,Math.ceil(Math.min(...Y)-0.5)),maxY=Math.min(h-1,Math.floor(Math.max(...Y)-0.5));
      for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
        const dx=x+0.5-X[0],dy=y+0.5-Y[0],u=(dx*by-dy*bx)/area,v=(ax*dy-ay*dx)/area;
        if(u<0||v<0||u+v>1.000001)continue;
        const at=y*w+x,z=Z[0]+u*(Z[1]-Z[0])+v*(Z[2]-Z[0]);
        if(z<=depth[at])continue;
        const light=L[0]+u*(L[1]-L[0])+v*(L[2]-L[0]);
        let texel=0;
        if(part.texture){
          const j=i/3*2,uv=part.uv,t=part.texture;
          const s=textureCoord(uv[j]*(1-u-v)+uv[j+2]*u+uv[j+4]*v,part.sampler.wrapS);
          const q=textureCoord(uv[j+1]*(1-u-v)+uv[j+3]*u+uv[j+5]*v,part.sampler.wrapT);
          texel=4*(Math.min(t.width-1,Math.floor(s*t.width))+t.width*Math.min(t.height-1,Math.floor(q*t.height)));
        }
        const tint=part.tint,start=i/3*4;
        let alpha=part.alpha??1;
        if(part.texture)alpha*=part.texture.data[texel+3]/255;
        if(tint)alpha*=(tint[start+3]*(1-u-v)+tint[start+7]*u+tint[start+11]*v)/255;
        if((part.alphaMode==='MASK'&&alpha<part.cutoff)||(part.alphaMode==='BLEND'&&alpha<=0))continue;
        depth[at]=z;
        for(let c=0;c<3;c++){
          let channel=base[c]*light;
          if(part.texture)channel*=part.texture.data[texel+c]/255;
          if(tint)channel*=(tint[start+c]*(1-u-v)+tint[start+4+c]*u+tint[start+8+c]*v)/255;
          pix[at*4+c]=channel;
        }
        pix[at*4+3]=part.alphaMode==='BLEND'?255*alpha:255;
      }
    }
  }
  ctx.putImageData(im,0,0);
}
function exportModel(pack,colors,title){
  if(pack.imported)return exportImported(pack,colors,title);
  const encoder=new TextEncoder(),chunks=[],bufferViews=[],accessors=[],materials=[],primitives=[];
  let length=0;
  function attr(values,isPosition){
    const view=bufferViews.length;chunks.push(new Uint8Array(values.buffer,values.byteOffset,values.byteLength));
    bufferViews.push({buffer:0,byteOffset:length,byteLength:values.byteLength,target:34962});length+=values.byteLength;
    const accessor={bufferView:view,componentType:5126,count:values.length/3,type:'VEC3'};
    if(isPosition){
      accessor.min=[Infinity,Infinity,Infinity];accessor.max=[-Infinity,-Infinity,-Infinity];
      values.forEach((v,i)=>{const j=i%3;accessor.min[j]=Math.min(accessor.min[j],v);accessor.max[j]=Math.max(accessor.max[j],v);});
    }
    accessors.push(accessor);return accessors.length-1;
  }
  for(const g of meshFor(pack)){
    const color=typeof g.mat==='number'?colors[g.mat]:g.mat;
    const linear=rgb(color).map(c=>{const v=c/255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;});
    materials.push({name:typeof g.mat==='number'?pack.roles[g.mat]:color,pbrMetallicRoughness:{baseColorFactor:[...linear,1],metallicFactor:0,roughnessFactor:0.68}});
    primitives.push({attributes:{POSITION:attr(g.p,true),NORMAL:attr(g.n,false)},material:materials.length-1});
  }
  const gltf={asset:{version:'2.0',generator:'Colorform Studio'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:pack.name}],meshes:[{primitives}],materials,accessors,bufferViews,buffers:[{byteLength:length}]};
  const json=encoder.encode(JSON.stringify(gltf)),padded=Math.ceil(json.length/4)*4,result=new Uint8Array(28+padded+length),view=new DataView(result.buffer);
  [0x46546c67,2,result.length,padded,0x4e4f534a].forEach((v,i)=>view.setUint32(i*4,v,true));
  result.fill(32,20,20+padded);result.set(json,20);view.setUint32(20+padded,length,true);view.setUint32(24+padded,0x004e4942,true);
  let offset=28+padded;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}
  downloadGlb([result],pack.name,title);
}
function downloadGlb(chunks,name,title){
  const url=URL.createObjectURL(new Blob(chunks,{type:'model/gltf-binary'})),a=document.createElement('a');
  a.href=url;a.download=(name+'_'+title).replace(/[\\/:*?"<>|]/g,'')+'.glb';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
