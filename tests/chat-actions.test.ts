import {test,expect} from 'bun:test'
import {changeForest,mutateChat,mostRecentChat,deleteChatTree} from '../src/chat-actions'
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
 expect(patch).toEqual({method:'PATCH',path:'/chats/chat/metadata',body:{branched_from:null,branch_at_message:null,tapestry_standalone:true}})
})

test('after deletion the newest remaining chat belongs to the same character',()=>{expect(mostRecentChat([{id:'deleted',character_id:'a',updated_at:'2030-01-01'},{id:'wrong',character_id:'b',updated_at:'2031-01-01'},{id:'old',character_id:'a',updated_at:1700000000},{id:'new',character_id:'a',updated_at:1800000000000}],'deleted','a')).toBe('new')})
test('a character with no other chats has no homepage fallback',()=>{expect(mostRecentChat([{id:'deleted'}],'deleted','a')).toBe(null)})

test('whole-tree deletion checks the entire plan before deleting children first',async()=>{
 const calls:any[]=[];const removed=await deleteChatTree(async(method,path)=>{calls.push([method,path]);return method==='GET'?{id:path.split('/').pop(),character_id:'character'}:{success:true}},['root','a','aa','b'],'character')
 expect(calls.slice(0,4).every(c=>c[0]==='GET')).toBe(true);expect(calls.slice(4)).toEqual([['DELETE','/chats/b'],['DELETE','/chats/aa'],['DELETE','/chats/a'],['DELETE','/chats/root']]);expect(removed).toEqual(['b','aa','a','root'])
})
test('a foreign chat aborts whole-tree deletion before any writes',async()=>{const methods:string[]=[];await expect(deleteChatTree(async(method,path)=>{methods.push(method);return{id:path.split('/').pop(),character_id:path.endsWith('/foreign')?'other':'character'}},['root','foreign'],'character')).rejects.toThrow('changed');expect(methods).toEqual(['GET','GET'])})
test('partial tree deletion reports exactly the confirmed removals and stops',async()=>{const writes:string[]=[];try{await deleteChatTree(async(method,path)=>{if(method==='GET')return{id:path.split('/').pop(),character_id:'character'};writes.push(path);if(path==='/chats/a')throw Error('Connection failed');return{success:true}},['root','a','child'],'character');throw Error('Expected failure')}catch(error:any){expect(error.removed).toEqual(['child']);expect(error.message).toContain('1 chat deleted');expect(writes).toEqual(['/chats/child','/chats/a'])}})
