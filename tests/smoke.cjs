const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: true, acceptDownloads: true });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push("pageerror: "+error.message));
    page.on("console", message => { if (message.type() === "error") errors.push("console: "+message.text()); });
    await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
    await page.locator("#mf-analytics-consent").waitFor({ state: "visible", timeout: 5000 });
    await page.locator('#mf-analytics-consent [data-choice="decline"]').click();
    assert.equal(await page.evaluate(() => localStorage.getItem("mediflow_demo_analytics_consent_v1")), "decline",
      "analytics decline must be saved before any tracking starts");
    assert.equal(await page.evaluate(() => typeof window.posthog), "undefined",
      "PostHog must not initialize when analytics consent is declined");
    await page.waitForTimeout(300);

    const expected = [
      ["#patientRows tr", 5, "patient records"],
      ["#employeeRows tr", 5, "employee records"],
      ["#stockRows tr", 6, "inventory records"],
      ["#equipmentRows tr", 5, "equipment records"],
      ["#supplierRows tr", 3, "supplier records"],
      ["#requisitionRows tr", 2, "purchase requisitions"],
      ["#arrivalRows tr", 2, "arrival records"],
      ["#invoiceRows tr", 2, "invoice records"],
      ["#tariffRows tr", 4, "tariff records"],
      ["#ledgerRows tr", 3, "event ledger records"]
    ];
    for (const [selector, minimum, label] of expected) {
      const count = await page.locator(selector).count();
      assert.ok(count >= minimum, `Expected at least ${minimum} ${label}; received ${count}. Runtime diagnostics: ${errors.join(" | ") || "none captured"}`);
    }

    const appointmentRows = await page.locator("#appointmentRows tr").count();
    assert.equal(Number(await page.locator("#dashboardAppointments").innerText()), appointmentRows,
      "Command Center appointment total should reflect the actual demo schedule");
    const collectionsText = await page.locator("#dashboardCollections").innerText();
    assert.match(collectionsText, /₹[0-9,]+/, "Command Center collections metric should render a demo currency total");

    for (const view of ["overview","patients","journey","appointments","tasks","billing","arrival","employees","inventory","equipment","procurement","analytics","access","ledger","reviews"]) {
      await page.locator(`[data-view="${view}"]`).click();
      await assert.doesNotReject(() => page.locator(`#${view}.active`).waitFor({ state: "visible", timeout: 3000 }));
    }

    // Hospital analytics must derive its snapshot from the demo records and export CSV.
    await page.locator('[data-view="analytics"]').click();
    await page.locator("#analytics.active").waitFor({ state: "visible" });
    assert.equal(await page.locator("#analyticsMetrics .metric").count(), 4, "analytics should render four headline metrics");
    assert.equal(await page.locator("#analyticsAppointments .analytics-bar-row").count(), 3, "appointment status chart should show all three workflow states");
    await page.locator("#analyticsBilling").getByText("Outstanding balance").waitFor({ state: "visible" });
    assert.ok(await page.locator("#analyticsSignals .analytics-signal").count() >= 7, "analytics should surface operational review queues");
    await page.evaluate(() => {
      window.__capturedAnalyticsDownload = null;
      window.__originalAnchorClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        window.__capturedAnalyticsDownload = { filename: this.download, href: this.href };
      };
    });
    await page.locator("#exportAnalytics").click();
    const analyticsExport = await page.evaluate(() => {
      HTMLAnchorElement.prototype.click = window.__originalAnchorClick;
      const captured = window.__capturedAnalyticsDownload;
      if (!captured) return null;
      const csv = captured.href.startsWith("data:")
        ? decodeURIComponent(captured.href.slice(captured.href.indexOf(",") + 1))
        : "";
      return { filename: captured.filename, csv };
    });
    assert.ok(analyticsExport, "analytics export should create a downloadable file link");
    assert.equal(analyticsExport.filename, "mediflow-demo-analytics.csv", "analytics export should use the expected CSV filename");
    assert.match(analyticsExport.csv, /"Metric","Value","Context"/, "analytics export should contain quoted CSV headers");
    assert.match(analyticsExport.csv, /Registered patients/, "analytics export should include demo metrics");

    // Role-based workspace access: verify role matrix, nav filtering and blocked deep navigation.
    await page.locator('[data-view="access"]').click();
    await page.locator("#access.active").waitFor({ state: "visible" });
    assert.equal(await page.locator("#accessMatrixRows tr").count(), 8, "permission matrix should list eight demo roles");
    assert.ok(await page.locator("#activeRolePermissions .access-chip").count() >= 15, "administrator should see the full demo workspace catalogue");
    await page.locator("#demoRole").selectOption("doctor");
    await page.locator("#overview.active").waitFor({ state: "visible" });
    assert.equal(await page.locator('[data-view="billing"]').isVisible(), false, "doctor role must not see billing navigation");
    assert.equal(await page.locator('[data-view="patients"]').isVisible(), true, "doctor role should see patient workspace");
    await page.evaluate(() => { history.pushState({ mediflow: true, view: "billing" }, "", "#billing"); window.dispatchEvent(new PopStateEvent("popstate", { state: { mediflow: true, view: "billing" } })); });
    await page.locator("#overview.active").waitFor({ state: "visible" });
    assert.match(await page.locator("#toasts").innerText(), /Access denied/, "restricted workspace navigation should be blocked");
    await page.locator("#demoRole").selectOption("finance");
    assert.equal(await page.locator('[data-view="billing"]').isVisible(), true, "finance role should see billing");
    assert.equal(await page.locator('[data-view="patients"]').isVisible(), false, "finance role must not see patient workspace");
    // Phase 7: the Command Center dashboard changes with the selected role and keeps domain metrics separated.
    const roleDashboardChecks = [
      ["admin", "Clinic administrator", ["Outstanding invoices"], [""]],
      ["doctor", "Doctor", ["Completed visits"], ["Outstanding invoices", "₹"]],
      ["nurse", "Nurse", ["Active arrivals"], ["Outstanding invoices", "₹"]],
      ["reception", "Reception", ["Awaiting confirmation"], ["Outstanding invoices", "₹"]],
      ["finance", "Finance officer", ["Outstanding balance"], ["Registered profiles", "Active arrivals"]],
      ["pharmacist", "Pharmacist", ["Low-stock items"], ["Outstanding balance", "Registered profiles"]],
      ["store", "Store officer", ["Pending refill requests"], ["Outstanding balance", "Registered profiles"]],
      ["biomedical", "Biomedical technician", ["Service overdue"], ["Outstanding balance", "Registered profiles"]]
    ];
    for (const [role, label, expected, forbidden] of roleDashboardChecks) {
      await page.locator("#demoRole").selectOption(role);
      await page.locator("#roleCommandTitle").getByText(label, { exact: false }).waitFor({ state: "visible" });
      const dashboardText = await page.locator("#roleCommandCenter").innerText();
      assert.equal(await page.locator("#roleCommandMetrics .role-metric").count(), 4, role+" dashboard should show four role-specific metrics");
      for (const text of expected) assert.ok(dashboardText.includes(text), role+" dashboard should include "+text);
      for (const text of forbidden.filter(Boolean)) assert.ok(!dashboardText.includes(text), role+" dashboard must not expose "+text);
      assert.match(dashboardText, /Human review stays in control/);
    }
    await page.locator("#demoRole").selectOption("store");
    const stockAlert = page.locator("#roleCommandAlerts [data-role-goto='inventory']").first();
    if (await stockAlert.count()) { await stockAlert.click(); await page.locator("#inventory.active").waitFor({ state: "visible" }); }
    await page.locator("#demoRole").selectOption("admin");
    await page.locator('[data-view="access"]').click();
    await page.locator("#access.active").waitFor({ state: "visible" });
    assert.equal(await page.locator("#accessMatrixRows tr").count(), 8, "administrator can reopen permission matrix");

    // Operations Assistant must answer from live demo records and respect the selected role.
    await page.locator('[data-view="overview"]').click();
    await page.locator("#question").fill("How many appointments are awaiting confirmation?");
    const assistantWiring = await page.evaluate(() => ({ submitHandler: typeof document.querySelector("#ask")?.onsubmit, activeView: document.querySelector(".view.active")?.id, questionValue: document.querySelector("#question")?.value }));
    assert.equal(assistantWiring.submitHandler, "function", "Operations Assistant form handler must be initialized; "+JSON.stringify(assistantWiring)+" Runtime diagnostics: "+errors.join(" | "));
    await page.locator("#ask button[type='submit']").click();
    await page.waitForTimeout(250);
    assert.equal(await page.locator("#assistantResult").evaluate(el => el.hidden), false, "Assistant answer panel should be revealed after submit. Runtime diagnostics: "+errors.join(" | "));
    await page.locator("#assistantResult").waitFor({ state: "visible" });
    assert.match(await page.locator("#assistantResultText").innerText(), /appointments in the current fictional schedule/);
    assert.match(await page.locator("#assistantEvidence").innerText(), /Appointments workspace/);
    assert.equal(await page.locator("#taskGrid article").count(), 3, "asking for appointment information must not create a task automatically");

    await page.locator("#demoRole").selectOption("finance");
    await page.locator("#question").fill("Show me patient records");
    await page.locator("#ask button[type='submit']").click();
    assert.match(await page.locator("#assistantResultText").innerText(), /does not have access to patient(?: and care-journey)? records/);
    await page.locator("#question").fill("Summarize outstanding invoices");
    await page.locator("#ask button[type='submit']").click();
    assert.match(await page.locator("#assistantResultTitle").innerText(), /Billing & payment status/);
    assert.match(await page.locator("#assistantResultText").innerText(), /not verified payments/);

    await page.locator("#demoRole").selectOption("reception");
    await page.locator("#question").fill("Prepare a task for unconfirmed appointments");
    await page.locator("#ask button[type='submit']").click();
    assert.match(await page.locator("#assistantResultText").innerText(), /draft task was added/);
    assert.equal(await page.locator("#taskGrid article").count(), 4, "explicit task request should create one human-review draft");

    await page.locator("#demoRole").selectOption("store");
    await page.locator("#question").fill("Check low stock inventory");
    await page.locator("#ask button[type='submit']").click();
    assert.match(await page.locator("#assistantResultTitle").innerText(), /Inventory & supply status/);
    await page.locator("#demoRole").selectOption("biomedical");
    await page.locator("#question").fill("Show equipment maintenance");
    await page.locator("#ask button[type='submit']").click();
    assert.match(await page.locator("#assistantResultTitle").innerText(), /Equipment & maintenance/);
    await page.locator("#demoRole").selectOption("admin");
    await page.locator('[data-view="overview"]').click();

    // Appointment status filters must work and restore the full list.
    await page.locator('[data-view="appointments"]').click();
    await page.locator('[data-filter="Unconfirmed"]').click();
    assert.ok(await page.locator("#appointmentRows tr").count() > 0, "unconfirmed appointment filter should return records");
    await page.locator('[data-filter="All"]').click();

    // New appointment creation and confirmation must survive a reload.
    const appointmentAnswers = ["Kavya Nair", "6:15 PM"];
    const appointmentDialogHandler = async dialog => {
      await dialog.accept(appointmentAnswers.shift() ?? "");
      if (appointmentAnswers.length === 0) page.off("dialog", appointmentDialogHandler);
    };
    page.on("dialog", appointmentDialogHandler);
    await page.locator("#newAppointment2").click();
    assert.equal(appointmentAnswers.length, 0, "appointment prompts should be completed");
    const pendingAppointmentsBeforeConfirm = Number(await page.locator("#appointmentNoticeCount").innerText());
    assert.ok(pendingAppointmentsBeforeConfirm > 0, "new appointment should increase the pending notification count");
    await page.locator('#appointmentRows [data-confirm="DEMO-P001"]').click();
    await page.locator("#toasts").getByText(/appointment confirmed/i).waitFor({ state: "visible" });
    assert.equal(Number(await page.locator("#appointmentNoticeCount").innerText()), pendingAppointmentsBeforeConfirm - 1, "confirmed appointment should leave the pending notification count");
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-view="appointments"]').click();
    const savedAppointment = page.locator("#appointmentRows tr").filter({ hasText: "6:15 PM" });
    await savedAppointment.getByText("Confirmed").waitFor({ state: "visible" });

    // A patient with linked operational records must not be deleted and orphan those links.
    await page.locator('[data-view="patients"]').click();
    let linkedDeletePrompted = false;
    const linkedDeleteHandler = async dialog => { linkedDeletePrompted = true; await dialog.accept(); };
    page.on("dialog", linkedDeleteHandler);
    await page.locator('#patientRows [data-pdel="DEMO-P001"]').click();
    await page.waitForTimeout(100);
    page.off("dialog", linkedDeleteHandler);
    assert.equal(linkedDeletePrompted, false, "linked patient deletion should be blocked before confirmation");
    assert.equal(await page.locator('#patientRows [data-pdel="DEMO-P001"]').count(), 1, "linked patient must remain in the directory");
    await page.locator("#toasts").getByText(/linked/i).waitFor({ state: "visible" });

    // Dynamic patient and journey content must render as text, not executable HTML.
    await page.locator('[data-view="patients"]').click();
    await page.locator("#addPatient").click();
    await page.locator('#patientForm input[name="name"]').fill('QA <img src=x onerror=window.__xss=1>');
    await page.locator('#patientForm input[name="phone"]').fill("9000000088");
    await page.locator('#patientForm button[type="submit"]').click();
    assert.equal(await page.locator("#patientRows img").count(), 0, "patient input must not create an HTML image element");
    const xssPatientId = await page.locator("#patientRows [data-pdel]").last().getAttribute("data-pdel");
    await page.evaluate(id => { const index = patients.findIndex(patient => patient.id === id); if (index >= 0) { patients.splice(index, 1); savePatients(); renderPatients($("#patientSearch").value); } }, xssPatientId);
    // Keep the synthetic XSS record until Restore demo data resets the isolated CI browser.
    await page.evaluate(() => {
      journeyEvents["DEMO-P001"].push({type:"Visit",date:"QA",title:"<img src=x onerror=window.__xss=1>",detail:"<svg onload=window.__xss=1>",state:"Completed"});
      renderJourney();
    });
    assert.equal(await page.locator("#journeyTimeline img, #journeyTimeline svg").count(), 0, "journey data must not create executable HTML elements");
    assert.equal(await page.evaluate(() => window.__xss), undefined, "untrusted content must not execute");
    assert.equal(await page.evaluate(() => csvCell("=SUM(1,1)")), String.fromCharCode(34) + "'=SUM(1,1)" + String.fromCharCode(34), "CSV formula-like cells must be neutralised");

    // Task assignment, approval and status must persist across a page reload.
    await page.locator('[data-view="tasks"]').click();
    const firstTask = page.locator("#taskGrid article").filter({ hasText: "Confirm today's unconfirmed appointments" });
    const firstTaskId = await firstTask.locator("[data-reassign]").getAttribute("data-reassign");
    page.once("dialog", dialog => dialog.accept("QA Coordinator"));
    await firstTask.locator("[data-reassign]").click();
    await firstTask.getByText("QA Coordinator").waitFor({ state: "visible" });
    await page.locator(`#taskGrid [data-approve="${firstTaskId}"]`).click();
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-view="tasks"]').click();
    const persistedTask = page.locator("#taskGrid article").filter({ hasText: "Confirm today's unconfirmed appointments" });
    await persistedTask.getByText("QA Coordinator").waitFor({ state: "visible" });
    await persistedTask.getByText("In progress").waitFor({ state: "visible" });
    const pendingTasksBeforeDone = Number(await page.locator("#taskNoticeCount").innerText());
    await page.locator(`#taskGrid [data-done="${firstTaskId}"]`).click();
    await page.locator("#toasts").getByText(/task marked done/i).waitFor({ state: "visible" });
    assert.equal(Number(await page.locator("#taskNoticeCount").innerText()), pendingTasksBeforeDone - 1, "completed task should leave the active notification count");

    // Browser/Android back should traverse the in-app view history; Home shortcut returns to Command Center.
    await page.locator('[data-view="patients"]').click();
    await page.locator('[data-view="billing"]').click();
    await page.goBack();
    await page.locator("#patients.active").waitFor({ state: "visible" });
    await page.locator("#homeShortcut").click();
    await page.locator("#overview.active").waitFor({ state: "visible" });
    await page.locator('[data-view="inventory"]').click();
    await page.locator("#homeShortcut").click();
    await page.locator("#overview.active").waitFor({ state: "visible" });

    // Verify patient modal, create/edit-capable form wiring, and journey selector refresh.
    await page.locator('[data-view="patients"]').click();
    await page.locator("#addPatient").click();
    await page.locator("#patientModal.open").waitFor({ state: "visible" });
    await page.locator('#patientForm input[name="name"]').fill("CI Test Patient");
    await page.locator('#patientForm input[name="phone"]').fill("9000000099");
    await page.locator('#patientForm button[type="submit"]').click();
    assert.equal(await page.locator("#patientRows tr").count(), 6, "new patient should appear in the register");
    const createdPatientId = await page.locator("#patientRows [data-pdel]").last().getAttribute("data-pdel");
    assert.ok(!["DEMO-P006", "DEMO-P007"].includes(createdPatientId), "new patient ID must not collide with historical appointment references");
    const journeyOptions = await page.locator("#journeyPatient option").evaluateAll(options => options.map(option => option.value));
    assert.ok(journeyOptions.includes(createdPatientId), `new patient ${createdPatientId} should appear in journey selector; options: ${journeyOptions.join(", ")}`);
    page.once("dialog", dialog => dialog.accept());
    await page.locator(`#patientRows [data-pdel="${createdPatientId}"]`).click();
    assert.equal(await page.locator("#patientRows tr").count(), 5, "test patient should be removable");

    // Arrival must preserve care-team roles, explicit companion-update consent and journey history.
    await page.locator('[data-view="arrival"]').click();
    const qaArrivalAnswers = ["DEMO-P001", "QA Companion", "Caregiver", "QA Nurse", "QA Doctor", "Ward assistant", "Yes", "Reception → OPD"];
    const qaArrivalDialogHandler = async dialog => {
      await dialog.accept(qaArrivalAnswers.shift() ?? "");
      if (qaArrivalAnswers.length === 0) page.off("dialog", qaArrivalDialogHandler);
    };
    page.on("dialog", qaArrivalDialogHandler);
    await page.locator("#recordArrival").click();
    assert.equal(qaArrivalAnswers.length, 0, "all arrival prompts should be completed");
    const qaArrivalRow = page.locator("#arrivalRows tr").filter({ hasText: "DEMO-P001" });
    await qaArrivalRow.getByText(/Nurse: QA Nurse/).waitFor({ state: "visible" });
    await qaArrivalRow.getByText(/Doctor: QA Doctor/).waitFor({ state: "visible" });
    await qaArrivalRow.getByText("Consent recorded", { exact: true }).waitFor({ state: "visible" });
    await page.locator('[data-view="journey"]').click();
    await page.locator("#journeyPatient").selectOption("DEMO-P001");
    await page.locator("#journeyTimeline").getByText("Patient arrived").waitFor({ state: "visible" });
    assert.match(await page.locator("#journeyTimeline").innerText(), /QA Companion.*Caregiver.*QA Nurse/);
    assert.match(await page.locator("#journeyTimeline").innerText(), /Companion journey updates consent: Yes/);
    const savedJourney = await page.evaluate(() => JSON.parse(localStorage.getItem("mediflow_demo_journey_v1") || "{}"));
    assert.ok(savedJourney["DEMO-P001"].some(event => event.title === "Patient arrived"), "arrival should persist in patient journey storage");

    // Medication administration is a distinct event and retains its authorised order reference.
    const medicationAnswers = ["DEMO-P001", "5", "QA Nurse · Staff Nurse", "Ward 2", "ORD-QA-001", "Demo medicine 250 mg", "1 tablet · oral", "Given"];
    const medicationDialogHandler = async dialog => {
      await dialog.accept(medicationAnswers.shift() ?? "");
      if (medicationAnswers.length === 0) page.off("dialog", medicationDialogHandler);
    };
    page.on("dialog", medicationDialogHandler);
    await page.locator('[data-view="arrival"]').click();
    await page.locator("#recordCareEvent").click();
    assert.equal(medicationAnswers.length, 0, "all medication administration prompts should be completed");
    const medicationHistory = await page.evaluate(() => JSON.parse(localStorage.getItem("mediflow_demo_journey_v1") || "{}"));
    assert.ok(medicationHistory["DEMO-P001"].some(event => event.type === "Medication" && event.detail.includes("ORD-QA-001") && event.detail.includes("Given")), "medication event must preserve order reference and administration status");
    await page.locator('[data-view="journey"]').click();
    await page.locator("#journeyFilters [data-jfilter='Medication']").click();
    await page.locator("#journeyTimeline").getByText("Medication administration").waitFor({ state: "visible" });
    assert.match(await page.locator("#journeyTimeline").innerText(), /ORD-QA-001.*Demo medicine 250 mg.*Given/);
    await page.locator("#journeyFilters [data-jfilter='All']").click();


    // Structured observations retain value, unit, measurement time and author; corrections append without rewriting history.
    const observationAnswers = ["Temperature", "36.8", "°C", "2026-12-28 10:00", "QA Nurse · Staff Nurse", "Ward 2"];
    const observationDialogHandler = async dialog => {
      await dialog.accept(observationAnswers.shift() ?? "");
      if (observationAnswers.length === 0) page.off("dialog", observationDialogHandler);
    };
    page.on("dialog", observationDialogHandler);
    await page.locator("#recordObservation").click();
    assert.equal(observationAnswers.length, 0, "all structured observation prompts should be completed");
    await page.locator("#journeyTimeline").getByText("Temperature").waitFor({ state: "visible" });
    const observationBeforeAmendment = await page.evaluate(() => JSON.parse(localStorage.getItem("mediflow_demo_journey_v1") || "{}"));
    const originalObservation = observationBeforeAmendment["DEMO-P001"].find(event => event.type === "Observation" && event.title === "Temperature");
    assert.ok(originalObservation?.id, "observation should have a stable event ID");
    assert.match(originalObservation.detail, /36\.8 °C.*2026-12-28 10:00.*QA Nurse.*Ward 2/);

    const amendmentAnswers = ["36.9", "°C", "Transcription correction for QA", "QA Nurse · Staff Nurse"];
    const amendmentDialogHandler = async dialog => {
      await dialog.accept(amendmentAnswers.shift() ?? "");
      if (amendmentAnswers.length === 0) page.off("dialog", amendmentDialogHandler);
    };
    page.on("dialog", amendmentDialogHandler);
    await page.locator(`[data-amend-observation="${originalObservation.id}"]`).click();
    assert.equal(amendmentAnswers.length, 0, "all observation amendment prompts should be completed");
    const observationAfterAmendment = await page.evaluate(() => JSON.parse(localStorage.getItem("mediflow_demo_journey_v1") || "{}"));
    const preservedOriginal = observationAfterAmendment["DEMO-P001"].find(event => event.id === originalObservation.id);
    const appendedAmendment = observationAfterAmendment["DEMO-P001"].find(event => event.amendsEventId === originalObservation.id);
    assert.equal(preservedOriginal.detail, originalObservation.detail, "original observation must remain unchanged");
    assert.match(appendedAmendment?.detail || "", /Corrected value: 36\.9 °C.*Transcription correction for QA/);
    const originalObservationCard = page.locator('#journeyTimeline article:has(h3:text-is("Temperature"))');
    await originalObservationCard.getByText("Superseded · see appended amendment", { exact: true }).waitFor({ state: "visible" });
    await page.locator("#journeyTimeline").getByText("Amendment: Temperature").waitFor({ state: "visible" });

    // Department transfers remain pending until a receiving staff member explicitly acknowledges them.
    const transferAnswers = ["Reception", "Ward 2", "Clinical review", "EMP-004", "EMP-002"];
    const transferDialogHandler = async dialog => {
      await dialog.accept(transferAnswers.shift() ?? "");
      if (transferAnswers.length === 0) page.off("dialog", transferDialogHandler);
    };
    page.on("dialog", transferDialogHandler);
    await page.locator("#recordTransfer").click();
    assert.equal(transferAnswers.length, 0, "all transfer prompts should be completed");
    await page.locator("#journeyTimeline").getByText("Department transfer requested").waitFor({ state: "visible" });
    await page.locator("#journeyTimeline").getByText("Pending acknowledgement").waitFor({ state: "visible" });
    const acknowledgementAnswers = ["1", "EMP-002", "Accepted", "Received and responsibility assumed"];
    const acknowledgementDialogHandler = async dialog => {
      await dialog.accept(acknowledgementAnswers.shift() ?? "");
      if (acknowledgementAnswers.length === 0) page.off("dialog", acknowledgementDialogHandler);
    };
    page.on("dialog", acknowledgementDialogHandler);
    await page.locator("#acknowledgeHandover").click();
    assert.equal(acknowledgementAnswers.length, 0, "all acknowledgement prompts should be completed");
    await page.locator("#journeyTimeline").getByText("Handover accepted").waitFor({ state: "visible" });
    const acknowledgedTransfer = page.locator("#journeyTimeline article.timeline-event").filter({ hasText: "Department transfer requested" });
    await acknowledgedTransfer.getByText("Acknowledged · Accepted", { exact: true }).waitFor({ state: "visible" });
    await page.locator("#journeyTimeline").getByText("Received and responsibility assumed").waitFor({ state: "visible" });
    const handoverHistory = await page.evaluate(() => JSON.parse(localStorage.getItem("mediflow_demo_journey_v1") || "{}"));
    assert.ok(handoverHistory["DEMO-P001"].some(event => event.title === "Department transfer requested" && event.state === "Pending acknowledgement"), "original transfer event must remain immutable");
    assert.ok(handoverHistory["DEMO-P001"].some(event => event.type === "Handover acknowledgement" && event.state === "Accepted" && event.receivingEmployeeId === "EMP-002"), "acknowledgement must be appended with the assigned receiving employee ID");
    assert.ok(handoverHistory["DEMO-P001"].some(event => event.type === "Handover" && event.senderEmployeeId === "EMP-004" && event.receivingEmployeeId === "EMP-002"), "handover must retain both directory-linked staff identities");

    // Discharge follow-ups must create a patient-linked task and append completion to the journey.
    const followupAnswers = ["2027-01-15", "10:30 AM", "QA Follow-up Nurse", "Phone", "Post-discharge review call"];
    const followupDialogHandler = async dialog => {
      await dialog.accept(followupAnswers.shift() ?? "");
      if (followupAnswers.length === 0) page.off("dialog", followupDialogHandler);
    };
    page.on("dialog", followupDialogHandler);
    await page.locator("#scheduleDischargeFollowup").click();
    assert.equal(followupAnswers.length, 0, "all discharge follow-up prompts should be completed");
    await page.locator('[data-view="tasks"]').click();
    const followupTask = page.locator("#taskGrid article").filter({ hasText: "Discharge follow-up · Kavya Nair" });
    await followupTask.waitFor({ state: "visible" });
    const followupTaskId = await followupTask.locator("[data-done]").getAttribute("data-done");
    await page.locator('[data-view="journey"]').click();
    await page.locator("#journeyTimeline").getByText("Discharge follow-up scheduled").waitFor({ state: "visible" });
    await page.locator('[data-view="tasks"]').click();
    await followupTask.locator("[data-done]").click();
    await page.locator('[data-view="journey"]').click();
    await page.locator("#journeyTimeline").getByText("Discharge follow-up completed").waitFor({ state: "visible" });
    const savedTasks = await page.evaluate(() => JSON.parse(localStorage.getItem("mediflow_demo_tasks_v2") || "[]"));
    assert.equal(savedTasks.find(task => task.id === followupTaskId)?.status, "Completed", "completed follow-up task status must persist");
    const savedFollowupJourney = await page.evaluate(() => JSON.parse(localStorage.getItem("mediflow_demo_journey_v1") || "{}"));
    assert.ok(savedFollowupJourney["DEMO-P001"].some(event => event.type === "Follow-up completion" && event.taskId === followupTaskId), "follow-up completion must be appended to the patient journey");



    // Inventory receipts, transfers, issues and returns must update balances and create audit records.
    await page.locator('[data-view="inventory"]').click();
    const beforeInventoryFlow = await page.evaluate(() => {
      const item = stockItems.find(x => x.id === "STK-002");
      return { central: item.central, dept: item.dept };
    });
    const answerDialogs = async (selector, answers) => {
      const handler = async dialog => {
        await dialog.accept(answers.shift() ?? "");
        if (answers.length === 0) page.off("dialog", handler);
      };
      page.on("dialog", handler);
      await page.locator(selector).click();
      assert.equal(answers.length, 0, selector + " prompts should be completed");
    };
    await answerDialogs("#receiveStock", ["STK-002", "15", "GLV-NEW-12", "2028-06"]);
    await answerDialogs("#stockTransfer", ["STK-002", "10", "Emergency"]);
    await answerDialogs("#issueStock", ["STK-002", "3", "Emergency"]);
    await answerDialogs("#returnStock", ["STK-002", "1", "Available"]);
    const afterInventoryFlow = await page.evaluate(() => ({
      item: stockItems.find(x => x.id === "STK-002"),
      movements: JSON.parse(localStorage.getItem("mediflow_demo_stock_movements_v1") || "[]")
    }));
    assert.equal(afterInventoryFlow.item.central, beforeInventoryFlow.central + 6, "receipt, transfer and return should reconcile central stock");
    assert.equal(afterInventoryFlow.item.dept, beforeInventoryFlow.dept + 6, "transfer, issue and return should reconcile department stock");
    assert.deepEqual(afterInventoryFlow.movements.slice(0, 4).map(x => x.type), ["Return · Available", "Issue", "Transfer", "Receipt"]);
    assert.equal(afterInventoryFlow.movements[3].batch, "GLV-NEW-12", "receipt must retain its supplier batch number");
    assert.equal(afterInventoryFlow.movements[2].batch, "GLV-DEMO-11", "transfer must allocate from the earliest-expiry available batch");
    assert.equal(afterInventoryFlow.movements[1].batch, "GLV-DEMO-11", "issue must retain the consumed batch reference");
    await page.locator("#refillRequests [data-refill-approve]").first().click();
    assert.match(await page.locator("#refillRequests").innerText(), /Approved · awaiting fulfilment/);
    const approvedRefill = await page.evaluate(() => JSON.parse(localStorage.getItem("mediflow_demo_refills_v1") || "[]")[0]);
    assert.equal(approvedRefill.status, "Approved · awaiting fulfilment", "refill approval must be recorded without silently changing stock");
    assert.equal(afterInventoryFlow.item.central, beforeInventoryFlow.central + 6, "approving a refill must not automatically receive or purchase stock");

    // Expired or quarantined stock must be visibly blocked from transfer.
    await page.locator('[data-view="inventory"]').click();
    const openingCentral = await page.evaluate(() => {
      const item = stockItems.find(x => x.id === "STK-001");
      item.expiry = "2020-01";
      item.lots.forEach(lot => { lot.expiry = "2020-01"; });
      renderStock();
      return item.central;
    });
    await page.locator("#stockRows").getByText("Expired · blocked").waitFor({ state: "visible" });
    page.removeAllListeners("dialog");
    const blockedTransferAnswers = ["STK-001", "5", "Emergency"];
    const blockedTransferHandler = async dialog => {
      await dialog.accept(blockedTransferAnswers.shift() ?? "");
      if (blockedTransferAnswers.length === 0) page.off("dialog", blockedTransferHandler);
    };
    page.on("dialog", blockedTransferHandler);
    await page.evaluate(() => transferStock());
    assert.equal(blockedTransferAnswers.length, 0, "blocked transfer prompts should be completed");
    const afterBlockedTransfer = await page.evaluate(() => stockItems.find(x => x.id === "STK-001").central);
    assert.equal(afterBlockedTransfer, openingCentral, "expired stock must not be transferred");

    // Procurement requires human approvals and feeds received quantities into the existing batch ledger.
    await page.locator('[data-view="procurement"]').click();
    const requisitionAnswers = ["STK-004", "12", "Emergency", "QA replenishment", "High"];
    const requisitionHandler = async dialog => { await dialog.accept(requisitionAnswers.shift() ?? ""); if (!requisitionAnswers.length) page.off("dialog", requisitionHandler); };
    page.on("dialog", requisitionHandler);
    await page.locator("#newRequisition").click();
    assert.equal(requisitionAnswers.length, 0, "purchase requisition prompts should complete");
    const qaReq = page.locator("#requisitionRows tr").filter({ hasText: "QA replenishment" });
    await qaReq.getByText("Pending approval").waitFor({ state: "visible" });
    const reqId = await qaReq.locator("td").first().locator("b").innerText();
    await qaReq.locator("[data-req-approve]").click();
    await qaReq.getByText("Approved", { exact: true }).waitFor({ state: "visible" });
    const approvedReq = page.locator("#requisitionRows tr").filter({ hasText: "QA replenishment" });
    const supplierChoice = async dialog => { await dialog.accept("1"); page.off("dialog", supplierChoice); };
    page.on("dialog", supplierChoice);
    await approvedReq.locator("[data-create-po]").click();
    const qaPo = page.locator("#purchaseOrderRows tr").filter({ hasText: "STK-004" }).filter({ hasText: "12" });
    await qaPo.waitFor({ state: "visible" });
    await qaPo.locator("[data-po-submit]").click();
    await qaPo.getByText("Pending approval", { exact: true }).waitFor({ state: "visible" });
    await qaPo.locator("[data-po-approve]").click();
    await qaPo.getByText("Approved", { exact: true }).waitFor({ state: "visible" });
    await qaPo.locator("[data-po-order]").click();
    await qaPo.getByText("Ordered", { exact: true }).waitFor({ state: "visible" });
    const beforePoStock = await page.evaluate(() => stockItems.find(x => x.id === "STK-004").central);
    const receiveAnswers = ["5", "QA-IVC-PO-01", "2028-12", "Available"];
    const receiveHandler = async dialog => { await dialog.accept(receiveAnswers.shift() ?? ""); if (!receiveAnswers.length) page.off("dialog", receiveHandler); };
    page.on("dialog", receiveHandler);
    await qaPo.locator("[data-po-receive]").click();
    assert.equal(receiveAnswers.length, 0, "partial goods receipt prompts should complete");
    await qaPo.getByText("Partially received", { exact: true }).waitFor({ state: "visible" });
    const secondReceiveAnswers = ["7", "QA-IVC-PO-02", "2028-12", "Available"];
    const secondReceiveHandler = async dialog => { await dialog.accept(secondReceiveAnswers.shift() ?? ""); if (!secondReceiveAnswers.length) page.off("dialog", secondReceiveHandler); };
    page.on("dialog", secondReceiveHandler);
    await qaPo.locator("[data-po-receive]").click();
    assert.equal(secondReceiveAnswers.length, 0, "final goods receipt prompts should complete");
    await qaPo.getByText("Received", { exact: true }).waitFor({ state: "visible" });
    const poReceiptState = await page.evaluate(() => ({
      central: stockItems.find(x => x.id === "STK-004").central,
      lots: stockItems.find(x => x.id === "STK-004").lots,
      orders: JSON.parse(localStorage.getItem("mediflow_demo_purchase_orders_v1") || "[]"),
      movements: JSON.parse(localStorage.getItem("mediflow_demo_stock_movements_v1") || "[]")
    }));
    assert.equal(poReceiptState.central, beforePoStock + 12, "only received quantities should increase central inventory");
    assert.ok(poReceiptState.lots.some(x => x.batch === "QA-IVC-PO-01"), "first receipt must retain its supplier batch ID");
    assert.ok(poReceiptState.lots.some(x => x.batch === "QA-IVC-PO-02"), "second receipt must retain its supplier batch ID");
    assert.equal(poReceiptState.orders.find(x => x.requisitionId === reqId.trim())?.status, "Received", "purchase order receipt status must persist");
    assert.ok(poReceiptState.movements.some(x => x.batch === "QA-IVC-PO-01") && poReceiptState.movements.some(x => x.batch === "QA-IVC-PO-02"), "both receipts must appear in inventory movement history");
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-view="procurement"]').click();
    await page.locator("#purchaseOrderRows").getByText("Received", { exact: true }).waitFor({ state: "visible" });

    // Workforce task assignment must bind a directory employee, track workload and persist.
    await page.locator('[data-view="employees"]').click();
    page.once("dialog", dialog => dialog.accept("1"));
    await page.locator('#employeeRows [data-assign-staff-task="EMP-004"]').click();
    await page.locator('#employeeRows [data-open-assignments="EMP-004"]').getByText("1 active").waitFor({ state: "visible" });
    await page.locator('[data-view="tasks"]').click();
    await page.locator("#taskGrid article").filter({ hasText: "Vivek" }).first().waitFor({ state: "visible" });
    const assignedTaskState = await page.evaluate(() => JSON.parse(localStorage.getItem("mediflow_demo_tasks_v2") || "[]"));
    assert.ok(assignedTaskState.some(task => task.assignedEmployeeId === "EMP-004" && task.assignmentHistory?.length), "task assignment must retain employee ID and assignment history");
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-view="employees"]').click();
    await page.locator('#employeeRows [data-open-assignments="EMP-004"]').getByText("1 active").waitFor({ state: "visible" });

    // Workforce attendance must record check-in and check-out transitions.
    await page.locator('[data-view="employees"]').click();
    await page.locator('#employeeRows [data-employee-id="EMP-001"][data-attendance="check-in"]').click();
    await page.locator('#employeeRows tr').first().getByText("Checked in").waitFor({ state: "visible" });
    await page.locator('#employeeRows [data-employee-id="EMP-001"][data-attendance="check-out"]').click();
    await page.locator('#employeeRows tr').first().getByText("Checked out").waitFor({ state: "visible" });

    await page.locator('[data-view="reviews"]').click();
    await page.locator("#reviewRole").selectOption({ label: "Developer / tester" });
    await page.locator("#reviewModule").selectOption({ label: "Overall experience" });
    await page.locator("#reviewRating").selectOption("5");
    await page.locator("#reviewMessage").fill("Automated CI smoke test feedback. Fictional test only.");
    await page.locator("#reviewForm button[type=submit]").click();
    assert.equal(await page.locator("#reviewList .review-entry").count(), 1, "review submission should render");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#exportReviews").click()
    ]);
    assert.ok(download.suggestedFilename().endsWith(".csv"), "review export should produce CSV");

    // Simulate stale/empty local browser storage and verify safe recovery.
    await page.evaluate(() => {
      ["mediflow_demo_patients_v1","mediflow_demo_invoices_v1","mediflow_demo_event_ledger_v1",
       "mediflow_demo_arrivals_v1","mediflow_demo_journey_v1","mediflow_demo_staff_v1",
       "mediflow_demo_stock_v1","mediflow_demo_equipment_v1","mediflow_demo_maintenance_orders_v1","mediflow_demo_refills_v1",
       "mediflow_demo_suppliers_v1","mediflow_demo_requisitions_v1","mediflow_demo_purchase_orders_v1"].forEach(key => localStorage.setItem(key, "[]"));
    });
    await page.reload({ waitUntil: "networkidle" });
    page.once("dialog", dialog => dialog.accept());
    await page.locator("#restoreDemoData").click();
    await page.locator('[data-view="patients"]').click();
    await page.locator("#patientRows tr").first().waitFor({ state: "visible" });
    for (const [selector, minimum, label] of expected) {
      const count = await page.locator(selector).count();
      assert.ok(count >= minimum, `Restore failed for ${label}; received ${count}`);
    }

    // Mobile layout smoke check: page itself must not overflow horizontally.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#menu").tap();
    await page.locator("#sidebar.open").waitFor({ state: "visible" });
    await page.locator('[data-view="patients"]').tap();
    await page.locator("#patients.active").waitFor({ state: "visible" });
    await page.locator("#sidebar:not(.open)").waitFor({ state: "visible" });
    await page.locator("#homeShortcut").tap();
    await page.locator("#overview.active").waitFor({ state: "visible" });
    await page.locator("#menu").tap();
    await page.locator('[data-view="inventory"]').tap();
    await page.locator("#inventory.active").waitFor({ state: "visible" });
    await page.locator("#homeShortcut").click();
    await page.locator("#menu").tap();
    await page.locator('[data-view="procurement"]').tap();
    await page.locator("#procurement.active").waitFor({ state: "visible" });
    assert.ok(await page.locator("#supplierRows tr").count() >= 3, "supplier workspace should render on mobile");
    await page.locator("#homeShortcut").click();
    await page.locator("#menu").tap();
    await page.locator('[data-view="analytics"]').tap();
    await page.locator("#analytics.active").waitFor({ state: "visible" });
    assert.equal(await page.locator("#analyticsMetrics .metric").count(), 4, "analytics metrics should render on mobile");
    await page.locator("#homeShortcut").click();
    await page.locator("#demoRole").selectOption("nurse");
    await page.locator("#menu").tap();
    await page.locator("#sidebar.open").waitFor({ state: "visible" });
    assert.equal(await page.locator('[data-view="billing"]').isVisible(), false, "mobile nurse role must hide billing navigation");
    assert.equal(await page.locator('[data-view="journey"]').isVisible(), true, "mobile nurse role should retain patient journey navigation");
    await page.locator("#demoRole").selectOption("admin");
    await page.locator('[data-view="equipment"]').tap();
    await page.locator("#equipment.active").waitFor({ state: "visible" });
    assert.equal(await page.locator("#equipmentRows tr").count(), 5, "equipment register should show five demo assets");
    const initialOrders = await page.locator("#maintenanceRows tr").count();
    const qaAnswers = ["EQ-DEMO-001", "QA preventive inspection", "High", "QA Biomedical"];
    const qaHandler = async dialog => { await dialog.accept(qaAnswers.shift() ?? ""); if (!qaAnswers.length) page.off("dialog", qaHandler); };
    page.on("dialog", qaHandler);
    await page.locator("#newMaintenanceOrder").click();
    assert.equal(qaAnswers.length, 0, "maintenance request prompts should complete");
    assert.equal(await page.locator("#maintenanceRows tr").count(), initialOrders + 1, "new work order should render");
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#menu").tap();
    await page.locator("#sidebar.open").waitFor({ state: "visible" });
    await page.locator('[data-view="equipment"]').tap();
    await page.locator("#equipment.active").waitFor({ state: "visible" });
    await page.locator("#maintenanceRows").getByText("QA preventive inspection").waitFor({ state: "visible" });
    await page.locator("#homeShortcut").tap();
    await page.locator("#overview.active").waitFor({ state: "visible" });

    // Workspace navigation must support an in-app back action and browser history.
    // Home navigation closes the mobile drawer, so reopen it before selecting Patients.
    await page.locator("#menu").tap();
    await page.locator("#sidebar.open").waitFor({ state: "visible" });
    await page.locator('[data-view="patients"]').tap();
    await page.locator("#patients.active").waitFor({ state: "visible" });
    await page.locator("#menu").tap();
    await page.locator("#sidebar.open").waitFor({ state: "visible" });
    await page.locator('[data-view="appointments"]').tap();
    await page.locator("#appointments.active").waitFor({ state: "visible" });
    await page.locator("#backShortcut").tap();
    await page.locator("#patients.active").waitFor({ state: "visible" });

    // A short viewport forces the fixed side navigation to scroll. Its wheel
    // gestures must stay inside the panel rather than moving the live page.
    await page.setViewportSize({ width: 390, height: 320 });
    await page.locator("#menu").tap();
    await page.locator("#sidebar.open").waitFor({ state: "visible" });
    await page.evaluate(() => { document.querySelector("#sidebar").scrollTop = 0; });
    const sideScroll = await page.evaluate(() => {
      const panel = document.querySelector("#sidebar");
      panel.scrollTop = 120;
      return {
        panelScrollTop: panel.scrollTop,
        panelCanScroll: panel.scrollHeight > panel.clientHeight,
        overflowY: getComputedStyle(panel).overflowY,
        overscrollBehaviorY: getComputedStyle(panel).overscrollBehaviorY,
        pageScrollY: window.scrollY
      };
    });
    assert.ok(sideScroll.panelCanScroll, "Mobile sidebar should have an independently scrollable area on a short viewport");
    assert.equal(sideScroll.overflowY, "auto", "Sidebar must use an independent scroll container");
    assert.ok(sideScroll.panelScrollTop > 0, "Sidebar scroll container should accept scrolling");
    assert.equal(sideScroll.overscrollBehaviorY, "contain", "Sidebar should contain scroll chaining");
    assert.equal(sideScroll.pageScrollY, 0, "Scrolling the sidebar must not move the live page");
    // Close the drawer opened for the short-height scroll test before starting the dedicated outside-tap test.
    await page.locator("#sidebarBackdrop").tap({ position: { x: 360, y: 200 } });
    await page.locator("body:not(.nav-open)").waitFor({ state: "visible" });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#demoRole").selectOption("admin");
    await page.locator("#patients.active").waitFor({ state: "visible" });
    const adminViews = ["overview","patients","journey","appointments","tasks","billing","doctors","arrival","employees","inventory","equipment","procurement","analytics","access","ledger","governance","reviews"];
    for (const view of adminViews) {
      assert.equal(await page.locator(`[data-view="${view}"]`).isVisible(), true,
        `Clinic administrator should see the ${view} menu item on mobile`);
    }
    // A single touch on the free area outside the drawer dismisses it without navigating away.
    await page.locator("#menu").tap();
    await page.locator("body.nav-open #sidebar.open").waitFor({ state: "visible" });
    await page.locator("#sidebarBackdrop").tap({ position: { x: 360, y: 420 } });
    await page.locator("body:not(.nav-open)").waitFor({ state: "visible" });
    assert.equal(await page.locator("#patients").evaluate(el => el.classList.contains("active")), true,
      "outside tap should close the drawer and preserve the current workspace");
    assert.equal(await page.locator("#menu").getAttribute("aria-expanded"), "false");

    // Every administrator menu item must navigate correctly and close the drawer after one touch.
    for (const view of adminViews) {
      await page.locator("#menu").tap();
      await page.locator("body.nav-open #sidebar.open").waitFor({ state: "visible" });
      await page.locator(`[data-view="${view}"]`).tap();
      await page.locator(`#${view}.active`).waitFor({ state: "visible" });
      await page.locator("body:not(.nav-open)").waitFor({ state: "visible" });
    }
    // Escape is an accessible alternative to an outside tap.
    await page.locator("#menu").tap();
    await page.keyboard.press("Escape");
    await page.locator("body:not(.nav-open)").waitFor({ state: "visible" });
    assert.equal(await page.locator("#reviews").evaluate(el => el.classList.contains("active")), true,
      "Escape should dismiss the drawer without changing the active workspace");

    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth
    }));
    assert.ok(dimensions.document <= dimensions.viewport + 1,
      `Mobile page overflows horizontally: ${JSON.stringify(dimensions)}`);

    // The seven-workstream reviewer walkthrough must be keyboard-accessible and route to real workspaces.
    await page.locator("#homeShortcut").click();
    await page.locator("#menu").tap();
    await page.locator("#sidebar.open").waitFor({ state: "visible" });
    await page.locator("#tour").click();
    await page.locator("#demoTourDialog[open]").waitFor({ state: "visible" });
    assert.equal(await page.locator("#demoTourDialog [data-tour-view]").count(), 8, "guided walkthrough must expose all eight workstreams");
    await page.locator('#demoTourDialog [data-tour-view="journey"]').click();
    await page.locator("#journey.active").waitFor({ state: "visible" });
    assert.equal(await page.locator("#demoTourDialog").evaluate(el => el.open), false, "selecting a walkthrough step should close the dialog");
    await page.locator("#homeShortcut").click();
    await page.locator("#menu").tap();
    await page.locator("body.nav-open #sidebar.open").waitFor({ state: "visible" });
    await page.locator('[data-view="governance"]').tap();
    await page.locator("#governance.active").waitFor({ state: "visible" });
    await page.locator('#governanceIncidentForm [name="category"]').selectOption("Service disruption");
    await page.locator('#governanceIncidentForm [name="occurred_at"]').fill("2026-12-28T10:00");
    await page.locator('#governanceIncidentForm [name="description"]').fill("Synthetic test: appointment display was temporarily unavailable.");
    await page.locator('#governanceIncidentForm button[type="submit"]').click();
    await page.locator("#governanceRegister").getByText("Service disruption").waitFor({ state: "visible" });
    await page.locator('#governancePrivacyForm [name="details"]').fill("Synthetic request to review a demo data export.");
    await page.locator('#governancePrivacyForm button[type="submit"]').click();
    await page.locator("#governanceRegister").getByText("Pending independent review").waitFor({ state: "visible" });
    await page.locator('#governancePolicyForm [name="acknowledged"]').check();
    await page.locator('#governancePolicyForm button[type="submit"]').click();
    await page.locator("#governanceRegister").getByText("Acknowledged").waitFor({ state: "visible" });
    await page.locator('#governanceAIForm [name="title"]').fill("Review synthetic follow-up queue");
    await page.locator('#governanceAIForm [name="evidence"]').fill("Three fictional follow-up tasks are awaiting review.");
    await page.locator('#governanceAIForm button[type="submit"]').click();
    await page.locator("#governanceRegister").getByText("Pending human review").waitFor({ state: "visible" });
    page.once("dialog", dialog => dialog.accept("Independent synthetic review completed with no external action."));
    await page.locator('#governanceRegister [data-gov-action="Approved"]').first().click();
    await page.locator("#governanceRegister").getByText("Approved").waitFor({ state: "visible" });
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#governance.active").waitFor({ state: "visible" }).catch(()=>{});
    assert.equal(await page.locator("#governanceRegister").getByText("Service disruption").count(), 1,
      "governance incident should persist in browser-local demo storage");
    await page.locator("#homeShortcut").click();

    // Analytics must initialise and queue allowlisted events only after explicit consent.
    await page.evaluate(() => localStorage.removeItem("mediflow_demo_analytics_consent_v1"));
    await page.route("**/static/array.js", route => route.fulfill({ status: 200, contentType: "application/javascript", body: "window.__posthogScriptLoaded = true;" }));
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#mf-analytics-consent").waitFor({ state: "visible" });
    await page.locator('#mf-analytics-consent [data-choice="accept"]').click();
    await page.waitForFunction(() => window.posthog && window.posthog.__SV === 1);
    await page.locator("#menu").tap();
    await page.locator("#sidebar.open").waitFor({ state: "visible" });
    await page.locator('[data-view="patients"]').tap();
    const analyticsEvents = await page.evaluate(() => window.posthog.filter(item => Array.isArray(item) && item[0] === "capture").map(item => item[1]));
    assert.ok(analyticsEvents.includes("mediflow_demo_opened"), "consent should initialise the analytics SDK");
    assert.ok(analyticsEvents.includes("mediflow_view_opened"), "allowlisted view events should be queued after consent");
    assert.deepEqual(errors, [], `Browser runtime errors: ${errors.join("; ")}`);
    console.log(JSON.stringify({
      result: "passed",
      desktop_viewport: "1440x1000",
      mobile_viewport: "390x844",
      verified: expected.map(x => x[2]).concat(["navigation","review submit","CSV export","empty-storage recovery","mobile horizontal overflow","hospital analytics and CSV export","role-based access matrix","role switching and restricted navigation","employee-linked handover acknowledgement","eight-workstream reviewer walkthrough","governance incident intake, privacy review, policy acknowledgement and AI human-review persistence"]),
      runtime_errors: errors
    }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
