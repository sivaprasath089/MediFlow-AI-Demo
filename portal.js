(() => {
'use strict';
const config=window.MEDIFLOW_CONFIG||{}, base=String(config.apiBaseUrl||'').replace(/\/+$/,'');
let token='',user=null;
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>v?new Date(v).toLocaleString(): '—';
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600)}
async function api(path,options={}){
 const headers={'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(options.headers||{})};
 let response;
 try{response=await fetch(base+path,{...options,headers})}catch(e){throw new Error('Cannot reach the API. Check the deployment, HTTPS and CORS allowlist.')}
 const data=await response.json().catch(()=>({detail:'Unexpected API response.'}));
 if(response.status===401){token='';user=null;showAuth();throw new Error('Session expired. Please sign in again.')}
 if(!response.ok)throw new Error(data.detail||'Request failed ('+response.status+').');
 return data;
}
function showAuth(){
 $('#appPanel').hidden=true;$('#logout').hidden=true;$('#sessionLabel').textContent='Not signed in';
 $('#setupNotice').hidden=!!base;$('#loginPanel').hidden=!base;
}
function showApp(){
 $('#setupNotice').hidden=true;$('#loginPanel').hidden=true;$('#appPanel').hidden=false;$('#logout').hidden=false;
 $('#sessionLabel').textContent=user.display_name+' · '+user.role;$('#welcomeSub').textContent=user.display_name+' · '+user.role+' · Permissions enforced by server';
}
function formObject(form){
 const out=Object.fromEntries(new FormData(form).entries());
 for(const k of Object.keys(out)){if(out[k]==='')out[k]=null}
 return out;
}
function when(v){return v?new Date(v).toISOString():null}
function record(title,sub,status,actions){
 return '<article class="record"><div class="recordhead"><b>'+esc(title)+'</b>'+(status?'<span class="status '+esc(status)+'">'+esc(status.replaceAll('_',' '))+'</span>':'')+'</div><p>'+esc(sub||'')+'</p>'+(actions?'<div class="actions">'+actions+'</div>':'')+'</article>';
}
function empty(msg){return '<div class="empty">'+esc(msg)+'</div>'}
function setView(view){
 document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='view-'+view));
 document.querySelectorAll('.navitem').forEach(x=>x.classList.toggle('active',x.dataset.view===view));
 const loaders={overview:loadOverview,patients:loadPatients,appointments:loadAppointments,handovers:loadHandovers,tasks:loadTasks,workforce:loadWorkforce,pharmacy:loadPharmacy,assistant:loadRecommendations};
 loaders[view]?.().catch(e=>toast(e.message));
}
async function loadOverview(){
 const d=await api('/api/v1/command-center');const metrics=[];
 Object.entries(d).forEach(([domain,values])=>{if(values&&typeof values==='object'&&!Array.isArray(values)){Object.entries(values).forEach(([k,v])=>{if(typeof v==='number')metrics.push([domain+' · '+k.replaceAll('_',' '),v])})}});
 $('#metrics').innerHTML=metrics.length?metrics.map(x=>'<div class="metric"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b><small>Live database count</small></div>').join(''):empty('No metrics are available for this role.');
 $('#coverage').textContent='Source coverage: '+JSON.stringify(d.source_coverage||{})+'\nHuman review required: '+String(d.human_review_required)+'\nSnapshot: '+date(d.generated_at);
}
async function loadPatients(){
 const rows=await api('/api/v1/patients');$('#patientsList').innerHTML=rows.map(p=>record(p.full_name+' · '+p.patient_number,'ID: '+p.id+' · Status: '+p.status,'',[ '<button class="button secondary" data-timeline="'+esc(p.id)+'">Open timeline</button>' ].join(''))).join('')||empty('No patient records found.');
}
async function loadTimeline(id){
 const d=await api('/api/v1/patients/'+encodeURIComponent(id)+'/timeline');$('#timelinePanel').hidden=false;
 $('#timelineTitle').textContent='Patient journey · '+(d.patient_number||id);
 $('#timelineList').innerHTML=(d.events||[]).map(e=>'<div class="timeline-event"><b>'+esc(e.label||e.type)+'</b><small>'+esc(date(e.at))+' · '+esc(e.status||e.type||'event')+'</small></div>').join('')||empty('No journey events yet.');
}
async function loadAppointments(){const rows=await api('/api/v1/appointments');$('#appointmentsList').innerHTML=rows.map(a=>record(a.department+' · '+a.visit_type,'Patient: '+a.patient_id+' · Doctor: '+a.doctor_subject+' · '+date(a.start_at),a.status)).join('')||empty('No appointments found.')}
async function loadHandovers(){
 const rows=await api('/api/v1/handovers');$('#handoversList').innerHTML=rows.map(h=>record('Patient '+h.patient_id,h.summary+' · Pending: '+h.pending_responsibilities+' · From '+h.from_staff_id+' to '+h.to_staff_id,h.status,h.status==='pending'&&(user.role==='Clinic_Admin'||h.to_staff_id===window.__mediflowStaffId)?'<button class="button primary" data-handover="'+esc(h.id)+'">Acknowledge</button>':'' )).join('')||empty('No handovers visible to this account.');
}
async function loadTasks(){
 const rows=await api('/api/v1/tasks');$('#tasksList').innerHTML=rows.map(t=>record(t.title,(t.description||'')+' · Owner: '+t.owner_staff_id+' · Due: '+date(t.due_at),t.status,t.status==='open'&&(user.role==='Clinic_Admin'||t.owner_staff_id===window.__mediflowStaffId)?'<button class="button secondary" data-task="'+esc(t.id)+'">Complete</button>':'' )).join('')||empty('No tasks visible to this account.');
}
async function loadWorkforce(){
 const [staff,shifts]=await Promise.all([api('/api/v1/workforce/staff'),api('/api/v1/workforce/shifts')]);
 $('#staffList').innerHTML='<h3>Active staff</h3>'+staff.map(s=>record(s.display_name,s.role+' · '+s.department,'')).join('');
 $('#shiftsList').innerHTML='<h3>Scheduled shifts</h3>'+shifts.map(s=>record(s.department+' · '+s.staff_id,date(s.starts_at)+' – '+date(s.ends_at),s.status)).join('')||empty('No shifts visible.');
}
async function loadPharmacy(){const rows=await api('/api/v1/pharmacy/items');$('#medicationsList').innerHTML=rows.map(m=>record(m.name+' · '+m.item_code,'Available: '+m.available_quantity+' '+m.unit+' · Reorder level: '+m.reorder_level,m.low_stock?'low_stock':'')).join('')||empty('No catalogue items visible to this role.')}
async function loadRecommendations(){
 const rows=await api('/api/v1/operations-assistant/recommendations');$('#recommendationsList').innerHTML=rows.map(r=>record(r.title,r.explanation+' · Proposed next step: '+r.proposed_action,r.status,r.status==='pending_review'?'<button class="button primary" data-rec="'+esc(r.id)+'" data-decision="accepted">Accept recommendation</button><button class="button secondary" data-rec="'+esc(r.id)+'" data-decision="deferred">Defer</button><button class="button secondary" data-rec="'+esc(r.id)+'" data-decision="rejected">Reject</button>':'')).join('')||empty('No operational recommendations. Generate a fresh review set when your role permits it.')}
async function submitForm(form,path,convert){
 const body=formObject(form);if(convert)convert(body);
 await api(path,{method:'POST',body:JSON.stringify(body)});form.reset();toast('Saved to the clinic database.');return true;
}
$('#loginForm').addEventListener('submit',async e=>{
 e.preventDefault();$('#loginError').textContent='';
 try{const result=await api('/auth/login',{method:'POST',body:JSON.stringify(formObject(e.currentTarget))});token=result.access_token;user=result.user;window.__mediflowStaffId=result.user.staff_id||null;showApp();setView('overview');}
 catch(err){$('#loginError').textContent=err.message}
});
$('#logout').addEventListener('click',()=>{token='';user=null;showAuth();toast('Signed out.');});
document.querySelectorAll('.navitem').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
$('#refreshOverview').onclick=()=>loadOverview().catch(e=>toast(e.message));
$('#refreshPatients').onclick=()=>loadPatients().catch(e=>toast(e.message));
$('#refreshAppointments').onclick=()=>loadAppointments().catch(e=>toast(e.message));
$('#refreshHandovers').onclick=()=>loadHandovers().catch(e=>toast(e.message));
$('#refreshTasks').onclick=()=>loadTasks().catch(e=>toast(e.message));
$('#refreshWorkforce').onclick=()=>loadWorkforce().catch(e=>toast(e.message));
$('#refreshPharmacy').onclick=()=>loadPharmacy().catch(e=>toast(e.message));
$('#patientForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/patients',b=>{if(!b.contact_number)delete b.contact_number});await loadPatients()}catch(x){toast(x.message)}};
$('#appointmentForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/appointments',b=>{b.start_at=when(b.start_at);b.end_at=when(b.end_at)});await loadAppointments()}catch(x){toast(x.message)}};
$('#handoverForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/handovers');await loadHandovers()}catch(x){toast(x.message)}};
$('#taskForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/tasks',b=>{if(b.due_at)b.due_at=when(b.due_at);else delete b.due_at;if(!b.patient_id)delete b.patient_id;if(!b.description)delete b.description});await loadTasks()}catch(x){toast(x.message)}};
$('#shiftForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/workforce/shifts',b=>{b.starts_at=when(b.starts_at);b.ends_at=when(b.ends_at)});await loadWorkforce()}catch(x){toast(x.message)}};
$('#checkIn').onclick=()=>attendance('check_in');$('#checkOut').onclick=()=>attendance('check_out');
async function attendance(type){try{await api('/api/v1/workforce/attendance',{method:'POST',body:JSON.stringify({event_type:type,occurred_at:new Date().toISOString(),note:'Recorded through MediFlow secure portal'})});toast('Attendance recorded.');await loadWorkforce()}catch(e){toast(e.message)}}
$('#medicationForm').onsubmit=async e=>{e.preventDefault();try{const b=formObject(e.currentTarget);b.reorder_level=Number(b.reorder_level);await submitForm(e.currentTarget,'/api/v1/pharmacy/items',x=>x.reorder_level=Number(x.reorder_level));await loadPharmacy()}catch(x){toast(x.message)}};
$('#generateInsights').onclick=async()=>{try{const d=await api('/api/v1/operations-assistant/insights',{method:'POST'});toast(d.count+' new review finding(s) created.');await loadRecommendations()}catch(e){toast(e.message)}};
document.addEventListener('click',async e=>{
 const timeline=e.target.closest('[data-timeline]');if(timeline){try{await loadTimeline(timeline.dataset.timeline)}catch(x){toast(x.message)}}
 const handover=e.target.closest('[data-handover]');if(handover){const note=prompt('Add a short acknowledgement note:');if(!note)return;try{await api('/api/v1/handovers/'+encodeURIComponent(handover.dataset.handover)+'/decision',{method:'POST',body:JSON.stringify({decision:'accepted',note})});toast('Handover acknowledged.');await loadHandovers()}catch(x){toast(x.message)}}
 const task=e.target.closest('[data-task]');if(task){const note=prompt('Completion note:');if(!note)return;try{await api('/api/v1/tasks/'+encodeURIComponent(task.dataset.task)+'/complete',{method:'POST',body:JSON.stringify({completion_note:note})});toast('Task completed.');await loadTasks()}catch(x){toast(x.message)}}
 const rec=e.target.closest('[data-rec]');if(rec){const rationale=prompt('Why are you recording this decision?');if(!rationale)return;try{await api('/api/v1/operations-assistant/recommendations/'+encodeURIComponent(rec.dataset.rec)+'/decision',{method:'POST',body:JSON.stringify({decision:rec.dataset.decision,rationale})});toast('Human review decision saved. No action was executed.');await loadRecommendations()}catch(x){toast(x.message)}}
});
if(!base){$('#setupNotice').hidden=false;$('#loginPanel').hidden=true}else{showAuth()}
})();