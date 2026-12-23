// Account API credentials stay on the server. Only short-lived ICE values reach participants.
export function xirsysProvider({ident,secret,channel,fetchImpl=fetch}) {
  if (!ident || !secret || !/^[A-Za-z0-9_-]{1,64}$/.test(channel || '')) throw new Error('Set valid XIRSYS_IDENT, XIRSYS_SECRET and XIRSYS_CHANNEL');
  return async () => {
    try {
      const response=await fetchImpl('https://global.xirsys.net/_turn/'+encodeURIComponent(channel)+'?webrtc=1&expire=120',{
        method:'PUT',headers:{Authorization:'Basic '+Buffer.from(ident+':'+secret).toString('base64')},
        signal:AbortSignal.timeout(8000),redirect:'error'
      });
      const data=await response.json();
      if(!response.ok || data.s!=='ok' || !Array.isArray(data.v?.iceServers) || !data.v.iceServers.length) throw Error();
      const servers=data.v.iceServers.map(item=>{
        const urls=Array.isArray(item.urls)?item.urls:[item.urls];
        if(!urls.length || urls.some(url=>typeof url!=='string'||!/^turns?:|^stun:/.test(url))) throw Error();
        const result={urls};
        if(urls.some(url=>/^turns?:/.test(url))){
          if(typeof item.username!=='string'||typeof item.credential!=='string')throw Error();
          result.username=item.username;result.credential=item.credential;
        }
        return result;
      });
      if(!servers.some(item=>item.urls.some(url=>/^turns?:/.test(url))))throw Error();
      return servers;
    } catch {throw new Error('Free calling relay unavailable. Check the account setup and remaining free allowance.');}
  };
}
