'use strict';
const $=id=>document.getElementById(id);
let session=null,pc=null,stream=null,pollTimer=null,timeout=null,candidates=[],stopped=false,busy=false;
const params=new URLSearchParams(location.hash.slice(1));
const invited=params.has('room')&&params.has('invite');
if(invited){$('welcome').textContent='Someone invited you to a call';$('startButtons').hidden=true;$('testCodeBox').hidden=true;$('joinControls').hidden=false;}
function status(text){$('status').textContent=text;}
async function api(path,body,auth){
 const response=await fetch(path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(12000)});
 const result=await response.json();if(!response.ok)throw Error(result.error||'Unable to connect');return result;
}
const endpoint=action=>'/api/rooms/'+session.room+'/'+action;
async function signal(type,data){if(!stopped)await api(endpoint('signal'),{type,data},session.token);}
async function prepare(mode){
 stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:mode==='video'?{facingMode:'user',width:{ideal:640},height:{ideal:480}}:false});
 if(stopped){stream.getTracks().forEach(t=>t.stop());return;}
 $('local').srcObject=stream;$('camera').hidden=mode!=='video';
 const {iceServers}=await api(endpoint('ice'),{},session.token);
 if(stopped){stream.getTracks().forEach(t=>t.stop());return;}
 pc=new RTCPeerConnection({iceServers});stream.getTracks().forEach(t=>pc.addTrack(t,stream));
 pc.onicecandidate=event=>{if(event.candidate)signal('candidate',event.candidate.toJSON()).catch(fail);};
 pc.ontrack=event=>{ $('remote').srcObject=event.streams[0];$('avatar').hidden=mode==='video';$('remote').play().catch(()=>$('play').hidden=false);};
 pc.onconnectionstatechange=()=>{
   if(stopped)return;
   if(pc.connectionState==='connected'){clearTimeout(timeout);status('Connected'+($('person').value?' · '+$('person').value:''));$('inviteBox').hidden=true;}
   if(pc.connectionState==='disconnected')status('Connection interrupted. Waiting for the network…');
   if(pc.connectionState==='failed')fail(Error('The call could not connect on these networks. End the call and try again after checking the relay service.'));
 };
 $('setup').hidden=true;$('callBox').hidden=false;$('hangup').hidden=false;
}
function checkSupport(){if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error('Open the hosted HTTPS link in Chrome. This downloaded file cannot start a call.');}
async function start(mode){
 if(busy)return;busy=true;$('voice').disabled=$('video').disabled=$('join').disabled=true;
 try{
 checkSupport();status('Allow microphone'+(mode==='video'?' and camera':'')+' access to start.');
 const result=await api('/api/rooms',{mode,testCode:$('testCode').value});session={room:result.room,token:result.token,host:true};
 await prepare(mode);if(stopped)return;
 const link=location.origin+'/#'+new URLSearchParams({room:result.room,invite:result.invite});
 $('inviteLink').value=link;$('inviteBox').hidden=false;
 status('Waiting for your guest. Share the invitation below.');poll();
 }catch(error){fail(error);}
}
async function join(){
 if(busy)return;busy=true;$('join').disabled=true;
 try{
 checkSupport();status('Opening your invitation…');
 const result=await api('/api/rooms/'+encodeURIComponent(params.get('room'))+'/join',{},params.get('invite'));
 session={room:params.get('room'),token:result.token,host:false};
 // Remove the used invitation from the address bar without persisting participant credentials.
 history.replaceState(null,'',location.pathname);
 await prepare(result.mode);if(stopped)return;
 status('Connecting your call…');armTimeout();poll();
 }catch(error){fail(error);}
}
function armTimeout(){clearTimeout(timeout);timeout=setTimeout(()=>{if(pc?.connectionState!=='connected')fail(Error('No connection after 60 seconds. Check both phones and the configured calling relay.'));},60000);}
async function receive(event){
 if(event.type==='ended'){stop(false);status('The other person ended the call.');return;}
 if(event.type==='ready'&&session.host){const {iceServers}=await api(endpoint('ice'),{},session.token);if(stopped)return;pc.setConfiguration({iceServers});armTimeout();status('Your guest joined. Connecting…');await pc.setLocalDescription(await pc.createOffer());await signal('offer',pc.localDescription.toJSON());}
 if(event.type==='offer'||event.type==='answer'){
 await pc.setRemoteDescription(event.data);
 for(const item of candidates)await pc.addIceCandidate(item);candidates=[];
 if(event.type==='offer'){await pc.setLocalDescription(await pc.createAnswer());await signal('answer',pc.localDescription.toJSON());}
 }
 if(event.type==='candidate'){if(pc.remoteDescription)await pc.addIceCandidate(event.data);else candidates.push(event.data);}
}
async function poll(){
 if(stopped)return;
 try{const result=await api(endpoint('events'),undefined,session.token);for(const event of result.events){if(stopped)break;await receive(event);}}
 catch(error){if(!stopped)fail(error);return;}
 if(!stopped)pollTimer=setTimeout(poll,700);
}
function stop(notify=true){
 if(stopped)return;stopped=true;clearTimeout(pollTimer);clearTimeout(timeout);
 if(notify&&session)api(endpoint('leave'),{},session.token).catch(()=>{});
 pc?.close();stream?.getTracks().forEach(t=>t.stop());
 $('local').srcObject=null;$('remote').srcObject=null;
 $('callBox').hidden=$('inviteBox').hidden=$('hangup').hidden=true;$('reset').hidden=false;
}
function fail(error){stop();const names={NotAllowedError:'Microphone or camera access was denied. Allow access in Chrome, then try again.',NotFoundError:'No microphone or camera was found on this device.',NotReadableError:'Your microphone or camera is busy in another app.'};status(names[error.name]||error.message||'Unable to start this call.');}
$('voice').onclick=()=>start('audio');$('video').onclick=()=>start('video');$('join').onclick=join;
$('hangup').onclick=()=>{stop();status('Call ended.');};$('reset').onclick=()=>location.assign(location.pathname);
$('mute').onclick=()=>{const tracks=stream.getAudioTracks();const enabled=!tracks[0].enabled;tracks.forEach(t=>t.enabled=enabled);$('mute').textContent=enabled?'Mute microphone':'Unmute microphone';};
$('camera').onclick=()=>{const tracks=stream.getVideoTracks();const enabled=!tracks[0].enabled;tracks.forEach(t=>t.enabled=enabled);$('camera').textContent=enabled?'Turn camera off':'Turn camera on';};
$('play').onclick=()=>{$('remote').play().then(()=>$('play').hidden=true).catch(()=>status('Tap again to enable call audio.'));};
$('share').onclick=async()=>{try{const url=$('inviteLink').value;if(navigator.share)await navigator.share({title:'Swapnil Call',text:'Join me on Swapnil Call. Open in Chrome and tap Answer invitation.',url});else{await navigator.clipboard.writeText(url);status('Invitation copied. Paste it into WhatsApp.');}}catch(error){if(error.name!=='AbortError'){$('inviteLink').focus();$('inviteLink').select();status('Select and copy the invitation, then send it through WhatsApp.');}}};
window.addEventListener('pagehide',()=>{if(session&&!stopped){fetch(endpoint('leave'),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.token},body:'{}',keepalive:true}).catch(()=>{});stop(false);}});
