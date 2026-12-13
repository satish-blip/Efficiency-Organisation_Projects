/* Design themes runtime (generated into each tool by shared/design-themes/build.mjs; edit the source there).
   Applies the saved theme to <html data-design>, loads its web fonts, and offers a small picker. */
(function () {
  var KEY = "eo-design";
  var THEMES = [{"id":"classic","name":"Classic","tagline":"This tool's original look.","swatches":["#0b1120","#38bdf8","#10b981","#f1f5f9"]},{"id":"monolith","name":"Monolith Signal","tagline":"Minimalist futurist: black, white and one chartreuse signal.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Inter+Tight:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500","swatches":["#FAFAF8","#0A0A0A","#D4FF3A","#050505"]},{"id":"boardroom","name":"Boardroom Confetti","tagline":"Playful executive: editorial serif, navy and a coral wink.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Instrument+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&family=Caveat:wght@600","swatches":["#FBF8F3","#14213D","#FF6B4A","#14213D"]},{"id":"dialup","name":"Dial-Up Deluxe","tagline":"Neo-retro tech: window chrome, hard shadows, cobalt and pink.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=Space+Mono:wght@400;700&family=Silkscreen","swatches":["#F2F1EC","#2D3FE0","#FF4FA3","#12121C"]},{"id":"moss","name":"Moss and Linen","tagline":"Organic premium: linen, forest moss, soft serif and gentle curves.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Newsreader:opsz,wght@6..72,400;6..72,500&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=DM+Mono:wght@400;500","swatches":["#F6F1E7","#3F5A3C","#C9A14A","#1C2419"]},{"id":"petri","name":"Petri Dish","tagline":"Creative laboratory: a cell grid, mono labels and reagent green.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Unbounded:wght@600;800&family=Inter+Tight:wght@500;600;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500","swatches":["#F4F4F2","#0B0B0D","#39FF88","#0B0B0D"]},{"id":"chrono","name":"Chrono Swiss","tagline":"Swiss precision: exposed hairlines, mono telemetry, acid chartreuse.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500","swatches":["#F7F7F5","#0A0A0B","#CCFF00","#0A0A0B"]},{"id":"marginalia","name":"Marginalia Boardroom","tagline":"Broadsheet authority: Newsreader serif, Oxford navy, highlighter marigold.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400..600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500","swatches":["#FAF7F2","#111E2D","#FACC15","#111E2D"]},{"id":"phosphor","name":"Phosphor & Putty","tagline":"Workstation retro: putty desktop, 1px window frames, cobalt and phosphor green.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Space+Grotesk:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600","swatches":["#E8E6DF","#0033CC","#009E54","#111614"]},{"id":"travertine","name":"Travertine & Moss","tagline":"Calm stone: honed travertine, deep lichen, terracotta and soft daylight.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Instrument+Serif:ital@0;1&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500","swatches":["#F6F3EC","#1C2E26","#C4633E","#14221C"]},{"id":"specimen","name":"Specimen Lab 04","tagline":"Risograph lab: graph paper, Syne display, cyan, magenta and volt.","fonts":"https://fonts.googleapis.com/css2?display=swap&family=Syne:wght@700;800&family=Inter:wght@400;500;600;700&family=Space+Mono:wght@400;700","swatches":["#FAFAFC","#121318","#FF2E88","#0D0E12"]}];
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
