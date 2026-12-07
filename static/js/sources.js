// Data & sources tab: connection diagram + one card per source.
(() => {
  const L = Lab;

  function renderFlow() {
    const el = document.getElementById("flow");
    d3.select(el).selectAll("*").remove();
    const W = 980, H = 330;
    const svg = d3.select(el).append("svg").attr("viewBox", [0, 0, W, H]).attr("aria-label", "Diagram of how datasets connect");
    svg.append("defs").append("marker").attr("id", "arrow").attr("viewBox", "0 0 10 10").attr("refX", 9).attr("refY", 5)
      .attr("markerWidth", 7).attr("markerHeight", 7).attr("orient", "auto-start-reverse")
      .append("path").attr("d", "M0,0L10,5L0,10z").attr("fill", L.css("--muted"));
    const nodes = {
      meshes: [20, 40, "ModelNet40 meshes", "5 chairs · model units", true],
      ikea: [760, 40, "IKEA Furniture (Kaggle)", "481 chairs · cm · SAR", true],
      ansur: [20, 240, "ANSUR II bodies", "6,068 people · cm", true],
      store: [760, 240, "Superstore (Kaggle)", "617 chair orders · USD", true],
      ratio: [390, 20, "Height ÷ width", "unit-free, computed"],
      seat: [390, 105, "Seat estimate", "flat faces → seat ÷ height"],
      scale: [390, 190, "Hypothetical scale", "seat = chosen cm"],
      fit: [390, 270, "Fit thresholds", "popliteal + 2.5 cm · P95 hips"],
    };
    const edges = [
      ["meshes", "ratio", "measured"], ["ratio", "ikea", "compare"], ["meshes", "seat", "measured"],
      ["seat", "scale", ""], ["ansur", "scale", "seat height", true], ["scale", "ikea", "◆ on scatter", true],
      ["ansur", "fit", "percentiles"], ["fit", "ikea", "widths vs hips", true], ["store", "ikea", "topic only — no shared ID", true],
    ];
    const bw = 200, bh = 52;
    const anchor = (id, side) => { const [x, y] = nodes[id]; return side === "r" ? [x + bw, y + bh / 2] : side === "l" ? [x, y + bh / 2] : side === "t" ? [x + bw / 2, y] : [x + bw / 2, y + bh]; };
    edges.forEach(([a, b, label, assume]) => {
      let p0, p1;
      if (a === "store") { p0 = anchor(a, "t"); p1 = anchor(b, "b"); }
      else { p0 = anchor(a, "r"); p1 = anchor(b, "l"); }
      const mx = (p0[0] + p1[0]) / 2;
      const d = a === "store" ? `M${p0[0]},${p0[1]}L${p1[0]},${p1[1]}` : `M${p0[0]},${p0[1]}C${mx},${p0[1]} ${mx},${p1[1]} ${p1[0]},${p1[1]}`;
      svg.append("path").attr("class", "flow-edge" + (assume ? " assume" : "")).attr("d", d).attr("marker-end", "url(#arrow)");
      if (label) svg.append("text").attr("class", "flow-label").attr("x", a === "store" ? p0[0] - 8 : mx).attr("y", (p0[1] + p1[1]) / 2 - 5)
        .attr("text-anchor", a === "store" ? "end" : "middle").text(label);
    });
    Object.entries(nodes).forEach(([, [x, y, title, sub, ds]]) => {
      const g = svg.append("g").attr("class", "flow-node" + (ds ? " ds" : "")).attr("transform", `translate(${x},${y})`);
      g.append("rect").attr("width", bw).attr("height", bh);
      g.append("text").attr("x", 12).attr("y", 22).style("font-weight", 600).text(title);
      g.append("text").attr("class", "small").attr("x", 12).attr("y", 40).text(sub);
    });
  }

  async function renderCards() {
    const cards = await L.getJSON("api/sources");
    const host = document.getElementById("source-cards");
    const val = (v) => (typeof v === "object" && v !== null ? Object.entries(v).map(([k, x]) => `<code>${L.esc(k)}</code>: ${L.esc(String(x).length > 20 && /^[0-9a-f]{64}$/.test(x) ? x.slice(0, 12) + "…" : x)}`).join("<br>") : L.esc(v));
    host.innerHTML = cards.map((c) => `
      <div class="card src">
        <h3>${L.esc(c.title)} <span class="tag">${L.esc(c.id)}</span></h3>
        <p class="sub">${L.esc(c.role)}</p>
        <dl>
          <dt>Link</dt><dd><a href="${L.esc(c.url)}" target="_blank" rel="noopener">${L.esc(c.url)}</a></dd>
          <dt>Publisher</dt><dd>${L.esc(c.publisher)}</dd>
          <dt>Version</dt><dd>${L.esc(c.version)}</dd>
          <dt>License</dt><dd>${L.esc(c.license)}</dd>
          <dt>Downloaded</dt><dd>${L.esc(c.download_date)} via ${L.esc(c.downloaded_via)} · ${L.fmt(c.file_bytes)} bytes</dd>
          <dt>Checksum</dt><dd>${val(c.sha256)}</dd>
          <dt>Rows</dt><dd>${L.fmt(c.raw_rows)} raw → ${L.fmt(c.clean_rows)} clean${c.chair_rows ? ` · ${L.fmt(c.chair_rows)} chairs` : ""}</dd>
          <dt>Units</dt><dd>${val(c.units)}</dd>
          <dt>Columns</dt><dd>${c.columns.map((x) => `<code>${L.esc(x)}</code>`).join(", ")}</dd>
        </dl>
        <b>Cleaning</b><ul>${c.cleaning.map((s) => `<li>${L.esc(s)}</li>`).join("")}</ul>
        ${c.caveats ? `<b>Caveats</b><ul class="cav">${c.caveats.map((s) => `<li>${L.esc(s)}</li>`).join("")}</ul>` : ""}
      </div>`).join("");
  }

  L.register("sources", async () => { renderFlow(); await renderCards(); });
})();
