const {chromium}=require('playwright-core');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
let layout,renames,branches,reads;
const messages=id=>Array.from({length:12},(_,index)=>({id:id+'-m'+index,index,role:index%2?'assistant':'user',preview:index===11?'Capped message…':'Message '+index+' <b>literal text</b>',timestamp:1730000000+index,swipeCount:index===11?2:1,swipeId:0,...(index===11?{truncated:true,swipes:['Capped message…','Alternate capped…']}:{} )}));
const node=(chatId,chatName,children=[],parentId=null,forkAtIndex=null)=>({chatId,chatName,children,parentId,forkAtIndex,branchPath:parentId?'2':null,messages:messages(chatId)});
function fixture(){return[node('original','The quiet things',Array.from({length:120},(_,i)=>node('branch-'+i,'Branch '+i,[node('child-'+i,'Stay a little longer '+i,[],'branch-'+i,8)],'original',5))),node('separate','A different beginning')]}
const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{--lumiverse-bg:#fffafd;--lumiverse-bg-elevated:#fff;--lumiverse-border:#ead5df;--lumiverse-text:#533345;--lumiverse-text-dim:#8b6d7d;--lumiverse-fill-subtle:#f9edf3;--lumiverse-primary:#b75b85}*{box-sizing:border-box}html,body{height:100%}body{margin:0;font:13px system-ui}#tab{height:100dvh}</style><link rel="stylesheet" href="/theme.css"><div id="tab"></div><script type="module">
import{setup}from'/frontend.js';window.events=new Map();window.routes=[];window.copied='';window.failLayout=false;window.tree=[];window.active='child-4';window.character='character-one';
Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}},configurable:true});
let backend,activate;
window.testCtx={ui:{registerDrawerTab:()=>({root:document.querySelector('#tab'),onActivate(fn){activate=fn;return()=>{activate=null}},destroy(){document.querySelector('#tab').replaceChildren()}})},dom:{addStyle(css){const style=document.createElement('style');style.textContent=css;document.head.append(style);return()=>style.remove()}},events:{on(name,fn){if(!window.events.has(name))window.events.set(name,new Set());window.events.get(name).add(fn);return()=>window.events.get(name)?.delete(fn)}},host:{surfaces:{invoke(ref,params){window.routes.push({ref,params});return Promise.resolve()}}},getActiveChat:()=>({chatId:window.active}),onBackendMessage(fn){backend=fn;return()=>{backend=null}},sendToBackend(payload){window.sent??=[];window.sent.push(payload);setTimeout(async()=>{if(!backend)return;if(payload.type.startsWith('get_tree')||payload.type==='get_active_char_and_tree'){const roots=window.tree.length?window.tree:await fetch('/fixture').then(r=>r.json());window.tree=roots;backend({type:'tree_data',reqId:payload.reqId,characterId:window.character,roots})}else if(payload.type==='get_full_message')backend({type:'full_message',messageId:payload.messageId,content:'Full message: he waited at the door and asked for the truth.',swipes:['Full message: he waited at the door and asked for the truth.','Full alternate: there is no hurry.']});else if(payload.type==='set_branch_swipe')backend({type:'branch_swipe_set',callId:payload.callId});},15)}};
window.emit=(name,payload)=>{for(const fn of window.events.get(name)||[])fn(payload)};window.remount=()=>{window.dispose?.();window.dispose=setup(window.testCtx)};window.remount();
</script>`;
const server=http.createServer(async(req,res)=>{let data='';for await(const chunk of req)data+=chunk;const url=new URL(req.url,'http://localhost');const json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value))};
 if(url.pathname==='/')return res.end(html);
 if(url.pathname==='/frontend.js'){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(path.join(__dirname,'../dist/frontend.js'),'utf8'))}
 if(url.pathname==='/theme.css'){res.setHeader('Content-Type','text/css');return res.end(process.env.THEME_CSS?fs.readFileSync(process.env.THEME_CSS,'utf8'):'')}
 if(url.pathname==='/fixture')return json(fixture());
 if(url.pathname.startsWith('/api/v1/settings/')){if(req.method==='PUT')layout=JSON.parse(data).value;else reads++;if(!layout){res.statusCode=404;return json({error:'Missing'})}return json({value:layout})}
 if(url.pathname.endsWith('/branch')){branches.push(JSON.parse(data));return json({id:'created-'+branches.length})}
 if(url.pathname.endsWith('/messages'))return json({data:[{id:'new-message'}]});
 if(url.pathname.startsWith('/api/v1/chats/')&&req.method==='PUT'){renames.push(JSON.parse(data));return json({id:url.pathname.split('/').pop(),name:JSON.parse(data).name})}
 res.statusCode=404;json({error:url.pathname});
});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});try{for(const width of [390,1100]){
 layout=undefined;renames=[];branches=[];reads=0;const page=await browser.newPage({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);
 await page.locator('.bl-branch').first().waitFor();await page.waitForFunction(()=>document.querySelectorAll('.bl-branch').length===120);
 assert.equal(await page.locator('.bl-host').getAttribute('data-compact'),'true');assert.equal(await page.locator('.bl-reader').isVisible(),false);assert.equal(await page.locator('.ctv-header').isVisible(),false);
 assert.ok(await page.locator('.bl-grid [data-chat-id^="child-"]').count()>0,'nested branches are included by default');
 assert.equal(await page.getByRole('button',{name:'Show all branches',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('.bl-excerpt').count(),120,'every compact card includes the last message');
 assert.ok(await page.locator('.bl-excerpt').first().isVisible(),'compact mode does not hide latest message');
 assert.match(await page.locator('.bl-excerpt').first().textContent(),/Character: Capped message/);
 await page.getByRole('button',{name:'Show 120 more · 121 remaining'}).click();assert.equal(await page.locator('.bl-branch').count(),240,'large libraries page incrementally');
 await page.getByRole('button',{name:'Show 1 more · 1 remaining'}).click();assert.equal(await page.locator('.bl-branch').count(),241,'all 240 branches can be seen');
 await page.getByRole('button',{name:'Collapse all branches'}).click();assert.equal(await page.locator('.bl-branch').count(),120,'collapse restores bounded rendering');
 await page.getByRole('button',{name:'Expand branches of Branch 0',exact:true}).click();await page.locator('[data-chat-id="child-0"]').waitFor();
 await page.waitForFunction(()=>!document.querySelector('.bl-status').textContent);
 await page.evaluate(()=>window.remount());await page.locator('[data-chat-id="child-0"]').waitFor();
 assert.equal(layout.expanded['branch-0'],true,'expansion restored after full extension teardown');
 await page.getByRole('button',{name:'Current chat',exact:true}).click();await page.locator('[data-chat-id="child-4"]').waitFor();await page.locator('.bl-readertext',{hasText:'Full message:'}).waitFor();assert.ok(await page.locator('.bl-host').evaluate(e=>e.getBoundingClientRect().height)>850,'library fills the drawer without collapsing');
 await page.getByRole('button',{name:'Focus current path'}).click();assert.equal(await page.locator('.bl-branch').count(),3,'focus shows root, parent, current only');
 await page.locator('.bl-swipe').selectOption('1');await page.locator('.bl-readertext',{hasText:'Full alternate:'}).waitFor();assert.equal(branches.length,0,'previewing swipes makes no branch');
 await page.getByRole('button',{name:'Copy message',exact:true}).click();await page.waitForFunction(()=>window.copied==='Full alternate: there is no hurry.');
 await page.getByRole('button',{name:'Branch from this message',exact:true}).click();assert.equal(branches.length,0,'branch action asks before creating');
 await page.getByRole('button',{name:'Create branch',exact:true}).click();await page.waitForFunction(()=>window.routes.some(r=>r.params.chatId==='created-1'));assert.equal(branches.length,1);assert.deepEqual(branches[0],{message_id:'child-4-m11'});
 assert.ok(await page.evaluate(()=>window.sent.some(p=>p.type==='set_branch_swipe'&&p.chatId==='created-1'&&p.swipeId===1)),'selected swipe applies only to the new branch');
 await page.getByRole('button',{name:'Previous message',exact:true}).click();assert.equal(await page.getByRole('spinbutton',{name:'Message number'}).inputValue(),'11');
 await page.getByRole('spinbutton',{name:'Message number'}).fill('3');await page.getByRole('spinbutton',{name:'Message number'}).press('Tab');assert.equal(await page.locator('.bl-readertext').textContent(),'Message 2 <b>literal text</b>');
 assert.equal(await page.locator('.bl-readertext b').count(),0,'message HTML stays inert');
 await page.getByRole('button',{name:'Rename Stay a little longer 4',exact:true}).click();await page.getByRole('textbox',{name:'Branch name'}).fill('A renamed path');await page.getByRole('button',{name:'Save name',exact:true}).click();await page.locator('.bl-name',{hasText:'A renamed path'}).waitFor();assert.deepEqual(renames,[{name:'A renamed path'}]);
 await page.getByRole('button',{name:'Expand library',exact:true}).click();assert.equal(await page.getByRole('dialog',{name:'Branch library fullscreen'}).isVisible(),true);await page.keyboard.press('Escape');assert.equal(await page.getByRole('dialog',{name:'Branch library fullscreen'}).count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'no horizontal overflow');
 await page.screenshot({path:path.join(__dirname,'../library-'+width+(process.env.THEME_CSS?'-angel':'')+'.png'),fullPage:true});
 assert.equal(await page.getByRole('button',{name:'Message map',exact:true}).count(),0,'graph button is removed');assert.equal(await page.locator('.ctv-svg:visible').count(),0,'normal branch controls never show the graph');
 await page.waitForFunction(()=>!document.querySelector('.bl-status').textContent);
 const saved=structuredClone(layout);await page.evaluate(()=>window.remount());await page.locator('.bl-branch').first().waitFor();assert.deepEqual(layout,saved,'reload never overwrites layout with defaults');
 assert.equal((await page.getByRole('button',{name:'Focus current path'}).getAttribute('aria-pressed')),'true');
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
 // Character switches cannot keep showing the previous character's roots.
 await page.evaluate(()=>{window.character='character-two';window.active='other-root';window.tree=[{chatId:'other-root',chatName:'Other character story',parentId:null,forkAtIndex:null,branchPath:null,messages:[],children:[]}];window.emit('CHAT_SWITCHED',{chatId:'other-root'})});await page.locator('.bl-name',{hasText:'Other character story'}).waitFor();assert.equal(await page.locator('[data-chat-id="original"]').count(),0);
 await page.evaluate(()=>window.dispose());assert.equal(await page.locator('.bl-host').count(),0);assert.equal(await page.locator('.ctv-tooltip').count(),0);assert.equal(await page.evaluate(()=>[...window.events.values()].reduce((n,s)=>n+s.size,0)),0,'all subscriptions removed on teardown');
 assert.deepEqual(errors,[]);console.log(JSON.stringify({width,latestMessageOnEveryCard:true,allBranches:true,compact:true,pagination:true,expansionPersists:true,focus:true,fullMessage:true,swipes:true,copy:true,branchCreation:true,rename:true,cardsOnly:true,countMatchesExpandedCards:true,fullscreen:true,characterSwitch:true,teardown:true}));await page.close();
 }}finally{await browser.close();server.close()}})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
