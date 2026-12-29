(function(root){
'use strict';
function base(){
 const configured=String(root.LINGSHU_CONFIG?.apiBase||'').trim();
 if(configured){let u=new URL(configured);if(u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('后端地址必须为独立 HTTPS origin，无路径或凭证。');if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('非本地后端必须使用 HTTPS。');return u.origin;}
 if(['http:','https:'].includes(location.protocol)&&['localhost','127.0.0.1','[::1]'].includes(location.hostname))return location.origin;
 return '';
}
async function request(path,{method='GET',token=null,body=null}={}){
 let origin=base();if(!origin)throw Error('私密后端地址尚未配置；请联系实验团队。');
 let headers={'Accept':'application/json'};if(token)headers.Authorization='Bearer '+token;if(body!==null)headers['Content-Type']='application/json';
 let abort=new AbortController(),timer=setTimeout(()=>abort.abort(),30000);
 try{let r=await fetch(origin+'/api/'+path,{method,headers,body:body===null?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',signal:abort.signal});let data;try{data=await r.json();}catch{throw Error('服务器未返回有效 JSON，请确认后端已启用。');}if(!r.ok)throw Error(data.error||'服务器返回 HTTP '+r.status);return data;}catch(e){if(e.name==='AbortError')throw Error('请求超时，请稍后重试。');if(e instanceof TypeError)throw Error('无法连接私密后端，请检查服务地址、HTTPS 与网络。');throw e;}finally{clearTimeout(timer);}
}
root.LumiAPI={base,request,configured:()=>{try{return !!base()}catch{return false}}};
})(window);
