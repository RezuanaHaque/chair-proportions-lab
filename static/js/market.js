// IKEA market tab.
(() => {
  const L = Lab;
  const groupColor = (g) => ({ "Seat": L.css("--seat"), "Table & chair set": L.css("--set"), "Cushion, cover or part": L.css("--part") }[g] || L.css("--other"));
  let chairs = [];

  const byGroup = () => chairs.filter((r) => (L.state.group === "All" || r.chair_group === L.state.group) && (!L.state.online || r.sellable_online));
  const filtered = () => {
    const pr = L.state.priceRange;
    return byGroup().filter((r) => !pr || (r.price_sar >= pr[0] && r.price_sar <= pr[1]));
  };

  // ---------- scatter
  function renderScatter() {
    const el = document.getElementById("scatter");
    const rows = filtered();
    const pts = rows.filter((r) => r.width_cm != null && r.height_cm != null);
    const m = L.meshById(L.state.mesh);
    const k = m.height_to_width;
    const scale = L.state.seat / m.seat_height_est;
    const sm = { w: m.extent_x * scale, h: m.extent_z * scale };
    const near = pts.filter((d) => Math.abs(d.height_cm / d.width_cm - k) / k <= 0.1).length;
    document.getElementById("scatter-count").textContent = `${pts.length} of ${rows.length} listings have both sizes; ${near} within ±10%.`;
    const f = L.frame(el, 400, { top: 16, right: 150, bottom: 46, left: 54 });
    const x = d3.scaleLinear().domain([0, Math.max(d3.max(pts, (d) => d.width_cm) || 100, sm.w * 1.05)]).nice().range([0, f.iw]);
    const y = d3.scaleLinear().domain([0, Math.max(d3.max(pts, (d) => d.height_cm) || 100, sm.h * 1.05)]).nice().range([f.ih, 0]);
    L.gridY(f, y);
    const xMax = x.domain()[1], yMax = y.domain()[1];
    // ±10% band: a triangle from the origin, clipped to the plot area.
    const clipId = "clip-scatter";
    f.svg.append("clipPath").attr("id", clipId).append("rect").attr("width", f.iw).attr("height", f.ih);
    f.g.append("path").attr("class", "ratio-band").attr("clip-path", `url(#${clipId})`)
      .attr("d", `M${x(0)},${y(0)}L${x(xMax)},${y(xMax * k * 1.1)}L${x(xMax)},${y(xMax * k * 0.9)}Z`);
    const xEnd = Math.min(xMax, yMax / k);
    f.g.append("line").attr("class", "ratio-line").attr("x1", x(0)).attr("y1", y(0)).attr("x2", x(xEnd)).attr("y2", y(k * xEnd));
    f.g.append("text").attr("class", "value").attr("x", x(xEnd) + 4).attr("y", y(k * xEnd) + 12).text(`${m.model_id} H/W ${L.fmt2(k)}`);
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x));
    f.g.append("g").call(d3.axisLeft(y));
    L.axisLabels(f, "Overall width (cm)", "Overall height (cm)");
    f.g.append("g").selectAll("circle").data(pts).join("circle").attr("class", "dot").attr("r", 4.5)
      .attr("cx", (d) => x(d.width_cm)).attr("cy", (d) => y(d.height_cm)).attr("fill", (d) => groupColor(d.chair_group)).attr("opacity", 0.85)
      .on("mousemove", (e, d) => L.showTip(e, `<b>${L.esc(d.name)}</b>${L.esc(d.product_type)}<br>W ${L.fmt(d.width_cm)} × H ${L.fmt(d.height_cm)}${d.depth_cm ? ` × D ${L.fmt(d.depth_cm)}` : ""} cm · H/W ${L.fmt2(d.height_cm / d.width_cm)}<br>${L.fmt(d.price_sar)} SAR${d.discounted ? " · discounted" : ""}`))
      .on("mouseleave", L.hideTip).on("click", (e, d) => window.open(d.link, "_blank", "noopener"));
    // scaled mesh diamond
    f.g.append("path").attr("d", d3.symbol(d3.symbolDiamond, 160)()).attr("transform", `translate(${x(sm.w)},${y(sm.h)})`)
      .attr("fill", L.meshColor(m.model_id)).attr("stroke", L.css("--ink")).attr("stroke-width", 1.5)
      .on("mousemove", (e) => L.showTip(e, `<b>${m.model_id}, scaled (hypothetical)</b>seat set to ${L.fmt1(L.state.seat)} cm (Bodies tab)<br>→ W ${L.fmt1(sm.w)} × H ${L.fmt1(sm.h)} cm`)).on("mouseleave", L.hideTip);
    const groups = [...new Set(pts.map((d) => d.chair_group))];
    L.legend(f.svg, f.width - f.m.right + 18, 30, [...groups.map((g) => [g, groupColor(g)]), [`${m.model_id} scaled ◆`, L.meshColor(m.model_id)]]);
  }

  // ---------- histogram + brush
  let brushBusy = false;
  function renderHist() {
    const el = document.getElementById("hist");
    const prices = byGroup().map((r) => r.price_sar).filter((p) => p > 0);
    const f = L.frame(el, 400, { top: 22, right: 14, bottom: 46, left: 46 });
    const x = d3.scaleLog().domain([8, 10000]).range([0, f.iw]);
    const bins = d3.bin().domain(x.domain()).thresholds(d3.range(0.9, 4.01, 0.15).map((p) => 10 ** p))(prices);
    const y = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.length) || 1]).nice().range([f.ih, 0]);
    L.gridY(f, y);
    const bars = f.g.append("g").selectAll("rect").data(bins).join("rect").attr("class", "hist-bar")
      .attr("x", (b) => x(b.x0) + 1).attr("width", (b) => Math.max(0, x(b.x1) - x(b.x0) - 2))
      .attr("y", (b) => y(b.length)).attr("height", (b) => f.ih - y(b.length));
    const mark = () => { const pr = L.state.priceRange; bars.classed("out", (b) => pr && (b.x1 < pr[0] || b.x0 > pr[1])); };
    mark();
    if (prices.length) {
      const med = d3.median(prices);
      f.g.append("line").attr("class", "ratio-line").attr("x1", x(med)).attr("x2", x(med)).attr("y1", -8).attr("y2", f.ih);
      f.g.append("text").attr("class", "value").attr("x", x(med) + 4).attr("y", -10).text(`median ${L.fmt(med)} SAR`);
    }
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).ticks(4, "~s"));
    f.g.append("g").call(d3.axisLeft(y).ticks(5));
    L.axisLabels(f, "Price (SAR, log)", "Listings");
    const brush = d3.brushX().extent([[0, 0], [f.iw, f.ih]]).on("end", (e) => {
      if (brushBusy) return;
      const pr = e.selection ? e.selection.map((v) => x.invert(v)) : null;
      L.state.priceRange = pr;  // update without redrawing the histogram so the brush stays put
      mark(); updateDependents();
    });
    const bg = f.g.append("g").attr("class", "brush").call(brush);
    bg.selectAll(".overlay").on("mousemove", (e) => {
      const [px] = d3.pointer(e);
      const b = bins.find((bb) => x(bb.x0) <= px && px < x(bb.x1));
      if (b) L.showTip(e, `<b>${L.fmt(b.x0)}–${L.fmt(b.x1)} SAR</b>${b.length} listings · drag to filter`);
    }).on("mouseleave", L.hideTip);
    if (L.state.priceRange) { brushBusy = true; bg.call(brush.move, L.state.priceRange.map(x)); brushBusy = false; }
  }

  // ---------- strip / dot plot of H/W with mesh pins
  function renderStrip() {
    const el = document.getElementById("strip");
    const pts = filtered().filter((r) => r.width_cm && r.height_cm).map((r) => ({ r, v: r.height_cm / r.width_cm }));
    const f = L.frame(el, 250, { top: 44, right: 20, bottom: 40, left: 20 });
    const x = d3.scaleLinear().domain([0, 3]).range([0, f.iw]);
    const step = 0.04, stacks = new Map();
    pts.forEach((p) => { const k = Math.round(Math.min(p.v, 2.98) / step); p.k = k; p.i = stacks.get(k) || 0; stacks.set(k, p.i + 1); });
    const maxStack = d3.max([...stacks.values()]) || 1;
    const r = Math.max(1.6, Math.min((x(step) - x(0)) / 2 - 0.3, f.ih / maxStack / 2));
    f.g.selectAll("circle").data(pts).join("circle").attr("class", "strip-dot").attr("r", r)
      .attr("cx", (p) => x(p.k * step)).attr("cy", (p) => f.ih - r - p.i * r * 2)
      .on("mousemove", (e, p) => L.showTip(e, `<b>${L.esc(p.r.name)}</b>${L.esc(p.r.product_type)}<br>H/W ${L.fmt2(p.v)}`)).on("mouseleave", L.hideTip);
    const vals = pts.map((p) => p.v);
    L.data.meshes.forEach((m, i) => {
      const sel = m.model_id === L.state.mesh, c = L.meshColor(m.model_id), px = x(m.height_to_width);
      const g = f.g.append("g").attr("class", "pin").on("click", () => L.set({ mesh: m.model_id }))
        .on("mousemove", (e) => L.showTip(e, `<b>${m.model_id}</b>H/W ${L.fmt2(m.height_to_width)} · taller-for-width than ${L.pct(d3.mean(vals, (v) => (v < m.height_to_width ? 1 : 0)) || 0)} of these listings`))
        .on("mouseleave", L.hideTip);
      g.append("line").attr("x1", px).attr("x2", px).attr("y1", -30 + (i % 3) * 12).attr("y2", f.ih).attr("stroke", c).attr("stroke-width", sel ? 3 : 1.5);
      g.append("text").attr("x", px + 3).attr("y", -32 + (i % 3) * 12).attr("fill", c).style("font-weight", sel ? 700 : 500).text(m.model_id.replace("chair_", ""));
    });
    if (vals.length) {
      const med = d3.median(vals);
      document.getElementById("strip-note").textContent = `Median listing H/W ${L.fmt2(med)} (n=${vals.length}).`;
    }
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).ticks(12));
    L.axisLabels(f, "Height ÷ width (unit-free)", null);
  }

  // ---------- category bars
  async function renderBars() {
    const data = await L.getJSON(`api/categories?online=${L.state.online ? 1 : 0}`);
    const el = document.getElementById("bars");
    const f = L.frame(el, 22 * data.length + 56, { top: 6, right: 18, bottom: 42, left: 200 });
    const y = d3.scaleBand().domain(data.map((d) => d.category)).range([0, f.ih]).padding(0.25);
    const x = d3.scaleLinear().domain([0, d3.max(data, (d) => d.q3_sar)]).nice().range([0, f.iw]);
    f.g.append("g").attr("class", "grid").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).ticks(5).tickSize(-f.ih).tickFormat(""));
    const row = f.g.append("g").selectAll("g").data(data).join("g")
      .on("mousemove", (e, d) => L.showTip(e, `<b>${L.esc(d.category)}</b>median ${L.fmt(d.median_sar)} SAR<br>middle 50%: ${L.fmt(d.q1_sar)}–${L.fmt(d.q3_sar)} SAR · ${d.n} listings`))
      .on("mouseleave", L.hideTip);
    row.append("rect").attr("class", (d) => "bar" + (d.category === "Chairs" ? " hl" : "")).attr("y", (d) => y(d.category)).attr("height", y.bandwidth()).attr("width", (d) => x(d.median_sar));
    row.append("line").attr("class", "whisker").attr("x1", (d) => x(d.q1_sar)).attr("x2", (d) => x(d.q3_sar))
      .attr("y1", (d) => y(d.category) + y.bandwidth() / 2).attr("y2", (d) => y(d.category) + y.bandwidth() / 2);
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).ticks(5, "~s"));
    f.g.append("g").call(d3.axisLeft(y).tickSize(0)).select(".domain").remove();
    L.axisLabels(f, "Price (SAR)", null);
  }

  // ---------- data completeness heatmap
  async function renderQuality() {
    const data = await L.getJSON("api/quality");
    const el = document.getElementById("quality");
    const cols = [["width", "Width"], ["height", "Height"], ["depth", "Depth"], ["discounted", "On sale"], ["online", "Online"]];
    const f = L.frame(el, 22 * data.length + 56, { top: 26, right: 10, bottom: 8, left: 200 });
    const x = d3.scaleBand().domain(cols.map((c) => c[0])).range([0, f.iw]).padding(0.04);
    const y = d3.scaleBand().domain(data.map((d) => d.category)).range([0, f.ih]).padding(0.06);
    const color = d3.scaleSequential(d3.interpolateRgb(L.css("--sheet"), L.css("--blue"))).domain([0, 1]);
    cols.forEach(([k, label]) => f.g.append("text").attr("x", x(k) + x.bandwidth() / 2).attr("y", -8).attr("text-anchor", "middle").attr("class", "axis-label").text(label));
    data.forEach((d) => {
      cols.forEach(([k]) => {
        f.g.append("rect").attr("class", "qcell").attr("x", x(k)).attr("y", y(d.category)).attr("width", x.bandwidth()).attr("height", y.bandwidth()).attr("rx", 2).attr("fill", color(d[k]))
          .on("mousemove", (e) => L.showTip(e, `<b>${L.esc(d.category)}</b>${L.pct(d[k])} of ${d.n} listings have “${k}”`)).on("mouseleave", L.hideTip);
        f.g.append("text").attr("class", "qtext").attr("x", x(k) + x.bandwidth() / 2).attr("y", y(d.category) + y.bandwidth() / 2)
          .style("fill", d[k] > 0.55 ? L.css("--sheet") : L.css("--ink")).text(L.pct(d[k]));
      });
    });
    f.g.append("g").call(d3.axisLeft(y).tickSize(0)).call((g) => g.select(".domain").remove())
      .selectAll("text").style("font-weight", (c) => (c === "Chairs" ? 700 : 400)).style("fill", (c) => (c === "Chairs" ? L.css("--accent") : null));
  }

  function updateCounts() {
    const n = filtered().length;
    document.getElementById("filter-count").textContent = `${n} listings shown`;
    const chip = document.getElementById("price-chip");
    const pr = L.state.priceRange;
    chip.hidden = !pr;
    if (pr) chip.textContent = `${L.fmt(pr[0])}–${L.fmt(pr[1])} SAR ✕`;
    Lab.updateKpis && Lab.updateKpis();
  }
  function updateDependents() { renderScatter(); renderStrip(); updateCounts(); }
  document.getElementById("price-chip").addEventListener("click", () => L.set({ priceRange: null }));

  L.register("market", async () => {
    chairs = (await L.getJSON("api/furniture?category=Chairs")).rows;
    renderHist();
    updateDependents();
    await Promise.all([renderBars(), renderQuality()]);
  });
  Lab.marketFiltered = () => filtered();
})();
