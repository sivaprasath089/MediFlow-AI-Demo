# MediFlow AI Demo

A mobile-responsive, fictional-data prototype for the MediFlow AI hospital operations vision.

**Live demo:** https://sivaprasath089.github.io/MediFlow-AI-Demo/  
**Secure portal shell:** https://sivaprasath089.github.io/MediFlow-AI-Demo/portal.html (API origin intentionally unconfigured until production hosting is ready).

## Demo modules

- **Healthcare Command Center:** overview of demo clinic activity and tasks.
- **Patients:** register, search, view, edit and delete fictional patient profiles.
- **Patient Journey:** inspect illustrative patient timeline events.
- **Appointments:** review and confirm demo bookings; create a demo appointment.
- **Tasks & follow-ups:** add, approve, reject and complete demo workflow tasks.
- **Arrival & companions:** record who accompanied a patient, their relationship, attending staff and current location/status.
- **Patient care events:** add fictional triage, consultation, diagnostics, procedure, medication-administration, nursing/handover and discharge events to a patient timeline. Medication events require an order reference and an explicit administration status.
- **Employees & shifts:** view a fictional employee directory and add demo staff entries.
- **Inventory & supplies:** review central and department-level balances for medicines and consumables, add catalogue items, transfer stock and request emergency refills.
- **Billing & payment integrity:** create itemised invoices from a fixed demo tariff catalogue, record partial payments, reject duplicate references and calculate balances. These are simulated local entries, not real payment processing.
- **Event ledger:** review and export local demo events.
- **Reviewer feedback:** rate modules, submit bug reports and usability/accessibility feedback, describe reproduction steps and severity, review local submissions and export them as CSV. Feedback stays in the current browser only.
- **Seven-workstream reviewer walkthrough:** a guided route through the Command Center, patient journey, workforce, inventory, procurement/equipment, Operations Assistant and reviewer feedback.
- **Accountable patient handovers:** new transfers link the sending and receiving staff to employee-directory IDs; only the named receiving employee can acknowledge a newly recorded handover. The original transfer remains in the timeline and the acknowledgement is appended as a separate event.
- **Live QA report:** see [docs/live-qa-report.md](docs/live-qa-report.md) for the latest review results and limitations.

## Important limitations

This is a prototype, not a production hospital information system.

- Use fictional data only. Never enter real patient, employee, clinical or financial information.
- Demo records are stored in browser localStorage and are not shared across devices or users.
- The demo workspaces remain browser-local and are not production authenticated. A separate secure portal shell is now available at `portal.html`; it uses the first-party API login and bearer-token contracts when configured, but its `config.js` API origin is intentionally blank until a production HTTPS API is deployed. Do not enter real patient data in the demo.
- The activity ledger is a local demonstration and is not tamper-proof.
- Staff credentials and stock data are illustrative and not verified.
- Companion presence does not grant access to confidential patient information.

## Optional usage analytics

The demo includes optional PostHog usage analytics. Tracking starts only after a visitor explicitly accepts the consent banner. Only allowlisted workspace-view and generic action names are sent; patient details, form values, clinical information, billing amounts and assistant prompts are not collected. PostHog may process standard connection metadata. Automatic capture and session replay are disabled. Declining analytics keeps tracking disabled.

## Secure portal workspaces

The separate authenticated portal shell includes the persistent API-facing views for patient registration and timeline, patient arrivals, clinician encounter drafts/signatures/amendments, doctor-signed medication orders, appointments, care-team handovers, tasks, workforce attendance/shifts, pharmacy catalogue/batches/FEFO dispensing/quarantine/replenishment and the human-reviewed Operations Assistant. The UI hides controls outside the relevant role; the API remains the authority for permissions. Store Officers can manage inventory and independent replenishment review but cannot issue medication stock. Medication dispensing requires a matching signed doctor order and is quantity-limited.

## Secure portal integration boundary

The separate secure portal is not the demo's data store. It uses `POST /auth/login`, short-lived in-memory bearer tokens and the authenticated `/api/v1` routes. Before enabling it, deploy the FastAPI/PostgreSQL service, set `FRONTEND_ORIGINS` to the exact GitHub Pages origin, configure `config.js` with the HTTPS API base URL, and verify TLS, rate limits, backups, monitoring and clinic bootstrap. The static site contains no API secrets. Its browser smoke test uses a mocked API and is not a production connectivity or clinical acceptance test.

## Local data reset

Clear this site's browser storage to reset the local demo records. This removes demo data only from that browser/device.

## Product vision

MediFlow AI aims to connect the complete hospital journey through a Healthcare Command Center and a Complete Hospital Event Ledger. See the [private project repository](https://github.com/sivaprasath089/MediFlow-AI) for the full architecture, security principles, product vision and phased roadmap.

## Automated quality checks

- [Browser smoke tests](.github/workflows/browser-smoke.yml) run in Chromium on every push and pull request. They cover seeded module data, all 16 Clinic Administrator menu destinations on a 390px mobile viewport, one-touch outside-area drawer dismissal without losing the current workspace, Escape dismissal, patient and appointment persistence, task ownership/approval, linked-record deletion protection, HTML escaping, CSV formula safety, analytics consent/event queuing, reviewer feedback submission/export and stale local-data recovery.
- [Latest live QA report](docs/live-qa-report.md) records observed issues, confirmed fixes and remaining production limitations.


## Phase 7 — role-specific Command Center

The Command Center now renders a different operational snapshot for each of the eight demo roles: clinic administrator, doctor, nurse, reception, finance officer, pharmacist, store officer and biomedical technician. Metrics and review signals are calculated from synthetic records stored in the current browser. Role-specific cards do not display other domains' headline values; finance is kept separate from patient/clinical workspace summaries.

Review signals link only to workspaces allowed by the selected demo role. Every recommendation is a human-review prompt; the dashboard never performs a clinical, finance, stock or staff action. The snapshot is refreshed locally and does not connect to a live Creator backend.

The browser smoke suite checks all eight role dashboards, expected role metrics, forbidden cross-domain values, human-review messaging and role-permitted alert navigation.


## Governance & safety workspace

The fictional-data demo includes a Governance & Safety workspace for incident intake, privacy-request review, policy acknowledgements and human review of AI recommendations. Entries are saved only in browser localStorage and can be exported as a CSV. Demo administrator decisions require a rationale; the workspace never erases data, executes recommendations or changes clinical, financial, workforce or inventory records. These local entries are not a protected audit trail or legal privacy workflow.

All demo roles can open the governance workspace to submit a synthetic incident, privacy request, policy acknowledgement or AI review item. Only the Clinic Administrator demo role sees decision controls. The role selector is a demonstration aid, not authentication or production authorization. Never enter real patient or staff information.


## Complete frontend workspace

The expanded, frontend-first clinic workspace is available at [workspace.html](./workspace.html). It includes role-aware navigation for patient care, clinical encounters, workforce, pharmacy, inventory, finance, AI operations, governance, administration and integrations. The experience supports browser-local synthetic record creation/editing, CSV export, workspace search, dark/light theme, mobile navigation and demo role switching.

**Important:** this is a frontend demonstration layer. All records are fictional and stored in browser localStorage. Role switching is for demonstration only and is not production authentication or authorization. No live API, database, payment service or clinical system is connected. Connect the already-developed backend only after the frontend review and integration gate.
