let dbPromise;
function modelDatabase(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    const request=indexedDB.open('colorform-model-library',1);
    request.onupgradeneeded=()=>{request.result.createObjectStore('models',{keyPath:'id'});request.result.createObjectStore('files');};
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  return dbPromise;
}
async function readLibrary(store,key){
  const db=await modelDatabase();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(store),s=tx.objectStore(store),r=key===undefined?s.getAll():s.get(key);
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
}
async function saveUpload(pack,file){
  const db=await modelDatabase();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(file?['models','files']:['models'],'readwrite');
    const patterns=pack.slots.filter(s=>s.pattern).map(s=>({index:s.index,name:s.pattern.name,blob:s.pattern.blob}));
    tx.objectStore('models').put({id:pack.libraryId,name:pack.name,roles:pack.slots.map(s=>s.role),patterns});
    if(file)tx.objectStore('files').put(file,pack.libraryId);
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
}
function showPanel(title){
  if($('dialog').open)$('dialog').close();
  openDialog(title);
}
function addPack(pack){
  const i=PACKS.push(pack)-1;
  states.push({variants:[{name:'导入原色',colors:pack.colors}],selected:0,prompt:'',label:'模型原色 · 上传参考图或输入描述生成配色',busy:false});
  makePackButtons($('packs'));selectedPack(i);
  $('packs').lastElementChild.scrollIntoView({block:'nearest',inline:'nearest'});
}
function openUpload(){
  showPanel('上传自己的模型');
  const body=$('dialogBody');
  body.innerHTML='<div class="dropzone"><span class="dropicon" aria-hidden="true">↑</span><strong>拖入 GLB 模型</strong><small>支持动画与内嵌贴图 · 最大 64 MB / 25 万面</small><button class="upload-action" type="button">选择模型文件</button><input type="file" accept=".glb,model/gltf-binary" hidden></div><p class="upload-help">模型保存在此浏览器的模型库。使用 3ds Max 时，请先导出为 GLB，并将动画和贴图嵌入文件。</p><p class="import-status" role="status"></p>';
  const zone=body.querySelector('.dropzone'),button=zone.querySelector('button'),input=zone.querySelector('input'),status=body.lastChild;
  let working=false;
  async function take(file){
    if(working||!file)return;working=true;button.disabled=true;status.textContent='正在读取模型和材质…';
    try{
      const pack=await importGlb(file);
      if(!$('dialog').open||!status.isConnected)return;
      pack.libraryId=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');let saved=true;
      try{await saveUpload(pack,file);}catch{saved=false;pack.unsavedFile=file;}
      if(!$('dialog').open||!status.isConnected)return;
      $('dialog').close();addPack(pack);
      notify(saved?'已加入模型库，可直接生成配色或调整材质分组。':'模型已打开；当前浏览器未能保存，请在本次使用后导出。');
    }catch(error){status.textContent=error instanceof SyntaxError||error instanceof RangeError||error instanceof TypeError?'模型数据无法读取，请重新导出为内嵌资源的 GLB。':error.message;}
    finally{button.disabled=false;working=false;input.value='';}
  }
  button.onclick=()=>input.click();input.onchange=()=>take(input.files[0]);
  zone.ondragover=e=>{e.preventDefault();zone.classList.add('over');};zone.ondragleave=()=>zone.classList.remove('over');
  zone.ondrop=e=>{e.preventDefault();zone.classList.remove('over');take(e.dataTransfer.files[0]);};
  return take;
}
$('upload').onclick=()=>openUpload();
$('stage').addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});
$('stage').addEventListener('drop',e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();openUpload()(e.dataTransfer.files[0]);});
$('mapping').onclick=()=>{
  const pack=PACKS[active];showPanel('材质分组');
  const body=$('dialogBody'),intro=document.createElement('p');intro.textContent='为每个材质选择配色角色。选择「保留原色」即可锁定该材质。';body.append(intro);
  const list=document.createElement('div');list.className='slot-list';body.append(list);
  for(const slot of pack.slots){
    const row=document.createElement('label');row.className='slot-row';
    row.innerHTML='<i></i><span></span><select></select>';
    row.firstChild.style.background=slot.base;row.children[1].textContent=slot.name;
    const select=row.lastChild;
    ['保留原色',...ROLE_TITLES].forEach((name,i)=>select.add(new Option(name,i-1)));select.value=slot.role;
    list.append(row);
  }
  if(pack.previewNotes.length){const note=document.createElement('p');note.textContent=pack.previewNotes.join('，')+'。';body.append(note);}
  const save=document.createElement('button');save.className='primary';save.textContent='应用分组';body.append(save);
  save.onclick=async()=>{
    pack.slots.forEach((s,i)=>s.role=Number(list.children[i].lastChild.value));
    for(let i=0;i<3;i++)pack.colors[i]=pack.slots.find(s=>s.role===i)?.base??pack.colors[i];
    $('dialog').close();refresh();
    try{await saveUpload(pack,pack.unsavedFile);delete pack.unsavedFile;notify('已保存材质分组。');}catch{notify('已在本次使用中应用分组。');}
  };
};
$('library').onclick=async()=>{
  showPanel('模型库');const body=$('dialogBody');
  body.innerHTML='<div class="library-head"><h3>我的模型</h3><button class="text-action">＋ 上传模型</button></div><div class="my-models"></div><h3>内置模型</h3><div class="builtins"></div>';
  body.querySelector('button').onclick=()=>openUpload();
  const list=body.querySelector('.my-models'),built=body.lastChild;
  makePackButtons(built,true,true);
  let saved=[];try{saved=await readLibrary('models');}catch{}
  if(!list.isConnected)return;
  const items=new Map(saved.map(s=>[s.id,s]));
  for(const pack of PACKS.filter(p=>p.imported))if(!items.has(pack.libraryId))items.set(pack.libraryId,{id:pack.libraryId,name:pack.name});
  if(!items.size){const empty=document.createElement('p');empty.textContent='上传第一个 GLB 后，可以在这里再次打开。';list.append(empty);}
  for(const item of [...items.values()].reverse()){
    const button=document.createElement('button');button.className='saved-model';button.textContent=item.name;button.title='打开 '+item.name;list.append(button);
    button.onclick=async()=>{
      const i=PACKS.findIndex(p=>p.libraryId===item.id);
      if(i>=0){$('dialog').close();selectedPack(i);return;}
      button.disabled=true;
      try{
        const file=await readLibrary('files',item.id);requireModel(file,'浏览器中的文件已不可用，请重新上传。');
        const pack=await importGlb(file);pack.libraryId=item.id;
        for(const pattern of item.patterns||[]){
          const slot=pack.slots.find(s=>s.index===pattern.index);
          if(slot?.canTexture)await applyPattern(pack,slot,pattern.blob,pattern.name);
        }
        pack.slots.forEach((s,k)=>{if([-1,0,1,2].includes(item.roles?.[k]))s.role=item.roles[k];});
        for(let k=0;k<3;k++)pack.colors[k]=pack.slots.find(s=>s.role===k)?.base??pack.colors[k];
        if(!$('dialog').open||!button.isConnected)return;
        $('dialog').close();addPack(pack);
      }catch(error){button.disabled=false;button.title=error.message;const msg=document.createElement('p');msg.textContent=error.message;list.append(msg);}
    };
  }
};
$('patterns').onclick=()=>openPatterns(PACKS[active]);
