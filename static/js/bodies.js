// Bodies & fit tab: ANSUR II anthropometry against seat heights, mesh scaling and IKEA widths.
(() => {
  const L = Lab;
  const sexes = () => (L.state.sex === "All" ? ["Female", "Male"] : [L.state.sex]);
  const sexColor = (s) => L.css(s === "Female" ? "--female" : "--male");

  function kde(values, xs, bw) {
    return xs.map((x) => [x, d3.mean(values, (v) => { const u = (x - v) / bw; return Math.abs(u) <= 1 ? 0.75 * (1 - u * u) / bw : 0; })]);
  }
  const fitShare = (rows, seat) => d3.mean(rows, (r) => (r.popliteal_height_cm + L.SHOE >= seat ? 1 : 0));

  // ---------- popliteal histogram with cut line
  function renderPopliteal(rows) {
    const el = document.getElementById("popliteal");
    const f = L.frame(el, 320, { top: 26, right: 16, bottom: 46, left: 50 });
    const seat = L.state.seat;
    const x = d3.scaleLinear().domain([30, 56]).range([0, f.iw]);
    const thresholds = d3.range(30, 56.01, 0.75);
    const bySex = sexes().map((s) => ({ s, bins: d3.bin().domain(x.domain()).thresholds(thresholds)(rows.filter((r) => r.sex === s).map((r) => r.popliteal_height_cm + L.SHOE)) }));
    const stacked = bySex[0].bins.map((b, i) => ({ x0: b.x0, x1: b.x1, parts: bySex.map((d) => ({ s: d.s, n: d.bins[i].length })) }));
    const y = d3.scaleLinear().domain([0, d3.max(stacked, (b) => d3.sum(b.parts, (p) => p.n))]).nice().range([f.ih, 0]);
    L.gridY(f, y);
    stacked.forEach((b) => {
      let base = 0;
      const dangle = b.x1 <= seat;
      b.parts.forEach((p) => {
        f.g.append("rect").attr("x", x(b.x0) + 0.5).attr("width", Math.max(0, x(b.x1) - x(b.x0) - 1))
          .attr("y", y(base + p.n)).attr("height", y(base) - y(base + p.n)).attr("fill", sexColor(p.s)).attr("opacity", dangle ? 0.3 : 0.9)
          .on("mousemove", (e) => L.showTip(e, `<b>${L.fmt1(b.x0)}–${L.fmt1(b.x1)} cm</b>${p.s}: ${p.n} people<br>${dangle ? "feet would not reach the floor" : "feet reach the floor"} at ${L.fmt1(seat)} cm`))
          .on("mouseleave", L.hideTip);
        base += p.n;
      });
    });
    f.g.append("line").attr("class", "cutline").attr("x1", x(seat)).attr("x2", x(seat)).attr("y1", -18).attr("y2", f.ih);
    const share = fitShare(rows, seat);
    f.g.append("text").attr("class", "cutlabel").attr("x", x(seat) + 6).attr("y", -6).text(`seat ${L.fmt1(seat)} cm → ${L.pct(share)} fit`);
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).ticks(8));
    f.g.append("g").call(d3.axisLeft(y).ticks(5));
    L.axisLabels(f, "Popliteal height + shoe (cm)", "People");
    L.legend(f.svg, f.m.left + 10, f.m.top + 8, sexes().map((s) => [s === "Female" ? "Women" : "Men", sexColor(s)]));
  }

  // ---------- fit curve
  function renderFitCurve(rows) {
    const el = document.getElementById("fitcurve");
    const f = L.frame(el, 320, { top: 16, right: 20, bottom: 46, left: 50 });
    const x = d3.scaleLinear().domain([34, 56]).range([0, f.iw]);
    const y = d3.scaleLinear().domain([0, 1]).range([f.ih, 0]);
    L.gridY(f, y);
    const seats = d3.range(34, 56.01, 0.25);
    const groups = [...sexes().map((s) => [s, rows.filter((r) => r.sex === s)]), ...(L.state.sex === "All" ? [["Everyone", rows]] : [])];
    const line = d3.line().x((d) => x(d[0])).y((d) => y(d[1]));
    groups.forEach(([name, rs]) => {
      const color = name === "Everyone" ? L.css("--ink") : sexColor(name);
      const pts = seats.map((s) => [s, fitShare(rs, s)]);
      f.g.append("path").attr("d", line(pts)).attr("fill", "none").attr("stroke", color).attr("stroke-width", name === "Everyone" ? 2.5 : 1.8)
        .attr("stroke-dasharray", name === "Everyone" ? null : "0");
      const v = fitShare(rs, L.state.seat);
      f.g.append("circle").attr("cx", x(L.state.seat)).attr("cy", y(v)).attr("r", 5).attr("fill", color).attr("stroke", L.css("--sheet")).attr("stroke-width", 2)
        .on("mousemove", (e) => L.showTip(e, `<b>${name}</b>${L.pct(v)} reach the floor at ${L.fmt1(L.state.seat)} cm`)).on("mouseleave", L.hideTip);
    });
    // 95% guide
    f.g.append("line").attr("x1", 0).attr("x2", f.iw).attr("y1", y(0.95)).attr("y2", y(0.95)).attr("stroke", L.css("--muted")).attr("stroke-dasharray", "3 3");
    f.g.append("text").attr("x", f.iw - 4).attr("y", y(0.95) - 4).attr("text-anchor", "end").text("95% of people");
    f.g.append("line").attr("class", "cutline").attr("x1", x(L.state.seat)).attr("x2", x(L.state.seat)).attr("y1", 0).attr("y2", f.ih).attr("opacity", 0.3);
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).ticks(8));
    f.g.append("g").call(d3.axisLeft(y).ticks(5, "%"));
    L.axisLabels(f, "Seat height (cm)", "Feet reach the floor");
    L.legend(f.svg, f.width - 110, f.m.top + f.ih - 60, groups.map(([n]) => [n === "Female" ? "Women" : n === "Male" ? "Men" : "Everyone", n === "Everyone" ? L.css("--ink") : sexColor(n)]));
  }

  // ---------- scaled mesh
  async function renderScaled(chairs) {
    const host = document.getElementById("scaled");
    const m = L.meshById(L.state.mesh);
    const k = L.state.seat / m.seat_height_est;
    const dims = { h: m.extent_z * k, w: m.extent_x * k, d: m.extent_y * k };
    Lab.scaledMesh = { id: m.model_id, width: dims.w, height: dims.h };
    const seats = chairs.filter((r) => r.chair_group === "Seat");
    const med = (key) => d3.median(seats, (r) => r[key]);
    const rows = [["Seat height (set)", L.state.seat, null], ["Overall height", dims.h, med("height_cm")],
      ["Width (X)", dims.w, med("width_cm")], ["Depth (Y)", dims.d, med("depth_cm")]];
    host.innerHTML = `<div class="thumb"></div><div><table><tr><th></th><td style="color:var(--muted)">scaled</td><td style="color:var(--muted)">IKEA seat median</td></tr>
      ${rows.map(([k2, v, ref]) => `<tr><th>${k2}</th><td>${L.fmt1(v)} cm</td><td>${ref == null ? "—" : L.fmt1(ref) + " cm"}</td></tr>`).join("")}</table>
      ${m.seat_flat_area_share < 0.05 ? `<p class="warn">Low reliability: ${m.model_id}'s seat is not one flat surface, so this scaling is rough.</p>` : ""}</div>`;
    const g = await L.geom(m.model_id);
    const W = 150, H = 170, s = 120 / Math.max(m.extent_x, m.extent_z);
    const svg = d3.select(host.querySelector(".thumb")).append("svg").attr("viewBox", [0, 0, W, H]).style("width", "100%");
    const ox = (W - m.extent_x * s) / 2 + 6, oy = 140;
    svg.append("path").attr("class", "silhouette").attr("d", L.silhouette(g, [0, 2], s, ox, oy, m.bounds_min[0], m.bounds_min[2]));
    const ys = oy - m.seat_height_est * s;
    svg.append("line").attr("class", "seatmark").attr("x1", ox - 4).attr("x2", ox + m.extent_x * s + 4).attr("y1", ys).attr("y2", ys);
    svg.append("text").attr("class", "seatlabel").attr("x", 2).attr("y", ys - 4).text(`${L.fmt1(L.state.seat)} cm`);
    svg.append("text").attr("x", W / 2).attr("y", 160).attr("text-anchor", "middle").attr("class", "seatlabel").style("fill", "var(--muted)").text(`× ${L.fmt2(k)} cm per unit`);
  }

  // ---------- hip breadth vs IKEA width
  function renderHip(rows, chairs) {
    const el = document.getElementById("hipwidth");
    const f = L.frame(el, 320, { top: 16, right: 16, bottom: 46, left: 50 });
    const widths = chairs.filter((r) => r.chair_group === "Seat" && r.width_cm != null).map((r) => r.width_cm);
    const x = d3.scaleLinear().domain([25, 110]).range([0, f.iw]);
    const mid = f.ih * 0.55;
    const xs = d3.range(25, 110.01, 0.5);
    const dens = sexes().map((s) => ({ s, vals: rows.filter((r) => r.sex === s).map((r) => r.hip_breadth_sitting_cm) }))
      .map((d) => ({ ...d, kde: kde(d.vals, xs, 1.8) }));
    const yTop = d3.scaleLinear().domain([0, d3.max(dens, (d) => d3.max(d.kde, (p) => p[1]))]).range([mid, 0]);
    const bins = d3.bin().domain(x.domain()).thresholds(d3.range(25, 110.01, 2.5))(widths);
    const yBot = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.length)]).range([mid, f.ih]);
    dens.forEach((d) => {
      f.g.append("path").datum(d.kde).attr("fill", sexColor(d.s)).attr("opacity", 0.35).attr("stroke", sexColor(d.s)).attr("stroke-width", 1.5)
        .attr("d", d3.area().x((p) => x(p[0])).y0(mid).y1((p) => yTop(p[1])).curve(d3.curveBasis));
      const p95 = d3.quantile(d.vals.slice().sort(d3.ascending), 0.95);
      const ok = d3.mean(widths, (w) => (w >= p95 ? 1 : 0));
      f.g.append("line").attr("x1", x(p95)).attr("x2", x(p95)).attr("y1", 0).attr("y2", f.ih).attr("stroke", sexColor(d.s)).attr("stroke-dasharray", "4 3");
      f.g.append("text").attr("x", x(p95) + 4).attr("y", d.s === "Female" ? 12 : 26).style("fill", sexColor(d.s)).attr("class", "value")
        .text(`P95 ${d.s === "Female" ? "women" : "men"} ${L.fmt1(p95)} cm · ${L.pct(ok)} of chairs wider`);
    });
    f.g.selectAll(".wb").data(bins).join("rect").attr("x", (b) => x(b.x0) + 0.5).attr("width", (b) => Math.max(0, x(b.x1) - x(b.x0) - 1))
      .attr("y", mid).attr("height", (b) => yBot(b.length) - mid).attr("fill", L.css("--other"))
      .on("mousemove", (e, b) => L.showTip(e, `<b>IKEA seats ${b.x0}–${b.x1} cm wide</b>${b.length} listings`)).on("mouseleave", L.hideTip);
    f.g.append("line").attr("x1", 0).attr("x2", f.iw).attr("y1", mid).attr("y2", mid).attr("class", "zero");
    f.g.append("text").attr("x", f.iw).attr("y", mid - 6).attr("text-anchor", "end").text("▲ people: seated hip breadth");
    f.g.append("text").attr("x", f.iw).attr("y", f.ih - 6).attr("text-anchor", "end").text(`▼ IKEA seats: overall width (n=${widths.length})`);
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).ticks(8));
    L.axisLabels(f, "Centimetres", null);
  }

  // ---------- body scatter
  function renderBodyScatter(rows) {
    const el = document.getElementById("bodyscatter");
    const f = L.frame(el, 340, { top: 16, right: 130, bottom: 46, left: 56 });
    const pts = rows.filter((_, i) => i % 3 === 0);
    const x = d3.scaleLinear().domain(d3.extent(rows, (r) => r.stature_cm)).nice().range([0, f.iw]);
    const y = d3.scaleLinear().domain(d3.extent(rows, (r) => r.popliteal_height_cm)).nice().range([f.ih, 0]);
    L.gridY(f, y);
    f.g.append("g").selectAll("circle").data(pts).join("circle").attr("cx", (r) => x(r.stature_cm)).attr("cy", (r) => y(r.popliteal_height_cm))
      .attr("r", 2.4).attr("fill", (r) => sexColor(r.sex)).attr("opacity", 0.45);
    const need = L.state.seat - L.SHOE;
    f.g.append("line").attr("class", "cutline").attr("x1", 0).attr("x2", f.iw).attr("y1", y(need)).attr("y2", y(need));
    f.g.append("text").attr("class", "cutlabel").attr("x", f.iw + 6).attr("y", y(need) + 4).text(`needs ≥ ${L.fmt1(need)}`);
    sexes().forEach((s) => {
      const rs = rows.filter((r) => r.sex === s);   // least-squares trend line per sex
      const mx = d3.mean(rs, (r) => r.stature_cm), my = d3.mean(rs, (r) => r.popliteal_height_cm);
      const b = d3.sum(rs, (r) => (r.stature_cm - mx) * (r.popliteal_height_cm - my)) / d3.sum(rs, (r) => (r.stature_cm - mx) ** 2);
      const [x0, x1] = d3.extent(rs, (r) => r.stature_cm);
      f.g.append("line").attr("x1", x(x0)).attr("x2", x(x1)).attr("y1", y(my + b * (x0 - mx))).attr("y2", y(my + b * (x1 - mx)))
        .attr("stroke", sexColor(s)).attr("stroke-width", 2.5);
    });
    f.g.append("rect").attr("width", f.iw).attr("height", f.ih).attr("fill", "transparent")
      .on("mousemove", (e) => {
        const [px, py] = d3.pointer(e);
        const near = d3.least(pts, (r) => (x(r.stature_cm) - px) ** 2 + (y(r.popliteal_height_cm) - py) ** 2);
        L.showTip(e, `<b>${near.sex}, age ${near.age}</b>stature ${L.fmt1(near.stature_cm)} cm<br>popliteal ${L.fmt1(near.popliteal_height_cm)} cm · hip ${L.fmt1(near.hip_breadth_sitting_cm)} cm`);
      }).on("mouseleave", L.hideTip);
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x));
    f.g.append("g").call(d3.axisLeft(y));
    L.axisLabels(f, "Stature (cm)", "Popliteal height (cm)");
    L.legend(f.svg, f.width - 120, 30, sexes().map((s) => [s === "Female" ? "Women + trend" : "Men + trend", sexColor(s)]));
  }

  L.register("bodies", async () => {
    const [all, ikea] = await Promise.all([L.bodies(), L.getJSON("api/furniture?category=Chairs")]);
    const rows = L.state.sex === "All" ? all : all.filter((r) => r.sex === L.state.sex);
    document.getElementById("seat-out").textContent = `${L.fmt1(L.state.seat)} cm`;
    renderPopliteal(rows);
    renderFitCurve(rows);
    renderHip(rows, ikea.rows);
    renderBodyScatter(rows);
    await renderScaled(ikea.rows);
  });
})();
