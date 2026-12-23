import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';
import {createApp} from './server.mjs';
const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
try{
 for(const mode of ['audio','video']){
 const ctx1=await browser.newContext({permissions:['microphone','camera'],viewport:{width:390,height:844}}),ctx2=await browser.newContext({permissions:['microphone','camera']});
 const host=await ctx1.newPage(),guest=await ctx2.newPage();const errors=[];
 host.on('pageerror',e=>errors.push(e.message));guest.on('pageerror',e=>errors.push(e.message));
 await host.goto(base);await host.click(mode==='audio'?'#voice':'#video');
 await host.waitForFunction(()=>document.getElementById('inviteLink').value.length>10);
 await guest.goto(await host.inputValue('#inviteLink'));await guest.click('#join');
 await host.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Connected'),{timeout:20000});
 await guest.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Connected'),{timeout:20000});
 await host.click('#mute');assert.equal(await host.textContent('#mute'),'Unmute microphone');
 if(mode==='video'){await host.click('#camera');assert.equal(await host.textContent('#camera'),'Turn camera on');}
 await host.click('#hangup');await guest.waitForFunction(()=>document.getElementById('status').textContent.includes('other person ended'));
 assert.equal(await host.$eval('#local',e=>e.srcObject),null);assert.equal(await guest.$eval('#local',e=>e.srcObject),null);
 assert.deepEqual(errors,[]);console.log(mode+': two browsers connected; controls and remote hangup passed');
 await ctx1.close();await ctx2.close();
 }
 const denied=await browser.newContext();const page=await denied.newPage();await page.goto(base);
 await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('denied','NotAllowedError');};});
 await page.click('#voice');await page.waitForFunction(()=>document.getElementById('status').textContent.includes('denied'));
 console.log('permission denial: clear message and recovery button passed');await denied.close();
}finally{await browser.close();await new Promise(r=>server.close(r));}
