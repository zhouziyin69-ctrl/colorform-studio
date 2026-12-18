let serviceAvailable=false;
async function initAIService(){
  $('engineMode').onclick=openAISettings;
  $('chooseRef').onclick=()=>$('refFile').click();
  $('clearRef').onclick=()=>{const s=activeState();s.reference=null;s.referenceName='';s.message='';updateReference();};
  $('refFile').onchange=async()=>{
    const file=$('refFile').files[0],s=activeState();if(!file)return;
    s.reading=true;s.message='正在读取参考图…';updateReference();setBusy();
    try{
      requireModel(file.size<=16*1024*1024,'参考图最大为 16 MB。');
      requireModel(['image/png','image/jpeg','image/webp'].includes(file.type),'请选择 PNG、JPEG 或 WebP 参考图。');
      const bitmap=await createImageBitmap(file);
      try{
        const scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height)),cv=document.createElement('canvas');
        cv.width=Math.max(1,Math.round(bitmap.width*scale));cv.height=Math.max(1,Math.round(bitmap.height*scale));
        const c=cv.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,cv.width,cv.height);c.drawImage(bitmap,0,0,cv.width,cv.height);
        s.reference=cv.toDataURL('image/jpeg',0.85);s.referenceName=file.name;s.message='参考图已就绪，可以直接生成。';
      }finally{bitmap.close();}
    }catch(e){s.message=e.name==='InvalidStateError'?'参考图无法解码，请更换图片。':e.message;}
    finally{s.reading=false;$('refFile').value='';updateReference();setBusy();}
  };
  hasAI=!!sessionStorage.getItem('colorform-ai');
  $('engineMode').textContent=hasAI?'AI 设置':'设置 AI 服务';
  return;
  try{
    const response=await fetch('api/engine'),data=await response.json();
    serviceAvailable=response.ok&&typeof data.ai==='boolean';hasAI=serviceAvailable&&data.ai;
    if(hasAI)$('engineMode').textContent='AI 设置 · '+data.model;
  }catch{}
}
function updateReference(){
  const s=activeState(),img=$('refPreview');
  if(s.reference){if(img.getAttribute('src')!==s.reference)img.src=s.reference;}else img.removeAttribute('src');
  img.hidden=!s.reference;$('clearRef').hidden=!s.reference;
  $('chooseRef').disabled=$('clearRef').disabled=!!(s.reading||s.busy);
  $('refName').textContent=s.referenceName||'＋ 上传配色参考图';$('aiStatus').textContent=s.message||'';
}
function openAISettings(){
  openDialog('设置联网 AI 服务');const body=$('dialogBody');
  body.innerHTML='<form id="aiForm" class="ai-settings"><label>服务商<select id="provider"><option value="openai">OpenAI</option><option value="qwen">阿里云百炼（北京）</option></select></label><label id="spaceLabel" hidden>业务空间 ID<input id="spaceID"></label><label>视觉模型<input id="visionModel" value="gpt-5-mini" required></label><label>API Key<input id="aiKey" type="password" autocomplete="off" required></label><p>密钥仅保存在当前浏览器标签页的会话中。生成时参考图、描述和材质名称会发送给所选服务商，调用可能产生费用。</p><button class="primary" type="submit">使用此服务</button><small role="status"></small></form>';
  const form=$('aiForm'),provider=$('provider'),model=$('visionModel'),space=$('spaceID');
  const saved=JSON.parse(sessionStorage.getItem('colorform-ai')||'null');
  if(saved){provider.value=saved.provider;model.value=saved.model;space.value=saved.workspace||'';$('aiKey').value=saved.key;}
  function toggle(){const qwen=provider.value==='qwen';$('spaceLabel').hidden=!qwen;space.required=qwen;}
  toggle();provider.onchange=()=>{toggle();model.value=provider.value==='qwen'?'qwen3-vl-plus':'gpt-5-mini';$('aiKey').value='';};
  form.onsubmit=e=>{e.preventDefault();if(provider.value==='qwen'&&!/^[a-zA-Z0-9-]{1,80}$/.test(space.value.trim())){form.querySelector('small').textContent='请填写正确的业务空间 ID。';return;}
    sessionStorage.setItem('colorform-ai',JSON.stringify({provider:provider.value,model:model.value.trim(),workspace:space.value.trim(),key:$('aiKey').value.trim()}));
    hasAI=true;$('engineMode').textContent='AI 设置';$('dialog').close();notify('AI 服务已配置。');};
}
async function requestPalette(payload){
  const cfg=JSON.parse(sessionStorage.getItem('colorform-ai')||'null');
  if(!cfg)throw Error('请先设置 AI 服务。');
  const endpoint=cfg.provider==='qwen'?'https://'+cfg.workspace+'.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions':'https://api.openai.com/v1/chat/completions';
  const instructions='你是产品配色师。根据参考图的色相、面积比例、明暗与用户要求，为模型材质按顺序设计三套不同配色，分别忠实还原、柔和协调、强调对比。只返回 JSON 对象 {"variants":[{"name":"中文名","colors":["#RRGGBB","#RRGGBB","#RRGGBB"]}]}，必须恰好三套。';
  const text=JSON.stringify({model:payload.pack,roles:payload.roles||['主色','辅色','点缀色'],prompt:payload.prompt});
  const content=payload.image?[{type:'text',text},{type:'image_url',image_url:{url:payload.image}}]:text;
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+cfg.key},body:JSON.stringify({model:cfg.model,messages:[{role:'system',content:instructions},{role:'user',content}]}),signal:AbortSignal.timeout(85000)});
  if(!response.ok)throw Error('模型服务返回 '+response.status+'，请检查密钥、额度和模型名称。');
  const data=await response.json();return JSON.parse(data.choices[0].message.content.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));
}
