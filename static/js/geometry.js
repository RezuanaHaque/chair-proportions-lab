// Geometry tab + the sidebar mesh picker.
(() => {
  const L = Lab;
  const AXES = { front: [0, 2], side: [1, 2], top: [0, 1] };   // [horizontal, vertical] vertex index

  /** One SVG path of all triangles projected onto two axes, all wound the same way so they union. */
  function silhouette(g, [u, v], scale, ox, oy, minU, minV) {
    const P = g.vertices;
    let d = "";
    for (const [a, b, c] of g.triangles) {
      let pts = [P[a], P[b], P[c]].map((p) => [ox + (p[u] - minU) * scale, oy - (p[v] - minV) * scale]);
      const area = (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[2][0] - pts[0][0]) * (pts[1][1] - pts[0][1]);
      if (Math.abs(area) < 1e-9) continue;
      if (area < 0) pts = [pts[0], pts[2], pts[1]];
      d += `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}L${pts[1][0].toFixed(1)},${pts[1][1].toFixed(1)}L${pts[2][0].toFixed(1)},${pts[2][1].toFixed(1)}Z`;
    }
    return d;
  }
  Lab.silhouette = silhouette;

  // ---------- sidebar mesh cards
  async function renderCards() {
    const host = document.getElementById("mesh-cards");
    host.innerHTML = "";
    for (const m of L.data.meshes) {
      const btn = document.createElement("button");
      btn.className = "mesh-card";
      btn.setAttribute("role", "radio");
      btn.dataset.id = m.model_id;
      btn.style.setProperty("--card-c", L.meshColor(m.model_id));
      btn.innerHTML = `<svg viewBox="0 0 46 46" aria-hidden="true"></svg>
        <span><span class="id">${L.esc(m.model_id)}</span><br>
        <span class="meta">${L.fmt(m.vertices)} vertices · H/W ${L.fmt2(m.height_to_width)}</span></span>`;
      btn.addEventListener("click", () => L.set({ mesh: m.model_id }));
      host.appendChild(btn);
      L.geom(m.model_id).then((g) => {
        const s = 40 / Math.max(m.extent_x, m.extent_z);
        const ox = 23 - (m.extent_x * s) / 2, oy = 23 + (m.extent_z * s) / 2;
        btn.querySelector("svg").innerHTML = `<path d="${silhouette(g, AXES.front, s, ox, oy, m.bounds_min[0], m.bounds_min[2])}"/>`;
      });
    }
    markCards();
  }
  function markCards() {
    document.querySelectorAll(".mesh-card").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.id === L.state.mesh)));
  }
  // Arrow keys move through the radio group.
  document.getElementById("mesh-cards").addEventListener("keydown", (e) => {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    const ids = L.data.meshes.map((m) => m.model_id);
    const i = ids.indexOf(L.state.mesh) + (e.key === "ArrowDown" ? 1 : -1);
    const next = ids[(i + ids.length) % ids.length];
    L.set({ mesh: next });
    document.querySelector(`.mesh-card[data-id="${next}"]`).focus();
    e.preventDefault();
  });

  // ---------- measurements + seat gauge
  function renderMeasure(m) {
    document.getElementById("viewer-title").textContent = `3D view · ${m.model_id}`;
    const rows = [
      ["Source file", `<a href="${L.esc(m.source_url)}" target="_blank" rel="noopener">${L.esc(m.filename)}</a>`],
      ["Vertices", L.fmt(m.vertices)], ["Triangles (imported)", L.fmt(m.triangles)],
      ["Extent X · width", L.fmt2(m.extent_x)], ["Extent Y · depth", L.fmt2(m.extent_y)], ["Extent Z · height", L.fmt2(m.extent_z)],
      ["Surface area (u²)", L.fmt(m.surface_area)], ["Watertight", m.watertight ? "Yes" : "No"],
      ["Height ÷ width", L.fmt2(m.height_to_width)], ["Est. seat height (u)", L.fmt2(m.seat_height_est)],
      ["Seat ÷ total height", L.fmt2(m.seat_ratio_est)],
    ];
    document.getElementById("measure").innerHTML = rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("");

    // Reliability gauge for the seat estimate: share of surface that is the flat seat band.
    const el = document.getElementById("seat-gauge");
    const f = L.frame(el, 56, { top: 18, right: 8, bottom: 14, left: 8 });
    const x = d3.scaleLinear().domain([0, 0.25]).range([0, f.iw]).clamp(true);
    f.svg.append("text").attr("x", 8).attr("y", 11).text("Seat estimate reliability (flat-area share)");
    [[0, 0.05, "low"], [0.05, 0.15, "medium"], [0.15, 0.25, "high"]].forEach(([a, b, label], i) => {
      f.g.append("rect").attr("x", x(a)).attr("width", x(b) - x(a)).attr("height", 10).attr("fill", L.css("--grid")).attr("stroke", L.css("--sheet"));
      f.g.append("text").attr("x", (x(a) + x(b)) / 2).attr("y", 24).attr("text-anchor", "middle").text(label);
    });
    f.g.append("rect").attr("width", x(m.seat_flat_area_share)).attr("height", 10).attr("fill", L.css("--seatline"));
    f.g.append("text").attr("x", Math.min(f.iw - 30, x(m.seat_flat_area_share) + 4)).attr("y", 9).attr("class", "value").text(L.pct(m.seat_flat_area_share));
  }

  // ---------- orthographic elevations
  function renderElevations(m, g) {
    const host = document.getElementById("elevations");
    host.innerHTML = "";
    const W = 300, H = 300, pad = 44;
    const scale = (W - 2 * pad) / Math.max(m.extent_x, m.extent_y, m.extent_z);
    const views = [
      ["Front · X–Z", AXES.front, m.extent_x, m.extent_z, true],
      ["Side · Y–Z", AXES.side, m.extent_y, m.extent_z, true],
      ["Top · X–Y", AXES.top, m.extent_x, m.extent_y, false],
    ];
    for (const [title, axes, eu, ev, showSeat] of views) {
      const wrap = document.createElement("div");
      wrap.className = "elev";
      wrap.innerHTML = `<div class="cap">${title}</div>`;
      host.appendChild(wrap);
      const svg = d3.select(wrap).append("svg").attr("viewBox", [0, 0, W, H]).attr("aria-label", `${title} silhouette`);
      const ox = (W - eu * scale) / 2 + 8, oy = (H + ev * scale) / 2 - 8;
      const d = silhouette(g, axes, scale, ox, oy, m.bounds_min[axes[0]], m.bounds_min[axes[1]]);
      svg.append("path").attr("class", "silhouette").attr("d", d);
      svg.append("path").attr("class", "edges").attr("d", d);
      // dimension lines
      const dim = svg.append("g").attr("class", "dim");
      const yB = oy + 16, xL = ox - 16;
      dim.append("line").attr("x1", ox).attr("x2", ox + eu * scale).attr("y1", yB).attr("y2", yB);
      [ox, ox + eu * scale].forEach((x) => dim.append("line").attr("x1", x).attr("x2", x).attr("y1", yB - 5).attr("y2", yB + 5));
      dim.append("text").attr("x", ox + (eu * scale) / 2).attr("y", yB + 15).attr("text-anchor", "middle").text(`${L.fmt2(eu)} u`);
      dim.append("line").attr("x1", xL).attr("x2", xL).attr("y1", oy).attr("y2", oy - ev * scale);
      [oy, oy - ev * scale].forEach((y) => dim.append("line").attr("x1", xL - 5).attr("x2", xL + 5).attr("y1", y).attr("y2", y));
      dim.append("text").attr("transform", `translate(${xL - 8},${oy - (ev * scale) / 2}) rotate(-90)`).attr("text-anchor", "middle").text(`${L.fmt2(ev)} u`);
      if (showSeat) {
        const ys = oy - m.seat_height_est * scale;
        svg.append("line").attr("class", "seatmark").attr("x1", ox - 4).attr("x2", ox + eu * scale + 4).attr("y1", ys).attr("y2", ys);
        svg.append("text").attr("class", "seatlabel").attr("x", ox).attr("y", ys - 6).text(`est. seat ${L.fmt1(m.seat_height_est)} u`);
      }
    }
  }

  // ---------- comparison matrix
  function renderMatrix() {
    const el = document.getElementById("mesh-matrix");
    const cols = [["vertices", "Vertices", L.fmt], ["triangles", "Triangles", L.fmt], ["surface_area", "Surface u²", L.fmt],
      ["extent_z", "Height u", L.fmt1], ["height_to_width", "H ÷ W", L.fmt2]];
    const meshes = L.data.meshes;
    const rowH = 40, f = L.frame(el, 34 + rowH * meshes.length, { top: 26, right: 8, bottom: 8, left: 96 });
    const colW = f.iw / cols.length;
    cols.forEach(([, label], j) => f.g.append("text").attr("x", j * colW).attr("y", -10).attr("class", "axis-label").text(label));
    meshes.forEach((m, i) => {
      const row = f.g.append("g").attr("class", "row-hit" + (m.model_id === L.state.mesh ? " sel" : ""))
        .attr("transform", `translate(0,${i * rowH})`).on("click", () => L.set({ mesh: m.model_id }));
      row.append("rect").attr("class", "row-bg").attr("x", -f.m.left).attr("width", f.width).attr("height", rowH - 4).attr("rx", 4);
      row.append("circle").attr("cx", -f.m.left + 12).attr("cy", rowH / 2 - 2).attr("r", 5).attr("fill", L.meshColor(m.model_id));
      row.append("text").attr("x", -f.m.left + 22).attr("y", rowH / 2 + 2).attr("class", "value").text(m.model_id);
      cols.forEach(([key, , fm], j) => {
        const max = d3.max(meshes, (d) => d[key]);
        const w = (colW - 14) * (m[key] / max);
        row.append("rect").attr("x", j * colW).attr("y", 8).attr("height", 12).attr("width", w).attr("rx", 2).attr("fill", L.meshColor(m.model_id)).attr("opacity", 0.85);
        row.append("text").attr("x", j * colW).attr("y", 33).text(fm(m[key]));
      });
      row.on("mousemove", (e) => L.showTip(e, `<b>${m.model_id}</b>${L.fmt(m.vertices)} vertices · ${L.fmt(m.triangles)} triangles<br>surface ${L.fmt(m.surface_area)} u² · watertight: ${m.watertight ? "yes" : "no"}`))
        .on("mouseleave", L.hideTip);
    });
  }

  // ---------- vertex height profile
  function renderProfile() {
    const el = document.getElementById("profile");
    const f = L.frame(el, 300, { top: 10, right: 16, bottom: 46, left: 52 });
    const series = L.data.meshes.map((m) => {
      const total = d3.sum(m.vertex_height_profile);
      return { m, pts: m.vertex_height_profile.map((c, i) => ({ h: (i + 0.5) / 20, s: c / total })) };
    });
    const x = d3.scaleLinear().domain([0, d3.max(series, (s) => d3.max(s.pts, (p) => p.s))]).nice().range([0, f.iw]);
    const y = d3.scaleLinear().domain([0, 1]).range([f.ih, 0]);
    f.g.append("g").attr("class", "grid").call(d3.axisBottom(x).ticks(5).tickSize(f.ih).tickFormat(""));
    const line = d3.line().x((p) => x(p.s)).y((p) => y(p.h));
    const sel = series.find((s) => s.m.model_id === L.state.mesh);
    series.filter((s) => s !== sel).concat(sel ? [sel] : []).forEach((s) => {
      const on = s === sel;
      f.g.append("path").attr("d", line(s.pts)).attr("fill", "none").attr("stroke", L.meshColor(s.m.model_id))
        .attr("stroke-width", on ? 3 : 1.4).attr("opacity", on ? 1 : 0.45).style("cursor", "pointer")
        .on("click", () => L.set({ mesh: s.m.model_id }))
        .on("mousemove", (e) => L.showTip(e, `<b>${s.m.model_id}</b>click to select`)).on("mouseleave", L.hideTip);
    });
    if (sel) {
      const ys = y(sel.m.seat_ratio_est);
      f.g.append("line").attr("class", "seatmark").attr("x1", 0).attr("x2", f.iw).attr("y1", ys).attr("y2", ys);
      f.g.append("text").attr("class", "seatlabel").attr("x", f.iw - 4).attr("y", ys - 5).attr("text-anchor", "end").text(`${sel.m.model_id} seat ≈ ${L.fmt2(sel.m.seat_ratio_est)}`);
    }
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).ticks(5, "%"));
    f.g.append("g").call(d3.axisLeft(y).ticks(5));
    L.axisLabels(f, "Share of vertices in band", "Relative height");
  }

  L.register("geometry", async () => {
    const m = L.meshById(L.state.mesh);
    if (!m) return;
    renderMeasure(m);
    renderMatrix();
    renderProfile();
    renderElevations(m, await L.geom(m.model_id));
  });
  L.on((changed) => { if (changed.includes("mesh")) markCards(); });
  Lab.renderCards = renderCards;
})();
