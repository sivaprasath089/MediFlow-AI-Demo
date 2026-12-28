const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1365,height:900}});
  const errors=[],consoleErrors=[],failedRequests=[];
  page.on("pageerror",e=>errors.push(e.stack||e.message));
  page.on("console",m=>{if(m.type()==="error")consoleErrors.push(m.text())});
  page.on("requestfailed",r=>failedRequests.push({url:r.url(),error:r.failure()?.errorText}));
  const workspaceScript=page.waitForResponse(r=>r.url().endsWith("/workspace.js"),{timeout:10000}).catch(()=>null);
  await page.goto("http://127.0.0.1:4173/workspace.html",{waitUntil:"networkidle"});
  await page.getByRole("heading",{name:"Command Center"}).waitFor();
  await page.locator('[data-nav="patients"]').click();
  await page.locator('.workflow-panel').getByText('SPECIALIST WORKFLOW').waitFor();
  assert.ok(await page.locator('.workflow-stages span').count() >= 4, 'specialist lifecycle stages should render');
  await page.locator('[data-nav="clinical"]').click();
  assert.ok((await page.locator('.workflow-guard').innerText()).includes('authorized human'), 'clinical workflow safety note should render');
  await page.locator('[data-nav="payments"]').click();
  assert.ok((await page.locator('.workflow-guard').innerText()).includes('payment verification'), 'payment workflow safety note should render');
  await page.locator('[data-nav="assistant"]').click();
  await page.locator('[data-prompt]').first().click();
  assert.ok((await page.locator('#assistantPrompt').inputValue()).length > 0, 'assistant prompt shortcut should populate input');

  await page.waitForTimeout(500);
  const scriptResponse=await workspaceScript;
  const diagnostics=await page.evaluate(()=>({
   readyState:document.readyState,
   scriptTags:[...document.scripts].map(s=>({src:s.src,defer:s.defer})),
   navCount:document.querySelectorAll("[data-nav]").length,
   navigationExists:!!document.querySelector("#navigation"),
   title:document.querySelector("#pageTitle")?.textContent,
   bodyText:document.body.innerText.slice(0,500)
  }));
  const destinations=await page.locator("[data-nav]").count();
  const navIds=await page.locator("[data-nav]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-nav")));
  if(!scriptResponse||!scriptResponse.ok()||destinations<20||errors.length){
   console.error("Workspace startup diagnostic",JSON.stringify({scriptStatus:scriptResponse?.status()??null,diagnostics,destinations,navIds,errors,consoleErrors,failedRequests}));
  }
  assert.ok(scriptResponse?.ok(),"workspace.js did not load successfully; status="+(scriptResponse?.status()??"no response"));
  assert.ok(destinations>=20,"Expected broad role-appropriate module navigation; found "+destinations+": "+navIds.join(", "));
  assert.match(await page.locator(".demo-banner").innerText(),/fictional/i);
  // Visit every administrator workspace to catch module-specific render failures.
  for(const id of navIds){
   await page.locator(`[data-nav="${id}"]`).first().click();
   await page.locator("#pageTitle").waitFor();
  }
  await page.locator('[data-nav="patients"]').click();
  await page.locator("#createBtn").click();
  await page.locator("#f0").fill("SYN-TEST-100");
  await page.locator("#f1").fill("Synthetic QA Patient");
  await page.locator("#f2").fill("30");
  await page.locator("#f3").fill("9000000099");
  await page.locator("#f4").fill("Active");
  await page.getByRole("button",{name:"Save record"}).click();
  await page.waitForTimeout(150);
  const createDiagnostics=await page.evaluate(()=>({
   activeTitle:document.querySelector("#pageTitle")?.textContent,
   modalHidden:document.querySelector("#modalLayer")?.hidden,
   rows:document.querySelectorAll("#viewRoot tbody tr").length,
   viewText:document.querySelector("#viewRoot")?.innerText.slice(0,1200),
   saved:localStorage.getItem("mediflow_complete_workspace_demo_v1")
  }));
  assert.ok(await page.getByText("Synthetic QA Patient").count()>0,
   "Patient create did not render. Diagnostics: "+JSON.stringify(createDiagnostics)+" Runtime errors: "+errors.join(" | "));
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("mediflow_complete_workspace_demo_v1")).events[0].title),"Record created","new patient submission must create a new record, not edit the first seeded row");
  await page.reload();await page.locator('[data-nav="patients"]').click();
  await page.getByText("Synthetic QA Patient").waitFor();
  // Filtering must preserve the source row index when editing a filtered result.
  await page.locator("#tableSearch").fill("SYN-001");
  await page.locator('[data-edit="1"]').click();
  await page.locator("#f1").fill("Aarav Kumar Updated");
  await page.getByRole("button",{name:"Save record"}).click();
  await page.getByText("Aarav Kumar Updated").waitFor();
  await page.locator("#tableSearch").fill("");
  assert.equal(await page.getByText("Synthetic QA Patient").count(),1,"editing a filtered row must not overwrite another patient");
  // Status filtering is a real filter, not a decorative select.
  await page.locator("#statusFilter").selectOption("Follow-up");
  assert.equal(await page.locator("tbody tr").count(),1,"status filter should return only matching records");
  await page.locator("#statusFilter").selectOption("");
  // Global module search is available from the Command Center.
  await page.locator('[data-nav="command"]').click();
  // Search results should navigate, not accidentally open a create form.
  await page.locator("#globalSearch").fill("patients");
  await page.locator(".module-card[data-nav='patients']").click();
  assert.equal(await page.locator("#modalLayer").evaluate(el=>el.hidden),true,"search navigation must not open a create dialog");
  assert.equal(await page.locator("#globalSearch").inputValue(),"","navigation should clear the global search field");
  await page.locator('[data-nav="settings"]').click();
  await page.locator("#clinicName").fill("MediFlow QA Clinic");
  await page.locator("#timezone").selectOption("UTC");
  await page.locator("#notifications").selectOption("Muted");
  await page.locator("#defaultWorkspace").selectOption("patients");
  await page.locator("#saveSettings").click();
  await page.reload();
  assert.equal(await page.locator("#pageTitle").innerText(),"Patients","saved default workspace should open on the next visit");
  await page.locator('[data-nav="settings"]').click();
  assert.equal(await page.locator("#clinicName").inputValue(),"MediFlow QA Clinic","clinic settings should persist");
  assert.equal(await page.locator("#timezone").inputValue(),"UTC","timezone preference should persist");
  assert.equal(await page.locator("#notifications").inputValue(),"Muted","notification preference should persist");
  assert.equal(await page.locator("#defaultWorkspace").inputValue(),"patients","default workspace should persist");
  await page.evaluate(()=>localStorage.setItem("mediflow_complete_workspace_demo_v1",JSON.stringify({records:{patients:null},events:null,theme:"light"})));
  await page.reload();await page.locator('[data-nav="command"]').waitFor();
  assert.ok(await page.locator("body").evaluate(el=>el.classList.contains("light")),"corrupt local data should recover without losing the theme");
  await page.locator('[data-nav="patients"]').click();
  assert.ok(await page.locator("tbody tr").count()>=3,"corrupt record collections should recover to safe demo defaults");
  await page.locator("#themeBtn").click();assert.equal(await page.locator("body").evaluate(el=>el.classList.contains("light")),false,"theme toggle should switch the recovered light theme to dark");
  await page.locator("#userBtn").click();await page.getByText("Viewing Doctor demo workspace.").waitFor();
  assert.ok(await page.locator('[data-nav="patients"]').count()>0);
  await page.setViewportSize({width:390,height:844});
  await page.locator("#menuBtn").click();assert.ok(await page.locator("#sidebar").evaluate(el=>el.classList.contains("open")));
  await page.locator('[data-nav="appointments"]').click();assert.equal(await page.locator("#sidebar").evaluate(el=>el.classList.contains("open")),false);
  assert.deepEqual(errors,[]);
  console.log("Full workspace smoke tests passed: modules, local CRUD persistence, role navigation, theme, mobile drawer, no runtime errors.");
 }finally{await browser.close()}
})();