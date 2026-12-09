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
    const result=await request('PATCH',path+'/metadata',{branched_from:null,branch_at_message:null,tapestry_standalone:true})
    if(result?.id!==id||result?.metadata?.branched_from||result?.metadata?.branch_at_message||result?.metadata?.tapestry_standalone!==true)throw Error('Lumiverse did not confirm that the branch is standalone. Refresh to check its state.')
  }
}
