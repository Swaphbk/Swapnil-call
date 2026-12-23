import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from './server.mjs';
test('private two-person signaling lifecycle and access boundaries',async()=>{
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const request=async(path,body,auth,origin)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{}),...(origin?{Origin:origin}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};};
 try{
 assert.equal((await request('/api/rooms',{mode:'audio'},null,'https://evil.example')).status,403);
 assert.equal((await request('/api/rooms',{mode:'invalid'})).status,400);
 const created=await request('/api/rooms',{mode:'audio'});assert.equal(created.status,201);
 const {room,token,invite}=created.body;const path='/api/rooms/'+room;
 assert.equal((await request(path+'/events',undefined,invite)).status,403);
 assert.equal((await request(path+'/join',{},'wrong')).status,403);
 const guest=await request(path+'/join',{},invite);assert.equal(guest.status,200);
 assert.equal((await request(path+'/join',{},invite)).status,409);
 assert.deepEqual((await request(path+'/events',undefined,token)).body.events,[{type:'ready'}]);
 assert.deepEqual((await request(path+'/events',undefined,token)).body.events,[]);
 assert.equal((await request(path+'/signal',{type:'offer',data:{type:'offer',sdp:'test'}},guest.body.token)).status,403);
 assert.equal((await request(path+'/signal',{type:'candidate',data:{}},token)).status,400);
 const offer={type:'offer',data:{type:'offer',sdp:'test'}};
 assert.equal((await request(path+'/signal',offer,token)).status,200);
 assert.deepEqual((await request(path+'/events',undefined,guest.body.token)).body.events,[offer]);
 const other=await request('/api/rooms',{mode:'video'});
 assert.equal((await request('/api/rooms/'+other.body.room+'/events',undefined,token)).status,403);
 await request(path+'/leave',{},token);
 assert.deepEqual((await request(path+'/events',undefined,guest.body.token)).body.events,[{type:'ended'}]);
 assert.equal((await request(path+'/signal',offer,token)).status,410);
 }finally{await new Promise(r=>server.close(r));}
});
test('expired invitations cannot be claimed',async()=>{
 const server=createApp({ttl:-1});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 try{const r=await fetch(base+'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'audio'})});const room=await r.json();
 const join=await fetch(base+'/api/rooms/'+room.room+'/join',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+room.invite},body:'{}'});assert.equal(join.status,410);
 }finally{await new Promise(r=>server.close(r));}
});
