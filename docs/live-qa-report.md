# MediFlow AI Demo – Live QA findings

**Reviewed:** 26 December 2026  
**URL:** https://sivaprasath089.github.io/MediFlow-AI-Demo/  
**Scope:** Read-only desktop browser review. No records were created, changed or deleted.

## Results

- Command Center: rendered with expected dashboard sections and no visible overlap or clipping.
- Reviewer Feedback: rendered with role, module, rating, feedback type, severity, device, description and reproduction fields. Inbox and CSV export control were visible. The form was not submitted.
- Navigation: Patients, Patient Journey, Arrival & Companions, Employees, Inventory, Billing, Event Ledger and Reviewer Feedback opened.
- **Important issue:** list areas appeared empty despite demo data and explicit record counts. A follow-up inspection found the Patient Journey selector and timeline populated, so a total JavaScript failure is not established.

## Reproducible empty areas

1. Patients: patient table body empty although the page says `5 demo patients`.
2. Arrival: arrival table body empty.
3. Employees: employee table body empty.
4. Inventory: stock rows, metrics and refill list empty.
5. Billing: invoice and tariff rows empty.
6. Event Ledger: rows and metrics empty.

Patient Journey was partially populated during the follow-up inspection: the patient selector and five-event timeline appeared functional.

## Root-cause status

**Root cause confirmed by source inspection:** the JavaScript bound click handlers to `#patientModalClose` and `#patientModal`, but the published HTML was missing the patient modal container. The first null-element binding threw during script initialization, preventing later table rendering and event-handler setup. The modal markup has now been restored. A browser smoke test was added to catch this class of initialization failure. Deployment and browser-test results for the fix are tracked in GitHub Actions.

## Reviewer Feedback notes

The feedback screen is visually clear and exposes useful review categories. Submit-time validation was not tested. Add visible required indicators and accessible labels as a follow-up improvement.

## Fixes committed after the review

- Restored the missing patient profile modal and close control that halted app initialization.
- Added a visible **Restore demo data** action for stale or empty browser-local demo storage; it confirms before replacing local demo records and keeps reviewer feedback.
- Seeded the event ledger with fictional sample activity and added empty-state messages for workforce and inventory tables.
- Made the Patient Journey selector rebuild from current patient records and refresh after patient registration / saved timeline loading.
- Added Playwright browser smoke tests for seeded records, navigation, reviewer submission, CSV export, stale-storage recovery and a 390px mobile viewport.

## Remaining engineering checks

1. Confirm the automated Playwright CI run passes, including the 390px mobile horizontal-overflow check and patient CRUD/recovery tests.
2. Test mobile screen interaction on a real Android device.
3. Add production backend, authenticated roles, tenant isolation and server-side audit controls before real clinic data is considered.
4. Keep all public demo data fictional.

## Limitations

This GitHub Pages demo uses browser-local data and is not a production hospital system. The review did not test authentication, tenant isolation, clinical correctness, payment processing, security, performance or accessibility conformance.
