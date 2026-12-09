import {test,expect} from 'bun:test'
import {cleanPrefs,indexTree,ancestorPath,visibleBranches,layoutStore,type LibraryNode} from '../src/library-model'
const node=(id:string,children:LibraryNode[]=[]):LibraryNode=>({chatId:id,chatName:id,parentId:null,forkAtIndex:null,branchPath:null,messages:[],children})
test('compact default opens the root but not every descendant',()=>{
 const tree=node('root',[node('a',[node('aa')]),node('b')]);expect(visibleBranches(tree,cleanPrefs(null),null).rows.map(n=>n.chatId)).toEqual(['root','a','b'])
})
test('each expansion is independent and reopening restores its descendants',()=>{
 const tree=node('root',[node('a',[node('aa')]),node('b',[node('bb')])]),prefs=cleanPrefs({expanded:{a:true,b:false}})
 expect(visibleBranches(tree,prefs,null).rows.map(n=>n.chatId)).toEqual(['root','a','aa','b']);prefs.expanded.root=false
 expect(visibleBranches(tree,prefs,null).rows.map(n=>n.chatId)).toEqual(['root']);prefs.expanded.root=true
 expect(visibleBranches(tree,prefs,null).rows.map(n=>n.chatId)).toEqual(['root','a','aa','b'])
})
test('focused path excludes siblings while keeping ancestors',()=>{
 const tree=node('root',[node('a',[node('aa')]),node('b')]);expect(visibleBranches(tree,cleanPrefs({focus:true}), 'aa').rows.map(n=>n.chatId)).toEqual(['root','a','aa'])
})
test('focus falls back to browsing when current chat is a different story',()=>{
 const tree=node('root',[node('a')]);expect(visibleBranches(tree,cleanPrefs({focus:true}), 'other').rows.length).toBe(2)
})
test('large trees index in one traversal and keep descendants collapsed',()=>{
 const tree=node('root',Array.from({length:1000},(_,i)=>node('branch-'+i,[node('child-'+i)])))
 const index=indexTree(tree);expect(index.nodes.size).toBe(2001);expect(index.descendants.get('root')).toBe(2000)
 expect(visibleBranches(tree,cleanPrefs(null),null).rows.length).toBe(1001)
})
test('deep trees use an iterative traversal',()=>{
 const tree=node('root');let current=tree;for(let i=0;i<10000;i++){const child=node('deep-'+i);current.children=[child];current=child}
 const index=indexTree(tree);expect(index.nodes.size).toBe(10001);expect(ancestorPath(index,'deep-9999').length).toBe(10001)
})
test('duplicate/cyclic nodes cannot freeze the index or visible list',()=>{
 const tree=node('root'),child=node('child');tree.children=[child,child];child.children=[tree]
 expect(indexTree(tree).nodes.size).toBe(2);expect(visibleBranches(tree,cleanPrefs({expanded:{child:true}}),null).rows.length).toBe(2)
})
test('invalid layout fields never enable arbitrary branches',()=>{
 expect(cleanPrefs({compact:'false',focus:'yes',expanded:{a:'true',b:true},stories:{x:9,y:'root'}})).toEqual({compact:true,focus:false,previewOpen:false,expanded:{b:true},stories:{y:'root'}})
})
test('layout is stored and restored independently of extension initialization',async()=>{
 let value:unknown;const request=async(_url:any,init?:RequestInit)=>{if(init?.method==='PUT')value=JSON.parse(String(init.body)).value;return value?Response.json({value}):new Response('',{status:404})}
 const first=layoutStore(request as typeof fetch);expect((await first.load()).compact).toBe(true)
 await first.save(cleanPrefs({expanded:{a:true,b:false},focus:true,previewOpen:true,stories:{one:'a'}}))
 expect(await layoutStore(request as typeof fetch).load()).toEqual(cleanPrefs({expanded:{a:true,b:false},focus:true,previewOpen:true,stories:{one:'a'}}))
})
test('settings read failures are not silently converted to defaults',async()=>{
 await expect(layoutStore((async()=>new Response('',{status:503})) as typeof fetch).load()).rejects.toThrow('Could not load')
})
test('accepted writes must be retained by the server',async()=>{
 await expect(layoutStore((async()=>Response.json({value:{}})) as typeof fetch).save(cleanPrefs({focus:true}))).rejects.toThrow('did not retain')
})
test('server object-key ordering does not create a false save failure',async()=>{
 let value:any;const request=async(_url:any,init?:RequestInit)=>{if(init?.method==='PUT')value=JSON.parse(String(init.body)).value;return Response.json({value:{...value,expanded:Object.fromEntries(Object.entries(value.expanded).reverse())}})}
 await expect(layoutStore(request as typeof fetch).save(cleanPrefs({expanded:{b:false,a:true}}))).resolves.toBeUndefined()
})
