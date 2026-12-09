import {test,expect} from 'bun:test'
import {deleteSelectedMessages,removeMessagesFromForest} from '../src/message-actions'
import type {LibraryNode} from '../src/library-model'
test('selection deletion uses the native bulk endpoint with only selected IDs',async()=>{
 const calls:any[]=[];const removed=await deleteSelectedMessages(async(method,path,body:any)=>{calls.push({method,path,body});return method==='GET'?{id:'chat',character_id:'character'}:{success:true,deleted:body.message_ids.length}},'chat','character',['first','last','first'])
 expect(removed).toEqual(['first','last']);expect(calls).toEqual([{method:'GET',path:'/chats/chat',body:undefined},{method:'POST',path:'/chats/chat/messages/bulk-delete',body:{message_ids:['first','last']}}])
})
test('large selections respect the native 500-message batch limit',async()=>{
 const sizes:number[]=[];const ids=Array.from({length:1001},(_,i)=>'m'+i)
 expect((await deleteSelectedMessages(async(method,_path,body:any)=>{if(method==='GET')return{id:'chat',character_id:'character'};sizes.push(body.message_ids.length);return{success:true,deleted:body.message_ids.length}},'chat','character',ids)).length).toBe(1001)
 expect(sizes).toEqual([500,500,1])
})
test('partial failure reports exactly the confirmed batch, allowing retry of the rest',async()=>{
 let posts=0;try{await deleteSelectedMessages(async(method,_path,body:any)=>{if(method==='GET')return{id:'chat',character_id:'character'};if(++posts===2)throw Error('Network failed');return{success:true,deleted:body.message_ids.length}},'chat','character',Array.from({length:501},(_,i)=>'m'+i));throw Error('Expected rejection')}catch(error:any){expect(error.message).toBe('Network failed');expect(error.removed.length).toBe(500);expect(error.removed.includes('m500')).toBe(false)}
})
test('wrong-character and unconfirmed requests never appear successful',async()=>{
 const methods:string[]=[];await expect(deleteSelectedMessages(async method=>{methods.push(method);return{id:'chat',character_id:'other'}},'chat','character',['m'])).rejects.toThrow('changed');expect(methods).toEqual(['GET'])
 await expect(deleteSelectedMessages(async method=>method==='GET'?{id:'chat',character_id:'character'}:{success:false},'chat','character',['m'])).rejects.toThrow('did not confirm')
})
test('removing selected messages changes only the target chat and reindexes survivors',()=>{
 const make=(chatId:string):LibraryNode=>({chatId,chatName:chatId,parentId:null,forkAtIndex:null,branchPath:null,children:[],messages:['a','b','c'].map((id,index)=>({id,index,role:'user',preview:id,timestamp:0,swipeCount:1,swipeId:0}))})
 const original=[make('target'),make('other')],next=removeMessagesFromForest(original,'target',['a','c'])
 expect(next[0].messages.map(m=>[m.id,m.index])).toEqual([['b',0]]);expect(next[1].messages.length).toBe(3);expect(original[0].messages.length).toBe(3)
})
test('deleting every selected message keeps an empty chat rather than deleting the chat',()=>{
 const root:LibraryNode={chatId:'chat',chatName:'Chat',parentId:null,forkAtIndex:null,branchPath:null,children:[],messages:[{id:'m',index:0,role:'user',preview:'text',timestamp:0,swipeCount:1,swipeId:0}]}
 const next=removeMessagesFromForest([root],'chat',['m']);expect(next.length).toBe(1);expect(next[0].messages).toEqual([])
})
