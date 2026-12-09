import {indexTree,type LibraryNode} from './library-model'
/** Removing one chat never removes its children. Orphaned children become roots. */
export function changeForest(forest:LibraryNode[],id:string,action:'delete'|'standalone'):LibraryNode[]{
  const nodes=new Map<string,LibraryNode>(),parents=new Map<string,string>()
  for(const root of forest){const index=indexTree(root);for(const [key,node]of index.nodes)nodes.set(key,node);for(const [key,parent]of index.parents)parents.set(key,parent)}
  const copies=new Map<string,LibraryNode>()
  for(const[key,node]of nodes)if(!(action==='delete'&&key===id))copies.set(key,{...node,children:[]})
  const roots:LibraryNode[]=[]
  for(const[key,node]of copies){const parent=action==='standalone'&&key===id?undefined:parents.get(key)
    if(parent&&copies.has(parent)){copies.get(parent)!.children.push(node);node.parentId=parent}
    else{node.parentId=null;node.forkAtIndex=null;node.branchPath=null;roots.push(node)}
  }
  return roots
}
export async function mutateChat(request:(method:string,path:string,body?:unknown)=>Promise<any>,id:string,characterId:string|null,action:'delete'|'standalone'){
  const path='/chats/'+encodeURIComponent(id),chat=await request('GET',path)
  if(chat?.id!==id||(characterId&&chat.character_id!==characterId))throw Error('This chat changed. Refresh the library before trying again.')
  if(action==='delete'){
    const result=await request('DELETE',path)
    if(result?.success!==true)throw Error('Lumiverse did not confirm the deletion. Refresh to check its state.')
  }else{
    const result=await request('PATCH',path+'/metadata',{branched_from:null,branch_at_message:null,tapestry_standalone:true,tapestry_parent_chat_id:null})
    if(result?.id!==id||result?.metadata?.branched_from||result?.metadata?.branch_at_message||result?.metadata?.tapestry_standalone!==true)throw Error('Lumiverse did not confirm that the branch is standalone. Refresh to check its state.')
  }
}

export function mostRecentChat(chats:any[],excludedId:string,characterId:string|null):string|null {
 const time=(value:unknown):number=>{if(typeof value==='number'&&Number.isFinite(value))return Math.abs(value)<1e12?value*1000:value;if(typeof value==='string'&&value.trim()){const numeric=Number(value);if(Number.isFinite(numeric))return Math.abs(numeric)<1e12?numeric*1000:numeric;return Date.parse(value)||0}return 0}
 const candidates=chats.filter(c=>c&&typeof c.id==='string'&&c.id!==excludedId&&(!characterId||!c.character_id||c.character_id===characterId))
 candidates.sort((a,b)=>(time(b.updated_at??b.updatedAt)||time(b.last_message_at)||time(b.created_at))-(time(a.updated_at??a.updatedAt)||time(a.last_message_at)||time(a.created_at)))
 return candidates[0]?.id||null
}

export class ChatTreeDeleteError extends Error {
 constructor(message:string,public removed:string[]){super(message)}
}
/** Delete precisely the confirmed snapshot, children first, after checking ownership. */
export async function deleteChatTree(request:(method:string,path:string,body?:unknown)=>Promise<any>,ids:string[],characterId:string|null):Promise<string[]>{
 const plan=[...new Set(ids)],removed:string[]=[]
 if(!plan.length)return removed
 if(plan.some(id=>typeof id!=='string'||!id.trim()))throw new ChatTreeDeleteError('Invalid chat selection',removed)
 try{
   // Do not start a destructive operation if any planned chat fails validation.
   for(const id of plan){const chat=await request('GET','/chats/'+encodeURIComponent(id));if(chat?.id!==id||(characterId&&chat.character_id!==characterId))throw Error('A chat in this branch tree changed. Refresh before deleting it.')}
   for(const id of [...plan].reverse()){
     const result=await request('DELETE','/chats/'+encodeURIComponent(id))
     if(result?.success!==true)throw Error('Lumiverse did not confirm a chat deletion. Refresh to check its state.')
     removed.push(id)
   }
   return removed
 }catch(error:any){throw new ChatTreeDeleteError((removed.length?`${removed.length} ${removed.length===1?'chat':'chats'} deleted before the operation stopped. `:'')+(error?.message||'Could not delete the branch tree'),removed)}
}

export function moveChatInForest(forest:LibraryNode[],id:string,parentId:string):LibraryNode[]{
 const nodes=new Map<string,LibraryNode>(),parents=new Map<string,string>()
 for(const root of forest){const index=indexTree(root);for(const [key,node]of index.nodes)nodes.set(key,node);for(const [key,parent]of index.parents)parents.set(key,parent)}
 const moving=nodes.get(id)
 if(!moving||!nodes.has(parentId))throw Error('The chat or destination is no longer available. Refresh the library.')
 if(indexTree(moving).nodes.has(parentId))throw Error('A chat cannot move into itself or one of its branches.')
 parents.set(id,parentId)
 const copies=new Map<string,LibraryNode>()
 for(const[key,node]of nodes)copies.set(key,{...node,children:[],...(key===id?{parentId,forkAtIndex:null,branchPath:null}:{})})
 const roots:LibraryNode[]=[]
 for(const[key,node]of copies){const parent=parents.get(key);if(parent&&copies.has(parent)){node.parentId=parent;copies.get(parent)!.children.push(node)}else roots.push(node)}
 return roots
}
export async function moveChat(request:(method:string,path:string,body?:unknown)=>Promise<any>,id:string,parentId:string,characterId:string|null){
 if(id===parentId)throw Error('A chat cannot be its own parent.')
 const get=async(chatId:string)=>{const chat=await request('GET','/chats/'+encodeURIComponent(chatId));if(chat?.id!==chatId||(characterId&&chat.character_id!==characterId))throw Error('This chat or destination changed. Refresh before moving it.');return chat}
 const source=await get(id),destination=await get(parentId)
 if(source.character_id!==destination.character_id)throw Error('Choose a parent chat for the same character.')
 const seen=new Set<string>([parentId]);let ancestor=destination.metadata?.branched_from
 while(typeof ancestor==='string'&&ancestor){
   if(ancestor===id)throw Error('A chat cannot move into one of its own branches.')
   if(seen.has(ancestor))throw Error('The destination has a circular parent link. Make it standalone first.')
   seen.add(ancestor)
   try{ancestor=(await get(ancestor)).metadata?.branched_from}catch(error:any){if(error?.status===404)break;throw error}
 }
 const result=await request('PATCH','/chats/'+encodeURIComponent(id)+'/metadata',{branched_from:parentId,branch_at_message:null,tapestry_standalone:false,tapestry_parent_chat_id:parentId})
 if(result?.id!==id||result?.metadata?.branched_from!==parentId||result?.metadata?.branch_at_message!=null||result?.metadata?.tapestry_standalone===true||result?.metadata?.tapestry_parent_chat_id!==parentId)throw Error('Lumiverse did not confirm the move. Refresh to check its state.')
}

export function promoteChatInForest(forest:LibraryNode[],rootId:string,chosenId:string):LibraryNode[]{
 const original=forest.find(root=>root.chatId===rootId)
 if(!original||rootId===chosenId||!indexTree(original).nodes.has(chosenId))throw Error('Choose a branch inside the current parent chat. Refresh if it moved.')
 const changed=moveChatInForest(changeForest(forest,chosenId,'standalone'),rootId,chosenId)
 const replacement=changed.find(root=>root.chatId===chosenId)!
 return forest.map(root=>root.chatId===rootId?replacement:changed.find(next=>next.chatId===root.chatId)!).filter(Boolean)
}
export class ChatPromotionError extends Error {
 constructor(message:string,public detached:boolean){super(message)}
}
export async function promoteChat(request:(method:string,path:string,body?:unknown)=>Promise<any>,rootId:string,chosenId:string,characterId:string|null){
 if(rootId===chosenId)throw new ChatPromotionError('This chat is already the parent.',false)
 let detached=false
 try{
   const read=async(id:string)=>{const chat=await request('GET','/chats/'+encodeURIComponent(id));if(chat?.id!==id||(characterId&&chat.character_id!==characterId))throw Error('A chat changed. Refresh before changing the parent.');return chat}
   const original=await read(rootId),chosen=await read(chosenId)
   if(original.character_id!==chosen.character_id)throw Error('The chats must belong to the same character.')
   const result=await request('PATCH','/chats/'+encodeURIComponent(chosenId)+'/metadata',{branched_from:null,branch_at_message:null,tapestry_standalone:true,tapestry_parent_chat_id:null})
   if(result?.id!==chosenId||result?.metadata?.branched_from||result?.metadata?.branch_at_message||result?.metadata?.tapestry_standalone!==true||result?.metadata?.tapestry_parent_chat_id!=null)throw Error('Lumiverse did not confirm that the chosen chat was detached. Refresh to check its state.')
   detached=true
   const parent=await request('PATCH','/chats/'+encodeURIComponent(rootId)+'/metadata',{branched_from:chosenId,branch_at_message:null,tapestry_standalone:false,tapestry_parent_chat_id:chosenId})
   if(parent?.id!==rootId||parent?.metadata?.branched_from!==chosenId||parent?.metadata?.branch_at_message!=null||parent?.metadata?.tapestry_parent_chat_id!==chosenId||parent?.metadata?.tapestry_standalone===true)throw Error('Lumiverse did not confirm that the old parent moved underneath it.')
 }catch(error:any){throw new ChatPromotionError((detached?'The chosen chat is now standalone, but the parent change was not fully confirmed. ':'')+(error?.message||'Could not change the parent chat'),detached)}
}
