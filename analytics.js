/* MediFlow AI — privacy-first optional PostHog analytics.
 * This prototype contains fictional demo data only.
 * Add the PostHog project key below to enable the consent prompt.
 * Never send patient names, IDs, contact details, clinical data, prompts or billing values.
 */
(() => {
  "use strict";
  const CONFIG = {
    apiKey: "phc_qw7Pe3Azwwt9kYaAcaN6RzF9z5GZF2hVr6em2hssBYST", // Add the public PostHog project key from Project Settings.
    apiHost: "https://us.i.posthog.com"
  };
  const CONSENT_KEY = "mediflow_demo_analytics_consent_v1";
  let memoryConsent = null;
  function readConsent() { try { return localStorage.getItem(CONSENT_KEY) || memoryConsent; } catch (_) { return memoryConsent; } }
  function writeConsent(value) { memoryConsent = value; try { localStorage.setItem(CONSENT_KEY, value); } catch (_) {} }
  const allowedViews = new Set(["overview", "patients", "journey", "appointments", "tasks", "billing", "doctors", "arrival", "employees", "inventory", "ledger", "reviews"]);
  const actionIds = {
    newAppointment: "create_appointment",
    newAppointment2: "create_appointment",
    addPatient: "create_patient",
    addTask: "create_task",
    export: "export_report",
    billingExport: "export_billing_summary",
    suggest: "use_assistant_suggestion",
    recordArrival: "record_arrival",
    recordCareEvent: "record_care_event",
    addEmployee: "add_employee",
    addStock: "add_inventory_item",
    stockTransfer: "transfer_stock",
    requestRefill: "request_emergency_refill",
    newInvoice: "create_demo_invoice",
    exportLedger: "export_event_ledger",
    exportReviews: "export_reviewer_feedback",
    restoreDemoData: "restore_demo_data",
    audit: "open_activity_feed",
    tour: "open_product_tour"
  };
  let ready = false;

  function injectStyles() {
    if (document.getElementById("mf-analytics-style")) return;
    const style = document.createElement("style");
    style.id = "mf-analytics-style";
    style.textContent = `
      #mf-analytics-consent{position:fixed;z-index:50;left:14px;right:14px;bottom:14px;max-width:560px;margin-left:auto;padding:15px;border:1px solid rgba(166,242,232,.28);border-radius:16px;background:rgba(10,24,31,.96);color:#effafa;box-shadow:0 16px 48px #0009;backdrop-filter:blur(18px);font:12px/1.5 system-ui,sans-serif}
      #mf-analytics-consent p{margin:0 0 10px;color:#b6c8cc}
      #mf-analytics-consent strong{display:block;margin-bottom:4px;font-size:13px}
      #mf-analytics-consent .mf-consent-actions{display:flex;gap:8px;flex-wrap:wrap}
      #mf-analytics-consent button{min-height:38px;padding:8px 12px;border:1px solid rgba(166,242,232,.25);border-radius:10px;background:#1a343b;color:#e9ffff;font:600 11px system-ui,sans-serif}
      #mf-analytics-consent button[data-choice="accept"]{background:#a6f2e8;color:#10282b}
      @media(max-width:480px){#mf-analytics-consent{left:10px;right:10px;bottom:10px}}
    `;
    document.head.append(style);
  }

  function loadPostHog() {
    if (ready || !CONFIG.apiKey) return;
    ready = true;
    (function (d, w) {
      const p = w.posthog = w.posthog || [];
      if (p.__SV) return;
      p._i = [];
      p.init = function (key, options, name) {
        function stub(target, method) {
          const parts = method.split(".");
          if (parts.length === 2) { const parent = parts[0]; target[parent] = target[parent] || []; target = target[parent]; method = parts[1]; }
          target[method] = function () { target.push([method].concat([].slice.call(arguments))); };
        }
        const methods = "capture identify alias people.set people.set_once people.unset reset opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing".split(" ");
        p._i.push([key, options, name]);
        for (let i = 0; i < methods.length; i++) stub(p, methods[i]);
        p.__SV = 1;
      };
      p.init(CONFIG.apiKey, {
        api_host: CONFIG.apiHost,
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_session_recording: true,
        disable_surveys: true,
        person_profiles: "never",
        persistence: "memory",
        loaded: function (client) { client.opt_in_capturing(); }
      });
      const script = d.createElement("script");
      script.async = true;
      script.src = CONFIG.apiHost.replace(/\/$/, "") + "/static/array.js";
      const first = d.getElementsByTagName("script")[0];
      first.parentNode.insertBefore(script, first);
    })(document, window);
    window.posthog.capture("mediflow_demo_opened", { environment: "fictional_demo" });
  }

  function track(event, properties) {
    if (ready && window.posthog && typeof window.posthog.capture === "function") {
      window.posthog.capture(event, properties || {});
    }
  }

  function showConsent() {
    if (!CONFIG.apiKey || readConsent()) return;
    injectStyles();
    const banner = document.createElement("section");
    banner.id = "mf-analytics-consent";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Optional usage analytics");
    banner.innerHTML = '<strong>Help improve the MediFlow demo?</strong><p>Optional, limited workspace-usage events only. PostHog may process standard connection metadata. No patient details, form values, clinical information, billing amounts, or assistant prompts are collected. Session replay and automatic click capture are disabled.</p><div class="mf-consent-actions"><button type="button" data-choice="accept">Allow usage analytics</button><button type="button" data-choice="decline">No thanks</button></div>';
    banner.addEventListener("click", event => {
      const choice = event.target.closest("button[data-choice]");
      if (!choice) return;
      writeConsent(choice.dataset.choice);
      banner.remove();
      if (choice.dataset.choice === "accept") loadPostHog();
    });
    document.body.append(banner);
  }

  document.addEventListener("click", event => {
    const nav = event.target.closest("[data-view], [data-goto]");
    if (nav) {
      const view = nav.dataset.view || nav.dataset.goto;
      if (allowedViews.has(view)) track("mediflow_view_opened", { view });
    }
    const button = event.target.closest("button[id]");
    if (button && actionIds[button.id]) {
      track("mediflow_demo_action", { action: actionIds[button.id] });
    }
  });

  document.addEventListener("submit", event => {
    if (event.target && event.target.id === "ask") {
      track("mediflow_assistant_demo_used", { action: "submit_prompt" });
    }
  });

  function start() {
    if (!CONFIG.apiKey) return;
    const consent = readConsent();
    if (consent === "accept") loadPostHog();
    else if (!consent) showConsent();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
