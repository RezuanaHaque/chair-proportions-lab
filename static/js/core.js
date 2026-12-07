// Shared state, data loading and chart helpers. Every tab module registers a render function here.
window.Lab = (() => {
  const params = new URLSearchParams(location.search);
  const state = {
    tab: (location.hash || "#geometry").slice(1),
    mesh: params.get("mesh") || (window.MESH_IDS || [])[0] || "chair_0884",
    group: params.get("group") || "Seat",
    online: params.get("online") === "1",
    priceRange: null,
    sex: params.get("sex") || "All",
    seat: Number(params.get("seat")) || 45,
    region: params.get("region") || "All",
    sub: params.get("sub") || "Chairs",
  };
  const data = { meshes: [], geoms: new Map() };
  const renderers = {};          // tab -> function
  const dirty = new Set();       // tabs needing a redraw when shown
  const listeners = [];

  // ---------- formatting / DOM helpers
  const fmt = d3.format(",.0f"), fmt1 = d3.format(",.1f"), fmt2 = d3.format(",.2f"), pct = d3.format(".0%");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const meshColor = (id) => css(`--m${Math.max(0, data.meshes.findIndex((m) => m.model_id === id))}`);
  const meshById = (id) => data.meshes.find((m) => m.model_id === id);
  const SHOE = 2.5;

  const tip = document.getElementById("tooltip");
  function showTip(event, html) {
    tip.innerHTML = html;
    tip.style.opacity = 1;
    const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
    let x = event.clientX + pad, y = event.clientY + pad;
    if (x + w > innerWidth - 8) x = event.clientX - w - pad;
    if (y + h > innerHeight - 8) y = event.clientY - h - pad;
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  }
  const hideTip = () => { tip.style.opacity = 0; };

  /** Clear `el` and add a responsive SVG. Returns sizes and an inner <g> translated by the margins. */
  function frame(el, height, m) {
    const width = Math.max(300, el.clientWidth || 600);
    d3.select(el).selectAll("*").remove();
    const svg = d3.select(el).append("svg").attr("viewBox", [0, 0, width, height]).attr("role", "img");
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    return { svg, g, width, height, m, iw: width - m.left - m.right, ih: height - m.top - m.bottom };
  }
  function axisLabels(f, xText, yText) {
    if (xText) f.g.append("text").attr("class", "axis-label").attr("x", f.iw / 2).attr("y", f.ih + 38).attr("text-anchor", "middle").text(xText);
    if (yText) f.g.append("text").attr("class", "axis-label").attr("transform", "rotate(-90)").attr("x", -f.ih / 2).attr("y", -f.m.left + 14).attr("text-anchor", "middle").text(yText);
  }
  function gridY(f, y, ticks = 5) {
    f.g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(ticks).tickSize(-f.iw).tickFormat(""));
  }
  function legend(svg, x, y, items) {
    const g = svg.append("g").attr("class", "legend").attr("transform", `translate(${x},${y})`);
    items.forEach(([label, color], i) => {
      const row = g.append("g").attr("transform", `translate(0,${i * 18})`);
      row.append("rect").attr("width", 10).attr("height", 10).attr("y", -8).attr("rx", 2).attr("fill", color);
      row.append("text").attr("x", 16).attr("y", 1).text(label);
    });
  }

  // ---------- data
  const cache = new Map();
  function getJSON(url) {
    if (!cache.has(url)) cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json(); }));
    return cache.get(url);
  }
  function geom(id) { return getJSON(`api/meshes/${encodeURIComponent(id)}`); }
  async function bodies() {
    const res = await getJSON("api/bodies");
    if (!res._rows) res._rows = res.data.map((row) => Object.fromEntries(res.columns.map((c, i) => [c, row[i]])));
    return res._rows;
  }

  // ---------- state changes
  function set(patch) {
    const changed = Object.keys(patch).filter((k) => state[k] !== patch[k]);
    if (!changed.length) return;
    Object.assign(state, patch);
    listeners.forEach((fn) => fn(changed));
    Object.keys(renderers).forEach((t) => dirty.add(t));
    render();
  }
  function on(fn) { listeners.push(fn); }
  function register(tab, fn) { renderers[tab] = fn; dirty.add(tab); }
  async function render() {
    const tab = state.tab;
    if (!renderers[tab] || !dirty.has(tab)) return;
    dirty.delete(tab);
    try { await renderers[tab](); } catch (e) { console.error(e); }
  }
  function redrawAll() { Object.keys(renderers).forEach((t) => dirty.add(t)); render(); }

  return { state, data, set, on, register, render, redrawAll, getJSON, geom, bodies,
    fmt, fmt1, fmt2, pct, esc, css, meshColor, meshById, showTip, hideTip, frame, axisLabels, gridY, legend, SHOE };
})();
