const {chromium}=require('playwright-core');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
let layout,renames,branches,reads,deletions,detaches,failDelete,messageDeletes,deletedMessages,failMessageDelete,chatMetadata;
const messages=id=>Array.from({length:12},(_,index)=>({id:id+'-m'+index,index,role:index%2?'assistant':'user',preview:index===11?'Capped message…':'Message '+index+' <b>literal text</b>',timestamp:1730000000+index,swipeCount:index===11?2:1,swipeId:0,...(index===11?{truncated:true,swipes:['Capped message…','Alternate capped…']}:{} )}));
const node=(chatId,chatName,children=[],parentId=null,forkAtIndex=null)=>({chatId,chatName,children,parentId,forkAtIndex,branchPath:parentId?'2':null,messages:messages(chatId)});
function fixture(){return[node('original','The quiet things',Array.from({length:120},(_,i)=>node('branch-'+i,'Branch '+i,[node('child-'+i,'Stay a little longer '+i,[],'branch-'+i,8)],'original',5))),node('separate','A different beginning')]}
const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{--lumiverse-bg:#fffafd;--lumiverse-bg-elevated:#fff;--lumiverse-border:#ead5df;--lumiverse-text:#533345;--lumiverse-text-dim:#8b6d7d;--lumiverse-fill-subtle:#f9edf3;--lumiverse-primary:#b75b85}*{box-sizing:border-box}html,body{height:100%}body{margin:0;font:13px system-ui}#panel{height:100dvh;padding:12px;background:white}.\_panelContent_fixture{height:100%}#tab{height:100%}</style><link rel="stylesheet" href="/theme.css"><div id="panel" class="_panelContent_fixture"><div style="width:100%;height:100%"><div id="tab"></div></div></div><script type="module">
import{setup}from'/frontend.js';window.events=new Map();window.routes=[];window.copied='';window.failLayout=false;window.tree=[];window.active='child-4';window.character='character-one';
Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}},configurable:true});
let backend,activate;
window.testCtx={ui:{registerDrawerTab:()=>({root:document.querySelector('#tab'),onActivate(fn){activate=fn;return()=>{activate=null}},destroy(){document.querySelector('#tab').replaceChildren()}})},dom:{addStyle(css){const style=document.createElement('style');style.textContent=css;document.head.append(style);return()=>style.remove()}},events:{on(name,fn){if(!window.events.has(name))window.events.set(name,new Set());window.events.get(name).add(fn);return()=>window.events.get(name)?.delete(fn)}},host:{surfaces:{invoke(ref,params){window.routes.push({ref,params});return Promise.resolve()}}},getActiveChat:()=>({chatId:window.active}),onBackendMessage(fn){backend=fn;return()=>{backend=null}},sendToBackend(payload){window.sent??=[];window.sent.push(payload);setTimeout(async()=>{if(!backend)return;if(payload.type.startsWith('get_tree')||payload.type==='get_active_char_and_tree'){const roots=window.tree.length?window.tree:await fetch('/fixture').then(r=>r.json());const removed=await fetch('/fixture/deleted-messages').then(r=>r.json());const state=await fetch('/fixture/chat-state').then(r=>r.json()),nodes=new Map(),parents=new Map();const collect=(n,parent)=>{if(nodes.has(n.chatId))return;nodes.set(n.chatId,n);if(parent)parents.set(n.chatId,parent);for(const child of n.children)collect(child,n.chatId)};for(const root of roots)collect(root,null);const copies=new Map();for(const[id,n]of nodes)if(!state.deleted.includes(id))copies.set(id,{...n,messages:n.messages.filter(m=>!(removed[n.chatId]||[]).includes(m.id)).map((m,index)=>({...m,index})),children:[]});const rebuilt=[];for(const[id,n]of copies){const meta=state.metadata[id]||{},parent=Object.hasOwn(meta,'branched_from')?meta.branched_from:parents.get(id);if(parent&&copies.has(parent)){n.parentId=parent;if(meta.tapestry_parent_chat_id===parent)n.forkAtIndex=null;copies.get(parent).children.push(n)}else{n.parentId=null;n.forkAtIndex=null;rebuilt.push(n)}}window.tree=rebuilt;backend({type:'tree_data',reqId:payload.reqId,characterId:window.character,roots:window.tree})}else if(payload.type==='get_full_message')backend({type:'full_message',messageId:payload.messageId,content:'Full message: he waited at the door and asked for the truth.',swipes:['Full message: he waited at the door and asked for the truth.','Full alternate: there is no hurry.']});else if(payload.type==='set_branch_swipe')backend({type:'branch_swipe_set',callId:payload.callId});},15)}};
window.emit=(name,payload)=>{for(const fn of window.events.get(name)||[])fn(payload)};window.remount=()=>{window.dispose?.();window.dispose=setup(window.testCtx)};window.remount();
</script>`;
const server=http.createServer(async(req,res)=>{let data='';for await(const chunk of req)data+=chunk;const url=new URL(req.url,'http://localhost');const json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value))};
 if(url.pathname==='/')return res.end(html);
 if(url.pathname==='/frontend.js'){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(path.join(__dirname,'../dist/frontend.js'),'utf8'))}
 if(url.pathname==='/theme.css'){res.setHeader('Content-Type','text/css');return res.end(process.env.THEME_CSS?fs.readFileSync(process.env.THEME_CSS,'utf8'):'')}
 if(url.pathname==='/fixture')return json(fixture());
 if(url.pathname==='/fixture/deleted-messages')return json(deletedMessages);
 if(url.pathname==='/fixture/chat-state')return json({metadata:chatMetadata,deleted:deletions});
 if(url.pathname.startsWith('/api/v1/settings/')){if(req.method==='PUT')layout=JSON.parse(data).value;else reads++;if(!layout){res.statusCode=404;return json({error:'Missing'})}return json({value:layout})}
 if(url.pathname.endsWith('/messages/bulk-delete')&&req.method==='POST'){if(failMessageDelete){res.statusCode=500;return json({error:'Bulk failed'})}const chatId=url.pathname.split('/')[4],ids=JSON.parse(data).message_ids;messageDeletes.push({chatId,ids});const set=new Set(deletedMessages[chatId]||[]);let count=0;for(const id of ids)if(!set.has(id)){set.add(id);count++}deletedMessages[chatId]=[...set];return json({success:true,deleted:count})}
 if(url.pathname.endsWith('/branch')){branches.push(JSON.parse(data));return json({id:'created-'+branches.length})}
 if(url.pathname.endsWith('/messages')){const id=url.pathname.split('/')[4];if(id.startsWith('created-'))return json({data:[{id:'new-message'}]});const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||40);return json({data:messages(id).slice(offset,offset+limit).map(m=>({...m,content:m.index===11?'Full message: he waited at the door and asked for the truth.':m.preview}))})}
 if(url.pathname.startsWith('/api/v1/chats/character-chats/'))return json([{id:'child-4',character_id:'character-one',updated_at:2100000000},{id:'branch-10',character_id:'character-one',updated_at:2000000000},{id:'original',character_id:'character-one',updated_at:1700000000},{id:'foreign',character_id:'other-character',updated_at:2200000000}]);
 if(url.pathname.startsWith('/api/v1/chats/')&&req.method==='GET')return json({id:url.pathname.split('/')[4],character_id:url.pathname.split('/')[4]==='long-chat'?'long-character':url.pathname.split('/')[4].startsWith('tree-')?'tree-character':url.pathname.split('/')[4].startsWith('promote-')?'promotion-character':'character-one',metadata:{...(url.pathname.split('/')[4].startsWith('child-')?{branched_from:'branch-'+url.pathname.split('/')[4].slice(6),branch_at_message:'fork'}:url.pathname.split('/')[4].startsWith('branch-')?{branched_from:'original',branch_at_message:'fork'}:{}),...(chatMetadata[url.pathname.split('/')[4]]||{})}});
 if(url.pathname.endsWith('/metadata')&&req.method==='PATCH'){const id=url.pathname.split('/')[4];detaches.push({id,body:JSON.parse(data)});chatMetadata[id]={...(chatMetadata[id]||{}),...JSON.parse(data)};return json({id,metadata:chatMetadata[id]})}
 if(url.pathname.startsWith('/api/v1/chats/')&&req.method==='DELETE'){if(failDelete){res.statusCode=500;return json({error:'Failed'})}deletions.push(url.pathname.split('/')[4]);return json({success:true})}

 if(url.pathname.startsWith('/api/v1/chats/')&&req.method==='PUT'){renames.push(JSON.parse(data));return json({id:url.pathname.split('/').pop(),name:JSON.parse(data).name})}
 res.statusCode=404;json({error:url.pathname});
});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});try{for(const width of [390,1100]){
 layout=undefined;renames=[];branches=[];reads=0;deletions=[];detaches=[];failDelete=false;messageDeletes=[];deletedMessages={};failMessageDelete=false;chatMetadata={};const page=await browser.newPage({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);
 await page.locator('.bl-branch').first().waitFor();await page.waitForFunction(()=>document.querySelectorAll('.bl-branch').length===120);
 const coverToggle=()=>page.getByRole('button',{name:'Show book cover',exact:true});
 assert.equal(await page.locator('.bl-book-cover').isVisible(),true,'book cover starts enabled');
 const initialCards=await page.locator('.bl-branch').evaluateAll(cards=>cards.map(card=>card.dataset.chatId));
 await coverToggle().click();assert.equal(await page.locator('.bl-book-cover').isVisible(),false,'single-page mode hides the cover');
 assert.deepEqual(await page.locator('.bl-branch').evaluateAll(cards=>cards.map(card=>card.dataset.chatId)),initialCards,'switching layouts keeps every visible parent and branch');
 const singleGeometry=await page.locator('.bl-book-page').evaluate(page=>({page:page.getBoundingClientRect().width,book:page.parentElement.getBoundingClientRect().width}));assert.ok(singleGeometry.page>singleGeometry.book*.85,'cards-only page uses the available width');
 await page.waitForFunction(()=>!document.querySelector('.bl-status').textContent);await page.evaluate(()=>window.remount());await page.locator('.bl-branch').first().waitFor();
 assert.equal(await coverToggle().getAttribute('aria-pressed'),'false','single-page preference survives extension restart');
 assert.equal(await page.locator('.bl-book-cover').isVisible(),false);
 await coverToggle().click();assert.equal(await page.locator('.bl-book-cover').isVisible(),true,'book layout can be restored');
 const edge=await page.locator('.bl-head').evaluate(e=>{const p=document.querySelector('#panel').getBoundingClientRect(),r=e.getBoundingClientRect();return{left:r.left-p.left,top:r.top-p.top,width:r.width-p.width}});assert.deepEqual(edge,{left:0,top:0,width:0},'header is flush with the panel, without the outer white frame');
 assert.equal(await page.locator('.bl-host').first().getAttribute('data-compact'),'true');assert.equal(await page.getByRole('dialog',{name:'Chat reader'}).isVisible(),false);assert.equal(await page.locator('.ctv-header').isVisible(),false);
 assert.ok(await page.locator('.bl-grid [data-chat-id^="child-"]').count()>0,'nested branches are included by default');
 assert.equal(await page.getByRole('button',{name:'Show all branches',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('.bl-excerpt').count(),120,'every compact card includes the last message');
 assert.ok(await page.locator('.bl-excerpt').first().isVisible(),'compact mode does not hide latest message');
 assert.match(await page.locator('.bl-excerpt').first().textContent(),/Character: Capped message/);
 const jump=page.getByRole('button',{name:'Go to latest message in Branch 0',exact:true});
 assert.ok((await jump.boundingBox()).width<=28,'card actions stay compact on desktop and touch');
 await jump.click();assert.equal(await page.evaluate(()=>window.routes.at(-1).params.chatId),'branch-0','latest-message shortcut opens the chosen chat');
 assert.equal(await page.getByRole('dialog',{name:'Chat reader'}).isVisible(),false,'shortcut bypasses the reader popup');
 await page.getByRole('button',{name:'Show 120 more · 121 remaining'}).click();assert.equal(await page.locator('.bl-branch').count(),240,'large libraries page incrementally');
 await page.getByRole('button',{name:'Show 1 more · 1 remaining'}).click();assert.equal(await page.locator('.bl-branch').count(),241,'all descendants in the selected parent can be seen');
 assert.deepEqual(await page.getByRole('combobox',{name:'Story',exact:true}).locator('option').evaluateAll(options=>options.map(o=>o.value)),['original','separate'],'dropdown contains only parent/standalone chats, with no All or branch entries');
 await page.getByRole('combobox',{name:'Story',exact:true}).selectOption('separate');await page.locator('[data-chat-id="separate"]').waitFor();assert.equal(await page.locator('.bl-branch').count(),1,'unbranched chat can be selected');await page.getByRole('combobox',{name:'Story',exact:true}).selectOption('original');
 await page.getByRole('button',{name:'Collapse all branches'}).click();assert.equal(await page.locator('.bl-branch').count(),120,'collapse shows direct branches of the selected parent');

 await page.getByRole('button',{name:'Expand branches of Branch 0',exact:true}).click();await page.locator('[data-chat-id="child-0"]').waitFor();
 await page.waitForFunction(()=>!document.querySelector('.bl-status').textContent);
 await page.evaluate(()=>window.remount());await page.locator('[data-chat-id="child-0"]').waitFor();
 assert.equal(layout.expanded['branch-0'],true,'expansion restored after full extension teardown');
 await page.getByRole('button',{name:'Current chat',exact:true}).click();
 const popup=()=>page.getByRole('dialog',{name:'Chat reader',exact:true});
 await popup().waitFor();await popup().locator('.bl-thread-message[data-message-id="child-4-m11"] .bl-readertext',{hasText:'Full message:'}).waitFor();
 assert.equal(await popup().locator('.bl-thread-message').count(),12,'popup shows a scrollable conversation');
 await popup().getByRole('button',{name:'Select messages',exact:true}).click();
 const fullTextInSelection=popup().locator('.bl-thread-message[data-message-id="child-4-m11"] .bl-readertext');
 assert.equal(await fullTextInSelection.textContent(),'Full message: he waited at the door and asked for the truth.','selection mode retains the entire loaded message');
 assert.equal(await fullTextInSelection.isVisible(),true);
 assert.equal(await popup().locator('.bl-thread-message .bl-readertext').count(),12,'every checkbox row still includes message text');
 await popup().locator('.bl-message-selection').getByRole('button',{name:'Cancel selection',exact:true}).click();

 assert.equal(await page.locator('.bl-swipe').count(),0,'no swipe controls remain');
 assert.ok(await popup().locator('.bl-readerbody').evaluate(e=>e.scrollHeight>e.clientHeight),'thread scrolls within popup');
 await page.screenshot({path:path.join(__dirname,'../reader-'+width+(process.env.THEME_CSS?'-angel':'')+'.png'),fullPage:true});
 await popup().getByRole('button',{name:'Close reader',exact:true}).click();
 assert.ok(await page.locator('.bl-host').first().evaluate(e=>e.getBoundingClientRect().height)>850,'library fills the drawer');
 await page.getByRole('button',{name:'Focus current path'}).click();assert.equal(await page.locator('.bl-branch').count(),3);
 await page.locator('[data-chat-id="child-4"] .bl-select').click();await popup().waitFor();
 await popup().getByRole('button',{name:'Actions for message 12',exact:true}).click();
 await popup().getByRole('button',{name:'Copy message',exact:true}).click();await page.waitForFunction(()=>window.copied==='Full message: he waited at the door and asked for the truth.');
 await popup().getByRole('button',{name:'Branch from this message',exact:true}).click();assert.equal(branches.length,0);
 await popup().getByRole('button',{name:'Create branch',exact:true}).click();await page.waitForFunction(()=>window.routes.some(r=>r.params.chatId==='created-1'));assert.equal(branches.length,1);assert.deepEqual(branches[0],{message_id:'child-4-m11'});
 assert.equal(await page.evaluate(()=>window.sent.some(p=>p.type==='set_branch_swipe')),false,'no alternate swipe actions');
 await popup().getByRole('button',{name:'Previous message',exact:true}).click();assert.equal(await popup().getByRole('spinbutton',{name:'Message number'}).inputValue(),'11');
 await popup().getByRole('spinbutton',{name:'Message number'}).fill('3');await popup().getByRole('spinbutton',{name:'Message number'}).press('Tab');assert.equal(await popup().locator('.bl-readertext').textContent(),'Message 2 <b>literal text</b>');
 assert.equal(await popup().locator('.bl-readertext b').count(),0);
 await page.keyboard.press('Escape');assert.equal(await popup().isVisible(),false);
 await page.getByRole('button',{name:'Rename Stay a little longer 4',exact:true}).click();await page.getByRole('textbox',{name:'Branch name'}).fill('A renamed path');await page.getByRole('button',{name:'Save name',exact:true}).click();await page.locator('.bl-name',{hasText:'A renamed path'}).waitFor();assert.deepEqual(renames,[{name:'A renamed path'}]);
 await page.getByRole('button',{name:'Expand library',exact:true}).click();assert.equal(await page.getByRole('dialog',{name:'Branch library fullscreen'}).isVisible(),true);await page.keyboard.press('Escape');assert.equal(await page.getByRole('dialog',{name:'Branch library fullscreen'}).count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'no horizontal overflow');
 await page.screenshot({path:path.join(__dirname,'../library-'+width+(process.env.THEME_CSS?'-angel':'')+'.png'),fullPage:true});
 assert.equal(await page.getByRole('button',{name:'Message map',exact:true}).count(),0,'graph button is removed');assert.equal(await page.locator('.ctv-svg:visible').count(),0,'normal branch controls never show the graph');
 assert.equal(await page.getByRole('combobox',{name:'Story',exact:true}).locator('option[value="branch-119"]').count(),0,'branches remain cards, not dropdown entries');
 await page.getByRole('button',{name:'Show all branches',exact:true}).click();
 const parentBefore=await page.locator('.bl-branch').count();
 await page.getByRole('button',{name:'Delete Branch 0',exact:true}).click();
 const deletion=page.getByRole('dialog',{name:'Delete chat',exact:true});await deletion.waitFor();assert.equal(deletions.length,0);
 await deletion.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(deletions.length,0);
 await page.getByRole('button',{name:'Delete Branch 0',exact:true}).click();await deletion.getByRole('button',{name:'Delete chat',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('[data-chat-id="branch-0"]'));
 assert.deepEqual(deletions,['branch-0']);assert.equal(await page.getByRole('combobox',{name:'Story',exact:true}).locator('option[value="child-0"]').count(),1,'orphaned child becomes a standalone chat in the dropdown');await page.getByRole('combobox',{name:'Story',exact:true}).selectOption('child-0');while(await page.locator('.bl-more').count())await page.locator('.bl-more').click();assert.equal(await page.locator('[data-chat-id="child-0"]').count(),1,'deleting parent preserves its existing child');assert.match(await page.locator('[data-chat-id="child-0"] .bl-tag').textContent(),/Original chat/);
 await page.getByRole('combobox',{name:'Story',exact:true}).selectOption('original');
 await page.getByRole('button',{name:'Make standalone Branch 1',exact:true}).click();const detach=page.getByRole('dialog',{name:'Make standalone chat',exact:true});assert.equal(detaches.length,0);
 await detach.getByRole('button',{name:'Make standalone',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-chat-id="branch-1"] .bl-tag')?.textContent==='Original chat');
 assert.equal(detaches.length,1);assert.deepEqual(detaches[0],{id:'branch-1',body:{branched_from:null,branch_at_message:null,tapestry_standalone:true,tapestry_parent_chat_id:null}});assert.equal(await page.locator('[data-chat-id="child-1"]').count(),1);
 await page.getByRole('combobox',{name:'Story',exact:true}).selectOption('original');
 const routesBeforeMove=await page.evaluate(()=>window.routes.length),patchesBeforeMove=detaches.length;
 await page.getByRole('button',{name:'Move Branch 3 to another parent',exact:true}).click();
 const moveDialog=()=>page.getByRole('dialog',{name:'Move chat',exact:true});
 assert.equal(await moveDialog().getByRole('combobox',{name:'New parent chat',exact:true}).locator('option[value="original"]').count(),0,'current parent is excluded');
 await moveDialog().getByRole('combobox',{name:'New parent chat',exact:true}).selectOption('separate');
 await moveDialog().getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(detaches.length,patchesBeforeMove,'cancel makes no metadata write');
 await page.getByRole('button',{name:'Move Branch 3 to another parent',exact:true}).click();await moveDialog().getByRole('combobox',{name:'New parent chat',exact:true}).selectOption('separate');await moveDialog().getByRole('button',{name:'Move chat',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.bl-story').value==='separate'&&!!document.querySelector('[data-chat-id="branch-3"]'));
 assert.deepEqual(detaches.at(-1),{id:'branch-3',body:{branched_from:'separate',branch_at_message:null,tapestry_standalone:false,tapestry_parent_chat_id:'separate'}});
 assert.equal(await page.locator('[data-chat-id="child-3"]').count(),1,'nested branches move together');assert.match(await page.locator('[data-chat-id="branch-3"] .bl-meta').textContent(),/^12 messages$/,'messages stay intact without an invented fork point');
 assert.equal(await page.evaluate(()=>window.routes.length),routesBeforeMove,'moving does not navigate away from the active chat');
 await page.waitForFunction(()=>!document.querySelector('.bl-status').textContent);await page.evaluate(()=>window.remount());await page.locator('[data-chat-id="branch-3"]').waitFor();assert.equal(await page.getByRole('combobox',{name:'Story',exact:true}).inputValue(),'separate','destination and moved branch survive reload');
 await page.getByRole('combobox',{name:'Story',exact:true}).selectOption('original');assert.equal(await page.locator('[data-chat-id="branch-3"]').count(),0,'old parent no longer shows moved chat');
 await page.getByRole('combobox',{name:'Story',exact:true}).selectOption('original');
 failDelete=true;await page.getByRole('button',{name:'Delete Branch 2',exact:true}).click();await deletion.getByRole('button',{name:'Delete chat',exact:true}).click();await deletion.locator('[role="alert"]',{hasText:'failed'}).waitFor();assert.equal(await page.locator('[data-chat-id="branch-2"]').count(),1,'failed deletion keeps the card');await deletion.getByRole('button',{name:'Cancel',exact:true}).click();failDelete=false;
 await page.waitForFunction(()=>!document.querySelector('.bl-status').textContent);
 await page.getByRole('combobox',{name:'Story',exact:true}).selectOption('original');
 await page.getByRole('button',{name:'Delete A renamed path',exact:true}).click();await page.getByRole('dialog',{name:'Delete chat',exact:true}).getByRole('button',{name:'Delete chat',exact:true}).click();
 await page.waitForFunction(()=>window.routes.some(r=>r.params.chatId==='branch-10'));
 assert.equal(await page.evaluate(()=>window.routes.some(r=>r.ref.id==='/')),false,'deleting current chat never routes to homepage');
 // Host refresh in this fixture returns its original tree.
 const saved=structuredClone(layout);await page.evaluate(()=>window.remount());await page.locator('.bl-branch').first().waitFor();assert.deepEqual(layout,saved,'reload never overwrites layout with defaults');
 assert.equal((await page.getByRole('button',{name:'Show all branches'}).getAttribute('aria-pressed')),'true');
 await page.getByRole('combobox',{name:'Story',exact:true}).selectOption('separate');
 await page.locator('.bl-name',{hasText:'A different beginning'}).waitFor();
 await page.waitForFunction(()=>!document.querySelector('.bl-status').textContent);
 await page.evaluate(()=>window.remount());await page.locator('.bl-name',{hasText:'A different beginning'}).waitFor();
 assert.equal(await page.getByRole('combobox',{name:'Story',exact:true}).inputValue(),'separate','story choice survives reload');
 // Reproduce a chain: a 68-branch count previously revealed just one child.
 layout={...layout,allBranches:false,focus:false,expanded:{'chain-root':true,counted:false}};
 await page.evaluate(()=>{const make=(id,name)=>({chatId:id,chatName:name,parentId:null,forkAtIndex:0,branchPath:null,messages:[{id:id+'-m',index:0,role:'user',preview:'Latest from '+name,timestamp:0,swipeCount:1,swipeId:0}],children:[]});const root=make('chain-root','Nested story'),counted=make('counted','Counted branch');root.children=[counted,make('sibling','Unrelated branch')];let parent=counted;for(let i=0;i<68;i++){const child=make('deep-'+i,'Nested '+i);parent.children=[child];parent=child;}window.tree=[root];window.active='chain-root';window.character='chain-character';window.remount()});
 await page.locator('[data-chat-id="counted"]').waitFor();
 assert.equal(await page.locator('.bl-branch').count(),3);
 assert.match(await page.locator('[data-chat-id="counted"] .bl-disclose').textContent(),/68 branches/);
 await page.getByRole('button',{name:'Expand branches of Counted branch',exact:true}).click();
 await page.locator('[data-chat-id="deep-67"]').waitFor();
 assert.equal(await page.locator('.bl-branch').count(),71,'68 descendants become 68 real cards');
 assert.equal(await page.locator('[data-chat-id="deep-67"] .bl-excerpt').textContent(),'You: Latest from Nested 67');
 await page.waitForFunction(()=>!document.querySelector('.bl-status').textContent);
 await page.evaluate(()=>window.remount());await page.locator('[data-chat-id="deep-67"]').waitFor();
 assert.equal(await page.locator('.bl-branch').count(),71,'full subtree expansion survives reload');
 assert.equal(await page.locator('.ctv-svg:visible').count(),0);
 // Long conversations load earlier batches without loading a different chat.
 await page.evaluate(()=>{window.character='long-character';window.active='long-chat';window.tree=[{chatId:'long-chat',chatName:'Long conversation',parentId:null,forkAtIndex:null,branchPath:null,messages:Array.from({length:85},(_,index)=>({id:'long-'+index,index,role:index%2?'assistant':'user',preview:'Long message '+index,timestamp:0,swipeCount:1,swipeId:0})),children:[]}];window.remount()});
 await page.locator('[data-chat-id="long-chat"] .bl-select').click();await popup().waitFor();assert.equal(await popup().locator('.bl-thread-message').count(),40);
 await popup().getByRole('button',{name:'Load earlier messages',exact:true}).click();assert.equal(await popup().locator('.bl-thread-message').count(),80);
 await popup().getByRole('button',{name:'Load earlier messages',exact:true}).click();assert.equal(await popup().locator('.bl-thread-message').count(),85);
 assert.equal(await popup().locator('.bl-thread-message').first().getAttribute('data-message-id'),'long-0');
 await popup().getByRole('button',{name:'Select messages',exact:true}).click();
 const selectionBar=()=>popup().locator('.bl-message-selection');
 assert.equal(await selectionBar().getByRole('button',{name:'Delete selected',exact:true}).isDisabled(),true);
 await selectionBar().getByRole('checkbox',{name:'Select all messages',exact:true}).check();
 await selectionBar().getByRole('status').filter({hasText:'85 of 85 selected'}).waitFor();
 await selectionBar().getByRole('checkbox',{name:'Select all messages',exact:true}).uncheck();
 await popup().getByRole('checkbox',{name:'Select message 1',exact:true}).check();
 await popup().getByRole('checkbox',{name:'Select message 85',exact:true}).check();
 await selectionBar().getByRole('status').filter({hasText:'2 of 85 selected'}).waitFor();
 assert.equal(messageDeletes.length,0,'checking messages makes no deletion request');
 await page.screenshot({path:path.join(__dirname,'../message-selection-'+width+(process.env.THEME_CSS?'-angel':'')+'.png'),fullPage:true});
 await selectionBar().getByRole('button',{name:'Delete selected',exact:true}).click();
 assert.equal(messageDeletes.length,0,'selection delete requires confirmation');
 await selectionBar().getByRole('button',{name:'Keep messages',exact:true}).click();
 assert.equal(messageDeletes.length,0);
 await selectionBar().getByRole('button',{name:'Delete selected',exact:true}).click();
 await selectionBar().getByRole('button',{name:'Delete messages',exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.bl-popup .bl-thread-message').length===83);
 await page.waitForFunction(()=>!document.querySelector('.bl-popup .bl-message-selection'));
 assert.deepEqual(messageDeletes,[{chatId:'long-chat',ids:['long-0','long-84']}],'only checked messages in this chat are deleted');
 assert.equal(await popup().locator('[data-message-id="long-0"]').count(),0);assert.equal(await popup().locator('[data-message-id="long-84"]').count(),0);
 assert.equal(await popup().locator('[data-message-id="long-1"]').count(),1,'unselected neighboring message remains');
 // A failed request retains the selection and message cards for retry.
 await popup().getByRole('button',{name:'Select messages',exact:true}).click();
 await popup().getByRole('checkbox',{name:'Select message 1',exact:true}).check();failMessageDelete=true;
 await selectionBar().getByRole('button',{name:'Delete selected',exact:true}).click();await selectionBar().getByRole('button',{name:'Delete messages',exact:true}).click();
 await selectionBar().getByRole('alert').filter({hasText:'failed'}).waitFor();
 assert.equal(await popup().locator('.bl-thread-message').count(),83);assert.equal(await popup().getByRole('checkbox',{name:'Select message 1',exact:true}).isChecked(),true);
 await selectionBar().getByRole('button',{name:'Cancel selection',exact:true}).click();failMessageDelete=false;
 assert.equal(messageDeletes.length,1);assert.equal(await selectionBar().count(),0);

 assert.equal(await page.locator('.bl-swipe').count(),0);
 await page.keyboard.press('Escape');assert.equal(await popup().isVisible(),false);
 // Whole-tree deletion is a separate, counted action; cancel makes no writes.
 await page.evaluate(()=>{const make=(id,name,parentId=null,children=[])=>({chatId:id,chatName:name,parentId,forkAtIndex:parentId?0:null,branchPath:null,messages:[{id:id+'-m',index:0,role:'user',preview:'Keep chat text',timestamp:0,swipeCount:1,swipeId:0}],children});window.character='tree-character';window.active='tree-aa';window.tree=[make('tree-root','Tree parent',null,[make('tree-a','Tree branch A','tree-root',[make('tree-aa','Nested branch','tree-a')]),make('tree-b','Tree branch B','tree-root')]),make('tree-keep','Unrelated chat')];window.remount()});
 await page.locator('[data-chat-id="tree-root"]').waitFor();const deletedBeforeTree=deletions.length;
 await page.getByRole('button',{name:'Delete Tree parent',exact:true}).click();
 await page.getByRole('dialog',{name:'Delete chat',exact:true}).getByRole('button',{name:'Delete chat and all branches',exact:true}).click();
 const treeDialog=()=>page.getByRole('dialog',{name:'Delete chat and all branches',exact:true});
 await treeDialog().getByText('4 chats total:',{exact:false}).waitFor();assert.equal(deletions.length,deletedBeforeTree);
 await treeDialog().getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(deletions.length,deletedBeforeTree);
 await page.getByRole('button',{name:'Delete Tree parent',exact:true}).click();await page.getByRole('dialog',{name:'Delete chat',exact:true}).getByRole('button',{name:'Delete chat and all branches',exact:true}).click();
 await treeDialog().getByRole('button',{name:'Delete all 4 chats',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.bl-name')?.textContent==='Unrelated chat');
 assert.deepEqual(deletions.slice(deletedBeforeTree),['tree-b','tree-aa','tree-a','tree-root']);
 assert.deepEqual(await page.getByRole('combobox',{name:'Story',exact:true}).locator('option').evaluateAll(options=>options.map(o=>o.value)),['tree-keep'],'unrelated chats survive tree deletion');
 await page.waitForFunction(()=>window.routes.some(r=>r.params.chatId==='tree-keep'));
 assert.equal(await page.evaluate(()=>window.routes.some(r=>r.ref.id==='/')),false);
 // A nested branch can replace its parent without losing the old tree.
 await page.evaluate(()=>{const make=(id,name,parentId=null,children=[])=>({chatId:id,chatName:name,parentId,forkAtIndex:parentId?0:null,branchPath:null,messages:[{id:id+'-message',index:0,role:'user',preview:'Message for '+name,timestamp:0,swipeCount:1,swipeId:0}],children});window.character='promotion-character';window.active='promote-old';window.tree=[make('promote-old','Old parent',null,[make('promote-middle','Middle branch','promote-old',[make('promote-chosen','Chosen branch','promote-middle',[make('promote-leaf','Existing child','promote-chosen')])]),make('promote-sibling','Sibling branch','promote-old')]),make('promote-keep','Other parent')];window.remount()});
 await page.locator('[data-chat-id="promote-old"]').waitFor();await page.getByRole('button',{name:'Show all branches',exact:true}).click();
 const promotionWrites=detaches.length,promotionRoutes=await page.evaluate(()=>window.routes.length);
 await page.getByRole('button',{name:'Make standalone Chosen branch',exact:true}).click();await page.getByRole('dialog',{name:'Make standalone chat',exact:true}).getByRole('button',{name:'Make this the parent chat',exact:true}).click();
 const promoteDialog=()=>page.getByRole('dialog',{name:'Change parent chat',exact:true});await promoteDialog().getByText('This replaces “Old parent”',{exact:false}).waitFor();assert.equal(detaches.length,promotionWrites);
 await promoteDialog().getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(detaches.length,promotionWrites);
 await page.getByRole('button',{name:'Make standalone Chosen branch',exact:true}).click();await page.getByRole('dialog',{name:'Make standalone chat',exact:true}).getByRole('button',{name:'Make this the parent chat',exact:true}).click();await promoteDialog().getByRole('button',{name:'Make parent chat',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.bl-story').value==='promote-chosen');
 assert.deepEqual(detaches.slice(promotionWrites),[{id:'promote-chosen',body:{branched_from:null,branch_at_message:null,tapestry_standalone:true,tapestry_parent_chat_id:null}},{id:'promote-old',body:{branched_from:'promote-chosen',branch_at_message:null,tapestry_standalone:false,tapestry_parent_chat_id:'promote-chosen'}}]);
 assert.equal(await page.locator('.bl-branch').count(),5,'new parent keeps all chats from the original tree');assert.match(await page.locator('[data-chat-id="promote-old"] .bl-parent').textContent(),/Chosen branch/);assert.match(await page.locator('[data-chat-id="promote-leaf"] .bl-parent').textContent(),/Chosen branch/);assert.match(await page.locator('[data-chat-id="promote-middle"] .bl-parent').textContent(),/Old parent/);
 assert.equal(await page.getByRole('combobox',{name:'Story',exact:true}).locator('option[value="promote-old"]').count(),0);assert.equal(await page.getByRole('combobox',{name:'Story',exact:true}).locator('option[value="promote-chosen"]').count(),1);
 assert.equal(await page.evaluate(()=>window.routes.length),promotionRoutes,'changing the parent does not navigate to another conversation');
 await page.waitForFunction(()=>!document.querySelector('.bl-status').textContent);await page.evaluate(()=>window.remount());await page.locator('[data-chat-id="promote-old"]').waitFor();assert.equal(await page.getByRole('combobox',{name:'Story',exact:true}).inputValue(),'promote-chosen','new parent persists after reinitialization');assert.equal(await page.locator('[data-chat-id="promote-old"] .bl-excerpt').textContent(),'You: Message for Old parent');assert.equal(await page.getByRole('combobox',{name:'Story',exact:true}).locator('option[value="promote-keep"]').count(),1);
 // Character switches cannot keep showing the previous character's roots.
 await page.evaluate(()=>{window.character='character-two';window.active='other-root';window.tree=[{chatId:'other-root',chatName:'Other character story',parentId:null,forkAtIndex:null,branchPath:null,messages:[],children:[]}];window.emit('CHAT_SWITCHED',{chatId:'other-root'})});await page.locator('.bl-name',{hasText:'Other character story'}).waitFor();assert.equal(await page.locator('[data-chat-id="original"]').count(),0);
 await page.evaluate(()=>window.dispose());assert.equal(await page.locator('.bl-host').count(),0);assert.equal(await page.locator('.ctv-tooltip').count(),0);assert.equal(await page.evaluate(()=>[...window.events.values()].reduce((n,s)=>n+s.size,0)),0,'all subscriptions removed on teardown');
 assert.deepEqual(errors,[]);console.log(JSON.stringify({width,latestMessageOnEveryCard:true,allBranches:true,compact:true,pagination:true,expansionPersists:true,focus:true,popupReader:true,selectedMessageDeletion:true,fullTextDuringSelection:true,parentChatsOnlyInPicker:true,flushPanelEdges:true,recentChatAfterDelete:true,deleteChat:true,deleteChatTree:true,standalone:true,moveBetweenParents:true,promoteBranchToParent:true,noSwipeControls:true,fullMessage:true,copy:true,branchCreation:true,rename:true,cardsOnly:true,countMatchesExpandedCards:true,fullscreen:true,characterSwitch:true,teardown:true}));await page.close();
 }}finally{await browser.close();server.close()}})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
