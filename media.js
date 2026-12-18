let motionView=null;
function clearMotion(){
  if(!motionView)return;
  motionView.el.pause?.();motionView.el.remove();URL.revokeObjectURL(motionView.url);motionView=null;
}
function renderDynamic(pack,colors){
  $('model').hidden=!!pack.dynamic;$('movingView').hidden=!pack.dynamic;$('animationBar').hidden=!pack.dynamic;
  if(!pack.dynamic){clearMotion();return false;}
  if(motionView?.pack===pack&&motionView.version===pack.patternVersion){
    if(motionView.ready)for(const slot of pack.slots){
      const index=slot.index<0?(pack.doc.materials?.length||0):slot.index;
      motionView.el.model.materials[index]?.pbrMetallicRoughness.setBaseColorFactor(materialFactor(pack,slot,colors));
    }
    return true;
  }
  const prev=motionView?.pack===pack&&motionView.ready?motionView.el:null;
  const remembered=prev?{clip:prev.animationName,time:prev.currentTime,playing:!prev.paused,orbit:prev.getCameraOrbit().toString()}:null;
  clearMotion();$('clip').hidden=true;$('play').hidden=true;$('motionStatus').textContent='正在载入动画预览…';
  const el=document.createElement('model-viewer'),url=URL.createObjectURL(importedBlob(pack,colors,true));
  const view={pack,el,url,version:pack.patternVersion,ready:false};motionView=view;
  el.setAttribute('camera-controls','');el.setAttribute('loading','eager');el.setAttribute('interaction-prompt','none');
  el.setAttribute('shadow-intensity','0.55');el.setAttribute('animation-crossfade-duration','0');el.setAttribute('alt',pack.name);
  el.addEventListener('error',()=>{if(motionView===view)$('motionStatus').textContent='动画预览加载失败。请检查模型，或在支持 WebGL 2 的浏览器中打开。';});
  el.addEventListener('load',()=>{
    if(motionView!==view)return;
    view.ready=true;
    const clips=el.availableAnimations;
    $('clip').replaceChildren(...clips.map((name,i)=>new Option(name||'片段 '+(i+1),name)));
    $('clip').hidden=!clips.length;$('play').hidden=!clips.length;
    $('motionStatus').textContent=clips.length?'动画片段':'模型预览';
    if(clips.length){
      el.animationName=clips.includes(remembered?.clip)?remembered.clip:clips[0];$('clip').value=el.animationName;
      $('clip').onchange=()=>{el.animationName=$('clip').value;el.currentTime=0;};
      $('play').onclick=()=>{if(el.paused)el.play();else el.pause();$('play').textContent=el.paused?'播放':'暂停';};
    }
    if(remembered){el.cameraOrbit=remembered.orbit;el.currentTime=remembered.time;if(remembered.playing)el.play();}
    $('play').textContent=el.paused?'播放':'暂停';render();
  });
  $('movingView').replaceChildren(el);el.src=url;
  return true;
}

const patternLimit=12*1024*1024;
async function applyPattern(pack,slot,blob,name){
  if(blob){
    requireModel(slot.canTexture,'此材质缺少 UV 坐标，请先在建模软件中展开 UV。');
    requireModel(blob.size>0&&blob.size<=patternLimit,'图案图片最大为 12 MB。');
    const head=new Uint8Array(await blob.slice(0,8).arrayBuffer());
    const type=head[0]===137&&head[1]===80&&head[2]===78&&head[3]===71?'image/png':head[0]===255&&head[1]===216?'image/jpeg':'';
    requireModel(type,'请选择 PNG 或 JPEG 格式的图案。');
    const bitmap=await createImageBitmap(blob);
    let data=null;
    try{
      if(!pack.dynamic){
        const scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height)),cv=document.createElement('canvas');
        cv.width=Math.max(1,Math.round(bitmap.width*scale));cv.height=Math.max(1,Math.round(bitmap.height*scale));
        const ctx=cv.getContext('2d');ctx.drawImage(bitmap,0,0,cv.width,cv.height);data=ctx.getImageData(0,0,cv.width,cv.height);
      }
    }finally{bitmap.close();}
    slot.pattern={name,blob:blob.slice(0,blob.size,type),data};
  }else{delete slot.pattern;}
  for(const part of pack.groups)if(part.material===slot){
    if(!Object.hasOwn(part,'originalTexture'))part.originalTexture=part.texture;
    part.texture=slot.pattern?.data??part.originalTexture;
  }
  pack.patternVersion++;
}
async function fetchPattern(link,signal){
  let url;try{url=new URL(link);}catch{throw Error('请输入完整的图片直链。');}
  requireModel(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password,'请使用 HTTP 或 HTTPS 图片直链。');
  let response;
  try{response=await fetch(url.href,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal});}
  catch{throw Error('无法读取图片。请检查网络和图片直链，或将图片保存后从本机选择。');}
  requireModel(response.ok,'图片服务器返回 '+response.status+'，请检查直链或选择本机图片。');
  requireModel(Number(response.headers.get('Content-Length'))<=patternLimit,'图案图片最大为 12 MB。');
  const reader=response.body.getReader(),chunks=[];let bytes=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;
    if(bytes>patternLimit){await reader.cancel();throw Error('图案图片最大为 12 MB。');}chunks.push(value);}}
  finally{reader.releaseLock();}
  return {blob:new Blob(chunks),name:url.pathname.split('/').pop()||'网络图案'};
}
function textureThumbnail(pack,slot){
  if(slot.pattern)return slot.pattern.blob;
  const tc=pack.doc.materials?.[slot.index]?.pbrMetallicRoughness?.baseColorTexture;
  const tex=pack.doc.textures?.[tc?.index],img=pack.doc.images?.[tex?.source??tex?.extensions?.EXT_texture_webp?.source];
  const bv=pack.doc.bufferViews?.[img?.bufferView];
  if(!bv)return null;
  return new Blob([new Uint8Array(pack.source,pack.jsonEnd+8+(bv.byteOffset??0),bv.byteLength)],{type:img.mimeType});
}
function openPatterns(pack){
  showPanel('更换材质图案');
  const body=$('dialogBody');body.innerHTML='<div class="pattern-form"><label>选择材质<select id="patternSlot"></select></label><div class="pattern-preview"><img alt="当前颜色贴图" hidden><span></span></div><p>新图案沿用模型的 UV 排布，与当前材质颜色叠加。各套配色共用此图案。</p><div class="pattern-buttons"><button class="upload-action" id="localPattern">选择本机图片</button><input type="file" id="patternFile" accept="image/png,image/jpeg" hidden><button id="restorePattern" class="text-action">恢复原图</button></div><label>或使用网络图片直链<div class="pattern-link"><input id="patternUrl" type="url" placeholder="https://…"><button class="text-action" id="loadPattern">读取图片</button></div></label><small>支持 PNG、JPEG，最大 12 MB。图片网站需允许跨域读取。</small><p id="patternStatus" role="status"></p></div>';
  const select=$('patternSlot'),file=$('patternFile'),urlInput=$('patternUrl'),status=$('patternStatus');
  const pick=$('localPattern'),remote=$('loadPattern'),restore=$('restorePattern'),img=body.querySelector('img'),info=body.querySelector('.pattern-preview span');
  let thumb='',busy=false,cancel=new AbortController();
  pack.slots.forEach((s,i)=>select.add(new Option(s.name+(s.canTexture?'':'（无 UV）'),i)));
  select.value=Math.max(0,pack.slots.findIndex(s=>s.canTexture));
  function show(){
    const s=pack.slots[select.value],blob=textureThumbnail(pack,s);
    if(thumb)URL.revokeObjectURL(thumb);thumb=blob?URL.createObjectURL(blob):'';
    img.hidden=!thumb;if(thumb)img.src=thumb;else img.removeAttribute('src');
    info.textContent=s.pattern?s.pattern.name:blob?'原始颜色贴图':'当前为纯色材质';
    pick.disabled=remote.disabled=busy||!s.canTexture;restore.disabled=busy||!s.pattern;
    urlInput.disabled=busy||!s.canTexture;select.disabled=busy;
    if(!s.canTexture)status.textContent='这个材质缺少 UV 坐标，需要先在建模软件中展开 UV。';
  }
  async function edit(source){
    if(busy)return;const slot=pack.slots[select.value];busy=true;show();status.textContent='正在处理图案…';
    try{
      const item=await source();
      if(cancel.signal.aborted)return;
      await applyPattern(pack,slot,item?.blob,item?.name);
      if(PACKS[active]===pack)render();
      try{await saveUpload(pack,pack.unsavedFile);delete pack.unsavedFile;status.textContent=item?'新图案已应用并保存到模型库。':'已恢复原图。';}
      catch{status.textContent='已应用到本次预览。请导出 GLB 保存更改。';}
    }catch(e){status.textContent=e.name==='InvalidStateError'?'图片无法解码，请选择有效的 PNG 或 JPEG。':e.message;}
    finally{busy=false;file.value='';if(status.isConnected)show();}
  }
  select.onchange=()=>{status.textContent='';show();};pick.onclick=()=>file.click();file.onchange=()=>{const f=file.files[0];if(f)edit(()=>({blob:f,name:f.name}));};
  remote.onclick=()=>edit(()=>fetchPattern(urlInput.value.trim(),AbortSignal.any([cancel.signal,AbortSignal.timeout(30000)])));
  restore.onclick=()=>edit(()=>null);
  $('dialog').addEventListener('close',()=>{cancel.abort();if(thumb)URL.revokeObjectURL(thumb);},{once:true});show();
}
