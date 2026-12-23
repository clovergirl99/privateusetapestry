import {test,expect} from 'bun:test'
import {cleanPrefs,parentChat,indexTree,ancestorPath,visibleBranches,toggleBranch,layoutStore,latestMessage,type LibraryNode} from '../src/library-model'
const node=(id:string,children:LibraryNode[]=[]):LibraryNode=>({chatId:id,chatName:id,parentId:null,forkAtIndex:null,branchPath:null,messages:[],children})
test('default includes every nested branch',()=>{
 const tree=node('root',[node('a',[node('aa')]),node('b')]);expect(visibleBranches(tree,cleanPrefs(null),null).rows.map(n=>n.chatId)).toEqual(['root','a','aa','b'])
})
test('each expansion is independent and reopening restores its descendants',()=>{
 const tree=node('root',[node('a',[node('aa')]),node('b',[node('bb')])]),prefs=cleanPrefs({allBranches:false,expanded:{a:true,b:false}})
 expect(visibleBranches(tree,prefs,null).rows.map(n=>n.chatId)).toEqual(['root','a','aa','b']);prefs.expanded.root=false
 expect(visibleBranches(tree,prefs,null).rows.map(n=>n.chatId)).toEqual(['root']);prefs.expanded.root=true
 expect(visibleBranches(tree,prefs,null).rows.map(n=>n.chatId)).toEqual(['root','a','aa','b'])
})
test('focused path excludes siblings while keeping ancestors',()=>{
 const tree=node('root',[node('a',[node('aa')]),node('b')]);expect(visibleBranches(tree,cleanPrefs({allBranches:false,focus:true}), 'aa').rows.map(n=>n.chatId)).toEqual(['root','a','aa'])
})
test('focus falls back to browsing when current chat is a different story',()=>{
 const tree=node('root',[node('a')]);expect(visibleBranches(tree,cleanPrefs({allBranches:false,focus:true}), 'other').rows.length).toBe(2)
})
test('large trees index in one traversal and include every branch',()=>{
 const tree=node('root',Array.from({length:1000},(_,i)=>node('branch-'+i,[node('child-'+i)])))
 const index=indexTree(tree);expect(index.nodes.size).toBe(2001);expect(index.descendants.get('root')).toBe(2000)
 expect(visibleBranches(tree,cleanPrefs(null),null).rows.length).toBe(2001)
})
test('deep trees use an iterative traversal',()=>{
 const tree=node('root');let current=tree;for(let i=0;i<10000;i++){const child=node('deep-'+i);current.children=[child];current=child}
 const index=indexTree(tree);expect(index.nodes.size).toBe(10001);expect(ancestorPath(index,'deep-9999').length).toBe(10001)
})
test('duplicate/cyclic nodes cannot freeze the index or visible list',()=>{
 const tree=node('root'),child=node('child');tree.children=[child,child];child.children=[tree]
 expect(indexTree(tree).nodes.size).toBe(2);expect(visibleBranches(tree,cleanPrefs({allBranches:false,expanded:{child:true}}),null).rows.length).toBe(2)
})
test('invalid layout fields never enable arbitrary branches',()=>{
 expect(cleanPrefs({compact:'false',focus:'yes',expanded:{a:'true',b:true},stories:{x:9,y:'root'}})).toEqual({book:true,compact:true,allBranches:true,focus:false,previewOpen:false,expanded:{b:true},stories:{y:'root'}})
})
test('layout is stored and restored independently of extension initialization',async()=>{
 let value:unknown;const request=async(_url:any,init?:RequestInit)=>{if(init?.method==='PUT')value=JSON.parse(String(init.body)).value;return value?Response.json({value}):new Response('',{status:404})}
 const first=layoutStore(request as typeof fetch);expect((await first.load()).compact).toBe(true)
 await first.save(cleanPrefs({allBranches:false,expanded:{a:true,b:false},focus:true,previewOpen:true,stories:{one:'a'}}))
 expect(await layoutStore(request as typeof fetch).load()).toEqual(cleanPrefs({allBranches:false,expanded:{a:true,b:false},focus:true,previewOpen:true,stories:{one:'a'}}))
})
test('settings read failures are not silently converted to defaults',async()=>{
 await expect(layoutStore((async()=>new Response('',{status:503})) as typeof fetch).load()).rejects.toThrow('Could not load')
})
test('accepted writes must be retained by the server',async()=>{
 await expect(layoutStore((async()=>Response.json({value:{}})) as typeof fetch).save(cleanPrefs({allBranches:false,focus:true}))).rejects.toThrow('did not retain')
})
test('server object-key ordering does not create a false save failure',async()=>{
 let value:any;const request=async(_url:any,init?:RequestInit)=>{if(init?.method==='PUT')value=JSON.parse(String(init.body)).value;return Response.json({value:{...value,expanded:Object.fromEntries(Object.entries(value.expanded).reverse())}})}
 await expect(layoutStore(request as typeof fetch).save(cleanPrefs({allBranches:false,expanded:{b:false,a:true}}))).resolves.toBeUndefined()
})

test('All branches overrides previously saved collapsed/focus state',()=>{const tree=node('root',[node('a',[node('aa')])]);expect(visibleBranches(tree,cleanPrefs({focus:true,expanded:{root:false,a:false}}),'a').rows.map(n=>n.chatId)).toEqual(['root','a','aa'])})
test('latest message uses the last message and its currently selected swipe',()=>{const n=node('a');n.messages=[{id:'m',index:0,role:'user',preview:'first',timestamp:0,swipeCount:1,swipeId:0},{id:'m2',index:1,role:'assistant',preview:'old preview',timestamp:0,swipeCount:2,swipeId:1,swipes:['old',' latest \n selected ']}];expect(latestMessage(n)).toEqual({role:'Character',text:'latest selected'})})
test('empty branches have an explicit message placeholder',()=>{expect(latestMessage(node('empty'))).toEqual({role:'',text:'No messages yet.'})})

test('expanding a 68-descendant chain reveals all 68 counted cards',()=>{
 const counted=node('counted');let parent=counted;const expanded:Record<string,boolean>={root:true,counted:false}
 for(let i=0;i<68;i++){const child=node('deep-'+i);parent.children=[child];parent=child;expanded[child.chatId]=false}
 const root=node('root',[counted,node('sibling')]),before=cleanPrefs({allBranches:false,expanded})
 expect(visibleBranches(root,before,null).rows.length).toBe(3)
 const after=toggleBranch(before,root,'counted')
 expect(indexTree(root).descendants.get('counted')).toBe(68)
 expect(visibleBranches(root,after,null).rows.length).toBe(71)
 expect(visibleBranches(root,toggleBranch(after,root,'counted'),null).rows.length).toBe(3)
 expect(visibleBranches(root,cleanPrefs(JSON.parse(JSON.stringify(after))),null).rows.length).toBe(71)
})
test('collapsing one card from All leaves unrelated branches visible',()=>{const root=node('root',[node('a',[node('aa')]),node('b',[node('bb')])]);expect(visibleBranches(root,toggleBranch(cleanPrefs(null),root,'a'),null).rows.map(n=>n.chatId)).toEqual(['root','a','b','bb'])})

test('dropdown migration resolves old branch or All selections to a parent chat',()=>{const branch=node('branch'),roots=[node('root',[branch]),node('standalone')];expect(parentChat(roots,'branch',null)?.chatId).toBe('root');expect(parentChat(roots,'*','branch')?.chatId).toBe('root');expect(parentChat(roots,'standalone','branch')?.chatId).toBe('standalone')})
