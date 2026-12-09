import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
test('backend includes duplicate imported chats and respects explicit standalone markers',async()=>{
 const chats=[
  {id:'original',name:'2025-11-03@14h22m09s',character_id:'character',metadata:{}},
  {id:'copy',name:'2025-11-03@14h22m09s',character_id:'character',metadata:{}},
  {id:'moved',name:'Moved chat',character_id:'character',metadata:{branched_from:'copy',tapestry_parent_chat_id:'copy'}},
  {id:'detached',name:'Branch #1 - 2025-11-03@14h22m09s',character_id:'character',metadata:{tapestry_standalone:true}},
 ]
 const messages=(id:string)=>[{id:id+'-0',role:'assistant',content:'Opening',swipe_id:0},{id:id+'-1',role:'user',content:'Same text',swipe_id:0}]
 let handler:any;const replies:any[]=[]
 const spindle={log:{info(){},warn(){},error(){}},chats:{get:async(id:string)=>chats.find(c=>c.id===id),getActive:async()=>chats[0],list:async()=>({data:chats,total:chats.length})},chat:{getMessages:async(id:string)=>messages(id)},onFrontendMessage(fn:any){handler=fn},sendToFrontend(payload:any){replies.push(payload)}}
 runInNewContext(readFileSync(new URL('../dist/backend.js',import.meta.url),'utf8'),{spindle,console,setTimeout,clearTimeout,structuredClone})
 await handler({type:'get_tree_for_chat',chatId:'original',reqId:1},'user')
 const result=replies.find(r=>r.type==='tree_data');expect(result).toBeTruthy();expect(result.roots.map((n:any)=>n.chatId).sort()).toEqual(['copy','detached','original']);expect(result.roots.find((n:any)=>n.chatId==='detached').parentId).toBe(null);const moved=result.roots.find((n:any)=>n.chatId==='copy').children.find((n:any)=>n.chatId==='moved');expect(moved.parentId).toBe('copy');expect(moved.forkAtIndex).toBe(null);expect(moved.messages.length).toBe(2)
})
