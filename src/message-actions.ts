import {indexTree,type LibraryNode} from './library-model'
export class MessageDeleteError extends Error {
  constructor(message:string,public removed:string[]){super(message)}
}
/** Uses Lumiverse's native selection-delete endpoint, which limits batches to 500. */
export async function deleteSelectedMessages(request:(method:string,path:string,body?:unknown)=>Promise<any>,chatId:string,characterId:string|null,ids:string[]):Promise<string[]>{
  const selected=[...new Set(ids)]
  if(!selected.length)return[]
  if(selected.some(id=>typeof id!=='string'||!id.trim()))throw new MessageDeleteError('Invalid message selection',[])
  const path='/chats/'+encodeURIComponent(chatId),removed:string[]=[]
  try{
    const chat=await request('GET',path)
    if(chat?.id!==chatId||(characterId&&chat.character_id!==characterId))throw Error('This chat changed. Reopen the reader before deleting messages.')
    for(let offset=0;offset<selected.length;offset+=500){
      const batch=selected.slice(offset,offset+500),result=await request('POST',path+'/messages/bulk-delete',{message_ids:batch})
      if(result?.success!==true||!Number.isInteger(result.deleted)||result.deleted<0||result.deleted>batch.length)throw Error('Lumiverse did not confirm message deletion. Refresh to check its state.')
      // A successful native bulk-delete leaves every requested ID absent,
      // including messages another session may already have removed.
      removed.push(...batch)
    }
    return removed
  }catch(error:any){throw new MessageDeleteError(error?.message||'Could not delete messages',removed)}
}
export function removeMessagesFromForest(roots:LibraryNode[],chatId:string,ids:string[]):LibraryNode[]{
  const deleted=new Set(ids)
  return roots.map(root=>{
    const {nodes}=indexTree(root),copies=new Map<string,LibraryNode>()
    for(const [id,node]of nodes)copies.set(id,{...node,messages:id===chatId?node.messages.filter(m=>!deleted.has(m.id)).map((m,index)=>({...m,index})):node.messages,children:[]})
    for(const [id,node]of nodes)copies.get(id)!.children=node.children.map(child=>copies.get(child.chatId)).filter((child):child is LibraryNode=>!!child)
    return copies.get(root.chatId)!
  })
}
