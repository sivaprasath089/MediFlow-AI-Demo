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
 const role=user.role, clinical=['Clinic_Admin','Doctor','Nurse'], front=['Clinic_Admin','Reception'];
 const pharmacy=['Clinic_Admin','Pharmacy','Store_Officer'], assistant=['Clinic_Admin','HR','Store_Officer','Pharmacy','Reception'];
 $('#patientForm').hidden=!['Clinic_Admin','Reception'].includes(role);
 $('#arrivalWorkspace').hidden=!['Clinic_Admin','Doctor','Nurse','Reception'].includes(role);
 $('#encounterForm').hidden=!['Clinic_Admin','Doctor'].includes(role);
 $('#medicationOrderForm').hidden=role!=='Doctor';
 $('#appointmentForm').hidden=!['Clinic_Admin','Doctor','Reception'].includes(role);
 $('#handoverForm').hidden=!clinical.includes(role);
 $('#taskForm').hidden=!(clinical.includes(role)||front.includes(role));
 $('#shiftForm').hidden=!['Clinic_Admin','HR'].includes(role);
 $('#pharmacyActions').hidden=!pharmacy.includes(role);
 $('#medicationForm').hidden=!pharmacy.includes(role);
 $('#issueForm').hidden=!['Clinic_Admin','Pharmacy'].includes(role);
 $('#generateInsights').hidden=!assistant.includes(role);
 const allowed={overview:true,patients:['Clinic_Admin','Doctor','Nurse','Reception','Billing'].includes(role),appointments:['Clinic_Admin','Doctor','Nurse','Reception'].includes(role),handovers:clinical.includes(role),tasks:clinical.includes(role)||front.includes(role),workforce:['Clinic_Admin','HR','Doctor','Nurse'].includes(role),pharmacy:pharmacy.includes(role)||['Doctor','Nurse'].includes(role),finance:['Clinic_Admin','Billing'].includes(role),governance:['Clinic_Admin','HR'].includes(role),assistant:assistant.includes(role)};
 document.querySelectorAll('.navitem').forEach(item=>{item.hidden=!allowed[item.dataset.view]});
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
 const loaders={overview:loadOverview,patients:loadPatients,appointments:loadAppointments,handovers:loadHandovers,tasks:loadTasks,workforce:loadWorkforce,pharmacy:loadPharmacy,finance:()=>renderReadiness('finance'),governance:()=>renderReadiness('governance'),assistant:loadRecommendations};
 loaders[view]?.().catch(e=>toast(e.message));
}
async function loadOverview(){
 const d=await api('/api/v1/command-center');const metrics=[];
 Object.entries(d).forEach(([domain,values])=>{if(values&&typeof values==='object'&&!Array.isArray(values)){Object.entries(values).forEach(([k,v])=>{if(typeof v==='number')metrics.push([domain+' · '+k.replaceAll('_',' '),v])})}});
 $('#metrics').innerHTML=metrics.length?metrics.map(x=>'<div class="metric"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b><small>Live database count</small></div>').join(''):empty('No metrics are available for this role.');
 $('#coverage').textContent='Source coverage: '+JSON.stringify(d.source_coverage||{})+'\nHuman review required: '+String(d.human_review_required)+'\nSnapshot: '+date(d.generated_at);
}
async function loadPatients(){
 const rows=await api('/api/v1/patients');$('#patientsList').innerHTML=rows.map(p=>record(p.full_name+' · '+p.patient_number,'ID: '+p.id+' · Status: '+p.status,'','<button class="button secondary" data-timeline="'+esc(p.id)+'">Open timeline</button>')).join('')||empty('No patient records found.');
 if(['Clinic_Admin','Doctor','Nurse','Reception'].includes(user.role)){
  const arrivals=await api('/api/v1/arrivals');$('#arrivalsList').innerHTML=arrivals.map(a=>record('Arrival · '+a.patient_id,a.arrival_reason+' · '+date(a.arrived_at),a.status)).join('')||empty('No arrivals recorded.');
 }
 if(['Clinic_Admin','Doctor','Nurse'].includes(user.role)){
  const encounters=await api('/api/v1/encounters');$('#encountersList').innerHTML=encounters.map(x=>record('Encounter · '+x.patient_id,(x.note||'')+' · Assessment: '+(x.assessment||'—')+' · Plan: '+(x.plan||'—'),x.status,(user.role==='Clinic_Admin'||(user.role==='Doctor'&&x.author_staff_id===user.staff_id))?(x.status==='draft'?'<button class="button primary" data-sign="'+esc(x.id)+'">Sign encounter</button>':'<button class="button secondary" data-amend="'+esc(x.id)+'">Add amendment</button>'):'' )).join('')||empty('No clinical encounters yet.');
  const orders=await api('/api/v1/medication-orders');$('#medOrdersList').innerHTML=orders.map(o=>record('Medication order · '+o.item_id,'Patient: '+o.patient_id+' · '+o.dose+' · '+o.route+' · '+o.frequency+' · '+o.duration+' · Qty '+o.quantity_prescribed+' · Dispensed '+o.quantity_dispensed,o.status,user.role==='Doctor'&&o.status==='draft'&&o.prescribed_by===user.staff_id?'<button class="button primary" data-medorder-sign="'+esc(o.id)+'">Sign medication order</button>':'')).join('')||empty('No medication orders.');
 }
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
 const [staff,shifts,attendance]=await Promise.all([api('/api/v1/workforce/staff'),api('/api/v1/workforce/shifts'),api('/api/v1/workforce/attendance')]);
 const names=new Map(staff.map(s=>[s.id,s.display_name]));
 const selector=$('#shiftStaff');
 if(selector){const selected=selector.value;selector.innerHTML='<option value="">Select staff member</option>'+staff.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.display_name)+' · '+esc(s.role)+' · '+esc(s.department)+'</option>').join('');if(staff.some(s=>s.id===selected))selector.value=selected;}
 $('#staffList').innerHTML='<h3>Visible staff directory</h3>'+staff.map(s=>record(s.display_name,s.role+' · '+s.department,'')).join('')||empty('No staff records are visible to this role.');
 $('#shiftsList').innerHTML='<h3>Shift schedule</h3>'+shifts.map(s=>record(names.get(s.staff_id)||s.staff_id,s.department+' · '+date(s.starts_at)+' – '+date(s.ends_at),s.status,['Clinic_Admin','HR'].includes(user.role)&&s.status==='scheduled'?'<button class="button secondary" data-cancel-shift="'+esc(s.id)+'">Cancel shift</button>':'' )).join('')||empty('No shifts visible.');
 $('#attendanceList').innerHTML='<h3>Attendance history</h3>'+attendance.map(a=>record(names.get(a.staff_id)||a.staff_id,a.event_type.replaceAll('_',' ')+' · '+date(a.occurred_at)+(a.note?' · '+a.note:''),a.event_type)).join('')||empty('No attendance events visible.');
}
async function loadPharmacy(){
 const rows=await api('/api/v1/pharmacy/items');$('#medicationsList').innerHTML=rows.map(m=>record(m.name+' · '+m.item_code,'ID: '+m.id+' · Available: '+m.available_quantity+' '+m.unit+' · Reorder level: '+m.reorder_level,m.low_stock?'low_stock':'')).join('')||empty('No catalogue items visible to this role.');
 if(['Clinic_Admin','Pharmacy','Store_Officer'].includes(user.role)){
  const sets=await Promise.all(rows.map(m=>api('/api/v1/pharmacy/items/'+encodeURIComponent(m.id)+'/batches')));
  const batches=sets.flat();$('#batchesList').innerHTML=batches.map(b=>record('Batch '+b.batch_number,'Item: '+b.item_id+' · Expires: '+date(b.expiry_date)+' · Available: '+b.quantity_available+' / '+b.quantity_received,b.status,['available'].includes(b.status)?'<button class="button secondary" data-restrict="'+esc(b.id)+'" data-restriction="quarantined">Quarantine</button><button class="button secondary" data-restrict="'+esc(b.id)+'" data-restriction="recalled">Recall</button>':'')).join('')||empty('No stock batches received.');
  const requests=await api('/api/v1/pharmacy/replenishments');$('#replenishmentsList').innerHTML=requests.map(r=>record('Replenishment · '+r.item_name,r.item_code+' · Qty '+r.requested_quantity+' · '+r.reason,r.status,(user.role==='Clinic_Admin'||user.role==='Store_Officer')&&r.status==='pending'&&r.requested_by!==user.staff_id?'<button class="button primary" data-replenishment="'+esc(r.id)+'" data-decision="approved">Approve</button><button class="button secondary" data-replenishment="'+esc(r.id)+'" data-decision="rejected">Reject</button>':'')).join('')||empty('No replenishment requests.');
  if(['Clinic_Admin','Pharmacy'].includes(user.role)){const orders=await api('/api/v1/medication-orders');$('#medicationsList').insertAdjacentHTML('beforeend','<h3>Signed medication orders for dispensing</h3>'+orders.map(o=>record('Order '+o.id,'Patient: '+o.patient_id+' · Item: '+o.item_id+' · '+o.dose+' · Remaining: '+o.quantity_remaining,o.status)).join(''))}
 }
}
function renderReadiness(view){const el=$('#view-'+view);if(!el)return;el.querySelectorAll('.readiness-grid .panel').forEach(card=>card.setAttribute('data-readiness','unavailable'));el.setAttribute('data-live-data','false')}
async function loadRecommendations(){
 const rows=await api('/api/v1/operations-assistant/recommendations');$('#recommendationsList').innerHTML=rows.map(r=>record(r.title,r.explanation+' · Proposed next step: '+r.proposed_action,r.status,r.status==='pending_review'?'<button class="button primary" data-rec="'+esc(r.id)+'" data-decision="accepted">Accept recommendation</button><button class="button secondary" data-rec="'+esc(r.id)+'" data-decision="deferred">Defer</button><button class="button secondary" data-rec="'+esc(r.id)+'" data-decision="rejected">Reject</button>':'')).join('')||empty('No operational recommendations. Generate a fresh review set when your role permits it.')}
async function submitForm(form,path,convert){
 const body=formObject(form);if(convert)convert(body);
 await api(path,{method:'POST',body:JSON.stringify(body)});form.reset();toast('Saved to the clinic database.');return true;
}
$('#loginForm').addEventListener('submit',async e=>{
 e.preventDefault();$('#loginError').textContent='';
 try{const result=await api('/auth/login',{method:'POST',body:JSON.stringify(formObject(e.currentTarget))});token=result.access_token;user=await api('/auth/me');window.__mediflowStaffId=user.staff_id||null;showApp();setView('overview');}
 catch(err){$('#loginError').textContent=err.message}
});
$('#logout').addEventListener('click',async()=>{try{if(token)await api('/auth/logout',{method:'POST'})}catch(e){/* Always clear the local credential, even if the API is unreachable. */}finally{token='';user=null;window.__mediflowStaffId=null;showAuth();toast('Signed out.');}});
document.querySelectorAll('.navitem').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
$('#refreshOverview').onclick=()=>loadOverview().catch(e=>toast(e.message));
$('#refreshPatients').onclick=()=>loadPatients().catch(e=>toast(e.message));
$('#refreshAppointments').onclick=()=>loadAppointments().catch(e=>toast(e.message));
$('#refreshHandovers').onclick=()=>loadHandovers().catch(e=>toast(e.message));
$('#refreshTasks').onclick=()=>loadTasks().catch(e=>toast(e.message));
$('#refreshWorkforce').onclick=()=>loadWorkforce().catch(e=>toast(e.message));
$('#refreshPharmacy').onclick=()=>loadPharmacy().catch(e=>toast(e.message));
$('#patientForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/patients',b=>{if(!b.contact_number)delete b.contact_number});await loadPatients()}catch(x){toast(x.message)}};
$('#arrivalForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/arrivals',b=>{if(!b.appointment_id)delete b.appointment_id;if(!b.notes)delete b.notes});await loadPatients()}catch(x){toast(x.message)}};
$('#encounterForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/encounters',b=>{if(!b.appointment_id)delete b.appointment_id;if(!b.assessment)delete b.assessment;if(!b.plan)delete b.plan});await loadPatients()}catch(x){toast(x.message)}};
$('#appointmentForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/appointments',b=>{b.start_at=when(b.start_at);b.end_at=when(b.end_at)});await loadAppointments()}catch(x){toast(x.message)}};
$('#handoverForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/handovers');await loadHandovers()}catch(x){toast(x.message)}};
$('#taskForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/tasks',b=>{if(b.due_at)b.due_at=when(b.due_at);else delete b.due_at;if(!b.patient_id)delete b.patient_id;if(!b.description)delete b.description});await loadTasks()}catch(x){toast(x.message)}};
$('#shiftForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/workforce/shifts',b=>{b.starts_at=when(b.starts_at);b.ends_at=when(b.ends_at)});await loadWorkforce()}catch(x){toast(x.message)}};
$('#shiftStaff').addEventListener('change',()=>{const option=$('#shiftStaff').selectedOptions[0];const department=option?.textContent.split(' · ').slice(-1)[0]||'';$('#shiftDepartment').value=department});
$('#checkIn').onclick=()=>attendance('check_in');$('#checkOut').onclick=()=>attendance('check_out');
async function attendance(type){try{await api('/api/v1/workforce/attendance',{method:'POST',body:JSON.stringify({event_type:type,occurred_at:new Date().toISOString(),note:'Recorded through MediFlow secure portal'})});toast('Attendance recorded.');await loadWorkforce()}catch(e){toast(e.message)}}
$('#medicationForm').onsubmit=async e=>{e.preventDefault();try{const b=formObject(e.currentTarget);b.reorder_level=Number(b.reorder_level);await submitForm(e.currentTarget,'/api/v1/pharmacy/items',x=>x.reorder_level=Number(x.reorder_level));await loadPharmacy()}catch(x){toast(x.message)}};
$('#batchForm').onsubmit=async e=>{e.preventDefault();try{const b=formObject(e.currentTarget);const id=b.item_id;delete b.item_id;b.quantity=Number(b.quantity);b.expiry_date=new Date(b.expiry_date+'T23:59:59Z').toISOString();await submitForm(e.currentTarget,'/api/v1/pharmacy/items/'+encodeURIComponent(id)+'/batches',x=>{x.quantity=Number(x.quantity);x.expiry_date=b.expiry_date});await loadPharmacy()}catch(x){toast(x.message)}};
$('#issueForm').onsubmit=async e=>{e.preventDefault();try{const b=formObject(e.currentTarget);const id=b.item_id;delete b.item_id;b.quantity=Number(b.quantity);await submitForm(e.currentTarget,'/api/v1/pharmacy/items/'+encodeURIComponent(id)+'/issue',x=>x.quantity=Number(x.quantity));await loadPharmacy()}catch(x){toast(x.message)}};
$('#medicationOrderForm').onsubmit=async e=>{e.preventDefault();try{await submitForm(e.currentTarget,'/api/v1/medication-orders',b=>b.quantity_prescribed=Number(b.quantity_prescribed));await loadPatients()}catch(x){toast(x.message)}};
$('#replenishmentForm').onsubmit=async e=>{e.preventDefault();try{const b=formObject(e.currentTarget);b.quantity=Number(b.quantity);await submitForm(e.currentTarget,'/api/v1/pharmacy/replenishments',x=>x.quantity=Number(x.quantity));await loadPharmacy()}catch(x){toast(x.message)}};

$('#generateInsights').onclick=async()=>{try{const d=await api('/api/v1/operations-assistant/insights',{method:'POST'});toast(d.count+' new review finding(s) created.');await loadRecommendations()}catch(e){toast(e.message)}};
document.addEventListener('click',async e=>{
 const timeline=e.target.closest('[data-timeline]');if(timeline){try{await loadTimeline(timeline.dataset.timeline)}catch(x){toast(x.message)}}
 const cancelShift=e.target.closest('[data-cancel-shift]');if(cancelShift){if(!confirm('Cancel this scheduled shift? This cannot be undone.'))return;try{await api('/api/v1/workforce/shifts/'+encodeURIComponent(cancelShift.dataset.cancelShift)+'/cancel',{method:'POST'});toast('Shift cancelled and audited.');await loadWorkforce()}catch(x){toast(x.message)}}
 const handover=e.target.closest('[data-handover]');if(handover){const note=prompt('Add a short acknowledgement note:');if(!note)return;try{await api('/api/v1/handovers/'+encodeURIComponent(handover.dataset.handover)+'/decision',{method:'POST',body:JSON.stringify({decision:'accepted',note})});toast('Handover acknowledged.');await loadHandovers()}catch(x){toast(x.message)}}
 const task=e.target.closest('[data-task]');if(task){const note=prompt('Completion note:');if(!note)return;try{await api('/api/v1/tasks/'+encodeURIComponent(task.dataset.task)+'/complete',{method:'POST',body:JSON.stringify({completion_note:note})});toast('Task completed.');await loadTasks()}catch(x){toast(x.message)}}
 const medsign=e.target.closest('[data-medorder-sign]');if(medsign){if(!confirm('Sign this medication order? Pharmacy dispensing will be limited to this signed quantity and item.'))return;try{await api('/api/v1/medication-orders/'+encodeURIComponent(medsign.dataset.medorderSign)+'/sign',{method:'POST',body:'{}'});toast('Medication order signed.');await loadPatients()}catch(x){toast(x.message)}}
 const sign=e.target.closest('[data-sign]');if(sign){if(!confirm('Sign this clinical encounter? The signed record becomes immutable; corrections must be appended as amendments.'))return;try{await api('/api/v1/encounters/'+encodeURIComponent(sign.dataset.sign)+'/sign',{method:'POST',body:'{}'});toast('Encounter signed and locked.');await loadPatients()}catch(x){toast(x.message)}}
 const amend=e.target.closest('[data-amend]');if(amend){const reason=prompt('Reason for amendment:');if(!reason)return;const amendment_text=prompt('Append the amendment text:');if(!amendment_text)return;try{await api('/api/v1/encounters/'+encodeURIComponent(amend.dataset.amend)+'/amendments',{method:'POST',body:JSON.stringify({reason,amendment_text})});toast('Amendment appended; original signed note remains unchanged.');await loadPatients()}catch(x){toast(x.message)}}
 const restrict=e.target.closest('[data-restrict]');if(restrict){const note=prompt('Reason for restricting this batch:');if(!note)return;try{await api('/api/v1/pharmacy/batches/'+encodeURIComponent(restrict.dataset.restrict)+'/restrict',{method:'POST',body:JSON.stringify({decision:restrict.dataset.restriction,note})});toast('Batch restricted.');await loadPharmacy()}catch(x){toast(x.message)}}
 const replenishment=e.target.closest('[data-replenishment]');if(replenishment){const note=prompt('Record the independent approval/rejection rationale:');if(!note)return;try{await api('/api/v1/pharmacy/replenishments/'+encodeURIComponent(replenishment.dataset.replenishment)+'/decision',{method:'POST',body:JSON.stringify({decision:replenishment.dataset.decision,note})});toast('Replenishment decision saved.');await loadPharmacy()}catch(x){toast(x.message)}}
 const rec=e.target.closest('[data-rec]');if(rec){const rationale=prompt('Why are you recording this decision?');if(!rationale)return;try{await api('/api/v1/operations-assistant/recommendations/'+encodeURIComponent(rec.dataset.rec)+'/decision',{method:'POST',body:JSON.stringify({decision:rec.dataset.decision,rationale})});toast('Human review decision saved. No action was executed.');await loadRecommendations()}catch(x){toast(x.message)}}
});
if(!base){$('#setupNotice').hidden=false;$('#loginPanel').hidden=true}else{showAuth()}
})();