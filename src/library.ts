import {cleanPrefs,layoutStore,visibleBranches,latestMessage,ancestorPath,indexTree,type LibraryNode,type LibraryMessage,type LibraryPrefs} from './library-model'
import {LIBRARY_CSS} from './library-styles'

interface Adapter {
  getRoots:()=>LibraryNode[];getActiveChat:()=>string|null;getCharacter:()=>string|null
  navigate:(node:LibraryNode,msg:LibraryMessage)=>void
  openChat:(id:string)=>void
  fullText:(chatId:string,msg:LibraryMessage)=>Promise<{content:string;swipes?:string[]}>
  copy:(button:HTMLElement,node:LibraryNode,msg:LibraryMessage,swipe:number|null)=>void
  branch:(node:LibraryNode,msg:LibraryMessage,swipe:number)=>Promise<void>
  rename:(node:LibraryNode,name:string)=>Promise<void>
  greetings:(anchor:HTMLElement,node:LibraryNode,msg:LibraryMessage)=>void
  reload:()=>void;map:()=>void;fullscreen:()=>void;addStyle:(css:string)=>unknown
}
const icons:Record<string,string>={
  branch:'M6 3v12a4 4 0 0 0 4 4h8|M6 9h8a4 4 0 0 0 4-4V3|M3 3h6|M15 3h6|M15 16l3 3-3 3',
  down:'M6 9l6 6 6-6',right:'M9 6l6 6-6 6',left:'M15 6l-6 6 6 6',close:'M6 6l12 12|M6 18L18 6',
  pencil:'M4 16l11-11 4 4-11 11-5 1z|M13 7l4 4',compact:'M4 5h16|M4 12h16|M4 19h16',
  locate:'M12 3v3|M12 18v3|M3 12h3|M18 12h3|M7 7h10v10H7z',
  collapse:'M4 8h16|M8 4l4 4 4-4|M4 16h16|M8 20l4-4 4 4',map:'M3 4l6-2 6 2 6-2v18l-6 2-6-2-6 2z|M9 2v18|M15 4v18',
  copy:'M8 8h12v12H8z|M16 8V4H4v12h4',expand:'M8 3H3v5|M16 3h5v5|M3 16v5h5|M21 16v5h-5',
  reload:'M20 7a8 8 0 1 0 0 10|M20 3v5h-5',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z|M10 10h4v4h-4z',
}
function svg(name:string){const el=document.createElementNS('http://www.w3.org/2000/svg','svg');el.setAttribute('viewBox','0 0 24 24');el.setAttribute('aria-hidden','true');for(const d of (icons[name]||icons.branch).split('|')){const p=document.createElementNS(el.namespaceURI,'path');p.setAttribute('d',d);el.append(p)}return el}
function element<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text=''):HTMLElementTagNameMap[K]{const e=document.createElement(tag);e.className=className;e.textContent=text;return e}
function button(label:string,action:()=>unknown,icon?:string,onlyIcon=false){const b=element('button','bl-btn'+(onlyIcon?' bl-icon':''));b.type='button';b.title=label;b.setAttribute('aria-label',label);if(icon)b.append(svg(icon));if(!onlyIcon)b.append(document.createTextNode(label));b.addEventListener('click',action);return b}

export function createBranchLibrary(parent:HTMLElement,adapter:Adapter){
  const styleCleanup=adapter.addStyle(LIBRARY_CSS)
  const host=element('section','bl-host');host.setAttribute('aria-label','Branch library');parent.append(host)
  const head=element('div','bl-head'),toolbar=element('div','bl-toolbar'),status=element('div','bl-status')
  status.setAttribute('role','status');status.setAttribute('aria-live','polite')
  const title=element('strong','bl-title','Branch Library'),story=element('select','bl-story');story.setAttribute('aria-label','Story')
  const expandButton=button('Expand library',()=>adapter.fullscreen(),'expand',true)
  head.append(title,story,button('Reload',()=>adapter.reload(),'reload',true),expandButton)
  const count=element('span','bl-count'),current=button('Current chat',()=>showCurrent(),'locate')
  const focus=button('Focus current path',()=>{prefs.focus=!prefs.focus;prefs.allBranches=false;limit=120;save();render()},'branch',true)
  const compact=button('Compact cards',()=>{prefs.compact=!prefs.compact;save();render()},'compact',true)
  const collapse=button('Collapse all branches',()=>{if(activeRoot){for(const id of indexTree(activeRoot).nodes.keys())prefs.expanded[id]=false;prefs.expanded[activeRoot.chatId]=true;}prefs.focus=false;prefs.allBranches=false;limit=120;save();render()},'collapse',true)
  const all=button('All',()=>{prefs.allBranches=true;prefs.focus=false;limit=120;save();render()})
  all.setAttribute('aria-label','Show all branches');all.title='Show every branch, including nested branches'
  const map=button('Message map',()=>adapter.map(),'map',true)
  toolbar.append(count,all,current,focus,compact,collapse,map)
  const main=element('div','bl-main'),browser=element('div','bl-browser'),grid=element('div','bl-grid'),reader=element('aside','bl-reader')
  reader.setAttribute('aria-label','Message preview');reader.hidden=true
  browser.append(grid);main.append(browser,reader);host.append(head,toolbar,status,main)
  const store=layoutStore();let prefs:LibraryPrefs=cleanPrefs(null),ready=false,disposed=false,writeQueue=Promise.resolve(),saveError='',saving=0
  let activeRoot:LibraryNode|null=null,rootId='',characterId='',selectedId='',messagePosition=-1,selectedSwipe:number|null=null,limit=120,previewToken=0,loadError=''
  let latestRoots:LibraryNode[]=[],lastActive:string|null=null,storyOverride=false,renaming:string|null=null
  const textCache=new Map<string,{content:string;swipes?:string[]}>()
  function notify(){if(disposed)return;status.textContent=loadError||saveError||(saving?'Saving layout…':'');status.dataset.error=String(!!(loadError||saveError))}
  function save(){if(!ready||disposed)return
    const snapshot=structuredClone(prefs);saving++;notify()
    writeQueue=writeQueue.then(()=>store.save(snapshot)).then(()=>{saveError=''}).catch(e=>{saveError=String(e.message||e)}).finally(()=>{saving--;notify()})
  }
  void store.load().then(value=>{if(disposed)return;prefs=value;ready=true;if(characterId&&prefs.stories[characterId]){rootId=prefs.stories[characterId];storyOverride=true}render()}).catch(e=>{if(disposed)return;loadError=String(e.message||e)+' — layout changes will not overwrite saved settings.';notify()})
  story.addEventListener('change',()=>{rootId=story.value;storyOverride=true;selectedId=rootId;messagePosition=-1;limit=120;renaming=null;prefs.previewOpen=false;if(characterId)prefs.stories[characterId]=rootId;save();render()})
  function selection(){if(!activeRoot)return null;return indexTree(activeRoot).nodes.get(selectedId)||activeRoot}
  function select(node:LibraryNode){selectedId=node.chatId;messagePosition=-1;selectedSwipe=null;renaming=null;prefs.previewOpen=true;save();render()}
  function showCurrent(){const active=adapter.getActiveChat(),roots=adapter.getRoots();const tree=roots.find(r=>indexTree(r).nodes.has(active||''));if(!tree)return
    rootId=tree.chatId;activeRoot=tree;selectedId=active||tree.chatId;storyOverride=true;if(characterId)prefs.stories[characterId]=rootId
    const path=ancestorPath(indexTree(tree),selectedId);for(const id of path)prefs.expanded[id]=true
    limit=Math.max(120,visibleBranches(tree,prefs,active).rows.findIndex(n=>n.chatId===selectedId)+1)
    messagePosition=-1;prefs.previewOpen=true;save();render()
    grid.querySelector<HTMLElement>('[data-chat-id="'+CSS.escape(selectedId)+'"]')?.scrollIntoView({block:'nearest'})
  }
  function renameForm(node:LibraryNode,card:HTMLElement){
    const form=element('form','bl-rename'),input=element('input');input.value=node.chatName;input.setAttribute('aria-label','Branch name');input.maxLength=300
    const submit=button('Save name',()=>{});submit.type='submit'
    const cancel=button('Cancel rename',()=>{renaming=null;render()});form.append(input,submit,cancel);card.append(form)
    form.addEventListener('submit',event=>{event.preventDefault();const name=input.value.trim();if(!name||submit.disabled)return;submit.disabled=true
      void adapter.rename(node,name).then(()=>{if(disposed)return;node.chatName=name;renaming=null;render()}).catch(e=>{if(disposed)return;status.textContent=String(e.message||e);status.dataset.error='true';submit.disabled=false})})
    queueMicrotask(()=>{if(input.isConnected){input.focus();input.select()}})
  }
  function render(){if(disposed)return
    const roots=adapter.getRoots(),active=adapter.getActiveChat(),character=adapter.getCharacter()||''
    const characterChanged=character!==characterId
    if(characterChanged){characterId=character;rootId=ready?(prefs.stories[character]||''):'';selectedId='';limit=120;messagePosition=-1;storyOverride=!!rootId;textCache.clear();reader.hidden=true}
    if(roots!==latestRoots){textCache.clear();latestRoots=roots}
    if(lastActive!==active){if(lastActive!==null)storyOverride=false;lastActive=active}
    if(!roots.length){grid.replaceChildren(element('div','bl-empty','Open a character chat to browse its branches.'));reader.hidden=true;story.replaceChildren();count.textContent='';return}
    if(!storyOverride){const matching=roots.find(r=>indexTree(r).nodes.has(active||''));rootId=matching?.chatId||prefs.stories[character]||rootId}
    activeRoot=roots.find(r=>r.chatId===rootId)||roots[0];rootId=activeRoot.chatId
    const {rows,index}=visibleBranches(activeRoot,prefs,active)
    if(!index.nodes.has(selectedId)){selectedId=index.nodes.has(active||'')?active!:rootId;messagePosition=-1}
    story.replaceChildren();for(const r of roots){const option=element('option','',r.chatName||'Untitled chat');option.value=r.chatId;story.append(option)}story.value=rootId
    host.dataset.compact=String(prefs.compact);compact.setAttribute('aria-pressed',String(prefs.compact));focus.setAttribute('aria-pressed',String(!prefs.allBranches&&prefs.focus));all.setAttribute('aria-pressed',String(prefs.allBranches));current.disabled=!roots.some(r=>indexTree(r).nodes.has(active||''))
    count.textContent=`${index.nodes.size-1} ${index.nodes.size===2?'branch':'branches'}`
    const scroll=browser.scrollTop;grid.replaceChildren()
    for(const node of rows.slice(0,limit)){
      const card=element('article','bl-branch');card.dataset.chatId=node.chatId;card.dataset.selected=String(selectedId===node.chatId);card.dataset.root=String(node.chatId===rootId)
      const pick=button(node.chatName||'Untitled chat',()=>select(node));pick.className='bl-select';pick.replaceChildren();pick.setAttribute('aria-pressed',String(selectedId===node.chatId))
      const parentId=index.parents.get(node.chatId),parentNode=parentId?index.nodes.get(parentId):null
      pick.append(element('span','bl-tag',node.chatId===active?'● Current chat':node.chatId===rootId?'Original chat':'Branch'))
      pick.append(element('span','bl-name',node.chatName||'Untitled chat'))
      if(parentNode){const parentLabel=element('span','bl-parent','↳ '+parentNode.chatName);parentLabel.title='Branched from '+parentNode.chatName;pick.append(parentLabel)}
      pick.append(element('span','bl-meta',`${node.messages.length} messages${node.forkAtIndex!=null?' · From #'+(node.forkAtIndex+1):''}`))
      const last=latestMessage(node),excerpt=element('span','bl-excerpt')
      if(last.role)excerpt.append(element('span','bl-excerpt-role',last.role+': '))
      excerpt.append(document.createTextNode(last.text));pick.append(excerpt)
      card.append(pick)
      const foot=element('div','bl-cardfoot'),children=node.children.length,descendantCount=index.descendants.get(node.chatId)||0
      if(children){const open=prefs.allBranches||(prefs.expanded[node.chatId]??node.chatId===rootId);const toggle=button(`${descendantCount} ${descendantCount===1?'branch':'branches'}`,()=>{if(prefs.allBranches){for(const id of index.nodes.keys())prefs.expanded[id]=true;prefs.allBranches=false}prefs.expanded[node.chatId]=!open;limit=120;save();render()},open?'down':'right');toggle.className='bl-disclose';toggle.setAttribute('aria-label',(open?'Collapse':'Expand')+' branches of '+node.chatName);toggle.setAttribute('aria-expanded',String(open));foot.append(toggle)}
      else foot.append(element('span','bl-muted','No further branches'))
      const edit=button('Rename '+node.chatName,()=>{renaming=node.chatId;render()},'pencil',true);edit.className='bl-edit';foot.append(edit);card.append(foot)
      if(renaming===node.chatId)renameForm(node,card)
      grid.append(card)
    }
    browser.querySelector('.bl-more')?.remove()
    if(rows.length>limit){const more=button(`Show ${Math.min(120,rows.length-limit)} more · ${rows.length-limit} remaining`,()=>{limit+=120;render()});more.classList.add('bl-more');browser.append(more)}
    browser.scrollTop=scroll;renderReader();notify()
  }
  function renderReader(){const node=selection();previewToken++;const token=previewToken
    reader.hidden=!prefs.previewOpen||!node;if(reader.hidden||!node)return
    reader.replaceChildren();const bar=element('div','bl-readerbar'),name=element('span','bl-readername',node.chatName);name.title=node.chatName
    bar.append(name,button('Close preview',()=>{prefs.previewOpen=false;previewToken++;save();renderReader()},'close',true));reader.append(bar)
    const body=element('div','bl-readerbody');reader.append(body)
    if(!node.messages.length){body.append(element('p','bl-muted','This chat has no messages yet.'),button('Open chat',()=>adapter.openChat(node.chatId)));return}
    messagePosition=messagePosition<0?node.messages.length-1:Math.max(0,Math.min(node.messages.length-1,messagePosition))
    const msg=node.messages[messagePosition],swipe=selectedSwipe??msg.swipeId??0,cacheKey=node.chatId+':'+msg.id
    const nav=element('div','bl-nav'),prev=button('Previous message',()=>step(-1),'left',true),next=button('Next message',()=>step(1),'right',true)
    prev.disabled=messagePosition===0;next.disabled=messagePosition===node.messages.length-1
    const position=element('input','bl-index');position.type='number';position.min='1';position.max=String(node.messages.length);position.value=String(messagePosition+1);position.setAttribute('aria-label','Message number')
    position.addEventListener('change',()=>{const number=Number(position.value);if(!Number.isInteger(number)||number<1||number>node.messages.length){position.value=String(messagePosition+1);return}messagePosition=number-1;selectedSwipe=null;renderReader()})
    nav.append(prev,next,position,element('span','bl-muted','/ '+node.messages.length));body.append(nav)
    const heading=element('div','bl-messagehead');heading.append(element('span','bl-role',msg.role==='assistant'?'Character':msg.role==='user'?'You':'System'))
    if(msg.timestamp)heading.append(element('span','bl-muted',new Date(msg.timestamp*1000).toLocaleString()));body.append(heading)
    const text=element('p','bl-readertext'),inline=msg.swipes?.[swipe]??msg.preview??''
    function applyText(data?:{content:string;swipes?:string[]}){if(disposed||token!==previewToken||!text.isConnected)return;const selectedText=data?.swipes?.[swipe]??(swipe===(msg.swipeId??0)?data?.content:undefined)??inline;text.textContent=selectedText||'(empty message)'}
    body.append(text);text.textContent=inline||'(empty message)'
    const full=textCache.get(cacheKey);if(full)applyText(full)
    else if(msg.truncated){const loading=element('span','bl-muted','Loading full message…');body.append(loading)
      void adapter.fullText(node.chatId,msg).then(data=>{if(disposed)return;textCache.set(cacheKey,data);if(token===previewToken){loading.remove();applyText(data)}}).catch(()=>{if(token===previewToken)loading.textContent='Could not load the full message. Select it again to retry.'})}
    if(msg.swipeCount>1){const swipes=element('select','bl-swipe');swipes.setAttribute('aria-label','Message swipe');for(let i=0;i<msg.swipeCount;i++){const o=element('option','',`Swipe ${i+1} of ${msg.swipeCount}${i===(msg.swipeId??0)?' · chat selection':''}`);o.value=String(i);swipes.append(o)}swipes.value=String(swipe);swipes.addEventListener('change',()=>{selectedSwipe=Number(swipes.value);renderReader()});body.append(swipes)}
    const links=msg.swipeBranches?.[swipe]||[];if(links.length){const group=element('div','bl-links');group.append(element('span','bl-muted','Continues in:'));for(const b of links)group.append(button(b.name,()=>adapter.openChat(b.chatId)));body.append(group)}
    const actions=element('div','bl-nav'),go=button('Go to message',()=>{adapter.navigate(node,msg)});go.classList.add('bl-primary');actions.append(go)
    actions.append(button('Copy message',()=>adapter.copy(copy,node,msg,selectedSwipe),'copy',true));const copy=actions.lastElementChild as HTMLButtonElement
    const fork=button('Branch from this message',()=>confirmBranch(),'branch',true);actions.append(fork)
    if(msg.index===0&&msg.role==='assistant')actions.append(button('Greetings',()=>adapter.greetings(greetings,node,msg)));const greetings=actions.lastElementChild as HTMLElement
    body.append(actions)
    const explanation=element('span','bl-muted','Selecting a swipe previews it here. The current chat is unchanged.');if(msg.swipeCount>1)body.append(explanation)
    function step(delta:number){messagePosition=Math.max(0,Math.min(node.messages.length-1,messagePosition+delta));selectedSwipe=null;renderReader()}
    function confirmBranch(){if(body.querySelector('.bl-confirm'))return
      const confirm=element('div','bl-confirm');confirm.append(element('span','',`Create a new branch from message ${messagePosition+1}${msg.swipeCount>1?' · swipe '+(swipe+1):''}?`))
      const create=button('Create branch',()=>{if(create.disabled)return;create.disabled=true;cancel.disabled=true;fork.disabled=true;void adapter.branch(node,msg,swipe).then(()=>{if(disposed)return;confirm.remove();fork.disabled=false}).catch(e=>{if(disposed)return;confirm.textContent=String(e.message||e);fork.disabled=false})});create.classList.add('bl-primary')
      const cancel=button('Cancel',()=>confirm.remove());confirm.append(create,cancel);body.append(confirm)
    }
  }
  return{
    render,
    element:host,
    currentRoot:()=>rootId,
    setFullscreen:(on:boolean)=>{expandButton.title=on?'Exit fullscreen':'Expand library';expandButton.setAttribute('aria-label',expandButton.title)},
    showState(message:string){grid.replaceChildren(element('div','bl-empty',message));reader.hidden=true;count.textContent='';story.replaceChildren();previewToken++},
    destroy(){disposed=true;previewToken++;host.remove();if(typeof styleCleanup==='function')styleCleanup()},
    flush(){return writeQueue},
  }
}
