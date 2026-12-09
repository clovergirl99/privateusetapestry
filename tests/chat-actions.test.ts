import {test,expect} from 'bun:test'
import {changeForest,mutateChat,mostRecentChat,deleteChatTree,moveChat,moveChatInForest,promoteChat,promoteChatInForest} from '../src/chat-actions'
import type {LibraryNode} from '../src/library-model'
const node=(id:string,children:LibraryNode[]=[]):LibraryNode=>({chatId:id,chatName:id,parentId:null,forkAtIndex:3,branchPath:'2',messages:[],children})
test('deleting a parent preserves its descendants as separate roots',()=>{
 const original=node('root',[node('branch',[node('grandchild')]),node('sibling')])
 const next=changeForest([original],'branch','delete')
 expect(next.map(n=>n.chatId)).toEqual(['root','grandchild'])
 expect(next[0].children.map(n=>n.chatId)).toEqual(['sibling'])
 expect(next[1].parentId).toBe(null);expect(original.children.length).toBe(2)
})
test('making a branch standalone keeps its own children and messages',()=>{
 const selected=node('branch',[node('child')]);selected.messages=[{id:'m',index:0,preview:'kept',role:'user',timestamp:0,swipeCount:1,swipeId:0}]
 const next=changeForest([node('root',[selected])],'branch','standalone')
 expect(next.map(n=>n.chatId)).toEqual(['root','branch']);expect(next[1].children[0].chatId).toBe('child');expect(next[1].messages[0].preview).toBe('kept');expect(next[1].parentId).toBe(null)
})
test('deletion targets exactly the selected verified chat',async()=>{
 const calls:any[]=[];await mutateChat(async(method,path,body)=>{calls.push({method,path,body});return method==='GET'?{id:'chat',character_id:'character'}:{success:true}},'chat','character','delete')
 expect(calls.map(c=>[c.method,c.path])).toEqual([['GET','/chats/chat'],['DELETE','/chats/chat']])
})
test('a mismatched character cannot be deleted',async()=>{
 const methods:string[]=[];await expect(mutateChat(async method=>{methods.push(method);return{id:'chat',character_id:'different'}},'chat','character','delete')).rejects.toThrow('changed');expect(methods).toEqual(['GET'])
})
test('an unconfirmed deletion stays an error',async()=>{
 await expect(mutateChat(async method=>method==='GET'?{id:'chat',character_id:'character'}:{},'chat','character','delete')).rejects.toThrow('did not confirm')
})
test('standalone changes only branch-link metadata and marks imported chats',async()=>{
 let patch:any;await mutateChat(async(method,path,body)=>{if(method==='GET')return{id:'chat',character_id:'character'};patch={method,path,body};return{id:'chat',metadata:body}},'chat','character','standalone')
 expect(patch).toEqual({method:'PATCH',path:'/chats/chat/metadata',body:{branched_from:null,branch_at_message:null,tapestry_standalone:true,tapestry_parent_chat_id:null}})
})

test('after deletion the newest remaining chat belongs to the same character',()=>{expect(mostRecentChat([{id:'deleted',character_id:'a',updated_at:'2030-01-01'},{id:'wrong',character_id:'b',updated_at:'2031-01-01'},{id:'old',character_id:'a',updated_at:1700000000},{id:'new',character_id:'a',updated_at:1800000000000}],'deleted','a')).toBe('new')})
test('a character with no other chats has no homepage fallback',()=>{expect(mostRecentChat([{id:'deleted'}],'deleted','a')).toBe(null)})

test('whole-tree deletion checks the entire plan before deleting children first',async()=>{
 const calls:any[]=[];const removed=await deleteChatTree(async(method,path)=>{calls.push([method,path]);return method==='GET'?{id:path.split('/').pop(),character_id:'character'}:{success:true}},['root','a','aa','b'],'character')
 expect(calls.slice(0,4).every(c=>c[0]==='GET')).toBe(true);expect(calls.slice(4)).toEqual([['DELETE','/chats/b'],['DELETE','/chats/aa'],['DELETE','/chats/a'],['DELETE','/chats/root']]);expect(removed).toEqual(['b','aa','a','root'])
})
test('a foreign chat aborts whole-tree deletion before any writes',async()=>{const methods:string[]=[];await expect(deleteChatTree(async(method,path)=>{methods.push(method);return{id:path.split('/').pop(),character_id:path.endsWith('/foreign')?'other':'character'}},['root','foreign'],'character')).rejects.toThrow('changed');expect(methods).toEqual(['GET','GET'])})
test('partial tree deletion reports exactly the confirmed removals and stops',async()=>{const writes:string[]=[];try{await deleteChatTree(async(method,path)=>{if(method==='GET')return{id:path.split('/').pop(),character_id:'character'};writes.push(path);if(path==='/chats/a')throw Error('Connection failed');return{success:true}},['root','a','child'],'character');throw Error('Expected failure')}catch(error:any){expect(error.removed).toEqual(['child']);expect(error.message).toContain('1 chat deleted');expect(writes).toEqual(['/chats/child','/chats/a'])}})

test('moving a chat preserves its messages and descendants under the chosen parent',()=>{const moving=node('moving',[node('child')]);moving.messages=[{id:'m',index:0,role:'user',preview:'keep',timestamp:0,swipeCount:1,swipeId:0}];const original=[node('old',[moving]),node('new')],next=moveChatInForest(original,'moving','new');expect(next[0].children).toEqual([]);expect(next[1].children[0].chatId).toBe('moving');expect(next[1].children[0].parentId).toBe('new');expect(next[1].children[0].forkAtIndex).toBe(null);expect(next[1].children[0].messages).toBe(moving.messages);expect(next[1].children[0].children[0].chatId).toBe('child');expect(original[0].children.length).toBe(1)})
test('a whole parent chat can move without losing its branches',()=>{const next=moveChatInForest([node('old',[node('child')]),node('new')],'old','new');expect(next.map(n=>n.chatId)).toEqual(['new']);expect(next[0].children[0].children[0].chatId).toBe('child')})
test('model rejects moving into itself or its descendants',()=>{const forest=[node('parent',[node('child')])];expect(()=>moveChatInForest(forest,'parent','child')).toThrow('itself');expect(()=>moveChatInForest(forest,'parent','parent')).toThrow('itself')})
test('move patches only the source parent metadata and verifies the result',async()=>{const calls:any[]=[];await moveChat(async(method,path,body)=>{calls.push({method,path,body});if(method==='GET')return{id:path.split('/').pop(),character_id:'character',metadata:{}};return{id:'source',metadata:body}},'source','target','character');expect(calls).toEqual([{method:'GET',path:'/chats/source',body:undefined},{method:'GET',path:'/chats/target',body:undefined},{method:'PATCH',path:'/chats/source/metadata',body:{branched_from:'target',branch_at_message:null,tapestry_standalone:false,tapestry_parent_chat_id:'target'}}])})
test('move rejects cross-character and newly circular destinations before writing',async()=>{let writes=0;await expect(moveChat(async(method,path)=>{if(method==='PATCH')writes++;return{id:path.split('/').pop(),character_id:path.endsWith('/target')?'other':'character',metadata:{}}},'source','target','character')).rejects.toThrow('changed');await expect(moveChat(async(method,path)=>{if(method==='PATCH')writes++;return{id:path.split('/').pop(),character_id:'character',metadata:{branched_from:path.endsWith('/target')?'source':null}}},'source','target','character')).rejects.toThrow('own branches');expect(writes).toBe(0)})
test('unconfirmed move reports failure rather than changing the displayed tree',async()=>{await expect(moveChat(async(method,path)=>method==='GET'?{id:path.split('/').pop(),character_id:'character',metadata:{}}:{id:'source',metadata:{}},'source','target','character')).rejects.toThrow('did not confirm')})

test('promoting a deep branch replaces only its root and preserves every chat',()=>{const chosen=node('chosen',[node('leaf')]),middle=node('middle',[chosen]),old=node('old',[middle,node('sibling')]),other=node('other');old.messages=[{id:'old-message',index:0,role:'user',preview:'kept',timestamp:0,swipeCount:1,swipeId:0}];const next=promoteChatInForest([old,other],'old','chosen');expect(next.map(n=>n.chatId)).toEqual(['chosen','other']);expect(next[0].children.map(n=>n.chatId).sort()).toEqual(['leaf','old']);const oldAfter=next[0].children.find(n=>n.chatId==='old')!;expect(oldAfter.children.map(n=>n.chatId)).toEqual(['middle','sibling']);expect(oldAfter.children[0].children).toEqual([]);expect(oldAfter.messages).toBe(old.messages);expect(old.children[0].children[0]).toBe(chosen)})
test('promotion rejects a different tree or an existing parent',()=>{const forest=[node('old',[node('branch')]),node('other')];expect(()=>promoteChatInForest(forest,'old','other')).toThrow('Choose a branch');expect(()=>promoteChatInForest(forest,'old','old')).toThrow('Choose a branch')})
test('promotion validates both chats and detaches the chosen branch before attaching the old root',async()=>{const calls:any[]=[];await promoteChat(async(method,path,body)=>{calls.push({method,path,body});return method==='GET'?{id:path.split('/').pop(),character_id:'character'}:{id:path.split('/')[2],metadata:body}},'old','chosen','character');expect(calls.slice(0,2).map(c=>c.method)).toEqual(['GET','GET']);expect(calls.slice(2)).toEqual([{method:'PATCH',path:'/chats/chosen/metadata',body:{branched_from:null,branch_at_message:null,tapestry_standalone:true,tapestry_parent_chat_id:null}},{method:'PATCH',path:'/chats/old/metadata',body:{branched_from:'chosen',branch_at_message:null,tapestry_standalone:false,tapestry_parent_chat_id:'chosen'}}])})
test('promotion never starts writing when character validation fails',async()=>{let writes=0;await expect(promoteChat(async(method,path)=>{if(method==='PATCH')writes++;return{id:path.split('/').pop(),character_id:path.endsWith('/chosen')?'other':'character'}},'old','chosen','character')).rejects.toThrow('changed');expect(writes).toBe(0)})
test('partial promotion reports the detached state instead of hiding it or deleting data',async()=>{const methods:string[]=[];try{await promoteChat(async(method,path,body)=>{methods.push(method);if(method==='GET')return{id:path.split('/').pop(),character_id:'character'};if(path==='/chats/old/metadata')throw Error('Network failed');return{id:'chosen',metadata:body}},'old','chosen','character');throw Error('Expected failure')}catch(error:any){expect(error.detached).toBe(true);expect(error.message).toContain('now standalone');expect(methods).toEqual(['GET','GET','PATCH','PATCH'])}})
