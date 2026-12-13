/* Design themes runtime (generated into each tool by shared/design-themes/build.mjs; edit the source there).
   Applies the saved theme to <html data-design>, loads its web fonts, and offers a small picker. */
(function () {
  var KEY = "eo-design";
  var THEMES = __THEMES__;
  var root = document.documentElement;
  function valid(id) { for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return true; return false; }
  function get() { var v = null; try { v = localStorage.getItem(KEY); } catch (e) {} return valid(v) ? v : "classic"; }
  function fonts(id) {
    for (var i = 0; i < THEMES.length; i++) {
      var t = THEMES[i];
      if (t.id !== id || !t.fonts || document.getElementById("eo-font-" + id)) continue;
      var l = document.createElement("link");
      l.id = "eo-font-" + id; l.rel = "stylesheet"; l.href = t.fonts;
      (document.head || root).appendChild(l);
    }
  }
  function apply(id) {
    if (id === "classic") root.removeAttribute("data-design"); else root.setAttribute("data-design", id);
    fonts(id);
    try { window.dispatchEvent(new CustomEvent("eo-design", { detail: id })); } catch (e) {}
  }
  function set(id) {
    if (!valid(id)) id = "classic";
    try { if (id === "classic") localStorage.removeItem(KEY); else localStorage.setItem(KEY, id); } catch (e) {}
    apply(id);
  }
  function swatches(t) {
    return t.swatches.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("");
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  /** Cards for a settings page: returns HTML; clicks are handled by bindCards(container). */
  function cards() {
    var cur = get();
    return '<div class="eo-cards" role="radiogroup" aria-label="Design theme">' + THEMES.map(function (t) {
      var on = t.id === cur;
      return '<button type="button" class="eo-card' + (on ? " on" : "") + '" role="radio" aria-checked="' + on + '" data-eo="' + t.id + '">' +
        '<span class="eo-sw">' + swatches(t) + '</span><b>' + esc(t.name) + '</b><small>' + esc(t.tagline) + "</small></button>";
    }).join("") + "</div>";
  }
  function bindCards(el) {
    el.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-eo]");
      if (!b) return;
      set(b.getAttribute("data-eo"));
      var all = el.querySelectorAll("[data-eo]");
      for (var i = 0; i < all.length; i++) { var on = all[i] === b; all[i].classList.toggle("on", on); all[i].setAttribute("aria-checked", String(on)); }
    });
  }
  /** A small popover picker attached to a button, for tools without a settings page. */
  function picker(btn) {
    var pop = null;
    function close() { if (pop) { pop.remove(); pop = null; btn.setAttribute("aria-expanded", "false"); } }
    function onDoc(e) { if (pop && !pop.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(); }
    function onKey(e) { if (e.key === "Escape") { close(); btn.focus(); } }
    btn.setAttribute("aria-haspopup", "dialog");
    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", function () {
      if (pop) return close();
      pop = document.createElement("div");
      pop.className = "eo-pop";
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "Design theme");
      pop.innerHTML = '<div class="eo-pop-h">Design theme<span>Saved in this browser</span></div>' + cards();
      document.body.appendChild(pop);
      bindCards(pop);
      var r = btn.getBoundingClientRect();
      pop.style.top = Math.round(r.bottom + 8) + "px";
      pop.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + "px";
      btn.setAttribute("aria-expanded", "true");
      var first = pop.querySelector(".eo-card.on") || pop.querySelector(".eo-card");
      if (first) first.focus();
    });
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
  }
  window.addEventListener("storage", function (e) { if (e.key === KEY) apply(get()); });
  apply(get());
  window.EODesign = { themes: THEMES, get: get, set: set, cards: cards, bindCards: bindCards, picker: picker };
})();
