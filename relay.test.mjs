import {test} from 'node:test';
import assert from 'node:assert/strict';
import {xirsysProvider} from './relay.mjs';
import {createApp} from './server.mjs';
const valid=[{urls:['turn:relay.example:3478','stun:relay.example'],username:'temporary-user',credential:'temporary-password'}];
test('server-side request uses the fixed provider endpoint and returns temporary values only',async()=>{
 let seen;
 const provider=xirsysProvider({ident:'ACCOUNT',secret:'SECRET',channel:'SwapnilCall',fetchImpl:async(url,options)=>{seen={url,options};return {ok:true,json:async()=>({s:'ok',v:{iceServers:valid},secret:'MUST_NOT_RETURN'})};}});
 const result=await provider();assert.deepEqual(result,valid);
 assert.equal(seen.url,'https://global.xirsys.net/_turn/SwapnilCall?webrtc=1&expire=120');
 assert.equal(seen.options.method,'PUT');assert.equal(seen.options.headers.Authorization,'Basic '+Buffer.from('ACCOUNT:SECRET').toString('base64'));
 assert.equal(seen.options.redirect,'error');assert.ok(!JSON.stringify(result).includes('SECRET'));
});
test('provider refuses quota errors, malformed replies and missing relay servers without exposing upstream text',async()=>{
 for(const response of [{ok:false,json:async()=>({s:'error',secret:'LEAK'})},{ok:true,json:async()=>({s:'ok',v:{iceServers:{}}})},{ok:true,json:async()=>({s:'ok',v:{iceServers:[{urls:'stun:only.example'}]}})}]){
 const provider=xirsysProvider({ident:'ACCOUNT',secret:'SECRET',channel:'SwapnilCall',fetchImpl:async()=>response});
 await assert.rejects(provider(),e=>e.message.includes('Free calling relay unavailable')&&!e.message.includes('SECRET')&&!e.message.includes('LEAK'));
 }
});
test('relay access requires participant credentials, limits issuance and rejects ended calls',async()=>{
 let requests=0,unavailable=false;
 const server=createApp({testCode:'a-private-test-code',iceProvider:async()=>{requests++;if(unavailable)throw Error('SECRET');return valid;}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const post=async(path,body={},auth)=>{const response=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(body)});return {status:response.status,data:await response.json()};};
 try{
 assert.equal((await post('/api/rooms',{mode:'audio'})).status,403);
 const room=(await post('/api/rooms',{mode:'audio',testCode:'a-private-test-code'})).data;
 assert.equal(requests,0);assert.ok(!('iceServers' in room));const path='/api/rooms/'+room.room;
 assert.equal((await post(path+'/ice',{},room.invite)).status,403);assert.equal(requests,0);
 const guest=(await post(path+'/join',{},room.invite)).data;
 assert.deepEqual((await post(path+'/ice',{},guest.token)).data.iceServers,valid);
 unavailable=true;const failure=await post(path+'/ice',{},room.token);assert.equal(failure.status,503);assert.ok(!JSON.stringify(failure).includes('SECRET'));unavailable=false;
 for(let i=1;i<8;i++)assert.equal((await post(path+'/ice',{},room.token)).status,200);
 assert.equal((await post(path+'/ice',{},room.token)).status,429);
 await post(path+'/leave',{},room.token);assert.equal((await post(path+'/ice',{},guest.token)).status,410);
 }finally{await new Promise(r=>server.close(r));}
});
