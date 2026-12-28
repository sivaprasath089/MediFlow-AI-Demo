const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1365, height: 900 } });
    const page = await context.newPage();
    const calls = [];
    await page.route("**/config.js", route => route.fulfill({
      status: 200, contentType: "application/javascript",
      body: 'window.MEDIFLOW_CONFIG = Object.freeze({apiBaseUrl:"https://api.test"});'
    }));
    await page.route("https://api.test/**", async route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      const method = request.method(), body = request.postDataJSON?.() || {};
      calls.push({path, method, body, authorization: request.headers().authorization || ""});
      let data = {};
      if (path === "/auth/login") data = {access_token:"synthetic-test-token",token_type:"bearer",expires_in:1800,user:{staff_id:"staff-1",display_name:"Test Admin",role:"Clinic_Admin",clinic_id:"clinic-1"}};
      else if (path === "/api/v1/command-center") data = {role:"Clinic_Admin",generated_at:"2026-12-28T10:00:00Z",source_coverage:{patient_flow:true},patient_flow:{appointments_today:4,arrivals_today:2,open_tasks:3,pending_handovers:1},workforce:{active_staff:8,scheduled_shifts:5},human_review_required:true};
      else if (path === "/api/v1/patients" && method === "GET") data = [{id:"patient-1",patient_number:"SYN-001",full_name:"Synthetic Patient",status:"active"}];
      else if (path === "/api/v1/patients" && method === "POST") data = {id:"patient-2",patient_number:body.patient_number,full_name:body.full_name,status:"active"};
      else if (path === "/api/v1/patients/patient-1/timeline") data = {patient_id:"patient-1",patient_number:"SYN-001",events:[{type:"registration",label:"Patient registered",at:"2026-12-28T08:00:00Z",status:"active"},{type:"appointment",label:"Appointment booked",at:"2026-12-28T09:00:00Z",status:"booked"}]};
      else if (path === "/api/v1/appointments" && method === "GET") data = [{id:"appt-1",patient_id:"patient-1",department:"General",doctor_subject:"local:doctor@example.test",visit_type:"consultation",start_at:"2026-12-29T08:00:00Z",status:"booked"}];
      else if (path === "/api/v1/handovers") data = [{id:"handover-1",patient_id:"patient-1",from_staff_id:"staff-2",to_staff_id:"staff-1",summary:"Synthetic handover",pending_responsibilities:"Review the follow-up",status:"pending"}];
      else if (path === "/api/v1/tasks") data = [{id:"task-1",title:"Synthetic follow-up",owner_staff_id:"staff-1",status:"open",due_at:"2026-12-29T08:00:00Z"}];
      else if (path === "/api/v1/workforce/staff") data = [{id:"staff-1",display_name:"Test Admin",role:"Clinic_Admin",department:"Administration"}];
      else if (path === "/api/v1/workforce/shifts") data = [{id:"shift-1",staff_id:"staff-1",department:"Administration",starts_at:"2026-12-29T08:00:00Z",ends_at:"2026-12-29T16:00:00Z",status:"scheduled"}];
      else if (path === "/api/v1/pharmacy/items") data = [{id:"med-1",item_code:"MED-1",name:"Synthetic saline",unit:"bottle",available_quantity:10,reorder_level:2,low_stock:false}];
      else if (path === "/api/v1/operations-assistant/recommendations") data = [{id:"rec-1",title:"Review pending work",explanation:"Synthetic review item",proposed_action:"Review task owner",status:"pending_review"}];
      else if (path === "/api/v1/operations-assistant/insights") data = {count:1,created:[]};
      else data = {id:"created-1",status:"accepted",executed:false};
      await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(data)});
    });
    await page.goto("http://127.0.0.1:4173/portal.html",{waitUntil:"networkidle"});
    await page.locator("#loginPanel").waitFor({state:"visible"});
    await page.locator('[name="email"]').fill("admin@example.test");
    await page.locator('[name="password"]').fill("Synthetic-test-password");
    await page.locator("#loginForm button").click();
    await page.locator("#appPanel").waitFor({state:"visible"});
    await page.locator("#metrics").getByText("4").waitFor({state:"visible"});
    await page.locator('[data-view="patients"]').click();
    await page.locator("#patientsList").getByText("Synthetic Patient").waitFor({state:"visible"});
    await page.locator('[data-timeline="patient-1"]').click();
    await page.locator("#timelineList").getByText("Patient registered").waitFor({state:"visible"});
    await page.locator('[data-view="appointments"]').click();
    await page.locator("#appointmentsList").getByText("General").waitFor({state:"visible"});
    await page.locator('[data-view="handovers"]').click();
    await page.locator("#handoversList").getByText("Synthetic handover").waitFor({state:"visible"});
    page.once("dialog", dialog => dialog.accept("Acknowledged by synthetic reviewer"));
    await page.locator('[data-handover="handover-1"]').click();
    await page.locator('[data-view="tasks"]').click();
    await page.locator("#tasksList").getByText("Synthetic follow-up").waitFor({state:"visible"});
    page.once("dialog", dialog => dialog.accept("Synthetic task completed"));
    await page.locator('[data-task="task-1"]').click();
    await page.locator('[data-view="workforce"]').click();
    await page.locator("#staffList").getByText("Test Admin").waitFor({state:"visible"});
    await page.locator('[data-view="pharmacy"]').click();
    await page.locator("#medicationsList").getByText("Synthetic saline").waitFor({state:"visible"});
    await page.locator('[data-view="assistant"]').click();
    await page.locator("#recommendationsList").getByText("Review pending work").waitFor({state:"visible"});
    assert.ok(calls.some(x=>x.path==="/api/v1/command-center" && x.authorization==="Bearer synthetic-test-token"));
    assert.ok(calls.some(x=>x.path==="/api/v1/patients/patient-1/timeline"));
    assert.ok(calls.some(x=>x.path==="/api/v1/handovers/handover-1/decision" && x.method==="POST"));
    assert.ok(calls.some(x=>x.path==="/api/v1/tasks/task-1/complete" && x.method==="POST"));
    await page.reload({waitUntil:"networkidle"});
    await page.locator("#loginPanel").waitFor({state:"visible"});
    assert.equal(await page.evaluate(()=>sessionStorage.length+localStorage.length),0,"auth token must not be persisted in browser storage");
    console.log(JSON.stringify({result:"passed",verified:["login and bearer auth","role-derived Command Center","patient directory and timeline","appointments","handover acknowledgement","task completion","workforce","pharmacy","Operations Assistant review queue","memory-only token and logout on reload"]},null,2));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exit(1);});
