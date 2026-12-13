/* Minimalistic Mode runtime (generated into each vanilla tool by shared/minimal-mode/build.mjs; edit the source there).
   Load it in <head>, before the body renders, so the mode applies with no flash.
   - Sets data-minimalistic-mode="true" on <html> when the mode is on (localStorage "eo-minimal", or ?minimal=1 / ?minimal=0).
   - Keeps every [data-eo-minimal-toggle] button in step (aria-pressed, On / Off), and Alt+M toggles outside text fields.
   - Advanced options disclosures (.eo-adv), a calm Undo bar, and safe draft autosave. */
(function () {
  var KEY = "eo-minimal";
  var DRAFT = "eo-draft:";
  var MAX = 50000;
  var ATTR = "data-minimalistic-mode";
  var root = document.documentElement;
  var listeners = [];

  function store(fn) { try { return fn(window.localStorage); } catch (e) { return null; } }
  function fromUrl() {
    try {
      var m = /[?&]minimal=([^&#]*)/.exec(location.search);
      if (!m) return null;
      return m[1] === "1" || m[1] === "true" || m[1] === "on" ? true : m[1] === "0" || m[1] === "false" || m[1] === "off" ? false : null;
    } catch (e) { return null; }
  }
  function get() { return store(function (s) { return s.getItem(KEY) === "1"; }) === true; }

  function syncToggles(on) {
    var bs = document.querySelectorAll("[data-eo-minimal-toggle]");
    for (var i = 0; i < bs.length; i++) {
      bs[i].setAttribute("aria-pressed", String(on));
      var s = bs[i].querySelector(".eo-mm-s");
      if (s) s.textContent = on ? "On" : "Off";
    }
  }
  function closeAll() {
    var a = document.querySelectorAll(".eo-adv[data-open=true]");
    for (var i = 0; i < a.length; i++) setOpen(a[i], false);
  }
  function apply(on) {
    if (on) root.setAttribute(ATTR, "true"); else root.removeAttribute(ATTR);
    syncToggles(on);
    if (on) closeAll();
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](on); } catch (e) {} }
    try { window.dispatchEvent(new CustomEvent("eo-minimal", { detail: on })); } catch (e) {}
  }
  function set(on) {
    on = !!on;
    store(function (s) { if (on) s.setItem(KEY, "1"); else s.removeItem(KEY); });
    apply(on);
  }
  function toggle() { set(!isOn()); }
  function isOn() { return root.getAttribute(ATTR) === "true"; }
  function onChange(fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; }

  /* ---------- Advanced options disclosure ---------- */
  var advN = 0;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  /** HTML for a disclosure. With the mode off its body renders in place exactly as before (display:contents). */
  function adv(inner, opts) {
    opts = opts || {};
    var id = "eo-adv-" + (++advN);
    var sum = opts.summary ? '<span class="eo-adv-sum">' + esc(opts.summary) + "</span>" : "";
    return '<div class="eo-adv' + (opts.cls ? " " + opts.cls : "") + '" data-open="false">' +
      '<button type="button" class="eo-adv-btn" aria-expanded="false" aria-controls="' + id + '"><span class="eo-adv-ch" aria-hidden="true">▸</span>' +
      esc(opts.label || "Advanced options") + sum + "</button>" +
      '<div class="eo-adv-body" id="' + id + '">' + inner + "</div></div>";
  }
  function setOpen(el, open) {
    el.setAttribute("data-open", String(open));
    var b = el.querySelector(".eo-adv-btn");
    if (b) b.setAttribute("aria-expanded", String(open));
  }

  /* ---------- calm Undo bar ---------- */
  var bar = null, barT = 0;
  function hideBar() { if (bar) { bar.remove(); bar = null; } clearTimeout(barT); }
  /** Shows "<message> [Undo]" for ms (default 8 s). Undo runs once; no animation, no focus steal. */
  function undo(message, fn, ms) {
    hideBar();
    bar = document.createElement("div");
    bar.className = "eo-mm-undo";
    bar.setAttribute("role", "status");
    bar.innerHTML = "<span>" + esc(message) + '</span><button type="button">Undo</button><button type="button" class="eo-mm-x" aria-label="Dismiss">✕</button>';
    var bs = bar.querySelectorAll("button");
    bs[0].onclick = function () { hideBar(); if (fn) fn(); };
    bs[1].onclick = hideBar;
    // Inside an open modal <dialog> the rest of the page is inert, so the bar goes into the dialog.
    (document.querySelector("dialog[open]") || document.body).appendChild(bar);
    barT = setTimeout(hideBar, ms || 8000);
  }

  /* ---------- drafts ---------- */
  var SECRET = /pass(word)?|secret|token|api[-_ ]?key|^key$|credential/i;
  function draft(key) {
    var k = DRAFT + key;
    return {
      load: function () { var raw = store(function (s) { return s.getItem(k); }); if (!raw) return null; try { return JSON.parse(raw); } catch (e) { return null; } },
      /** Returns "saved", "too-big" or "error". */
      save: function (obj, maxBytes) {
        var raw; try { raw = JSON.stringify(obj); } catch (e) { return "error"; }
        if (raw.length > (maxBytes || MAX)) return "too-big";
        return store(function (s) { s.setItem(k, raw); return "saved"; }) || "error";
      },
      clear: function () { store(function (s) { s.removeItem(k); }); },
    };
  }
  function fieldName(f) { return f.getAttribute("data-eo-save") || f.name || f.id || ""; }
  function savable(f, exclude) {
    var n = fieldName(f), t = (f.type || "").toLowerCase();
    if (!n || f.disabled || f.hasAttribute("data-eo-nosave")) return false;
    if (t === "password" || t === "file" || t === "hidden" || t === "submit" || t === "button" || t === "reset") return false;
    if (SECRET.test(n) || SECRET.test(f.autocomplete || "")) return false;
    return !(exclude && exclude.indexOf(n) >= 0);
  }
  function fields(rootEl, exclude) {
    var all = rootEl.querySelectorAll("input,select,textarea"), out = [];
    for (var i = 0; i < all.length; i++) if (savable(all[i], exclude)) out.push(all[i]);
    if ((rootEl.tagName === "TEXTAREA" || rootEl.tagName === "INPUT") && savable(rootEl, exclude)) out.push(rootEl);
    return out;
  }
  function read(fs) {
    var d = {};
    fs.forEach(function (f) {
      var n = fieldName(f), t = (f.type || "").toLowerCase();
      if (t === "checkbox") { if (!(n in d)) d[n] = []; if (f.checked) d[n].push(f.value); }
      else if (t === "radio") { if (f.checked) d[n] = f.value; }
      else if (f.multiple) d[n] = Array.prototype.filter.call(f.options, function (o) { return o.selected; }).map(function (o) { return o.value; });
      else d[n] = f.value;
    });
    return d;
  }
  function write(fs, d) {
    fs.forEach(function (f) {
      var n = fieldName(f), t = (f.type || "").toLowerCase();
      if (!(n in d)) return;
      var v = d[n];
      if (t === "checkbox") f.checked = Array.isArray(v) && v.indexOf(f.value) >= 0;
      else if (t === "radio") f.checked = f.value === v;
      else if (f.multiple && Array.isArray(v)) Array.prototype.forEach.call(f.options, function (o) { o.selected = v.indexOf(o.value) >= 0; });
      else if (typeof v === "string") f.value = v;
    });
  }
  /**
   * Autosaves the safe fields inside rootEl while the mode is on. Never saves password, file or hidden inputs,
   * fields named like a secret, or names in opts.exclude. opts.status: element that shows a calm "Saved".
   * Returns { restored, clear(), stop() }; restored is true when a saved draft was put back.
   */
  function autosave(rootEl, key, opts) {
    opts = opts || {};
    var d = draft(key), t = 0, st = opts.status, stT = 0;
    var api = { restored: false, clear: function () { d.clear(); }, stop: function () {} };
    if (!rootEl || !isOn()) return api;
    var saved = d.load();
    if (saved && typeof saved === "object") { write(fields(rootEl, opts.exclude), saved); api.restored = true; }
    function show(text) { if (!st) return; st.textContent = text; clearTimeout(stT); stT = setTimeout(function () { st.textContent = ""; }, 2000); }
    function onInput() {
      clearTimeout(t);
      t = setTimeout(function () {
        var r = d.save(read(fields(rootEl, opts.exclude)), opts.maxBytes);
        show(r === "saved" ? "Saved" : r === "too-big" ? "Too large to keep as a draft" : "Could not save the draft in this browser");
      }, 600);
    }
    rootEl.addEventListener("input", onInput);
    rootEl.addEventListener("change", onInput);
    api.stop = function () { clearTimeout(t); rootEl.removeEventListener("input", onInput); rootEl.removeEventListener("change", onInput); };
    return api;
  }

  /* ---------- events ---------- */
  function typing(el) {
    if (!el) return false;
    var tag = el.tagName;
    return el.isContentEditable || tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && !/^(button|checkbox|radio|submit|reset)$/i.test(el.type));
  }
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    if (t.closest("[data-eo-minimal-toggle]")) { toggle(); return; }
    var b = t.closest(".eo-adv-btn");
    if (b) { var a = b.closest(".eo-adv"); setOpen(a, a.getAttribute("data-open") !== "true"); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyM" && !typing(e.target)) { e.preventDefault(); toggle(); return; }
    if (e.key === "Escape" && e.target && e.target.closest) {
      var a = e.target.closest(".eo-adv[data-open=true]");
      if (a && isOn()) { setOpen(a, false); var b = a.querySelector(".eo-adv-btn"); if (b) b.focus(); }
    }
  });
  window.addEventListener("storage", function (e) { if (e.key === KEY) apply(get()); });
  document.addEventListener("DOMContentLoaded", function () { syncToggles(isOn()); });

  var u = fromUrl();
  if (u !== null) set(u); else apply(get());
  /** Puts saved values back into the safe fields inside rootEl (used for Undo after a draft is discarded). */
  function fill(rootEl, obj) { if (rootEl && obj) write(fields(rootEl), obj); }
  window.EOMinimal = { get: isOn, set: set, toggle: toggle, onChange: onChange, adv: adv, undo: undo, draft: draft, autosave: autosave, fill: fill, snapshot: function (rootEl) { return read(fields(rootEl)); } };
})();
