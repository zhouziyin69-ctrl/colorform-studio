const $=id=>document.getElementById(id);
const icons={
 cube:'<path d="m12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5"/>',
 sliders:'<path d="M3 7h5m5 0h8M3 17h10m5 0h3"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
 orbit:'<ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-28 12 12)"/><path d="M7 4c3-2 9 5 10 10 1 3 0 5-1 6"/>',
 reset:'<path d="M4 10a8 8 0 1 1 1 7 M4 4v6h6"/>',
 spark:'<path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z M20 2v4m-2-2h4"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5 M4 16v5h16v-5"/>'};
document.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+icons[el.dataset.icon]+'</svg>';});
const states=PACKS.map(pack=>({variants:presets(pack),selected:0,prompt:'',label:'内置推荐 · 点击切换预览',busy:false}));
let active=0,yaw=0,pitch=0.23,zoom=1,frame=0,toastTimer,hasAI=false;
const activeState=()=>states[active];
const current=()=>activeState().variants[activeState().selected];
function notify(msg){clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').classList.add('show');toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3900);}
function render(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;const pack=PACKS[active];if(!renderDynamic(pack,current().colors))drawModel($('model'),pack,current().colors,yaw,pitch,zoom);});}
function home(){yaw=PACKS[active].yaw;pitch=0.22;zoom=1;if(motionView?.pack===PACKS[active])motionView.el.cameraOrbit='auto auto auto';render();}
function selectedPack(i){
  active=i;const pack=PACKS[i],state=activeState();
  $('mapping').hidden=!pack.imported;$('patterns').hidden=!pack.imported;$('viewportLabel').hidden=!!pack.imported;
  $('packName').textContent=pack.name;$('packEn').textContent=pack.en;
  $('prompt').placeholder=pack.imported?'例如：主色用墨绿，辅色用奶油白，点缀色用焦糖橙。':'例如：鼠尾草绿的机身，搭配奶油白，再用一点焦糖橙点缀。';
  $('prompt').value=state.prompt;count();home();refresh();updateReference();setBusy();
  [...$('packs').children].forEach((button,k)=>button.setAttribute('aria-pressed',k===i));
}
function makePackButtons(container,dialog=false,builtinsOnly=false){
  container.replaceChildren();
  PACKS.forEach((p,i)=>{
    if(builtinsOnly&&p.imported)return;
    const button=document.createElement('button');button.className=dialog?'dialogpack':'pack';
    button.innerHTML='<canvas aria-hidden="true"></canvas><span><strong></strong><small></small></span>';
    button.querySelector('strong').textContent=p.name;
    button.querySelector('small').textContent=dialog?p.roles.join(' · '):p.en;
    button.setAttribute('aria-pressed',i===active);
    button.onclick=()=>{selectedPack(i);if(dialog)$('dialog').close();};
    if(p.dynamic){const badge=document.createElement('i');badge.className='motion-thumb';badge.textContent='▷';button.firstChild.replaceWith(badge);}
    container.append(button);requestAnimationFrame(()=>{if(button.isConnected&&!p.dynamic)drawModel(button.firstChild,p,p.colors,p.yaw,0.2,1.09);});
  });
}
function renderVariants(){
  const container=$('variants'),state=activeState();container.replaceChildren();
  $('resultLabel').textContent=state.label;
  $('resultCount').textContent=String(state.variants.length).padStart(2,'0');
  state.variants.forEach((scheme,i)=>{
    const b=document.createElement('button');b.className='variant';b.setAttribute('aria-pressed',i===state.selected);
    b.innerHTML='<span class="variant-info"><small>0'+(i+1)+'</small><strong></strong><span class="check" aria-hidden="true">'+(i===state.selected?'✓':'')+'</span></span><span class="band"></span>';
    b.querySelector('strong').textContent=scheme.name;
    scheme.colors.forEach(color=>{const band=document.createElement('i');band.style.background=color;b.lastChild.append(band);});
    b.onclick=()=>{state.selected=i;refresh();};container.append(b);
  });
}
function refresh(){renderVariants();render();}
function count(){$('count').textContent=$('prompt').value.length+' / 500';}
$('prompt').oninput=()=>{activeState().prompt=$('prompt').value;count();};
function setBusy(){$('generate').disabled=!!(activeState().busy||activeState().reading);$('generate').lastElementChild.textContent=activeState().busy?'正在生成…':'生成 3 套配色';}
const examples=['复古胶片风，低饱和的橄榄绿为主色，搭配奶油白和焦糖橙。','海盐薄荷风，薄荷绿为主色，象牙白为辅色，点缀一点湖蓝。','落日暖调，陶土橙为主色，米白为辅色，用酒红做点缀。'];
document.querySelectorAll('.inspire button').forEach((button,i)=>button.onclick=()=>{$('prompt').value=examples[i];$('prompt').dispatchEvent(new Event('input'));$('prompt').focus();});
function validScheme(list){return Array.isArray(list)&&list.length===3&&list.every(s=>typeof s.name==='string'&&s.name.trim().length>0&&Array.isArray(s.colors)&&s.colors.length===3&&s.colors.every(c=>/^#[0-9a-f]{6}$/i.test(c)));}
async function generate(){
  const index=active,state=states[index],pack=PACKS[index],input=state.prompt.trim();if(state.busy)return;
  if(!input&&!state.reference){state.message='选择一张参考图，或输入配色描述。';updateReference();return;}
  if(!hasAI){openAISettings();return;}
  state.busy=true;state.message='正在向视觉模型请求三套配色…';updateReference();setBusy();
  try{
    const payload={pack:pack.imported?'uploaded':pack.id,prompt:input};
    if(state.reference)payload.image=state.reference;
    if(pack.imported)payload.roles=ROLE_TITLES.map((role,i)=>role+' '+pack.slots.filter(s=>s.role===i).map(s=>s.name).join('、').slice(0,100));
    const result=await requestPalette(payload);
    const schemes=result.variants,label=payload.image?'参考图 · AI 生成':'文字 · AI 生成';
    if(!validScheme(schemes))throw Error('模型返回格式有误，请重试。');
    state.message='三套配色已生成，点击下方方案查看。';
    state.variants=schemes;state.selected=0;state.label=label;
    if(state===activeState()){refresh();notify('已生成 3 套配色，可切换对比。');}
  }catch(error){state.message=error.name==='TimeoutError'?'生成超时，请重试。':error.message;}
  finally{state.busy=false;setBusy();updateReference();}
}
$('generate').onclick=generate;$('prompt').onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter')generate();};
$('export').onclick=()=>{exportModel(PACKS[active],current().colors,current().name);notify('已生成 GLB，包含当前模型和配色。');};
function changeZoom(delta){if(motionView?.pack===PACKS[active]){motionView.el.zoom(delta*10);return;}zoom=Math.min(1.5,Math.max(0.65,zoom+delta));render();}
$('smaller').onclick=()=>changeZoom(-0.1);$('larger').onclick=()=>changeZoom(0.1);$('reset').onclick=home;
const canvas=$('model');let pointer=null;
canvas.onpointerdown=e=>{if(pointer)return;pointer={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);};
canvas.onpointermove=e=>{if(!pointer||pointer.id!==e.pointerId)return;yaw+=(pointer.x-e.clientX)*0.012;pitch=Math.max(-0.7,Math.min(1.1,pitch+(e.clientY-pointer.y)*0.009));pointer.x=e.clientX;pointer.y=e.clientY;render();};
canvas.onlostpointercapture=()=>pointer=null;canvas.onpointerup=canvas.onpointercancel=()=>pointer=null;
canvas.onkeydown=e=>{if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();yaw+=e.key==='ArrowRight'?0.13:e.key==='ArrowLeft'?-0.13:0;pitch=Math.max(-0.7,Math.min(1.1,pitch+(e.key==='ArrowUp'?0.09:e.key==='ArrowDown'?-0.09:0)));render();};
function openDialog(title){$('dialogTitle').textContent=title;$('dialogBody').replaceChildren();$('dialog').showModal();}
$('studio').onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
$('help').onclick=()=>{openDialog('使用指南');$('dialogBody').innerHTML='<ol><li>选择模型包或上传 GLB。带动画的模型可在预览区播放、暂停和切换片段。</li><li>首次使用时，点击「设置 AI 服务」连接支持图片输入的模型。</li><li>上传配色参考图，或输入文字，点击生成。生成时会发送所选参考图、描述和材质角色。</li><li>点击三套配色对比效果。要替换实际纹样，请使用「更换图案」。选定方案后导出 GLB。</li></ol>';};
$('close').onclick=()=>$('dialog').close();$('dialog').onclick=e=>{if(e.target===$('dialog')){const r=$('dialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('dialog').close();}};
makePackButtons($('packs'));selectedPack(0);new ResizeObserver(render).observe(canvas);
initAIService();
