import {cleanPrefs,parentChat,layoutStore,visibleBranches,toggleBranch,latestMessage,ancestorPath,indexTree,type LibraryNode,type LibraryMessage,type LibraryPrefs} from './library-model'
import {LIBRARY_CSS} from './library-styles'

interface Adapter {
  getRoots:()=>LibraryNode[];getActiveChat:()=>string|null;getCharacter:()=>string|null
  navigate:(node:LibraryNode,msg:LibraryMessage)=>void
  openChat:(id:string)=>void
  fullText:(chatId:string,msg:LibraryMessage)=>Promise<{content:string;swipes?:string[]}>
  copy:(button:HTMLElement,node:LibraryNode,msg:LibraryMessage,swipe:number|null)=>void
  branch:(node:LibraryNode,msg:LibraryMessage,swipe:number)=>Promise<void>
  rename:(node:LibraryNode,name:string)=>Promise<void>
  deleteMessages:(node:LibraryNode,ids:string[])=>Promise<{removed:string[]}>
  promote:(node:LibraryNode,rootId:string)=>Promise<void>
  move:(node:LibraryNode,parentId:string)=>Promise<void>
  removeTree:(node:LibraryNode,ids:string[])=>Promise<void>
  remove:(node:LibraryNode)=>Promise<void>;standalone:(node:LibraryNode)=>Promise<void>
  messages:(chatId:string,offset:number,limit:number)=>Promise<Array<{id:string;content:string}>>
  reload:()=>void;fullscreen:()=>void;addStyle:(css:string)=>unknown
}
const icons:Record<string,string>={
  book:'M12 8v13|M2 5h5a5 5 0 0 1 5 3 5 5 0 0 1 5-3h5v14h-5a5 5 0 0 0-5 2 5 5 0 0 0-5-2H2z|M12 2v2|M5 1l1 2|M19 1l-1 2',
  branch:'M6 3v12a4 4 0 0 0 4 4h8|M6 9h8a4 4 0 0 0 4-4V3|M3 3h6|M15 3h6|M15 16l3 3-3 3',
  down:'M6 9l6 6 6-6',right:'M9 6l6 6-6 6',left:'M15 6l-6 6 6 6',close:'M6 6l12 12|M6 18L18 6',
  select:'M3 6l2 2 4-4|M11 6h10|M3 14l2 2 4-4|M11 14h10|M11 21h10',
  move:'M3 7h7l2 2h9v11H3z|M14 3h7v7|M21 3l-8 8',
  latest:'M12 3v12|M7 10l5 5 5-5|M5 21h14',
  trash:'M3 6h18|M8 6V3h8v3|M5 6l1 15h12l1-15|M10 10v7|M14 10v7',detach:'M5 3v5a4 4 0 0 0 4 4h6|M12 8l4 4-4 4|M19 3v18',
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
  const bookView=button('Show book cover',()=>{prefs.book=!prefs.book;save();render()},'book',true)
  const collapse=button('Collapse all branches',()=>{if(activeRoot){for(const id of indexTree(activeRoot).nodes.keys())prefs.expanded[id]=false;prefs.expanded[activeRoot.chatId]=true;}prefs.focus=false;prefs.allBranches=false;limit=120;save();render()},'collapse',true)
  const all=button('All',()=>{prefs.allBranches=true;prefs.focus=false;limit=120;save();render()})
  all.setAttribute('aria-label','Show all branches');all.title='Show every branch, including nested branches'
  toolbar.append(count,all,current,focus,bookView,compact,collapse)
  const main=element('div','bl-main'),browser=element('div','bl-browser'),grid=element('div','bl-grid'),reader=element('dialog','bl-host bl-popup')
  reader.setAttribute('aria-label','Chat reader');reader.hidden=true;document.body.append(reader)
  const cover=element('aside','bl-book-cover'),seal=element('div','bl-book-seal'),bookName=element('h2','bl-book-name','Branch Library'),bookCount=element('div','bl-book-count'),page=element('section','bl-book-page');seal.setAttribute('aria-hidden','true');seal.append(svg('book'));cover.append(seal,bookName,bookCount);page.append(element('div','bl-book-page-title','✧ Parent chat & branches ✧'),browser);main.classList.add('bl-book');browser.append(grid);main.append(cover,page);host.append(head,toolbar,status,main)
  const store=layoutStore();let prefs:LibraryPrefs=cleanPrefs(null),ready=false,disposed=false,writeQueue=Promise.resolve(),saveError='',saving=0
  let activeRoot:LibraryNode|null=null,rootId='',characterId='',selectedId='',messagePosition=-1,limit=120,previewToken=0,loadError=''
  let latestRoots:LibraryNode[]=[],lastActive:string|null=null,storyOverride=false,renaming:string|null=null
  let popupRequested=false,readerMode:'thread'|'message'='thread',threadStart=0,threadScroll=0,threadToBottom=true,threadAnchor:string|null=null,actionDialog:HTMLDialogElement|null=null,actionBusy=false
  let messageSelectMode=false,messageDeleteBusy=false,messageDeleteConfirm=false,messageDeleteError='',selectionChat='',selectedMessages=new Set<string>()
  const textCache=new Map<string,{content:string;swipes?:string[]}>()
  function notify(){if(disposed)return;status.textContent=loadError||saveError||(saving?'Saving layout…':'');status.dataset.error=String(!!(loadError||saveError))}
  function save(){if(!ready||disposed)return
    const snapshot=structuredClone(prefs);saving++;notify()
    writeQueue=writeQueue.then(()=>store.save(snapshot)).then(()=>{saveError=''}).catch(e=>{saveError=String(e.message||e)}).finally(()=>{saving--;notify()})
  }
  void store.load().then(value=>{if(disposed)return;prefs=value;ready=true;if(characterId&&prefs.stories[characterId]){rootId=prefs.stories[characterId];storyOverride=true}render()}).catch(e=>{if(disposed)return;loadError=String(e.message||e)+' — layout changes will not overwrite saved settings.';notify()})
  story.addEventListener('change',()=>{rootId=story.value;storyOverride=true;selectedId=rootId;messagePosition=-1;limit=120;renaming=null;prefs.previewOpen=false;if(characterId)prefs.stories[characterId]=rootId;save();render()})
  function selection(){if(!activeRoot)return null;return indexTree(activeRoot).nodes.get(selectedId)||adapter.getRoots()[0]||null}
  function select(node:LibraryNode){resetMessageSelection();selectedId=node.chatId;messagePosition=-1;renaming=null;popupRequested=true;readerMode='thread';threadStart=Math.max(0,node.messages.length-40);threadScroll=0;threadToBottom=true;prefs.previewOpen=true;save();render()}
  function showCurrent(){const active=adapter.getActiveChat(),roots=adapter.getRoots();const tree=roots.find(r=>indexTree(r).nodes.has(active||''));if(!tree)return
    rootId=tree.chatId;activeRoot=tree;if(characterId)prefs.stories[characterId]=rootId;selectedId=active||tree.chatId;storyOverride=true;
    const path=ancestorPath(indexTree(activeRoot),selectedId);for(const id of path)prefs.expanded[id]=true
    limit=Math.max(120,visibleBranches(activeRoot,prefs,active).rows.findIndex(n=>n.chatId===selectedId)+1)
    resetMessageSelection();messagePosition=-1;popupRequested=true;readerMode='thread';threadStart=Math.max(0,(selection()?.messages.length||0)-40);threadToBottom=true;prefs.previewOpen=true;save();render()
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
    host.dataset.book=String(prefs.book);bookView.setAttribute('aria-pressed',String(prefs.book));bookView.title=prefs.book?'Hide book cover — cards-only page':'Show book cover — open-book layout'
    const roots=adapter.getRoots(),active=adapter.getActiveChat(),character=adapter.getCharacter()||''
    const characterChanged=character!==characterId
    if(characterChanged){closeReader();closeAction();characterId=character;rootId=ready?(prefs.stories[character]||''):'';selectedId='';limit=120;messagePosition=-1;storyOverride=!!rootId;textCache.clear();reader.hidden=true}
    if(roots!==latestRoots){textCache.clear();latestRoots=roots}
    if(lastActive!==active){if(lastActive!==null)storyOverride=false;lastActive=active}
    if(!roots.length){bookName.textContent='Branch Library';bookCount.textContent='Open a character chat';grid.replaceChildren(element('div','bl-empty','Open a character chat to browse its branches.'));reader.hidden=true;story.replaceChildren();count.textContent='';return}
    if(!storyOverride){const matching=roots.find(r=>indexTree(r).nodes.has(active||''));rootId=matching?.chatId||prefs.stories[character]||rootId}
    activeRoot=parentChat(roots,rootId,active)!
    rootId=activeRoot.chatId;bookName.textContent=activeRoot.chatName||'Untitled chat';bookCount.textContent=(indexTree(activeRoot).nodes.size-1)+' branches'
    const {index,rows}=visibleBranches(activeRoot,prefs,active)
    if(!index.nodes.has(selectedId)){selectedId=index.nodes.has(active||'')?active!:roots[0].chatId;messagePosition=-1}
    story.replaceChildren();for(const r of roots){const option=element('option','',r.chatName||'Untitled chat');option.value=r.chatId;story.append(option)}story.value=rootId
    host.dataset.compact=String(prefs.compact);compact.setAttribute('aria-pressed',String(prefs.compact));focus.setAttribute('aria-pressed',String(!prefs.allBranches&&prefs.focus));all.setAttribute('aria-pressed',String(prefs.allBranches));current.disabled=!roots.some(r=>indexTree(r).nodes.has(active||''))
    count.textContent=`${index.nodes.size-1} ${index.nodes.size===2?'branch':'branches'}`
    const scroll=browser.scrollTop;grid.replaceChildren()
    for(const node of rows.slice(0,limit)){
      const card=element('article','bl-branch');card.dataset.chatId=node.chatId;card.dataset.selected=String(selectedId===node.chatId);card.dataset.root=String(node.chatId===rootId)
      const pick=button(node.chatName||'Untitled chat',()=>select(node));pick.className='bl-select';pick.replaceChildren();pick.setAttribute('aria-pressed',String(selectedId===node.chatId))
      const parentId=index.parents.get(node.chatId),parentNode=parentId?index.nodes.get(parentId):null
      pick.append(element('span','bl-tag',node.chatId===active?'● Current chat':!node.parentId?'Original chat':'Branch'))
      pick.append(element('span','bl-name',node.chatName||'Untitled chat'))
      if(parentNode){const parentLabel=element('span','bl-parent','↳ '+parentNode.chatName);parentLabel.title='Branched from '+parentNode.chatName;pick.append(parentLabel)}
      pick.append(element('span','bl-meta',`${node.messages.length} messages${node.forkAtIndex!=null?' · From #'+(node.forkAtIndex+1):''}`))
      const last=latestMessage(node),excerpt=element('span','bl-excerpt')
      if(last.role)excerpt.append(element('span','bl-excerpt-role',last.role+': '))
      excerpt.append(document.createTextNode(last.text));pick.append(excerpt)
      card.append(pick)
      const foot=element('div','bl-cardfoot'),children=node.children.length,descendantCount=index.descendants.get(node.chatId)||0
      if(children){const open=prefs.allBranches||(prefs.expanded[node.chatId]??node.chatId===rootId);const toggle=button(`${descendantCount} ${descendantCount===1?'branch':'branches'}`,()=>{prefs=toggleBranch(prefs,activeRoot!,node.chatId);limit=120;save();render()},open?'down':'right');toggle.className='bl-disclose';toggle.setAttribute('aria-label',(open?'Collapse':'Expand')+' branches of '+node.chatName);toggle.setAttribute('aria-expanded',String(open));foot.append(toggle)}
      else foot.append(element('span','bl-muted','No further branches'))
      const cardActions=element('span','bl-card-actions')
      const jump=button('Go to latest message in '+node.chatName,()=>{const last=node.messages.at(-1);if(last)adapter.navigate(node,last);else adapter.openChat(node.chatId)},'latest',true);jump.className='bl-edit';cardActions.append(jump)
      const edit=button('Rename '+node.chatName,()=>{renaming=node.chatId;render()},'pencil',true);edit.className='bl-edit';cardActions.append(edit)
      const move=button('Move '+node.chatName+' to another parent',()=>moveDialog(node),'move',true);move.className='bl-edit';move.disabled=!moveDestinations(node).length;cardActions.append(move)
      if(node.parentId){const detach=button('Make standalone '+node.chatName,()=>confirmAction(node,'standalone'),'detach',true);detach.className='bl-edit';cardActions.append(detach)}
      const remove=button('Delete '+node.chatName,()=>confirmAction(node,'delete'),'trash',true);remove.className='bl-edit bl-delete';cardActions.append(remove);foot.append(cardActions);card.append(foot)
      if(renaming===node.chatId)renameForm(node,card)
      grid.append(card)
    }
    browser.querySelector('.bl-more')?.remove()
    if(rows.length>limit){const more=button(`Show ${Math.min(120,rows.length-limit)} more · ${rows.length-limit} remaining`,()=>{limit+=120;render()});more.classList.add('bl-more');browser.append(more)}
    browser.scrollTop=scroll;renderReader();notify()
  }
  function closeReader(){resetMessageSelection();popupRequested=false;previewToken++;prefs.previewOpen=false;if(reader.open)reader.close();reader.hidden=true}
  reader.addEventListener('cancel',event=>{event.preventDefault();closeReader()})
  reader.addEventListener('click',event=>{if(event.target===reader){const r=reader.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeReader()}})
  function resetMessageSelection(){messageSelectMode=false;selectedMessages.clear();selectionChat='';messageDeleteConfirm=false;messageDeleteError=''}
  function updateMessageSelection(node:LibraryNode){
    if(selectionChat!==node.chatId){selectedMessages.clear();selectionChat=node.chatId}
    const valid=new Set(node.messages.map(m=>m.id));for(const id of selectedMessages)if(!valid.has(id))selectedMessages.delete(id)
    reader.querySelectorAll<HTMLElement>('.bl-thread-message').forEach(row=>{const checked=selectedMessages.has(row.dataset.messageId||'');row.dataset.selected=String(checked);const input=row.querySelector<HTMLInputElement>('.bl-msg-checkbox');if(input)input.checked=checked})
    reader.querySelector('.bl-message-selection')?.remove()
    if(!messageSelectMode)return
    const footer=element('div','bl-message-selection'),info=element('label','bl-selection-count'),all=element('input')
    all.type='checkbox';all.checked=node.messages.length>0&&selectedMessages.size===node.messages.length;all.indeterminate=selectedMessages.size>0&&!all.checked;all.disabled=messageDeleteBusy||!node.messages.length;all.setAttribute('aria-label','Select all messages')
    all.addEventListener('change',()=>{selectedMessages=all.checked?new Set(node.messages.map(m=>m.id)):new Set();messageDeleteConfirm=false;messageDeleteError='';updateMessageSelection(node)})
    const count=element('span','',selectedMessages.size+' of '+node.messages.length+' selected');count.setAttribute('role','status');count.setAttribute('aria-live','polite');info.append(all,count);footer.append(info)
    const actions=element('div','bl-nav'),cancel=button('Cancel selection',()=>{resetMessageSelection();renderReader()});cancel.disabled=messageDeleteBusy
    if(messageDeleteConfirm){
      const question=element('span','bl-selection-question',`Delete ${selectedMessages.size} selected ${selectedMessages.size===1?'message':'messages'} from this chat?`)
      const confirm=button(messageDeleteBusy?'Deleting messages…':'Delete messages',()=>runMessageDelete(node));confirm.disabled=messageDeleteBusy||!selectedMessages.size;confirm.classList.add('bl-danger')
      const back=button('Keep messages',()=>{messageDeleteConfirm=false;updateMessageSelection(node)});back.disabled=messageDeleteBusy;footer.append(question);actions.append(back,confirm)
    }else{
      const remove=button('Delete selected',()=>{messageDeleteConfirm=true;updateMessageSelection(node)},'trash');remove.disabled=messageDeleteBusy||!selectedMessages.size;remove.classList.add('bl-delete-selected');actions.append(remove,cancel)
    }
    footer.append(actions)
    if(messageDeleteError){const error=element('p','bl-selection-error',messageDeleteError);error.setAttribute('role','alert');footer.append(error)}
    reader.append(footer)
  }
  async function runMessageDelete(node:LibraryNode){
    if(messageDeleteBusy||!selectedMessages.size)return
    const ids=[...selectedMessages],chatId=node.chatId;messageDeleteBusy=true;messageDeleteError='';updateMessageSelection(node)
    try{
      const {removed}=await adapter.deleteMessages(node,ids)
      if(disposed)return
      for(const id of removed){selectedMessages.delete(id);textCache.delete(chatId+':'+id)}
      if(selectionChat===chatId){resetMessageSelection();threadStart=Math.min(threadStart,Math.max(0,(selection()?.messages.length||0)-1));render()}
    }catch(error:any){
      if(disposed)return
      for(const id of Array.isArray(error?.removed)?error.removed:[]){selectedMessages.delete(id);textCache.delete(chatId+':'+id)}
      if(selectionChat===chatId){messageDeleteConfirm=false;messageDeleteError=String(error?.message||'Could not delete messages');render()}
    }finally{messageDeleteBusy=false;if(!disposed&&popupRequested)renderReader()}
  }
  function closeAction(){if(actionDialog?.open)actionDialog.close();actionDialog?.remove();actionDialog=null}
  function promotionRoot(node:LibraryNode){return adapter.getRoots().find(root=>root.chatId!==node.chatId&&indexTree(root).nodes.has(node.chatId))}
  function promoteDialog(node:LibraryNode){
    if(actionBusy)return
    const original=promotionRoot(node)
    if(!original)return
    closeAction();const character=characterId;actionDialog=element('dialog','bl-host bl-popup bl-action-dialog');const dialog=actionDialog
    dialog.setAttribute('aria-label','Change parent chat')
    const body=element('div','bl-readerbody'),error=element('p','bl-status');error.setAttribute('role','alert')
    body.append(element('strong','','Make this the parent chat?'),element('p','bl-readertext',node.chatName),element('p','bl-muted','This replaces “'+original.chatName+'” as the parent. The old parent and the rest of this tree stay beneath it. Every chat keeps its messages.'))
    const actions=element('div','bl-nav'),cancel=button('Cancel',()=>closeAction()),confirm=button('Make parent chat',()=>{
      if(actionBusy)return;actionBusy=true;dialog.setAttribute('aria-busy','true');confirm.disabled=true;cancel.disabled=true;error.textContent=''
      void adapter.promote(node,original.chatId).then(()=>{
        if(disposed||characterId!==character)return
        closeAction();rootId=node.chatId;selectedId=node.chatId;storyOverride=true;prefs.focus=false;prefs.expanded[node.chatId]=true;limit=120
        if(characterId)prefs.stories[characterId]=node.chatId
        save();render();browser.scrollTop=0
      }).catch(reason=>{
        if(disposed||characterId!==character)return
        error.textContent=String(reason.message||reason);error.dataset.error='true';cancel.disabled=false
        if(reason?.detached){const refresh=button('Refresh library',()=>{closeAction();adapter.reload()});body.append(refresh);confirm.disabled=true}else confirm.disabled=false
      }).finally(()=>{actionBusy=false;dialog.removeAttribute('aria-busy')})
    });confirm.classList.add('bl-primary');actions.append(cancel,confirm);body.append(error,actions);dialog.append(body);document.body.append(dialog)
    dialog.addEventListener('cancel',event=>{event.preventDefault();if(!actionBusy)closeAction()});dialog.showModal();cancel.focus()
  }
  function moveDestinations(node:LibraryNode){const blocked=indexTree(node).nodes;return adapter.getRoots().filter(root=>!blocked.has(root.chatId)&&root.chatId!==node.parentId)}
  function moveDialog(node:LibraryNode){
    const destinations=moveDestinations(node)
    if(!destinations.length)return
    closeAction();const character=characterId;actionDialog=element('dialog','bl-host bl-popup bl-action-dialog');const dialog=actionDialog
    dialog.setAttribute('aria-label','Move chat')
    const body=element('div','bl-readerbody'),label=element('label','bl-move-label','New parent chat'),select=element('select','bl-story bl-move-destination')
    select.setAttribute('aria-label','New parent chat')
    for(const parent of destinations){const option=element('option','',parent.chatName||'Untitled chat');option.value=parent.chatId;select.append(option)}
    label.append(select)
    body.append(element('strong','','Move chat'),element('p','bl-readertext',node.chatName),label,element('p','bl-muted','Messages and any branches under this chat stay together.'))
    const error=element('p','bl-status');error.setAttribute('role','alert');const actions=element('div','bl-nav')
    const cancel=button('Cancel',()=>closeAction()),move=button('Move chat',()=>{
      if(actionBusy)return;const target=select.value;actionBusy=true;dialog.setAttribute('aria-busy','true');move.disabled=true;cancel.disabled=true;select.disabled=true;error.textContent=''
      void adapter.move(node,target).then(()=>{
        if(disposed||characterId!==character)return
        closeAction();rootId=target;selectedId=node.chatId;storyOverride=true;prefs.focus=false;prefs.expanded[target]=true
        if(characterId)prefs.stories[characterId]=target
        const parent=adapter.getRoots().find(r=>r.chatId===target);if(parent)limit=Math.max(120,visibleBranches(parent,prefs,adapter.getActiveChat()).rows.findIndex(n=>n.chatId===node.chatId)+1)
        save();render();grid.querySelector<HTMLElement>('[data-chat-id="'+CSS.escape(node.chatId)+'"]')?.scrollIntoView({block:'nearest'})
      }).catch(reason=>{if(disposed||characterId!==character)return;error.textContent=String(reason.message||reason);error.dataset.error='true';move.disabled=false;cancel.disabled=false;select.disabled=false}).finally(()=>{actionBusy=false;dialog.removeAttribute('aria-busy')})
    });move.classList.add('bl-primary');actions.append(cancel,move);body.append(error,actions);if(promotionRoot(node))body.append(button('Make this the parent chat',()=>promoteDialog(node),'branch'));dialog.append(body);document.body.append(dialog)
    dialog.addEventListener('cancel',event=>{event.preventDefault();if(!actionBusy)closeAction()});dialog.showModal();select.focus()
  }
  function confirmAction(node:LibraryNode,kind:'delete'|'delete-tree'|'standalone'){
    closeAction();actionDialog=element('dialog','bl-host bl-popup bl-action-dialog');const dialog=actionDialog
    const treeDelete=kind==='delete-tree',deleting=kind!=='standalone'
    let remainingPlan=treeDelete?[...indexTree(node).order]:[]
    dialog.setAttribute('aria-label',treeDelete?'Delete chat and all branches':kind==='delete'?'Delete chat':'Make standalone chat')
    const body=element('div','bl-readerbody'),heading=element('strong','',treeDelete?'Delete this chat and every branch?':kind==='delete'?'Delete this chat?':'Make this a parent chat?')
    const description=element('p','bl-muted',treeDelete?`${remainingPlan.length} chats total: this chat plus ${remainingPlan.length-1} nested branches. Their messages will also be deleted. Other chats are kept.`:kind==='delete'?'This deletes this chat and its messages. Other chats and existing branches are kept.':'This chat keeps its messages and becomes a separate parent chat. Its own branches stay with it.')
    body.append(heading,element('p','bl-readertext',node.chatName),description)
    const error=element('p','bl-status');error.setAttribute('role','alert');const actions=element('div','bl-nav')
    const cancel=button('Cancel',()=>closeAction()),confirm=button(treeDelete?'Delete all '+remainingPlan.length+' chats':kind==='delete'?'Delete chat':'Make standalone',()=>{
      if(actionBusy)return;actionBusy=true;dialog.setAttribute('aria-busy','true');for(const button of dialog.querySelectorAll('button'))button.disabled=true;error.textContent='';if(treeDelete)confirm.textContent='Deleting '+remainingPlan.length+' chats…'
      const planned=[...remainingPlan]
      void (treeDelete?adapter.removeTree(node,planned):kind==='delete'?adapter.remove(node):adapter.standalone(node)).then(()=>{
        if(disposed)return;if(selectedId===node.chatId||(treeDelete&&planned.includes(selectedId)))closeReader();closeAction()
        rootId=kind==='standalone'?node.chatId:(parentChat(adapter.getRoots(),rootId,adapter.getActiveChat())?.chatId||'')
        if(characterId)prefs.stories[characterId]=rootId;storyOverride=true;save();render()
      }).catch(e=>{
        if(disposed)return
        if(treeDelete&&Array.isArray(e?.removed)&&e.removed.length){const gone=new Set(e.removed);remainingPlan=remainingPlan.filter(id=>!gone.has(id));description.textContent=remainingPlan.length+' chats remain in this confirmed branch tree.';confirm.textContent='Delete all '+remainingPlan.length+' chats';render()}
        error.textContent=String(e.message||e);error.dataset.error='true';for(const button of dialog.querySelectorAll('button'))button.disabled=false;if(treeDelete)confirm.textContent='Delete all '+remainingPlan.length+' chats'
      }).finally(()=>{actionBusy=false;dialog.removeAttribute('aria-busy')})
    });confirm.classList.add(deleting?'bl-danger':'bl-primary');actions.append(cancel,confirm);body.append(error,actions)
    if(kind==='delete'&&node.children.length){const entire=button('Delete chat and all branches',()=>confirmAction(node,'delete-tree'),'branch');entire.classList.add('bl-delete-selected');body.append(entire)}
    if(kind==='standalone'&&promotionRoot(node))body.append(button('Make this the parent chat',()=>promoteDialog(node),'branch'))
    dialog.append(body);document.body.append(dialog)
    dialog.addEventListener('cancel',event=>{event.preventDefault();if(!actionBusy)closeAction()});dialog.showModal();cancel.focus()
  }
  function renderThread(node:LibraryNode,body:HTMLElement,token:number){
    const count=element('div','bl-nav');count.append(element('span','bl-muted',node.messages.length+' messages'),button('Latest message',()=>{body.scrollTop=body.scrollHeight}))
    body.append(count)
    if(!node.messages.length){body.append(element('p','bl-muted','This chat has no messages yet.'));updateMessageSelection(node);return}
    const start=threadStart,end=node.messages.length
    if(start>0)body.append(button('Load earlier messages',()=>{threadScroll=body.scrollTop;threadAnchor=node.messages[start]?.id||null;threadStart=Math.max(0,start-40);threadToBottom=false;renderReader()}))
    const messageElements=new Map<string,HTMLElement>()
    for(let i=start;i<end;i++){
      const msg=node.messages[i],row=element('article','bl-thread-message');row.dataset.messageId=msg.id
      const header=element('div','bl-messagehead')
      if(messageSelectMode){const checkbox=element('input','bl-msg-checkbox');checkbox.type='checkbox';checkbox.checked=selectedMessages.has(msg.id);checkbox.disabled=messageDeleteBusy;checkbox.setAttribute('aria-label','Select message '+(i+1));checkbox.addEventListener('change',()=>{if(checkbox.checked)selectedMessages.add(msg.id);else selectedMessages.delete(msg.id);messageDeleteConfirm=false;messageDeleteError='';updateMessageSelection(node)});header.append(checkbox);row.dataset.selected=String(checkbox.checked)
        row.addEventListener('click',event=>{if(messageDeleteBusy||(event.target as Element).closest('input,button,a'))return;if(selectedMessages.has(msg.id))selectedMessages.delete(msg.id);else selectedMessages.add(msg.id);messageDeleteConfirm=false;messageDeleteError='';updateMessageSelection(node)})}
      header.append(element('strong','bl-role',msg.role==='assistant'?'Character':msg.role==='user'?'You':'System'),element('span','bl-muted','#'+(i+1)))
      const actions=button('Actions for message '+(i+1),()=>{threadScroll=body.scrollTop;messagePosition=i;readerMode='message';renderReader()},'right',true);if(!messageSelectMode)header.append(element('span','bl-spacer'),actions)
      const cached=textCache.get(node.chatId+':'+msg.id),text=element('p','bl-readertext',cached?.content??msg.preview??'');row.append(header,text);body.append(row);messageElements.set(msg.id,text)
    }
    body.addEventListener('scroll',()=>{threadScroll=body.scrollTop;threadToBottom=body.scrollHeight-body.clientHeight-body.scrollTop<24})
    const page=node.messages.slice(start,Math.min(start+40,end));const needs=page.some(m=>m.truncated&&!textCache.has(node.chatId+':'+m.id))
    if(needs){const loading=element('span','bl-muted','Loading full messages…');count.append(loading)
      void adapter.messages(node.chatId,start,40).then(messages=>{if(disposed)return;for(const message of messages)textCache.set(node.chatId+':'+message.id,{content:message.content});if(token!==previewToken)return;const anchor=[...body.querySelectorAll<HTMLElement>('.bl-thread-message')].find(e=>e.getBoundingClientRect().bottom>body.getBoundingClientRect().top),oldTop=anchor?.getBoundingClientRect().top;loading.remove();for(const message of messages){const el=messageElements.get(message.id);if(el)el.textContent=message.content}if(threadToBottom)body.scrollTop=body.scrollHeight;else if(anchor&&oldTop!=null)body.scrollTop+=anchor.getBoundingClientRect().top-oldTop}).catch(e=>{if(token===previewToken)loading.textContent='Could not load full messages: '+String(e.message||e)})
    }
    updateMessageSelection(node)
    queueMicrotask(()=>{if(token===previewToken){if(threadAnchor){const row=[...body.querySelectorAll<HTMLElement>('.bl-thread-message')].find(e=>e.dataset.messageId===threadAnchor);if(row)body.scrollTop+=row.getBoundingClientRect().top-body.getBoundingClientRect().top;threadAnchor=null}else body.scrollTop=threadToBottom?body.scrollHeight:threadScroll}})
  }
  function renderReader(){const node=selection();const previous=reader.querySelector<HTMLElement>('.bl-readerbody');if(reader.open&&readerMode==='thread'&&previous?.dataset.mode==='thread'&&previous.dataset.chatId===node?.chatId){threadScroll=previous.scrollTop;threadToBottom=previous.scrollHeight-previous.clientHeight-previous.scrollTop<24}previewToken++;const token=previewToken
    reader.hidden=!popupRequested||!node;if(reader.hidden||!node){if(reader.open)reader.close();return}
    if(!reader.open)reader.showModal()
    reader.replaceChildren();const bar=element('div','bl-readerbar'),name=element('span','bl-readername',node.chatName);name.title=node.chatName
    bar.append(name)
    if(readerMode==='thread'){const selectButton=button(messageSelectMode?'Exit message selection':'Select messages',()=>{if(messageDeleteBusy)return;if(messageSelectMode)resetMessageSelection();else{messageSelectMode=true;selectionChat=node.chatId}renderReader()},'select',true);selectButton.disabled=messageDeleteBusy||!node.messages.length;selectButton.setAttribute('aria-pressed',String(messageSelectMode));bar.append(selectButton)}
    bar.append(button('Close reader',()=>closeReader(),'close',true));reader.append(bar)
    const body=element('div','bl-readerbody');reader.append(body)
    if(readerMode==='thread'){body.dataset.mode='thread';body.dataset.chatId=node.chatId;renderThread(node,body,token);return}
    body.append(button('Back to conversation',()=>{readerMode='thread';threadToBottom=false;renderReader()},'left'))
    if(!node.messages.length){body.append(element('p','bl-muted','This chat has no messages yet.'),button('Open chat',()=>adapter.openChat(node.chatId)));return}
    messagePosition=messagePosition<0?node.messages.length-1:Math.max(0,Math.min(node.messages.length-1,messagePosition))
    const msg=node.messages[messagePosition],swipe=msg.swipeId??0,cacheKey=node.chatId+':'+msg.id
    const nav=element('div','bl-nav'),prev=button('Previous message',()=>step(-1),'left',true),next=button('Next message',()=>step(1),'right',true)
    prev.disabled=messagePosition===0;next.disabled=messagePosition===node.messages.length-1
    const position=element('input','bl-index');position.type='number';position.min='1';position.max=String(node.messages.length);position.value=String(messagePosition+1);position.setAttribute('aria-label','Message number')
    position.addEventListener('change',()=>{const number=Number(position.value);if(!Number.isInteger(number)||number<1||number>node.messages.length){position.value=String(messagePosition+1);return}messagePosition=number-1;renderReader()})
    nav.append(prev,next,position,element('span','bl-muted','/ '+node.messages.length));body.append(nav)
    const heading=element('div','bl-messagehead');heading.append(element('span','bl-role',msg.role==='assistant'?'Character':msg.role==='user'?'You':'System'))
    if(msg.timestamp)heading.append(element('span','bl-muted',new Date(msg.timestamp*1000).toLocaleString()));body.append(heading)
    const text=element('p','bl-readertext'),inline=msg.swipes?.[swipe]??msg.preview??''
    function applyText(data?:{content:string;swipes?:string[]}){if(disposed||token!==previewToken||!text.isConnected)return;const selectedText=data?.swipes?.[swipe]??(swipe===(msg.swipeId??0)?data?.content:undefined)??inline;text.textContent=selectedText||'(empty message)'}
    body.append(text);text.textContent=inline||'(empty message)'
    const full=textCache.get(cacheKey);if(full)applyText(full)
    else if(msg.truncated){const loading=element('span','bl-muted','Loading full message…');body.append(loading)
      void adapter.fullText(node.chatId,msg).then(data=>{if(disposed)return;textCache.set(cacheKey,data);if(token===previewToken){loading.remove();applyText(data)}}).catch(()=>{if(token===previewToken)loading.textContent='Could not load the full message. Select it again to retry.'})}
    const actions=element('div','bl-nav'),go=button('Go to message',()=>{adapter.navigate(node,msg)});go.classList.add('bl-primary');actions.append(go)
    actions.append(button('Copy message',()=>adapter.copy(copy,node,msg,null),'copy',true));const copy=actions.lastElementChild as HTMLButtonElement
    const fork=button('Branch from this message',()=>confirmBranch(),'branch',true);actions.append(fork)
    body.append(actions)
    function step(delta:number){messagePosition=Math.max(0,Math.min(node.messages.length-1,messagePosition+delta));renderReader()}
    function confirmBranch(){if(body.querySelector('.bl-confirm'))return
      const confirm=element('div','bl-confirm');confirm.append(element('span','',`Create a new branch from message ${messagePosition+1}?`))
      const create=button('Create branch',()=>{if(create.disabled)return;create.disabled=true;cancel.disabled=true;fork.disabled=true;void adapter.branch(node,msg,swipe).then(()=>{if(disposed)return;confirm.remove();fork.disabled=false}).catch(e=>{if(disposed)return;confirm.textContent=String(e.message||e);fork.disabled=false})});create.classList.add('bl-primary')
      const cancel=button('Cancel',()=>confirm.remove());confirm.append(create,cancel);body.append(confirm)
    }
  }
  return{
    render,
    element:host,
    currentRoot:()=>rootId,
    setFullscreen:(on:boolean)=>{expandButton.title=on?'Exit fullscreen':'Expand library';expandButton.setAttribute('aria-label',expandButton.title)},
    showState(message:string){closeReader();grid.replaceChildren(element('div','bl-empty',message));reader.hidden=true;count.textContent='';story.replaceChildren();previewToken++},
    destroy(){disposed=true;previewToken++;closeReader();closeAction();reader.remove();host.remove();if(typeof styleCleanup==='function')styleCleanup()},
    flush(){return writeQueue},
  }
}
