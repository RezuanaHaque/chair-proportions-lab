// Tabs, controls, KPI strip and start-up.
(() => {
  const L = Lab;
  const TABS = {
    geometry: ["Geometry", "Measure the five chair meshes: views, elevations, detail and an estimated seat height."],
    bodies: ["Bodies & fit", "ANSUR II body measurements: which seat heights and widths fit real people, and how big each mesh would be if built to fit."],
    market: ["IKEA market", "481 IKEA chair listings: proportions against the meshes, prices, and what the data leaves out."],
    sales: ["Store sales", "Superstore furniture orders: how chairs sell, and what discounts do to profit."],
    sources: ["Data & sources", "Where every number comes from, how the datasets connect, and their limits."],
  };

  function kpi(v, l, hot) { return `<div class="kpi${hot ? " hot" : ""}"><div class="v">${v}</div><div class="l">${l}</div></div>`; }
  async function updateKpis() {
    const el = document.getElementById("kpis");
    const m = L.meshById(L.state.mesh);
    if (!m) return;
    const t = L.state.tab;
    if (t === "geometry") {
      el.innerHTML = kpi(m.model_id, "selected mesh", true) + kpi(L.fmt(m.vertices), "vertices") + kpi(L.fmt2(m.height_to_width), "height ÷ width") + kpi(L.fmt2(m.seat_ratio_est), "seat ÷ height (est.)");
    } else if (t === "bodies") {
      const rows = (await L.bodies()).filter((r) => L.state.sex === "All" || r.sex === L.state.sex);
      const fit = d3.mean(rows, (r) => (r.popliteal_height_cm + L.SHOE >= L.state.seat ? 1 : 0));
      const k = L.state.seat / m.seat_height_est;
      el.innerHTML = kpi(L.fmt(rows.length), "people") + kpi(`${L.fmt1(L.state.seat)} cm`, "seat height") + kpi(L.pct(fit), "feet reach floor", true) + kpi(`${L.fmt(m.extent_z * k)} cm`, `${m.model_id} scaled height`);
    } else if (t === "market") {
      const rows = Lab.marketFiltered ? Lab.marketFiltered() : [];
      const pts = rows.filter((r) => r.width_cm && r.height_cm);
      el.innerHTML = kpi(L.fmt(rows.length), "listings shown") + kpi(rows.length ? `${L.fmt(d3.median(rows, (r) => r.price_sar))}` : "—", "median SAR")
        + kpi(pts.length ? L.fmt2(d3.median(pts, (r) => r.height_cm / r.width_cm)) : "—", "median H/W") + kpi(L.fmt2(m.height_to_width), `${m.model_id} H/W`, true);
    } else if (t === "sales") {
      const rows = Lab.salesRows ? Lab.salesRows() : [];
      const s = d3.sum(rows, (r) => r.sales_usd), p = d3.sum(rows, (r) => r.profit_usd);
      el.innerHTML = kpi(L.fmt(rows.length), "order lines") + kpi(`$${L.fmt(s)}`, "sales") + kpi(`$${L.fmt(p)}`, "profit", p < 0) + kpi(L.pct(s ? p / s : 0), "margin", true);
    } else {
      el.innerHTML = kpi("4", "sources") + kpi("5", "meshes") + kpi("6,068", "people") + kpi("1,098", "chair records");
    }
  }
  Lab.updateKpis = updateKpis;

  function showTab(tab) {
    if (!TABS[tab]) tab = "geometry";
    L.state.tab = tab;
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
    document.querySelectorAll(".tabpanel").forEach((p) => { p.hidden = p.id !== `tab-${tab}`; });
    document.getElementById("tab-title").textContent = TABS[tab][0];
    document.getElementById("tab-desc").textContent = TABS[tab][1];
    if (location.hash !== `#${tab}`) history.replaceState(null, "", `${location.search}#${tab}`);
    L.render().then(updateKpis);
    document.dispatchEvent(new CustomEvent("lab:tab", { detail: tab }));
  }

  // ---------- controls
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  addEventListener("hashchange", () => showTab(location.hash.slice(1)));
  const seg = (id, key, attr) => {
    const host = document.getElementById(id);
    const sync = () => host.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset[attr] === L.state[key]));
    host.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) L.set({ [key]: b.dataset[attr] }); });
    L.on(sync); sync();
  };
  seg("group-seg", "group", "group");
  seg("sex-seg", "sex", "sex");
  seg("region-seg", "region", "region");
  seg("subcat-seg", "sub", "sub");
  const online = document.getElementById("online-check");
  online.checked = L.state.online;
  online.addEventListener("change", () => L.set({ online: online.checked }));
  const slider = document.getElementById("seat-slider");
  slider.value = L.state.seat;
  let raf;
  slider.addEventListener("input", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => L.set({ seat: Number(slider.value) })); });

  L.on(() => updateKpis());
  let t;
  addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => L.redrawAll(), 200); });

  // ---------- start
  (async () => {
    L.data.meshes = await L.getJSON("api/meshes");
    if (!L.meshById(L.state.mesh)) L.state.mesh = L.data.meshes[0].model_id;
    await L.renderCards();
    showTab(L.state.tab);
    document.dispatchEvent(new CustomEvent("lab:ready"));
  })().catch((e) => {
    console.error(e);
    document.querySelector(".main").insertAdjacentHTML("afterbegin", `<p class="card">Data failed to load: ${L.esc(e.message)}</p>`);
  });
})();
