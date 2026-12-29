(function(root){
'use strict';
const idPattern=/^HW-[A-Z0-9][A-Z0-9-]{5,60}$/;
const isNumber=v=>typeof v==='number'&&Number.isFinite(v);
const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function validateResult(obj,expectedId,taskTerms){
 if(!isRecord(obj)||obj.mode!=='hardware_experiment')throw Error('必须是 mode 为 hardware_experiment 的真实实验结果文件，模板或模拟结果不能导入。');
 if(typeof obj.task_id!=='string'||!idPattern.test(obj.task_id))throw Error('task_id 必须为合法 HW-… 任务编号。');
 if(expectedId&&obj.task_id!==expectedId)throw Error('结果任务编号与查询编号不匹配。');
 if(!Array.isArray(obj.iterations)||obj.iterations.length<1||obj.iterations.length>100000)throw Error('iterations 须包含 1–100000 个迭代记录。');
 let best=Infinity,last=-1,points=obj.iterations.map((v,i)=>{if(!isRecord(v)||!Number.isSafeInteger(v.iteration)||v.iteration<0||v.iteration<=last||!isNumber(v.energy))throw Error('第 '+(i+1)+' 条迭代记录无效：编号须为严格递增非负整数，energy 须为有限实数。');last=v.iteration;best=Math.min(best,v.energy);return {iteration:v.iteration,energy:v.energy,best};});
 if(!isNumber(obj.minimum_energy)||Math.abs(obj.minimum_energy-best)>1e-8*Math.max(1,Math.abs(best)))throw Error('minimum_energy 必须与迭代能量序列的最低值一致。');
 if(!hasOwn(obj,'raw_data')||(!isRecord(obj.raw_data)&&!Array.isArray(obj.raw_data))||Object.keys(obj.raw_data).length===0)throw Error('raw_data 须包含非空的原始实验 JSON 对象或数组。');
 let probs=null;
 if(hasOwn(obj,'probabilities')&&obj.probabilities!==null){let p=obj.probabilities;if(!Array.isArray(p)||p.length!==4||p.some(v=>!isNumber(v)||v<0||v>1)||Math.abs(p.reduce((a,b)=>a+b,0)-1)>1e-4)throw Error('probabilities 须包含四个归一化实测概率（容差 10⁻⁴）。');probs=p.slice();}
 let supplied=null;
 if(hasOwn(obj,'hamiltonian')&&obj.hamiltonian!==null)supplied=root.QuantumSolver.parse(JSON.stringify(obj.hamiltonian));
 let known=taskTerms?root.QuantumSolver.parse(JSON.stringify(taskTerms)):null;
 if(known&&supplied){const a=new Map(known.map(t=>[t.pauli,t.coefficient])),b=new Map(supplied.map(t=>[t.pauli,t.coefficient]));if([...new Set([...a.keys(),...b.keys()])].some(k=>Math.abs((a.get(k)||0)-(b.get(k)||0))>1e-10*Math.max(1,Math.abs(a.get(k)||0))))throw Error('结果哈密顿量与本机原始任务不一致。');}
 let h=known||supplied,ref=h?root.QuantumSolver.solve(h).exact:null;
 return {original:obj,points,minimum:best,probabilities:probs,reference:ref,gap:ref===null?null:Math.abs(best-ref)};
}
root.HardwareResults={validateResult,idPattern};
if(typeof document==='undefined'||!document.getElementById('hw-results')){if(typeof module!=='undefined')module.exports=root.HardwareResults;return;}
const $=id=>document.getElementById(id);
let jobs=[],selected=null,result=null;const receipts=new Map();
function fmt(x){if(x===null)return '—';return Math.abs(x)>1e6||Math.abs(x)>0&&Math.abs(x)<1e-5?x.toExponential(4):x.toFixed(6);}
function showTab(hardware){$('tab-sim').classList.toggle('selected',!hardware);$('tab-hw').classList.toggle('selected',hardware);$('tab-sim').setAttribute('aria-selected',String(!hardware));$('tab-hw').setAttribute('aria-selected',String(hardware));$('sim-results').hidden=hardware;$('hw-results').hidden=!hardware;if(hardware)requestAnimationFrame(draw);else if(typeof drawEnergy==='function')requestAnimationFrame(drawEnergy);}
$('tab-sim').onclick=()=>showTab(false);$('tab-hw').onclick=()=>showTab(true);$('run').addEventListener('click',()=>showTab(false),true);
function feedback(text,type=''){let el=$('hw-feedback');el.textContent=text;el.classList.toggle('hw-feedback-error',type==='error');el.classList.toggle('hw-feedback-ok',type==='ok');}
function refreshJobs(){
 let list=$('hw-jobs');list.replaceChildren(...jobs.map(j=>{let o=document.createElement('option');o.value=j.task_id;o.textContent=j.task_id+' · '+new Date(j.created_at).toLocaleDateString();return o;}));$('hw-task-empty').hidden=!!selected;$('hw-task-body').hidden=!selected;$('hw-task-download').disabled=!selected;$('hw-submit').disabled=!selected||!LumiAPI.configured()||!!receipts.get(selected.task_id)?.submitted;
 $('hw-submit-info').textContent=LumiAPI.configured()?'已配置任务服务地址；提交后保存查询凭证。':'私密后端尚未配置。您仍可下载任务 JSON，并由实验团队线下处理。';
 $('hw-receipt').hidden=true;
 if(!selected){$('hw-task-status').textContent='未生成';return;}
 list.value=selected.task_id;$('hw-job-id').textContent=selected.task_id;$('hw-job-ham').textContent=selected.hamiltonian.terms.map(t=>t.pauli+', '+t.coefficient).join('\n');
 let rc=receipts.get(selected.task_id);$('hw-task-status').textContent=rc?.submitted?'服务器已接收':'已生成 · 待提交';$('hw-query-id').value=selected.task_id;$('hw-query-token').value=rc?.token||'';
 if(rc){$('hw-secret').textContent=rc.token;$('hw-receipt').hidden=false;}
}
function uniqueId(){let u=new Uint8Array(8);if(root.crypto?.getRandomValues)root.crypto.getRandomValues(u);else for(let i=0;i<8;i++)u[i]=Math.floor(Math.random()*256);return 'HW-'+Date.now().toString(36).toUpperCase()+'-'+Array.from(u,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();}
function downloadJson(data,name){let url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('create-hw').onclick=()=>{try{let terms=root.QuantumSolver.parse($('ham').value),j={schema_version:'1.0',task_id:uniqueId(),mode:'hardware_request',created_at:new Date().toISOString(),algorithm:'VQE',qubits:2,basis:['00','01','10','11'],hamiltonian:{terms},hardware:{mesh:'8x8 Clements',modes:8,photons:2}};jobs.unshift(j);jobs=jobs.slice(0,30);selected=j;refreshJobs();showTab(true);clearResult();feedback('已生成任务，请提交到私密后端或下载任务文件。','ok');$('results').scrollIntoView({behavior:'smooth'});}catch(e){$('error').hidden=false;$('error').textContent=e.message;$('validation').textContent='';}};
$('hw-jobs').onchange=()=>{selected=jobs.find(j=>j.task_id===$('hw-jobs').value)||null;refreshJobs();clearResult();feedback('已切换会话任务，可查询或导入此任务的实验数据。');};
$('hw-copy-id').onclick=async()=>{if(!selected)return;try{await navigator.clipboard.writeText(selected.task_id);feedback('已复制任务编号。','ok');}catch{feedback('请手动复制任务编号。');}};
$('hw-task-download').onclick=()=>selected&&downloadJson(selected,selected.task_id+'.request.json');
$('hw-submit').onclick=async()=>{if(!selected||!LumiAPI.configured())return;
 let job=selected,rc=receipts.get(job.task_id);
 if(!rc){if(!root.crypto?.getRandomValues){feedback('无法生成安全的查询凭证，请使用 HTTPS 或本机服务。','error');return;}let bytes=new Uint8Array(32);root.crypto.getRandomValues(bytes);rc={token:Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join(''),submitted:false};receipts.set(job.task_id,rc);}
 $('hw-submit').disabled=true;feedback('正在私密提交任务…');
 try{let response=await LumiAPI.request('tasks',{method:'POST',body:{task:job,query_token:rc.token}});if(response.task_id!==job.task_id)throw Error('服务器返回的任务编号不匹配。');rc.submitted=true;feedback('任务已被私密服务器接收。请保存查询凭证，等待实验团队处理。','ok');}
 catch(e){feedback(e.message+' 可使用相同编号和凭证重试。','error');}
 finally{refreshJobs();}
};
$('hw-receipt-download').onclick=()=>{if(!selected)return;let rc=receipts.get(selected.task_id);if(rc)downloadJson({task_id:selected.task_id,query_token:rc.token,submitted:rc.submitted},selected.task_id+'.receipt.json');};
$('hw-result-template').onclick=()=>{let t={schema_version:'1.0',mode:'template',task_id:selected?.task_id||'HW-REPLACE-WITH-TASK-ID',hamiltonian:selected?.hamiltonian||null,completed_at:null,iterations:[{iteration:1,energy:null}],minimum_energy:null,raw_data:{},probabilities:null,notes:'填写真实实验数据，完成后将 mode 改为 hardware_experiment。原始数据示例字段可为 counts、measurement_bases、variational_parameters 等。'};downloadJson(t,'hardware_result_template.json');};
function clearResult(){result=null;render();}
function setResult(obj,origin,expectedId,serverTask){let task=jobs.find(j=>j.task_id===obj?.task_id),r=validateResult(obj,expectedId,task?.hamiltonian||serverTask?.hamiltonian);r.origin=origin;result=r;$('hw-query-id').value=obj.task_id;render();feedback('已载入 '+obj.task_id+'。'+(r.reference===null?' 未提供原始哈密顿量，未计算精确参考值。':''),'ok');}
$('hw-import').onclick=()=>$('hw-result-file').click();
$('hw-result-file').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{if(f.size>25e6)throw Error('结果文件最大支持 25 MB。');let obj;try{obj=JSON.parse(await f.text());}catch{throw Error('文件不是有效 JSON。');}setResult(obj,'本地导入的实验 JSON',null);}catch(e){feedback(e.message,'error');}finally{$('hw-result-file').value='';}};
$('hw-query-form').onsubmit=async e=>{e.preventDefault();let id=$('hw-query-id').value.trim().toUpperCase(),token=$('hw-query-token').value.trim();if(!idPattern.test(id)||!token){feedback('请输入有效任务编号及查询凭证。','error');return;}if(!LumiAPI.configured()){feedback('当前未连接私密后端。请先配置服务或导入团队返回的 JSON。');return;}let button=$('hw-query');button.disabled=true;feedback('正在查询 '+id+'…');
 try{let data=await LumiAPI.request('tasks/'+encodeURIComponent(id),{token});if(data.task_id!==id)throw Error('服务器返回的任务编号不匹配。');if(data.status==='completed'&&data.result){setResult(data.result,'私密服务器返回的实验 JSON',id,data.task);$('hw-result-status').textContent='已完成';}
 else{clearResult();let state={pending:'已接收 · 待审核',accepted:'已审核 · 待实验',running:'实验进行中',failed:'任务失败'}[data.status]||'等待结果';$('hw-result-status').textContent=state;feedback('服务器状态：'+state+(typeof data.message==='string'&&data.message?' · '+data.message:''),'ok');$('hw-result-desc').textContent=id+' · '+state;}
 }catch(err){feedback(err.message,'error');}finally{button.disabled=false;}
};
$('hw-result-download').onclick=()=>result&&downloadJson(result.original,result.original.task_id+'.json');
$('hw-raw-download').onclick=()=>result&&downloadJson(result.original.raw_data,result.original.task_id+'.raw.json');
function render(){
 let r=result;
 $('hw-result-status').textContent=r?'已读取结果':'等待结果';
 $('hw-result-desc').textContent=r?r.original.task_id+' · '+r.origin+'（数据真实性需由实验团队确认）'+(typeof r.original.completed_at==='string'?' · '+r.original.completed_at:''):'尚未读取实际硬件实验数据。';
 $('hw-min-energy').textContent=r?fmt(r.minimum):'—';$('hw-exact').textContent=r?fmt(r.reference):'—';$('hw-gap').textContent=r?fmt(r.gap):'—';$('hw-count').textContent=r?String(r.points.length):'—';
 $('hw-result-download').disabled=!r;$('hw-raw-download').disabled=!r;$('hw-raw-empty').hidden=!!r;$('hw-raw-body').hidden=!r;
 $('hw-convergence').textContent=r?'最低实测能量：'+fmt(r.minimum)+' · 迭代记录 '+r.points.length+' 条':'等待实际实验结果';
 $('hw-prob-caption').textContent=r?(r.probabilities?'实测概率总和：'+r.probabilities.reduce((a,b)=>a+b,0).toFixed(6):'结果文件未提供实测概率'):'等待实际实验结果';
 $('hw-probabilities').replaceChildren(...Array.from({length:4},(_,i)=>{let row=document.createElement('div');row.className='prob-row';let label=document.createElement('span');label.textContent='|'+i.toString(2).padStart(2,'0')+'⟩';let bar=document.createElement('div');bar.className='prob-bar';let fill=document.createElement('span');let v=r?.probabilities?.[i];fill.style.width=(v===undefined?0:v*100)+'%';bar.append(fill);let val=document.createElement('span');val.className='prob-val';val.textContent=v===undefined?'—':(v*100).toFixed(2)+'%';row.append(label,bar,val);return row;}));
 if(r){let data=r.original.raw_data,tx=JSON.stringify(data,null,2);$('hw-raw-summary').textContent=(Array.isArray(data)?'原始记录数组 · '+data.length+' 项':'原始数据对象 · '+Object.keys(data).length+' 个顶层字段')+(typeof r.original.notes==='string'?' · '+r.original.notes:'');$('hw-raw-preview').textContent=tx.length>20000?tx.slice(0,20000)+'\n…（预览已截断，下载可获取完整数据）':tx;$('hw-iteration-table').replaceChildren(...r.points.slice(0,200).map(p=>{let tr=document.createElement('tr');[p.iteration,fmt(p.energy),fmt(p.best)].forEach(v=>{let td=document.createElement('td');td.textContent=v;tr.append(td);});return tr;}));$('hw-table-note').textContent=r.points.length>200?'仅预览前 200 条记录，完整数据请下载 JSON。':'共 '+r.points.length+' 条迭代记录。';}
 requestAnimationFrame(draw);
}
function draw(){
 if($('hw-results').hidden)return;
 let canvas=$('hw-energy-chart'),rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height,d=Math.min(devicePixelRatio||1,2);if(w<80)return;
 canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);let c=canvas.getContext('2d');c.setTransform(d,0,0,d,0,0);let l=66,right=w-17,t=18,b=h-35;let pts=result?.points||[],lo=0,hi=1;
 if(pts.length){lo=Infinity;hi=-Infinity;for(const p of pts){lo=Math.min(lo,p.energy);hi=Math.max(hi,p.energy);}if(result.reference!==null){lo=Math.min(lo,result.reference);hi=Math.max(hi,result.reference);}}
 let range=hi-lo,pad=Math.max(range*.08,Math.abs(lo)*1e-8,1e-9);lo-=pad;hi+=pad;
 // Scale first, to avoid overflow for large finite energies.
 let scale=Math.max(1,Math.abs(lo),Math.abs(hi));if(!Number.isFinite(scale)){scale=Number.MAX_VALUE;lo=Math.max(-scale,lo);hi=Math.min(scale,hi);}
 let low=lo/scale,high=hi/scale,den=high-low||1, y=v=>b-(v/scale-low)/den*(b-t),first=pts[0]?.iteration||0,last=pts[pts.length-1]?.iteration||first,x=i=>l+(right-l)*(i-first)/Math.max(1,last-first);
 c.textAlign='right';c.font='11px system-ui';for(let i=0;i<=4;i++){let f=i/4,yy=t+(b-t)*f;c.strokeStyle='#e4eaf3';c.beginPath();c.moveTo(l,yy);c.lineTo(right,yy);c.stroke();c.fillStyle='#74869e';c.fillText(pts.length?((high*(1-f)+low*f)*scale).toPrecision(4):'—',l-7,yy+4);}
 c.textAlign='center';if(!pts.length){c.fillStyle='#8d9db0';c.font='13px system-ui';c.fillText('上传实验 JSON 后显示迭代曲线',(l+right)/2,(t+b)/2);return;}
 if(result.reference!==null){c.strokeStyle='#21a88f';c.setLineDash([5,4]);c.beginPath();c.moveTo(l,y(result.reference));c.lineTo(right,y(result.reference));c.stroke();c.setLineDash([]);}
 function series(prop,color){c.strokeStyle=color;c.fillStyle=color;c.lineWidth=1.8;c.beginPath();for(let i=0;i<pts.length;i++){let p=pts[i];if(i)c.lineTo(x(p.iteration),y(p[prop]));else c.moveTo(x(p.iteration),y(p[prop]));}c.stroke();if(pts.length<30)for(const p of pts){c.beginPath();c.arc(x(p.iteration),y(p[prop]),2.4,0,Math.PI*2);c.fill();}c.lineWidth=1;}
 series('energy','#2364d8');series('best','#dd8b39');c.fillStyle='#74869e';c.font='11px system-ui';let ticks=last===first?[first]:Array.from(new Set([first,Math.round(first+(last-first)*.25),Math.round(first+(last-first)*.5),Math.round(first+(last-first)*.75),last]));for(const k of ticks)c.fillText(String(k),x(k),b+17);
}
if(['localhost','127.0.0.1','[::1]'].includes(location.hostname)){$('admin-link').hidden=false;$('admin-internal').hidden=true;}
selected=jobs[0]||null;refreshJobs();render();window.addEventListener('resize',draw);
})(typeof window!=='undefined'?window:globalThis);
