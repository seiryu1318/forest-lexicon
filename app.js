'use strict';
const endpoint = 'https://script.google.com/macros/s/AKfycbxzz_St0doVbLDkUrSHR0OU2aI2_ZznqIAEypoJJWQmQ0v0s5lvuJJyiRk6gt2kduH4Qw/exec';
const root = document.getElementById('app');
const $ = id => root.querySelector('#'+id);
const native = window.chrome?.webview;
const mobile = document.documentElement.dataset.mode==='mobile';
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const kinds=['전체','평가','활동','연계','자료 탐색','연결사','기타','즐겨찾기'];
const badges=['grid','award','activity','link','book','branch','other','bookmark'];
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const esc = x=>String(x??'').replace(/[&<>"']/g,t=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[t]));
const storeKey='forest-lexicon.1.';
function read(key,def){try{return JSON.parse(localStorage.getItem(storeKey+key))??def}catch{return def}}
function put(key,x){
  try{localStorage.setItem(storeKey+key,JSON.stringify(x));return true}
  catch{toast('기기 저장 공간을 확인하세요. 전송 전 창을 닫지 마세요.');return false}
}
let token = native?'':read('device',''), owner=!!native, rows=read('rows',[]),rev='';
let filter=0,key=0,order=1,stars=new Set(read('stars',[])), editors=read('drafts',[]);
let timer,toastTimer,spinTimer,inflight=false,manual=false,again=false,fault='',last=0,installEvent,pip;
let deferredRender=false,ready=false,loaded=!!read('synced',false);
let deleting=false,syncDone=Promise.resolve(),rowRev=read('rowRev',''),extraBlanks=false;
const collator=new Intl.Collator('ko',{numeric:true,sensitivity:'base'});
const fmt=n=>Number(n).toLocaleString('ko-KR');
const topmost=on=>$('pin').setAttribute('aria-checked',String(on));
const current=()=>root.ownerDocument;
function toast(msg){
  clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,3000);
}
function dialog(title,content){
  $('title').textContent=title;$('inside').innerHTML=content;
  if(!$('modal').open)$('modal').showModal();
}
const closeDialog=()=>$('modal').close();
function go(top=0){$('scroll').scrollTo({top,behavior:'instant'})}
function find(n){return rows.find(r=>r[0]===n)}
function tail(){return rows.length?rows[rows.length-1][0]:0}
function blank(){
  return {key:uid(),n:0,b:'',c:'',base:null,append:true};
}
const dirty=d=>!!d.pending||(d.n?d.b!==d.base[0]||d.c!==d.base[1]:!!(d.b||d.c));
const complete=d=>d.b&&d.c.trim()&&d.c.length<=5000;
const writable=d=>!d.issue&&(d.pending||dirty(d)&&complete(d));
function persist(){
  put('drafts',editors.filter(d=>dirty(d)||d.issue));
  status();
}
function status(){
  const blocked=editors.filter(d=>d.issue).length;
  const dirtyRows=editors.filter(d=>dirty(d));
  const n=dirtyRows.length;
  let state='ok',msg='동기화 완료',sym='cloud';
  if(!token){state='wait';msg='기기 연결';sym='devices'}
  else if(deleting){state='busy';msg='삭제 중';sym='reset'}
  else if(blocked){state='error';msg='확인 필요 '+blocked+'건';sym='alert'}
  else if(inflight&&(n||!last||manual)){state='busy';msg=n?'저장 중':'동기화 중';sym='reset'}
  else if(fault){state='error';msg=fault+(n?' · '+n+'건 대기':'');sym='alert'}
  else if(n){state='wait';msg=dirtyRows.some(writable)?'저장 대기 '+n+'건':'입력 중 '+n+'건';sym='pencil'}
  else if(!last){state='wait';msg='연결 중';sym='reset'}
  const txt=icon(sym)+'<span>'+esc(msg)+'</span>';
  if($('status').innerHTML!==txt)$('status').innerHTML=txt;
  $('status').dataset.state=state;
  $('sync').dataset.state=state;
  $('sync').innerHTML=icon(state==='busy'?'reset':state==='error'?'alert':'cloud');
  $('status').title=last?new Date(last).toLocaleTimeString('ko-KR')+' · 동기화':'동기화';
  $('save').classList.toggle('dirty',n>0);
}
function nav(){
  const counts=kinds.map((v,i)=>i===0?rows.length:i===7?rows.filter(r=>stars.has(r[0])).length:rows.filter(r=>r[1]===v).length);
  $('total').textContent=rows.length?fmt(rows.length):'';
  if(!$('nav').children.length)$('nav').innerHTML=kinds.map((name,i)=>'<button data-kind="'+i+'" aria-label="'+name+'">'+icon(badges[i])+name+'<small></small></button>').join('');
  [...$('nav').children].forEach((b,i)=>{
    b.setAttribute('aria-pressed',String(filter===i));b.querySelector('small').textContent=fmt(counts[i]);
  });
}
function picked(i){
  filter=i;render();go();
  $('nav').children[i]?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function updateHead(){
  root.querySelectorAll('.head button').forEach((b,i)=>{
    const sort=i===key?(order>0?'ascending':'descending'):'';
    if(sort)b.parentNode.setAttribute('aria-sort',sort);else b.parentNode.removeAttribute('aria-sort');
    b.innerHTML=['No.','유형','표현'][i]+icon(sort?(order>0?'asc':'desc'):'sort');
  });
}
function highlight(text,q){
  if(!q)return esc(text);
  const i=text.toLocaleLowerCase().indexOf(q);
  return i<0?esc(text):esc(text.slice(0,i))+'<mark>'+esc(text.slice(i,i+q.length))+'</mark>'+esc(text.slice(i+q.length));
}
function cmd(action,sym,name,extra=''){
  return '<button data-action="'+action+'" title="'+name+'" aria-label="'+name+'" '+extra+'>'+icon(sym)+'</button>';
}
function trash(n){
  return cmd('delete','trash',n+'번 행 삭제','class="remove"');
}
function item([n,b,c],q){
  const cat=kinds.indexOf(b),picked=stars.has(n);
  return '<div class="line item" role="row" data-n="'+n+'"><span class="number" role="cell">'+n+'</span>'+
    '<button class="badge c'+cat+'" data-action="category" title="유형으로 필터">'+esc(b||'미분류')+'</button>'+
    '<button class="expression" data-action="edit" title="표현 수정">'+(highlight(c,q)||'표현 입력')+'</button>'+
    '<div class="actions">'+cmd('star','bookmark',picked?'즐겨찾기 해제':'즐겨찾기 추가','class="star" aria-pressed="'+picked+'"')+cmd('copy','copy','표현 복사')+trash(n)+'</div></div>';
}
function editEl(d,n){
  const div=current().createElement('div');div.className='line item edit';div.dataset.editor=d.key;div.setAttribute('role','row');
  div.innerHTML='<span class="number"></span><select class="pick" aria-label="유형"><option value="">유형</option>'+
    kinds.slice(1,7).map(b=>'<option>'+b+'</option>').join('')+'</select>'+
    '<textarea rows="1" class="entry" placeholder="표현 입력" aria-label="표현 입력" maxlength="5000" spellcheck="false"></textarea><div class="actions"></div>';
  div.querySelector('select').value=d.b;
  div.querySelector('.entry').value=d.c;
  refreshEditor(div,d,n);
  return div;
}
function refreshEditor(div,d,n){
  const label=String(d.n||n);
  div.querySelector('.number').textContent=label;
  div.querySelector('select').className='pick c'+kinds.indexOf(d.b);
  const a=div.querySelector('.actions');
  let actions=d.issue?cmd('resolve','alert','저장 문제 확인','class="issue"'):d.pending?cmd('retry','reset','동기화 확인','class="'+(inflight?'busy':'')+'"'):dirty(d)||d.n?cmd('cancel','x',d.n?'편집 닫기':'입력 지우기'):'';
  if(d.n&&!dirty(d)&&!d.issue)actions+=trash(d.n);
  if(!d.n&&!dirty(d)&&extraBlanks)actions+=cmd('dropBlank','trash','빈 행 삭제','class="remove"');
  if(a.dataset.view!==actions){a.dataset.view=actions;a.innerHTML=actions}
}
function size(text){
  text.style.height='42px';
  text.style.height=Math.min(180,Math.max(42,text.scrollHeight+2))+'px';
}
function render(){
  root.classList.toggle('locked',!token);
  $('connect').hidden=!!token;
  root.querySelector('.grid').hidden=!token;
  $('nav').hidden=!token;
  $('new').disabled=!token;$('save').disabled=!token;
  if(!token){status();return}
  if(editors.some(d=>d.composing)){deferredRender=true;return}
  deferredRender=false;
  const scroll=$('scroll'),y=scroll.scrollTop;
  nav();updateHead();
  const q=$('search').value.trim().toLocaleLowerCase();
  const pending=new Map(editors.filter(e=>e.n).map(e=>[e.n,e]));
  const visible=rows.filter(([n,b,c])=>!pending.has(n)&&(!filter||(filter===7?stars.has(n):b===kinds[filter]))&&(!q||[n,b,c].some(s=>String(s).toLocaleLowerCase().includes(q))));
  const nums=visible.length;
  for(const d of editors)if(!d.append)visible.push([d.n,...d.base]);
  visible.sort((a,b)=>order*(key?collator.compare(a[key],b[key]):a[0]-b[0])||a[0]-b[0]);
  $('found').textContent=filter||q?fmt(nums+editors.filter(e=>!e.append).length)+'건':'';
  const entries=$('entries'),drafts=$('drafts');
  const old=new Map([...root.querySelectorAll('.edit')].map(div=>[div.dataset.editor,div]));
  const active=current().activeElement,activeRow=active?.closest('.edit');
  const sel=activeRow&&active?.tagName==='TEXTAREA'?[active.selectionStart,active.selectionEnd]:null;
  const frag=current().createDocumentFragment();
  const template=current().createElement('template');
  function editor(d,no){
    const div=old.get(d.key)||editEl(d,no);
    refreshEditor(div,d,no);old.delete(d.key);
    return div;
  }
  let markup='';
  function flush(){if(markup){template.innerHTML=markup;frag.append(template.content);markup=''}}
  for(const r of visible){
    const d=pending.get(r[0]);
    if(d){flush();frag.append(editor(d,d.n))}
    else markup+=item(r,q);
  }
  if(!visible.length)markup='<div class="empty">'+(loaded?'검색 결과가 없습니다.':'불러오는 중')+'</div>';
  flush();entries.replaceChildren(frag);
  let next=tail()+1;
  const wanted=editors.filter(d=>d.append);
  extraBlanks=wanted.filter(d=>!d.n).length>5;
  wanted.forEach((d,i)=>{
    const div=editor(d,d.n||next++);
    if(drafts.children[i]!==div)drafts.insertBefore(div,drafts.children[i]||null);
  });
  old.forEach(div=>div.remove());
  if(activeRow&&active.isConnected&&current().activeElement!==active){
    active.focus({preventScroll:true});if(sel)active.setSelectionRange(...sel);
  }
  scroll.scrollTop=y;
  status();
}
function focusEditor(d,field){
  const row=root.querySelector('[data-editor="'+d.key+'"]');
  if(!row)return;
  const el=row.querySelector(field||(!d.b?'select':'.entry'));
  size(row.querySelector('.entry'));
  row.scrollIntoView({block:'nearest'});el.focus({preventScroll:true});
}
function enterNew(focus=true){
  if(!token)return connect();
  if(!focus){go($('scroll').scrollHeight);return}
  let d=editors.find(e=>e.append&&!e.n&&!dirty(e));
  if(!d){d=blank();editors.push(d)}
  if(filter>0&&filter<7&&!d.b){
    d.b=kinds[filter];
    root.querySelector('[data-editor="'+d.key+'"]')?.remove();
  }
  render();
  if(focus){
    const target=root.querySelector('[data-editor="'+d.key+'"]');
    target.scrollIntoView({block:'start'});focusEditor(d);
  }else go($('scroll').scrollHeight);
}
function cleanup(){
  editors=editors.filter(d=>!d.n||dirty(d)||d.issue||current().activeElement?.closest('.edit')?.dataset.editor===d.key);
  while(editors.filter(e=>e.append&&!e.n).length<5)editors.push(blank());
}
function addRows(){
  if(!token)return connect();
  dialog('행 추가','<form id="amount"><input class="num" type="number" inputmode="numeric" required min="1" max="2000" step="1" aria-label="추가할 행 수" value="5"><button class="primary">추가</button></form>');
  const input=$('amount').querySelector('input');input.focus();input.select();
  $('amount').onsubmit=e=>{
    e.preventDefault();
    const n=input.valueAsNumber;if(!Number.isInteger(n)||n<1||n>2000)return;
    const fresh=Array.from({length:n},blank);editors.push(...fresh);
    closeDialog();render();focusEditor(fresh[0]);toast(fmt(n)+'행 추가');
  };
}
function reset(){
  $('search').value='';filter=0;key=0;order=1;
  let spare=5;
  editors=editors.filter(d=>d.n||dirty(d)||spare-->0);
  cleanup();render();$('nav').scrollLeft=0;go();
}
function schedule(ms=1250){
  clearTimeout(timer);timer=setTimeout(()=>sync(),ms);
}
function inputEdit(ev){
  const row=ev.target.closest('.edit');if(!row)return;
  const d=editors.find(d=>d.key===row.dataset.editor);if(!d)return;
  d.b=row.querySelector('select').value;d.c=row.querySelector('textarea').value;
  if(ev.target.tagName==='TEXTAREA')size(ev.target);
  if(!ev.isComposing)d.due=Date.now()+1200;
  d.composing=!!ev.isComposing;
  refreshEditor(row,d,row.querySelector('.number').textContent);
  persist();
  if(!ev.isComposing){if(deferredRender)setTimeout(render,0);schedule()}
}
function leaveEdit(e){
  const el=e.target.closest('.edit');if(!el)return;
  setTimeout(()=>{
    if(!el.isConnected||el.contains(current().activeElement)||$('modal').open)return;
    const d=editors.find(d=>d.key===el.dataset.editor);
    if(!d)return;
    if(!dirty(d)&&d.n&&!d.issue){cleanup();render()}
    else if(writable(d)&&!d.composing){d.due=0;schedule(100)}
  },90);
}
async function copy(value){
  try{await current().defaultView.navigator.clipboard.writeText(value);toast('표현을 복사했습니다.')}
  catch{
    const el=current().createElement('textarea');el.value=value;root.append(el);el.select();
    const ok=current().execCommand('copy');el.remove();
    toast(ok?'표현을 복사했습니다.':'복사를 허용해 주세요.');
  }
}
function resolve(d){
  const r=find(d.n);
  dialog('저장 확인','<p>'+(d.issue==='formula'?'수식이 있는 행입니다.':d.issue==='conflict'?'시트에서 같은 행이 변경됐습니다.':'저장을 확인할 수 없습니다.')+'</p>'+
    (r?'<p>시트 · '+esc(r[1])+' / '+esc(r[2])+'</p>':'')+'<p>내 입력 · '+esc(d.b)+' / '+esc(d.c)+'</p>'+
    '<button class="primary" id="separate">새 행으로 저장</button><button class="alt" id="discard">내 입력 취소</button>');
  $('separate').onclick=()=>{
    Object.assign(d,{n:0,base:null,pending:null,issue:'',append:true,due:0});
    closeDialog();persist();render();sync(true);
  };
  $('discard').onclick=()=>{closeDialog();discard(d)};
}
function discard(d){
  if(d.pending&&!d.issue)return;
  editors=editors.filter(e=>e!==d);cleanup();persist();render();
}
// The sheet uses row numbers, so a deleted row also moves every later bookmark.
function acceptRows(data,removed=0){
  if(!data.rows)return;
  const next=data.rows;
  const cuts=[];
  if(removed)cuts.push(removed);
  else if(rowRev&&rowRev!==data.rev){
    let from=rowRev;
    for(const change of data.deletions||[]){
      if(change.before!==from)continue;
      cuts.push(change.n);from=change.after;
      if(from===data.rev)break;
    }
  }
  const shifted=n=>{
    for(const cut of cuts){
      if(n===cut)return 0;
      if(n>cut)n--;
    }
    return n;
  };
  if(cuts.length||next.length<rows.length){
    const updated=new Set();
    for(const n of stars){
      const dest=shifted(n),old=find(n);
      if(!dest||!old)continue;
      const same=r=>r[1]===old[1]&&r[2]===old[2];
      const row=next.find(r=>r[0]===dest);
      if(row&&(same(row)||rows.length-next.length===cuts.length))updated.add(dest);
      else {
        const matches=next.filter(same);
        if(matches.length===1)updated.add(matches[0][0]);
      }
    }
    stars=updated;put('stars',[...stars]);
    editors=editors.filter(d=>{
      if(!d.n||d.pending)return true;
      const dest=shifted(d.n),live=next.find(r=>r[0]===dest);
      if(live&&live[1]===d.base[0]&&live[2]===d.base[1]){d.n=dest;return true}
      if(!dirty(d)&&!d.issue)return false;
      // Keep a concurrent, unsaved edit separate from the successor row.
      Object.assign(d,{n:0,append:true,base:null,issue:'conflict'});
      return true;
    });
  }
  rows=next;rowRev=data.rev;loaded=true;
  put('rows',rows);put('rowRev',rowRev);put('synced',true);
}
function askDelete(row){
  if(!row||deleting)return;
  if(!navigator.onLine||!rev){toast('시트에 연결한 뒤 삭제할 수 있습니다.');sync();return}
  const [n,b,c]=row,seen=rev;
  dialog(n+'번 행 삭제','<p id="deleteText">'+esc(b)+' · '+esc(c)+'</p>'+
    '<small class="delete-note">구글 시트와 연결된 모든 기기에서 삭제됩니다.'+(n<tail()?' 뒤의 번호는 하나씩 당겨집니다.':'')+'</small>'+
    '<div class="remove-actions"><button class="alt" id="cancelDelete">취소</button><button id="confirmDelete">'+icon('trash')+'삭제</button></div>');
  $('cancelDelete').onclick=closeDialog;
  $('cancelDelete').focus();
  $('confirmDelete').onclick=async()=>{
    if(deleting)return;
    deleting=true;
    $('confirmDelete').disabled=$('cancelDelete').disabled=$('close').disabled=true;
    $('confirmDelete').textContent='삭제 중';
    $('modal').oncancel=e=>e.preventDefault();
    status();
    let note='',checkAgain=false;
    try{
      await syncDone;
      if(seen!==rev||find(n)?.[1]!==b||find(n)?.[2]!==c)throw Error('conflict');
      if(editors.some(d=>d.n&&(dirty(d)||d.issue)))throw Error('draft');
      const data=await call({op:'delete',token,id:uid(),n,base:[b,c],rev:seen});
      if(data.deleted!==n||!Array.isArray(data.rows)||!data.rev)throw Error('verify');
      acceptRows(data,n);rev=data.rev;last=Date.now();fault='';
      cleanup();persist();render();
      note=n+'번 행을 삭제했습니다.';
    }catch(e){
      note=({conflict:'시트가 변경됐습니다. 최신 목록에서 행을 다시 확인하세요.',formula:'수식이 있는 행은 삭제할 수 없습니다.',draft:'수정 중인 행을 먼저 저장하거나 취소하세요.',offline:'인터넷 연결을 확인하세요.'})[e.message]||'삭제 결과를 확인하지 못해 시트를 다시 불러옵니다.';
      checkAgain=true;
    }finally{
      deleting=false;$('close').disabled=false;$('modal').oncancel=null;
      closeDialog();status();toast(note);
      if(checkAgain||again||manual||editors.some(writable)){again=false;schedule(80)}
    }
  };
}
function interact(e){
  const btn=e.target.closest('button[data-action]');if(!btn)return;
  const div=btn.closest('.item'),n=Number(div.dataset.n),r=find(n);
  let d=editors.find(x=>x.key===div.dataset.editor);
  switch(btn.dataset.action){
    case 'delete':askDelete(r||find(d?.n));break;
    case 'dropBlank':if(d&&!d.n&&!dirty(d))discard(d);break;
    case 'star':
      if(stars.has(n))stars.delete(n);else stars.add(n);
      put('stars',[...stars]);render();break;
    case 'copy':copy(r[2]);break;
    case 'category':if(kinds.indexOf(r[1])>0)picked(kinds.indexOf(r[1]));else div.querySelector('.expression').click();break;
    case 'edit':
      d={key:uid(),n,b:r[1],c:r[2],base:r.slice(1),append:false};editors.push(d);
      render();focusEditor(d,'.entry');break;
    case 'retry':sync(true);break;
    case 'cancel':discard(d);break;
    case 'resolve':resolve(d);break;
  }
}
async function call(payload){
  if(!navigator.onLine)throw Error('offline');
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),45000);
  try{
    const res=await fetch(endpoint,{method:'POST',body:JSON.stringify(payload),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
    if(!res.ok)throw Error(res.status===403?'permission':'network');
    const result=await res.json();
    if(result.error)throw Error(result.error);
    return result;
  }finally{clearTimeout(timeout)}
}
function message(code){
  return ({auth:'기기 재연결 필요',permission:'시트 권한 확인',offline:'오프라인',structure:'시트 구조 확인',code:'연결 번호를 다시 확인하세요.',busy:'다시 시도 중'})[code]||'연결 재시도 중';
}
function flashSave(){
  clearTimeout(spinTimer);$('save').classList.add('done');$('save').innerHTML=icon('check');
  spinTimer=setTimeout(()=>{$('save').classList.remove('done');$('save').innerHTML=icon('save')},1700);
}
async function sync(force=false){
  if(!token||!ready)return;
  if(deleting){again=true;return}
  if(editors.some(d=>d.composing)){if(force)manual=true;schedule(500);return}
  if(force)manual=true;
  if(inflight){again=true;return}
  inflight=true;
  let release;
  syncDone=new Promise(done=>{release=done});
  const forceNow=manual;manual=false;
  const jobs=editors.filter(d=>writable(d)&&!d.composing&&(forceNow||d.pending||!(d.due>Date.now()))).slice(0,12);
  const writes=jobs.map(d=>d.pending??={n:d.n,b:d.b,c:d.c,base:d.base,id:uid()});
  if(writes.length)persist();
  status();
  try{
    const data=await call({op:'sync',token,rev,writes});
    if(!data.rev||!Array.isArray(data.acks))throw Error('network');
    owner=data.owner;
    acceptRows(data);
    rev=data.rev;
    let applied=0;
    for(const ack of data.acks){
      const d=jobs.find(e=>e.pending?.id===ack.id);if(!d)continue;
      if(ack.error){d.issue=ack.error;continue}
      const snapshot=d.pending;
      d.n=ack.n;d.base=[snapshot.b,snapshot.c];d.pending=null;
      const live=find(d.n);
      if(!live||live[1]!==snapshot.b||live[2]!==snapshot.c)d.issue='conflict';
      else applied++;
    }
    last=Date.now();fault='';
    if(writes.length||data.rows){
      cleanup();persist();render();
      const needs=editors.find(e=>e.issue);
      if(needs&&writes.length)toast('동시에 변경된 행을 확인하세요.');
      if(writes.length&&applied>0&&!needs&&!editors.some(writable))flashSave();
    }
    if(forceNow){
      const pending=editors.filter(d=>dirty(d));
      if(!pending.length){flashSave();toast('시트와 동기화했습니다.')}
      else if(pending.some(d=>d.issue))toast('저장하지 못한 행을 확인하세요.');
      else if(pending.some(d=>!complete(d)))toast('유형과 표현을 모두 입력하세요.');
      else manual=true;
    }
    if(editors.some(writable))schedule(400);
  }catch(e){
    fault=message(e.message);
    if(e.message==='auth'&&!native){token='';put('device','');render()}
    if(forceNow||writes.length&&!jobs.some(e=>e.warned)){
      toast(fault+(writes.length?' · 기기에 임시 저장했습니다.':''));jobs.forEach(d=>d.warned=true);
    }
  }finally{
    inflight=false;release();status();
    for(const d of jobs){
      const el=root.querySelector('[data-editor="'+d.key+'"]');
      if(el)refreshEditor(el,d,el.querySelector('.number').textContent);
    }
    if(again||manual){again=false;schedule(80)}
  }
}
function doStatus(){
  if(!token)return connect();
  const d=editors.find(d=>d.issue);if(d)return resolve(d);
  const first=editors.find(d=>dirty(d)&&!complete(d));
  if(first){focusEditor(first);return}
  sync(true);
}
function connect(){
  if(!token){$('code').focus();return}
  if(!owner){
    dialog('기기 연결','<p>이 기기는 사전에 연결되어 있습니다.</p><button id="unlink" class="alt">이 기기에서 연결 해제</button>');
    $('unlink').onclick=()=>{
      if(editors.some(dirty)){$('inside').innerHTML='<p>저장 대기 중인 입력을 먼저 확인하세요.</p>';return}
      ['device','rows','rowRev','synced','stars','drafts'].forEach(k=>localStorage.removeItem(storeKey+k));location.reload();
    };
    return;
  }
  dialog('기기 연결','<img alt="모바일 사전 열기 QR 코드" src="./assets/open.png"><small>홈 화면에 추가한 뒤 앱에서 번호를 입력하세요.</small><strong id="pairNum">···· ····</strong><small id="validity">연결 번호 발급 중</small><button class="primary" id="renew">새 번호 발급</button>');
  const issue=async()=>{
    const btn=$('renew'),display=$('pairNum'),hint=$('validity');btn.disabled=true;
    try{
      const {code}=await call({op:'pair',token});
      display.textContent=code.slice(0,4)+' '+code.slice(4);
      const time=new Date(Date.now()+300000);
      hint.textContent=time.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})+'까지 · 한 번만 사용 가능';
    }catch(e){display.textContent='';hint.textContent=message(e.message)}
    finally{btn.disabled=false}
  };
  $('renew').onclick=issue;issue();
}
async function join(e){
  e.preventDefault();$('join').disabled=true;$('joinMsg').textContent='연결 중';
  try{
    const data=await call({op:'join',code:$('code').value});
    if(!data.token)throw Error('code');
    token=data.token;put('device',token);$('code').value='';$('joinMsg').textContent='';rev='';render();await sync();
  }catch(err){$('joinMsg').textContent=message(err.message)}
  finally{$('join').disabled=false}
}
function installState(){
  $('install').hidden=!!(native||standalone());
}
async function install(){
  if(installEvent){
    const ev=installEvent;installEvent=null;
    try{await ev.prompt();await ev.userChoice;return}catch{}
  }
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const info=ios?'Safari에서 공유 버튼을 누르고 ‘홈 화면에 추가’를 선택한 뒤 ‘웹 앱으로 열기’를 켜세요.':/Android/i.test(navigator.userAgent)?'Chrome 메뉴(⋮)에서 ‘홈 화면에 추가’ → ‘설치’를 선택하세요.':'Chrome 또는 Edge 메뉴에서 ‘앱으로 설치’를 선택하세요.';
  dialog('홈 화면에 추가','<p>'+info+'</p>');
}
function moveTo(doc){
  const y=$('scroll').scrollTop;
  doc.body.prepend(root);topmost(doc!==document);$('scroll').scrollTop=y;
  document.getElementById('return').hidden=doc===document;
}
function restore(){
  const other=pip;pip=null;
  if(current()!==document)moveTo(document);
  if(other&&!other.closed)other.close();
}
async function pin(){
  if(native){native.postMessage('forest:toggle');return}
  if(pip)return restore();
  if(!window.documentPictureInPicture?.requestWindow)return toast('PC용 Chrome 또는 Edge에서 열어 주세요.');
  try{
    const w=await window.documentPictureInPicture.requestWindow({width:Math.min(980,innerWidth),height:Math.min(760,innerHeight)});
    pip=w;const doc=w.document;doc.documentElement.lang='ko';doc.documentElement.dataset.mode='pc';doc.title=document.title;
    const sheet=doc.createElement('link');sheet.rel='stylesheet';sheet.href=document.querySelector('link[rel=stylesheet]').href;
    doc.head.append(sheet);
    doc.addEventListener('keydown',keyboard);
    w.addEventListener('pagehide',()=>{if(pip===w)restore()},{once:true});
    moveTo(doc);
  }catch{restore();toast('항상 위 창을 열 수 없습니다.')}
}
function keyboard(e){
  const k=e.key.toLowerCase();
  if(e.target.ownerDocument!==current()||!token||e.isComposing||e.keyCode===229||$('modal').open)return;
  if((e.metaKey||e.ctrlKey)&&k==='s'){e.preventDefault();sync(true)}
  if((e.metaKey||e.ctrlKey)&&k==='k'){e.preventDefault();$('search').focus();$('search').select()}
  const row=e.target.closest?.('.edit');if(!row)return;
  const d=editors.find(x=>x.key===row.dataset.editor);
  if(!d)return;
  if(k==='enter'&&!e.shiftKey&&e.target.tagName==='TEXTAREA'){
    e.preventDefault();
    if(!complete(d)){focusEditor(d);toast('유형과 표현을 모두 입력하세요.');return}
    d.due=0;schedule(20);
    if(d.append){
      const next=editors.slice(editors.indexOf(d)+1).find(x=>x.append&&!dirty(x));
      if(next)focusEditor(next);else enterNew();
    }else e.target.blur();
  }
  if(k==='escape'&&!d.pending)discard(d);
}
function start(seed){
  if(ready)return;
  if(seed&&!loaded){try{rows=JSON.parse(seed);put('rows',rows)}catch{}}
  for(const d of editors){d.due=0;d.composing=false}
  cleanup();ready=true;render();sync();
  setInterval(()=>{if((!document.hidden||pip)&&!inflight)sync()},12000);
}
for(const el of root.querySelectorAll('[data-i]'))el.innerHTML=icon(el.dataset.i);
$('nav').onclick=e=>{const btn=e.target.closest('button');if(btn)picked(Number(btn.dataset.kind))};
for(const b of root.querySelectorAll('.head button'))b.onclick=()=>{
  const next=Number(b.dataset.key);
  order=key===next?-order:1;key=next;render();go();
};
$('search').oninput=()=>{render();go()};
$('scroll').addEventListener('click',interact);
$('scroll').addEventListener('input',inputEdit);
$('scroll').addEventListener('compositionend',inputEdit);
$('scroll').addEventListener('focusout',leaveEdit);
$('scroll').addEventListener('focusin',e=>{
  if(e.target.classList.contains('entry'))size(e.target);
});
// Keep the active field visible when rotation or a soft keyboard resizes the list.
function centerEditor(){
  const field=current().activeElement;
  if(!field?.matches('.entry,.pick')||!root.contains(field))return;
  field.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
}
if('ResizeObserver' in window){
  let settle;
  new ResizeObserver(()=>{
    centerEditor();
    // WebKit can restore its old scroll position on the next orientation frame.
    clearTimeout(settle);settle=setTimeout(centerEditor,120);
  }).observe($('scroll'));
}
document.addEventListener('keydown',keyboard);
$('reset').onclick=reset;$('up').onclick=()=>go();$('down').onclick=()=>enterNew(false);
$('new').onclick=()=>enterNew();$('more').onclick=addRows;$('close').onclick=closeDialog;
$('save').onclick=()=>sync(true);$('sync').onclick=doStatus;$('status').onclick=doStatus;
$('connect').onsubmit=join;$('device').onclick=connect;$('pin').onclick=pin;
document.getElementById('return').onclick=restore;
$('install').onclick=install;installState();
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;installState()});
window.addEventListener('appinstalled',()=>{$('install').hidden=true;installEvent=null});
window.addEventListener('online',()=>sync());
window.addEventListener('offline',()=>{fault=message('offline');status()});
window.addEventListener('focus',()=>{if(Date.now()-last>4000&&!inflight)sync()});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&!inflight)sync();
  if(document.hidden&&editors.some(writable)){persist();sync()}
});
if(native){
  native.addEventListener('message',({data})=>{
    if(data.type==='forest:ready'||data.type==='forest:topmost')topmost(!!data.topmost);
    if(data.type==='forest:ready'){token=data.token;start(data.seed)}
  });
  native.postMessage('forest:ready');
}else if(location.protocol==='file:'){
  const localDoc=document.createElement('script');
  localDoc.src='./.private/boot.js';
  localDoc.onerror=()=>start();
  localDoc.onload=()=>{if(window.localForest){token=window.localForest.token;owner=true;start(window.localForest.seed);delete window.localForest}else start()};
  document.head.append(localDoc);
}else start();
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
