import { findSimilar, similarityCandidates } from "./similarity.mjs?v=20261223-129";

function el(tag, cls, text) {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  if (text !== undefined) item.textContent = text;
  return item;
}

function button(cls, text, action) {
  const item = el("button", cls, text);
  item.type = "button";
  item.onclick = action;
  return item;
}

function paginate(host, items, size, draw) {
  const pages = Math.ceil(items.length / size);
  const nav = el("div", "sim-pages");
  const prev = button("back-button", "上一页", () => show(page - 1));
  const next = button("back-button", "下一页", () => show(page + 1));
  const label = el("span");
  label.setAttribute("aria-live", "polite");
  nav.append(prev, label, next);
  let page;
  function show(n) {
    page = n;
    draw(items.slice(n * size, (n + 1) * size));
    label.textContent = `${n + 1} / ${pages}`;
    prev.disabled = !n;
    next.disabled = n + 1 === pages;
    if (nav.isConnected && host.getBoundingClientRect().top < 0) host.scrollIntoView();
  }
  show(0);
  if (pages > 1) host.append(nav);
}

function score(value, kind, detail) {
  const cell = el("td", "sim-score " + kind);
  cell.append(el("strong", "", (100 * value).toFixed(1).replace(/\.0$/, "") + "%"));
  const bar = el("span", "sim-track");
  const fill = el("span");
  fill.style.width = (value * 100) + "%";
  bar.append(fill);
  cell.append(bar);
  if (detail) cell.title = detail;
  return cell;
}

function showMedal(cell, medal) {
  if (!medal) return;
  const name = { gold: "金牌", silver: "银牌", bronze: "铜牌" }[medal];
  cell.dataset.medal = medal;
  cell.title = cell.title ? cell.title + " · " + name : name;
  cell.append(el("span", "visually-hidden", name));
}

function stationResult(event) {
  const item = el("span", "sim-station", event.label + " #" + event.rank);
  showMedal(item, event.medal);
  return item;
}

function comparison(selected, rows, choose) {
  const table = el("table", "sim-table");
  const head = table.createTHead().insertRow();
  const heading = text => {
    const th = el("th", "", text);
    th.scope = "col";
    head.append(th);
    return th;
  };
  for (const name of ["#", "选手 / 学校", "选站相似度", "成绩相似度"]) heading(name);
  for (const event of selected) {
    const th = heading(event.label);
    th.className = "sim-event";
    th.title = event.title + " · " + event.size + " 支有效队伍";
    th.append(el("strong", "", "#" + event.rank));
    showMedal(th, event.medal);
  }
  heading("其他参赛").className = "sim-extra";
  const body = table.createTBody();
  const host = el("div", "sim-board");
  const wrap = el("div", "sim-wrap");
  wrap.append(table);
  host.append(wrap);
  paginate(host, rows, 15, batch => {
    body.replaceChildren();
    for (const group of batch) {
      const tr = body.insertRow();
      tr.insertCell().textContent = group.place;
      const who = tr.insertCell();
      for (const person of group.members) {
        const link = button("link-button", person.member, () => choose(person));
        link.title = "查询与" + person.member + "相似的选手";
        who.append(link);
      }
      who.append(el("small", "", group.school));
      tr.append(score(group.overlap, "sim-overlap", `共同 ${group.common} 场，共计 ${group.total} 场`),
        score(group.performance, "sim-performance", `比较了 ${group.common} 场成绩`));
      for (const event of selected) {
        const rank = group.ranks[event.slot];
        const cell = tr.insertCell();
        cell.className = "sim-event";
        cell.append(el("span", "sim-mobile-event", event.label + " "), rank ? "#" + rank : "—");
        if (!rank) cell.classList.add("sim-absent");
        showMedal(cell, group.medals[event.slot]);
      }
      const extra = tr.insertCell();
      extra.className = "sim-extra";
      extra.append(el("span", "sim-mobile-event", "其他参赛 "));
      if (group.extra.length) extra.append(...group.extra.map(stationResult));
      else extra.append("—");
    }
  });
  return host;
}

export function renderSimilarity(root, index, data, onChange) {
  const picks = root.querySelector("#sim-picks");
  const results = root.querySelector("#sim-results");
  const stations = new Set(data.contests.map(c => c.index));
  const stationCount = person => person.participations.filter(p => stations.has(p.contestIndex)).length;
  const people = similarityCandidates(index.rankedCompetitors, data.contests);
  let lastPick;
  function choose(person) {
    onChange(person.id);
    showResult(person);
    results.querySelector("h2").focus({ preventScroll: true });
    if (root.getBoundingClientRect().top < 0) root.scrollIntoView();
  }
  function back() {
    onChange("");
    results.hidden = true;
    picks.hidden = false;
    (lastPick ?? picks.querySelector("h2")).focus({ preventScroll: true });
    if (root.getBoundingClientRect().top < 0) root.scrollIntoView();
  }
  function showPicks(found) {
    picks.hidden = false;
    results.hidden = true;
    lastPick = null;
    const title = el("h2", "", "选择查询对象");
    title.tabIndex = -1;
    const list = el("div", "sim-list");
    picks.replaceChildren(title, list);
    if (!found.length) {
      list.append(el("p", "section-note", "没有匹配的线下参赛选手。可用空格分开学校和姓名。"));
      return;
    }
    paginate(picks, found, 12, batch => {
      list.replaceChildren(...batch.map(person => {
        const pick = button("sim-pick", "", () => {
          lastPick = pick;
          choose(person);
        });
        pick.append(el("strong", "", person.member), el("span", "", person.school),
          el("small", "", stationCount(person) + " 个线下站"));
        return pick;
      }));
    });
  }
  function showResult(person) {
    picks.hidden = true;
    results.hidden = false;
    const { selected, rows } = findSimilar(people, person, data);
    const heading = el("div", "sim-heading");
    const name = el("h2", "", person.member);
    name.tabIndex = -1;
    const exact = rows.reduce((n, row) => n + (row.overlap === 1 ? row.members.length : 0), 0);
    heading.append(name, el("span", "", person.school), button("back-button", "返回列表", back));
    results.replaceChildren(heading);
    if (!selected.length) {
      results.append(el("p", "section-note", "该选手本赛季没有线下参赛记录。"));
      return;
    }
    const summary = el("div", "sim-summary");
    summary.setAttribute("aria-live", "polite");
    summary.append(el("span", "", `线下参赛 ${selected.length} 站 · ${exact} 人选站完全相同 · 已排除本赛季队友`));
    const baseline = el("div", "sim-baseline");
    baseline.append(...selected.map(stationResult));
    if (rows.length) summary.append(el("span", "sim-guide", "表头为查询选手的名次"));
    results.append(summary, baseline);
    if (rows.length) results.append(comparison(selected, rows, choose));
    else results.append(el("p", "section-note", "没有符合条件的相似选手。"));
  }
  return { people, showPicks, showResult };
}
