// Store sales tab: Superstore furniture order lines.
(() => {
  const L = Lab;
  const usd = d3.format("$,.0f"), usdk = (v) => (Math.abs(v) >= 1000 ? `$${d3.format(",.1f")(v / 1000)}k` : usd(v));
  let all = [];
  const inRegion = () => all.filter((r) => L.state.region === "All" || r.region === L.state.region);
  const current = () => inRegion().filter((r) => r.sub_category === L.state.sub);
  const margin = (rows) => d3.sum(rows, (r) => r.profit_usd) / (d3.sum(rows, (r) => r.sales_usd) || 1);
  const marginColor = () => d3.scaleDiverging(d3.interpolateRgbBasis([L.css("--accent"), L.css("--sheet"), L.css("--blue")])).domain([-0.25, 0, 0.25]).clamp(true);

  function renderMonthly() {
    const rows = current();
    const el = document.getElementById("monthly");
    const f = L.frame(el, 300, { top: 16, right: 20, bottom: 40, left: 74 });
    const months = d3.timeMonths(new Date(2014, 0, 1), new Date(2018, 0, 1));
    const roll = d3.rollup(rows, (v) => ({ sales: d3.sum(v, (r) => r.sales_usd), profit: d3.sum(v, (r) => r.profit_usd), n: v.length }), (r) => r.order_date.slice(0, 7));
    const data = months.map((m) => ({ m, ...(roll.get(d3.timeFormat("%Y-%m")(m)) || { sales: 0, profit: 0, n: 0 }) }));
    const x = d3.scaleBand().domain(months).range([0, f.iw]).padding(0.15);
    const y = d3.scaleLinear().domain([Math.min(0, d3.min(data, (d) => d.profit)), d3.max(data, (d) => d.sales)]).nice().range([f.ih, 0]);
    L.gridY(f, y);
    f.g.selectAll(".mb").data(data).join("rect").attr("x", (d) => x(d.m)).attr("width", x.bandwidth())
      .attr("y", (d) => y(d.sales)).attr("height", (d) => y(0) - y(d.sales)).attr("fill", L.css("--blue")).attr("opacity", 0.75);
    f.g.append("path").datum(data).attr("fill", "none").attr("stroke", L.css("--accent")).attr("stroke-width", 2)
      .attr("d", d3.line().x((d) => x(d.m) + x.bandwidth() / 2).y((d) => y(d.profit)));
    f.g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", f.iw).attr("y1", y(0)).attr("y2", y(0));
    f.g.selectAll(".hit").data(data).join("rect").attr("x", (d) => x(d.m)).attr("width", x.step()).attr("y", 0).attr("height", f.ih).attr("fill", "transparent")
      .on("mousemove", (e, d) => L.showTip(e, `<b>${d3.timeFormat("%B %Y")(d.m)}</b>sales ${usd(d.sales)} · profit ${usd(d.profit)}<br>${d.n} order lines`)).on("mouseleave", L.hideTip);
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).tickValues(months.filter((m) => m.getMonth() % 3 === 0)).tickFormat(d3.timeFormat("%b %y")));
    f.g.append("g").call(d3.axisLeft(y).ticks(5).tickFormat(usdk));
    L.axisLabels(f, null, "USD per month");
    L.legend(f.svg, f.m.left + 12, 22, [["Sales", L.css("--blue")], ["Profit", L.css("--accent")]]);
  }

  function renderDiscount() {
    const rows = current();
    const el = document.getElementById("discount");
    const f = L.frame(el, 330, { top: 30, right: 16, bottom: 46, left: 74 });
    const levels = [...new Set(rows.map((r) => r.discount))].sort(d3.ascending);
    const x = d3.scaleBand().domain(levels).range([0, f.iw]).padding(0.2);
    const ext = d3.extent(rows, (r) => r.profit_usd);
    const y = d3.scaleSymlog().constant(50).domain([Math.min(ext[0] ?? 0, -10), Math.max(ext[1] ?? 0, 10)]).nice().range([f.ih, 0]);
    L.gridY(f, y, 6);
    const rand = d3.randomLcg(42);
    f.g.selectAll("circle").data(rows).join("circle")
      .attr("cx", (r) => x(r.discount) + x.bandwidth() * (0.15 + 0.7 * rand())).attr("cy", (r) => y(r.profit_usd)).attr("r", 3)
      .attr("fill", (r) => (r.profit_usd < 0 ? L.css("--accent") : L.css("--blue"))).attr("opacity", 0.55)
      .on("mousemove", (e, r) => L.showTip(e, `<b>${L.esc(r.product_name)}</b>${r.order_date} · ${L.esc(r.region)}<br>sales ${usd(r.sales_usd)} · discount ${L.pct(r.discount)}<br>profit ${usd(r.profit_usd)}`)).on("mouseleave", L.hideTip);
    f.g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", f.iw).attr("y1", y(0)).attr("y2", y(0));
    levels.forEach((lv) => {
      const rs = rows.filter((r) => r.discount === lv);
      const loss = d3.mean(rs, (r) => (r.profit_usd < 0 ? 1 : 0));
      const med = d3.median(rs, (r) => r.profit_usd);
      f.g.append("line").attr("x1", x(lv)).attr("x2", x(lv) + x.bandwidth()).attr("y1", y(med)).attr("y2", y(med)).attr("stroke", L.css("--ink")).attr("stroke-width", 2.5);
      f.g.append("text").attr("x", x(lv) + x.bandwidth() / 2).attr("y", -10).attr("text-anchor", "middle").attr("class", "value")
        .style("fill", loss > 0.5 ? L.css("--accent") : L.css("--ink")).text(`${L.pct(loss)} loss`);
    });
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).tickFormat(L.pct));
    f.g.append("g").call(d3.axisLeft(y).ticks(6).tickFormat(usdk));
    L.axisLabels(f, "Discount on the order line", "Profit per line (USD, symlog)");
  }

  function renderSubcats() {
    const rows = inRegion();
    const el = document.getElementById("subcats");
    const data = d3.rollups(rows, (v) => ({ sales: d3.sum(v, (r) => r.sales_usd), margin: margin(v), n: v.length }), (r) => r.sub_category)
      .map(([sub, v]) => ({ sub, ...v })).sort((a, b) => b.sales - a.sales);
    const f = L.frame(el, 330, { top: 30, right: 60, bottom: 46, left: 78 });
    const x = d3.scaleBand().domain(data.map((d) => d.sub)).range([0, f.iw]).padding(0.35);
    const y = d3.scaleLinear().domain([0, d3.max(data, (d) => d.sales)]).nice().range([f.ih, 0]);
    const y2 = d3.scaleLinear().domain([Math.min(-0.05, d3.min(data, (d) => d.margin)), Math.max(0.2, d3.max(data, (d) => d.margin))]).nice().range([f.ih, 0]);
    L.gridY(f, y);
    const g = f.g.selectAll(".sc").data(data).join("g").style("cursor", "pointer").on("click", (e, d) => L.set({ sub: d.sub }))
      .on("mousemove", (e, d) => L.showTip(e, `<b>${d.sub}</b>sales ${usd(d.sales)} · margin ${L.pct(d.margin)}<br>${d.n} order lines · click to select`)).on("mouseleave", L.hideTip);
    g.append("rect").attr("x", (d) => x(d.sub)).attr("width", x.bandwidth()).attr("y", (d) => y(d.sales)).attr("height", (d) => f.ih - y(d.sales))
      .attr("class", (d) => "bar" + (d.sub === L.state.sub ? " hl" : ""));
    g.append("circle").attr("cx", (d) => x(d.sub) + x.bandwidth() / 2).attr("cy", (d) => y2(d.margin)).attr("r", 7)
      .attr("fill", (d) => (d.margin < 0 ? L.css("--accent") : L.css("--good"))).attr("stroke", L.css("--sheet")).attr("stroke-width", 2);
    g.append("text").attr("x", (d) => x(d.sub) + x.bandwidth() / 2 + 11).attr("y", (d) => y2(d.margin) + 4).attr("class", "value").text((d) => L.pct(d.margin));
    f.g.append("line").attr("x1", 0).attr("x2", f.iw).attr("y1", y2(0)).attr("y2", y2(0)).attr("stroke", L.css("--good")).attr("stroke-dasharray", "3 3");
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x));
    f.g.append("g").call(d3.axisLeft(y).ticks(5).tickFormat(usdk));
    f.g.append("g").attr("transform", `translate(${f.iw},0)`).call(d3.axisRight(y2).ticks(5, "%"));
    L.axisLabels(f, null, "Total sales (USD)");
    f.g.append("text").attr("class", "axis-label").attr("transform", "rotate(90)").attr("x", f.ih / 2).attr("y", -f.iw - 50).attr("text-anchor", "middle").text("Profit margin ●");
  }

  function renderHeat() {
    const rows = all.filter((r) => r.sub_category === L.state.sub);
    const el = document.getElementById("heat");
    const regions = ["Central", "East", "South", "West"], segs = ["Consumer", "Corporate", "Home Office"];
    const f = L.frame(el, 280, { top: 30, right: 10, bottom: 10, left: 80 });
    const x = d3.scaleBand().domain(segs).range([0, f.iw]).padding(0.05);
    const y = d3.scaleBand().domain(regions).range([0, f.ih]).padding(0.08);
    const color = marginColor();
    segs.forEach((s) => f.g.append("text").attr("x", x(s) + x.bandwidth() / 2).attr("y", -10).attr("text-anchor", "middle").attr("class", "axis-label").text(s));
    regions.forEach((rg) => {
      f.g.append("text").attr("x", -10).attr("y", y(rg) + y.bandwidth() / 2 + 4).attr("text-anchor", "end")
        .attr("class", "axis-label").style("fill", L.state.region === rg ? L.css("--accent") : null).text(rg);
      segs.forEach((s) => {
        const cell = rows.filter((r) => r.region === rg && r.segment === s);
        const sales = d3.sum(cell, (r) => r.sales_usd), mg = margin(cell);
        f.g.append("rect").attr("x", x(s)).attr("y", y(rg)).attr("width", x.bandwidth()).attr("height", y.bandwidth()).attr("rx", 4)
          .attr("fill", color(mg)).attr("stroke", L.state.region === rg ? L.css("--ink") : "none").attr("stroke-width", 1.5)
          .on("mousemove", (e) => L.showTip(e, `<b>${rg} · ${s}</b>sales ${usd(sales)} · profit ${usd(d3.sum(cell, (r) => r.profit_usd))}<br>margin ${L.pct(mg)} · ${cell.length} lines`)).on("mouseleave", L.hideTip);
        f.g.append("text").attr("x", x(s) + x.bandwidth() / 2).attr("y", y(rg) + y.bandwidth() / 2 - 2).attr("text-anchor", "middle").attr("class", "value").text(usdk(sales));
        f.g.append("text").attr("x", x(s) + x.bandwidth() / 2).attr("y", y(rg) + y.bandwidth() / 2 + 13).attr("text-anchor", "middle").text(`${L.pct(mg)} margin`);
      });
    });
  }

  function renderTop() {
    const rows = current();
    const el = document.getElementById("topproducts");
    const data = d3.rollups(rows, (v) => ({ sales: d3.sum(v, (r) => r.sales_usd), profit: d3.sum(v, (r) => r.profit_usd), n: v.length }), (r) => r.product_name)
      .map(([name, v]) => ({ name, ...v })).sort((a, b) => b.sales - a.sales).slice(0, 10);
    const f = L.frame(el, 34 * data.length + 50, { top: 6, right: 64, bottom: 36, left: 10 });
    const x = d3.scaleLinear().domain([0, d3.max(data, (d) => d.sales) || 1]).nice().range([0, f.iw]);
    const y = d3.scaleBand().domain(data.map((d) => d.name)).range([0, f.ih]).paddingInner(0.1);
    const barH = 10;
    const g = f.g.selectAll(".tp").data(data).join("g")
      .on("mousemove", (e, d) => L.showTip(e, `<b>${L.esc(d.name)}</b>sales ${usd(d.sales)} · profit ${usd(d.profit)}<br>${d.n} order lines`)).on("mouseleave", L.hideTip);
    g.append("text").attr("x", 0).attr("y", (d) => y(d.name) + 12).style("fill", L.css("--ink")).style("font-size", "11.5px")
      .text((d) => (d.name.length > 70 ? d.name.slice(0, 68) + "…" : d.name));
    g.append("rect").attr("y", (d) => y(d.name) + 17).attr("height", barH).attr("width", (d) => x(d.sales)).attr("rx", 2)
      .attr("fill", (d) => (d.profit < 0 ? L.css("--accent") : L.css("--blue"))).attr("opacity", 0.85);
    g.append("text").attr("x", (d) => x(d.sales) + 4).attr("y", (d) => y(d.name) + 26).attr("class", "value").text((d) => usdk(d.sales));
    f.g.append("g").attr("transform", `translate(0,${f.ih})`).call(d3.axisBottom(x).ticks(5).tickFormat(usdk));
  }

  L.register("sales", async () => {
    all = (await L.getJSON("api/sales")).rows;
    renderMonthly(); renderDiscount(); renderSubcats(); renderHeat(); renderTop();
  });
  Lab.salesRows = () => current();
})();
