export interface LibraryMessage {
  id: string; index: number; role: string; preview: string; timestamp: number
  swipeCount: number; swipeId: number; swipes?: string[]; truncated?: boolean
  swipeBranches?: Record<number, Array<{chatId:string;name:string;branchPath:string|null}>>
  greetingVariants?: unknown[]
}
export interface LibraryNode {
  chatId:string;chatName:string;parentId:string|null;forkAtIndex:number|null
  branchPath:string|null;messages:LibraryMessage[];children:LibraryNode[]
}
export interface LibraryPrefs {
  book:boolean; compact:boolean; allBranches:boolean; focus:boolean; previewOpen:boolean
  expanded:Record<string,boolean>; stories:Record<string,string>
}
export const DEFAULT_LIBRARY_PREFS:LibraryPrefs={book:true,compact:true,allBranches:true,focus:false,previewOpen:false,expanded:{},stories:{}}
export function cleanPrefs(raw:unknown):LibraryPrefs {
  const r=(raw&&typeof raw==='object'?raw:{}) as Partial<LibraryPrefs>
  const expanded:Record<string,boolean>={},stories:Record<string,string>={}
  if(r.expanded&&typeof r.expanded==='object')for(const [key,v]of Object.entries(r.expanded))if(typeof v==='boolean'&&key!=='__proto__')expanded[key]=v
  if(r.stories&&typeof r.stories==='object')for(const [key,v]of Object.entries(r.stories))if(typeof v==='string'&&key!=='__proto__')stories[key]=v
  return{book:r.book!==false,compact:typeof r.compact==='boolean'?r.compact:true,allBranches:typeof r.allBranches==='boolean'?r.allBranches:true,focus:r.focus===true,previewOpen:r.previewOpen===true,expanded,stories}
}
export function indexTree(root:LibraryNode) {
  const nodes=new Map<string,LibraryNode>(),parents=new Map<string,string>(),depths=new Map<string,number>(),descendants=new Map<string,number>()
  const stack=[{node:root,parent:'',depth:0}],order:string[]=[]
  while(stack.length){const {node,parent,depth}=stack.pop()!;if(!node?.chatId||nodes.has(node.chatId))continue
    nodes.set(node.chatId,node);depths.set(node.chatId,depth);order.push(node.chatId);if(parent)parents.set(node.chatId,parent)
    for(let i=(node.children?.length||0)-1;i>=0;i--)stack.push({node:node.children[i],parent:node.chatId,depth:depth+1})
  }
  for(let i=order.length-1;i>=0;i--){const id=order[i],parent=parents.get(id);if(parent)descendants.set(parent,(descendants.get(parent)||0)+1+(descendants.get(id)||0))}
  return{nodes,parents,depths,descendants,order}
}
export function ancestorPath(index:ReturnType<typeof indexTree>,id:string):string[]{
  const out:string[]=[],seen=new Set<string>();let cursor:string|undefined=id
  while(cursor&&index.nodes.has(cursor)&&!seen.has(cursor)){seen.add(cursor);out.push(cursor);cursor=index.parents.get(cursor)}
  return out.reverse()
}
export function visibleBranches(root:LibraryNode,prefs:LibraryPrefs,activeChat:string|null){
  const index=indexTree(root),path=new Set(!prefs.allBranches&&prefs.focus&&activeChat?ancestorPath(index,activeChat):[]),rows:LibraryNode[]=[]
  const stack=[root],seen=new Set<string>()
  while(stack.length){const n=stack.pop()!;if(!n?.chatId||seen.has(n.chatId))continue;seen.add(n.chatId)
    if(path.size&&!path.has(n.chatId))continue;rows.push(n)
    const expanded=prefs.allBranches||(prefs.expanded[n.chatId]??n.chatId===root.chatId)
    if(!expanded&&!path.size)continue
    for(let i=n.children.length-1;i>=0;i--)stack.push(n.children[i])
  }
  return{rows,index}
}
const canonical=(v:any):any=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):Array.isArray(v)?v.map(canonical):v
export const LAYOUT_KEY='tapestryBranchLibrary.layout.v1'
/** Only layout preferences are stored; chat/message content is never copied here. */
export function layoutStore(request:typeof fetch=fetch){
  const url='/api/v1/settings/'+LAYOUT_KEY
  return{
    async load(){const r=await request(url,{credentials:'same-origin',cache:'no-store'});if(r.status===404)return cleanPrefs(null);if(!r.ok)throw Error(`Could not load layout (${r.status})`);const value=(await r.json()).value;const raw=typeof value==='string'?JSON.parse(value):value;if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Saved layout is invalid');return cleanPrefs(raw)},
    async save(prefs:LibraryPrefs){const snapshot=JSON.stringify(canonical(prefs));const r=await request(url,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({value:prefs})});if(!r.ok)throw Error(`Could not save layout (${r.status})`)
      const read=await request(url,{credentials:'same-origin',cache:'no-store'});if(!read.ok)throw Error(`Could not verify layout (${read.status})`)
      const confirmed=cleanPrefs((await read.json()).value)
      if(JSON.stringify(canonical(confirmed))!==snapshot)throw Error('The server did not retain the layout')
    }
  }
}

export function latestMessage(node:LibraryNode){
 const message=node.messages.at(-1)
 if(!message)return{role:'',text:'No messages yet.'}
 return{role:message.role==='user'?'You':message.role==='assistant'?'Character':'System',text:(message.swipes?.[message.swipeId??0]??message.preview??'').replace(/\s+/g,' ').trim()||'(empty message)'}
}

/** A count includes all descendants, so expanding it reveals the whole subtree. */
export function toggleBranch(prefs:LibraryPrefs,root:LibraryNode,chatId:string):LibraryPrefs {
 const index=indexTree(root),node=index.nodes.get(chatId)
 if(!node)return prefs
 const open=prefs.allBranches||(prefs.expanded[chatId]??chatId===root.chatId),expanded={...prefs.expanded}
 if(prefs.allBranches)for(const id of index.nodes.keys())expanded[id]=true
 if(open)expanded[chatId]=false
 else for(const id of indexTree(node).nodes.keys())expanded[id]=true
 return{...prefs,allBranches:false,focus:false,expanded}
}

/** Saved branch selections from older versions resolve to their owning parent chat. */
export function parentChat(roots:LibraryNode[],choice:string,active:string|null):LibraryNode|undefined {
 return roots.find(r=>r.chatId===choice)||roots.find(r=>choice!=='*'&&indexTree(r).nodes.has(choice))||roots.find(r=>indexTree(r).nodes.has(active||''))||roots[0]
}
