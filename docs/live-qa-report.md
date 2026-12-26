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

The browser automation could not access DevTools console errors, network response headers or a configurable viewport. The source repository contains the seeded arrays, render functions and initialization calls, but the exact runtime failure or deployment/cache cause is **not confirmed**. Do not treat a script parsing failure as a verified diagnosis.

## Reviewer Feedback notes

The feedback screen is visually clear and exposes useful review categories. Submit-time validation was not tested. Add visible required indicators and accessible labels as a follow-up improvement.

## Next engineering checks

1. Capture the deployed-page JavaScript console error using a real browser console.
2. Add browser smoke tests asserting seeded records appear in every data list.
3. Surface initialization errors instead of silently leaving empty tables.
4. Test list views at desktop and real mobile viewports.
5. Keep all public demo data fictional.

## Limitations

This GitHub Pages demo uses browser-local data and is not a production hospital system. The review did not test authentication, tenant isolation, clinical correctness, payment processing, security, performance or accessibility conformance.
