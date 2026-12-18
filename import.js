/* Only preview geometry is transformed. Downloads reuse the original binary chunks. */
const ROLE_TITLES=['主色','辅色','点缀色'];
const IMPORT_LIMIT=64*1024*1024;
function requireModel(ok,message){if(!ok)throw new Error(message);}
function linearToByte(v){return 255*(v<=0.0031308?12.92*v:1.055*v**(1/2.4)-0.055);}
const identity4=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function nodeMatrix(node){
  if(node.matrix)return node.matrix;
  const [x,y,z,w]=node.rotation||[0,0,0,1],[a,b,c]=node.scale||[1,1,1];
  return [(1-2*y*y-2*z*z)*a,2*(x*y+w*z)*a,2*(x*z-w*y)*a,0,
    2*(x*y-w*z)*b,(1-2*x*x-2*z*z)*b,2*(y*z+w*x)*b,0,
    2*(x*z+w*y)*c,2*(y*z-w*x)*c,(1-2*x*x-2*y*y)*c,0,...(node.translation||[0,0,0]),1];
}
function multiply4(a,b){
  return Array.from({length:16},(_,i)=>{const k=i-i%4,r=i%4;
    return a[r]*b[k]+a[r+4]*b[k+1]+a[r+8]*b[k+2]+a[r+12]*b[k+3];});
}
function normalTransform(m){
  const a=m[0],b=m[4],c=m[8],d=m[1],e=m[5],f=m[9],g=m[2],h=m[6],i=m[10];
  const matrix=[e*i-f*h,f*g-d*i,d*h-e*g,c*h-b*i,a*i-c*g,b*g-a*h,b*f-c*e,c*d-a*f,a*e-b*d];
  const det=a*matrix[0]+b*matrix[1]+c*matrix[2];
  return {matrix,sign:Math.sign(det)};
}
function accessReader(doc,bin,id){
  const acc=doc.accessors?.[id],bv=doc.bufferViews?.[acc?.bufferView];
  requireModel(acc&&bv&&!acc.sparse&&bv.buffer===0,'请将模型导出为普通、非稀疏的 GLB 网格。');
  const sizes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
  const reads={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'};
  const lanes={VEC4:4,VEC3:3,VEC2:2,SCALAR:1}[acc.type],bytes=sizes[acc.componentType];
  const stride=bv.byteStride??(lanes*bytes),offset=(bv.byteOffset??0)+(acc.byteOffset??0);
  const end=offset+(acc.count-1)*stride+lanes*bytes;
  requireModel(bytes&&lanes&&Number.isSafeInteger(acc.count)&&acc.count>0&&stride>=lanes*bytes&&offset>=0&&end<=bin.byteLength&&end<=(bv.byteOffset??0)+bv.byteLength,'模型顶点数据不完整，请重新导出 GLB。');
  const read=bin[reads[acc.componentType]].bind(bin),divisor={5120:127,5121:255,5122:32767,5123:65535}[acc.componentType];
  return {count:acc.count,lanes,get(i,k=0){const value=read(offset+i*stride+k*bytes,true);return acc.normalized&&divisor?Math.max(-1,value/divisor):value;}};
}
async function importGlb(file){
  requireModel(/\.glb$/i.test(file.name),'请选择 .glb 文件。3ds Max 模型请先导出为 GLB。');
  requireModel(file.size<=IMPORT_LIMIT,'文件超过 64 MB，请减面或缩小贴图后再上传。');
  const source=await file.arrayBuffer(),dv=new DataView(source);
  requireModel(source.byteLength>=28&&dv.getUint32(0,true)===0x46546c67&&dv.getUint32(4,true)===2&&dv.getUint32(8,true)===source.byteLength,'文件不是完整的 GLB 2.0 模型。');
  const jsonEnd=20+dv.getUint32(12,true);
  requireModel(dv.getUint32(16,true)===0x4e4f534a&&jsonEnd+8<=source.byteLength&&dv.getUint32(jsonEnd+4,true)===0x004e4942,'GLB 缺少内嵌的模型数据。');
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(source,20,jsonEnd-20)));
  const binary=new DataView(source,jsonEnd+8,dv.getUint32(jsonEnd,true));
  requireModel(doc.buffers?.length===1&&!doc.buffers[0].uri,'请在导出 GLB 时将所有资源嵌入同一个文件。');
  requireModel(!(doc.extensionsRequired||[]).some(x=>/draco|meshopt|basisu|gpu_instancing/.test(x)),'当前预览支持普通网格和内嵌 PNG、JPEG 贴图，请关闭几何压缩、实例化和纹理压缩后导出。');
  const scene=doc.scenes?.[doc.scene??0],groups=[],materials=new Map(),images=new Map(),previewNotes=new Set();
  const dynamic=!!(doc.animations?.length||doc.skins?.length||doc.meshes?.some(m=>m.primitives.some(p=>p.targets?.length)));
  requireModel(!(doc.images||[]).some(img=>img.uri&&!img.uri.startsWith('data:image/')),'请重新导出 GLB，并把外部贴图嵌入文件。');
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  let triangles=0,nodes=0,texturePixels=0;
  async function imageData(index){
    if(images.has(index))return images.get(index);
    const img=doc.images?.[index],bv=doc.bufferViews?.[img?.bufferView];
    requireModel(bv&&bv.buffer===0&&['image/png','image/jpeg','image/webp'].includes(img.mimeType),'请使用内嵌的 PNG、JPEG 或 WebP 颜色贴图。');
    const pixels=new Uint8Array(source,binary.byteOffset+(bv.byteOffset??0),bv.byteLength);
    const bitmap=await createImageBitmap(new Blob([pixels],{type:img.mimeType}),{resizeQuality:'high'});
    try{
      const ratio=Math.min(1,1024/Math.max(bitmap.width,bitmap.height)),cv=document.createElement('canvas');
      cv.width=Math.max(1,Math.round(bitmap.width*ratio));cv.height=Math.max(1,Math.round(bitmap.height*ratio));
      texturePixels+=cv.width*cv.height;
      requireModel(texturePixels<=16*1024*1024,'颜色贴图过多，请合并材质后再上传。');
      const ctx=cv.getContext('2d');ctx.drawImage(bitmap,0,0,cv.width,cv.height);
      const data=ctx.getImageData(0,0,cv.width,cv.height);images.set(index,data);return data;
    }finally{bitmap.close();}
  }
  const seenNodes=new Set();
  async function visit(id,parent){
    requireModel(!seenNodes.has(id)&&++nodes<=20000,'模型节点层级无效或过多。');
    seenNodes.add(id);
    const node=doc.nodes?.[id];requireModel(node,'模型缺少场景节点。');
    requireModel(!node.extensions?.EXT_mesh_gpu_instancing,'请在导出前将实例转换为普通网格。');
    const world=multiply4(parent,nodeMatrix(node)),normal=normalTransform(world);
    if(node.mesh!==undefined&&normal.sign!==0){
      const mesh=doc.meshes?.[node.mesh];requireModel(mesh,'模型缺少网格。');
      for(const prim of mesh.primitives){
        requireModel((prim.mode??4)===4&&!prim.extensions?.KHR_draco_mesh_compression,'请导出为三角网格并关闭 Draco 压缩。');
        const count=doc.accessors?.[prim.indices??prim.attributes.POSITION]?.count;
        requireModel(Number.isInteger(count)&&count>0&&count%3===0&&(triangles+=count/3)<=250000,'当前支持单个模型最多 25 万个三角面，请检查网格或减面后导出。');
        const mi=prim.material??-1,mat=mi===-1?{}:doc.materials?.[mi];requireModel(mat,'模型材质索引无效。');
        const pbr=mat.pbrMetallicRoughness||{},factor=pbr.baseColorFactor||[1,1,1,1],base=hex(factor.slice(0,3).map(linearToByte));
        if(!materials.has(mi))materials.set(mi,{index:mi,name:mat.name||'材质 '+(materials.size+1),base,role:-1,canTexture:true});
        const tc=pbr.baseColorTexture,tf=tc?.extensions?.KHR_texture_transform||{},uvKey='TEXCOORD_'+(tf.texCoord??tc?.texCoord??0);
        if(prim.attributes[uvKey]===undefined)materials.get(mi).canTexture=false;
        if(dynamic)continue;
        const pos=accessReader(doc,binary,prim.attributes.POSITION),ix=prim.indices===undefined?null:accessReader(doc,binary,prim.indices);
        const normals=prim.attributes.NORMAL===undefined?null:accessReader(doc,binary,prim.attributes.NORMAL);
        requireModel(pos.lanes===3,'模型坐标格式无效。');
        const group={material:materials.get(mi),mat:base,p:new Float32Array(count*3),n:new Float32Array(count*3),doubleSided:!!mat.doubleSided,
          alpha:factor[3],alphaMode:mat.alphaMode,cutoff:mat.alphaCutoff??0.5};
        let uv=null;
        if(tc){
          const tex=doc.textures?.[tc.index];requireModel(tex,'模型缺少颜色贴图。');
          group.texture=await imageData(tex.source??tex.extensions?.EXT_texture_webp?.source);
          group.sampler=doc.samplers?.[tex.sampler]||{};
        }
        if(prim.attributes[uvKey]!==undefined){uv=accessReader(doc,binary,prim.attributes[uvKey]);group.uv=new Float32Array(count*2);group.sampler??={};}
        requireModel(!tc||uv,'模型的颜色贴图缺少对应 UV 坐标。');
        const vc=prim.attributes.COLOR_0===undefined?null:accessReader(doc,binary,prim.attributes.COLOR_0);
        if(vc)group.tint=new Uint8ClampedArray(count*4);
        if(mat.alphaMode==='BLEND')previewNotes.add('半透明材质采用简化预览');
        const rot=tf.rotation||0,co=Math.cos(rot),si=Math.sin(rot),uvScale=tf.scale||[1,1],uvOffset=tf.offset||[0,0];
        for(let j=0;j<count;j++){
          const k=normal.sign<0&&j%3!==0?(j%3===1?j+1:j-1):j,i=ix?ix.get(k):k;
          requireModel(Number.isInteger(i)&&i>=0&&i<pos.count,'模型顶点索引无效。');
          const x=pos.get(i),y=pos.get(i,1),z=pos.get(i,2);
          for(let c=0;c<3;c++){
            const v=world[c]*x+world[c+4]*y+world[c+8]*z+world[c+12];group.p[3*j+c]=v;
            lo[c]=Math.min(lo[c],v);hi[c]=Math.max(hi[c],v);
          }
          if(normals){
            const a=normals.get(i),b=normals.get(i,1),c=normals.get(i,2),m=normal.matrix;
            const nx=m[0]*a+m[1]*b+m[2]*c,ny=m[3]*a+m[4]*b+m[5]*c,nz=m[6]*a+m[7]*b+m[8]*c;
            const len=(Math.hypot(nx,ny,nz)||1)*normal.sign;group.n.set([nx/len,ny/len,nz/len],3*j);
          }
          if(uv){const u=uv.get(i)*uvScale[0],v=uv.get(i,1)*uvScale[1];group.uv.set([uvOffset[0]+co*u-si*v,uvOffset[1]+si*u+co*v],2*j);}
          if(vc){for(let c=0;c<3;c++)group.tint[j*4+c]=linearToByte(vc.get(i,c));group.tint[j*4+3]=vc.lanes===4?255*vc.get(i,3):255;}
        }
        if(!normals)for(let j=0;j<group.p.length;j+=9){
          const p=group.p,ax=p[j+3]-p[j],ay=p[j+4]-p[j+1],az=p[j+5]-p[j+2],bx=p[j+6]-p[j],by=p[j+7]-p[j+1],bz=p[j+8]-p[j+2];
          const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx,len=Math.hypot(x,y,z)||1;
          for(let k=0;k<3;k++)group.n.set([x/len,y/len,z/len],j+k*3);
        }
        groups.push(group);
      }
    }
    for(const child of node.children||[])await visit(child,world);
  }
  for(const root of scene?.nodes||[])await visit(root,identity4);
  const span=Math.max(...hi.map((v,i)=>v-lo[i]));
  requireModel(dynamic?materials.size:groups.length&&Number.isFinite(span)&&span>0,'所选场景没有可预览的三角网格。');
  const center=hi.map((v,i)=>(v+lo[i])/2);
  for(const g of groups)for(let j=0;j<g.p.length;j++)g.p[j]=(g.p[j]-center[j%3])*3.5/span;
  const slots=[...materials.values()];
  const named=slots.filter(s=>!/^#[0-9a-f]{6}$/i.test(s.name)),first=[...named,...slots.filter(s=>!named.includes(s))].slice(0,3);
  const colors=['#829985','#E7DFCD','#BD8665'];first.forEach((s,i)=>{s.role=i;colors[i]=s.base;});
  return {id:'uploaded',imported:true,dynamic,name:file.name.replace(/\.glb$/i,''),en:'我的模型',roles:ROLE_TITLES,colors,yaw:0.38,fit:5.4,groups,slots,doc,source,jsonEnd,patternVersion:0,previewNotes:[...previewNotes]};
}
function materialFactor(pack,slot,colors){
  const original=pack.doc.materials?.[slot.index]?.pbrMetallicRoughness?.baseColorFactor??[1,1,1,1];
  if(colors===pack.colors||slot.role<0||colors[slot.role].toUpperCase()===slot.base)return original;
  const linear=rgb(colors[slot.role]).map(c=>{const v=c/255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;});
  return [...linear,original[3]];
}
function importedBlob(pack,colors,preview=false){
  const doc=structuredClone(pack.doc),chunks=[];
  const originalBinLength=new DataView(pack.source).getUint32(pack.jsonEnd,true);
  let binLength=originalBinLength;
  for(const slot of pack.slots){
    const recolored=colors!==pack.colors&&slot.role>=0&&colors[slot.role].toUpperCase()!==slot.base;
    if(!recolored&&!slot.pattern&&!(preview&&slot.index<0))continue;
    let index=slot.index;
    if(index<0){
      doc.materials??=[];index=doc.materials.push({name:slot.name})-1;
      for(const mesh of doc.meshes)for(const prim of mesh.primitives)if(prim.material===undefined)prim.material=index;
    }
    const pbr=doc.materials[index].pbrMetallicRoughness??={};
    if(recolored)pbr.baseColorFactor=materialFactor(pack,slot,colors);
    if(slot.pattern){
      const {blob,name}=slot.pattern;
      (doc.bufferViews??=[]).push({buffer:0,byteOffset:binLength,byteLength:blob.size});
      const source=(doc.images??=[]).push({name,mimeType:blob.type,bufferView:doc.bufferViews.length-1})-1;
      const previous=pbr.baseColorTexture||{},sampler=doc.textures?.[previous.index]?.sampler;
      const tex=(doc.textures??=[]).push(sampler===undefined?{source}:{source,sampler})-1;
      pbr.baseColorTexture={...previous,index:tex};
      const padding=(4-blob.size%4)%4;
      chunks.push(blob,new Uint8Array(padding));binLength+=blob.size+padding;
    }
  }
  if(chunks.length)doc.buffers[0].byteLength=binLength;
  const json=new TextEncoder().encode(JSON.stringify(doc)),size=Math.ceil(json.length/4)*4,header=new Uint8Array(20+size),dv=new DataView(header.buffer);
  const tail=new Uint8Array(pack.source,pack.jsonEnd+8+originalBinLength);
  [0x46546c67,2,header.length+8+binLength+tail.length,size,0x4e4f534a].forEach((v,i)=>dv.setUint32(i*4,v,true));
  header.fill(32,20);header.set(json,20);
  const binHeader=new Uint8Array(8),bh=new DataView(binHeader.buffer);bh.setUint32(0,binLength,true);bh.setUint32(4,0x004e4942,true);
  return new Blob([header,binHeader,new Uint8Array(pack.source,pack.jsonEnd+8,originalBinLength),...chunks,tail],{type:'model/gltf-binary'});
}
function exportImported(pack,colors,title){downloadGlb([importedBlob(pack,colors)],pack.name,title);}
