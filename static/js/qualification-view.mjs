import { buildQualification, cellPresentation, ecfForecastOutlooks, wfForecastOutlooks, hasEcfRoundOneNotice, qualificationDuplicateLabel, qualificationRegionEdges, stationSize } from "./qualification.mjs?v=20261224-130";
import { buildCcpcfQualification, ccpcfRegionEdges } from "./ccpcf-qualification.mjs?v=20261224-130";
import { forecastOutlooks } from "./qualification-forecast.mjs?v=20261224-130";

function el(tag, className = "", text = "") {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function sourceLink(label, href, className = "") {
  const link = el("a", className, label);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

export function renderQualification(container, data, mode, previews = []) {
  const ccpcf = mode === "ccpcf";
  const buildModel = metric => ccpcf ? buildCcpcfQualification(data, previews, metric)
    : buildQualification(data, mode, previews, metric);
  let model = buildModel("power");
  container.replaceChildren();
  container.classList.toggle("qualification-ecf", mode === "ecf");
  const heading = el("div", "section-heading");
  const titleBlock = el("div");
  titleBlock.append(el("p", "eyebrow", ccpcf ? "CCPC FINAL" : mode === "wf" ? "WORLD FINALS" : "EAST CONTINENT FINAL"));
  const title = el("h2", "", `${mode.toUpperCase()} 名额盘点`);
  title.id = "qualification-title";
  titleBlock.append(title);
  const headingNote = el("p", "section-note", `2026–2027 赛季 · ${ccpcf ? "" : "已赛成绩"}截至 ${data.asOf}`);
  const ruleLink = sourceLink("查看规则", data.rules[mode === "ecf" ? 1 : 0].url, "qualification-rule-link");
  heading.append(titleBlock, headingNote);
  container.append(heading);
  const published = hasEcfRoundOneNotice(data, mode);
  if (published) {
    const notice = el("div", "qualification-round-one");
    notice.append(
      sourceLink("首轮名额公示（PDF）", "./sources/icpc-2026-ecf-round1.pdf"),
      sourceLink("官网公告", "https://icpc.pku.edu.cn/tzgg/92f0fd6f200f483aa038285627410acf.htm"),
      el("span", "", "大陆七站 118 校、230 支晋级队伍与 12 月 22 日公示一致。"),
    );
    container.append(notice);
  }
  const disclaimer = el("p", "qualification-disclaimer", data.disclaimer);
  disclaimer.setAttribute("role", "note");
  const legend = el("div", "qualification-legend");
  legend.setAttribute("aria-label", "颜色图例");
  const pressureDefinitions = {
    "pressure-low": "低：潜在竞争位置全部新增占位，仍有足够名额。",
    "pressure-medium": "中：潜在竞争位置中，超过一半新增占位，才会触及名额限制。",
    "pressure-high": "高：潜在竞争位置中，一半或更少新增占位，就会触及名额限制。",
  };
  let statusKeys = [["safe", "确定出线"]];
  const icpcForecast = !ccpcf && model.forecastMetrics.length > 0;
  if (!ccpcf || (model.hasForecast && model.pendingCount === 1)) {
    statusKeys = Object.entries(mode === "wf" ? wfForecastOutlooks : mode === "ecf" ? ecfForecastOutlooks : forecastOutlooks).map(([kind, value]) => [kind, value.legend]);
  } else if (ccpcf && model.pendingCount === 0) {
    if (model.safe.size < model.current.selected.size) {
      statusKeys.push(["pressure-low", "待定出线 · 成员身份待核验"]);
    }
  } else {
    statusKeys.push(["pressure-low", "待定出线 · 占位压力低"], ["pressure-medium", "待定出线 · 占位压力中"],
      ["pressure-high", "待定出线 · 占位压力高"]);
  }
  const stationKeys = [];
  if (model.forecastMetrics?.length) stationKeys.push(["forecast", "前瞻排名"]);
  if (!model.hasForecast && (!ccpcf || model.pendingCount)) stationKeys.push(["pending", "待赛"]);
  const skipped = [["duplicate", qualificationDuplicateLabel(mode, "duplicate")]];
  if (mode === "ecf") skipped.push(["duplicate", qualificationDuplicateLabel(mode, "cap")]);
  for (const [kind, label] of [...statusKeys, ["candidate", "出线区域可选队伍"], ["outside", "未出线"], ...skipped, ...stationKeys]) {
    if (mode !== "wf" && kind === "candidate") continue;
    const key = el("span", `qualification-key qualification-${kind}`, label);
    if (pressureDefinitions[kind] && (!ccpcf || model.pendingCount)) {
      key.title = pressureDefinitions[kind];
    }
    legend.append(key);
  }
  if (model.hasForecast || icpcForecast) legend.append(el("span", "qualification-key qualification-forecast-qualified", "预计出线"));
  const regionKey = el("span", "qualification-key qualification-region-key", "粗框：当前出线区域");
  regionKey.title = "按已知成绩逐行遍历至当前截止位置；框内包含重复队伍与待赛空位，不表示每格都获名额。";
  if (!ccpcf) legend.append(regionKey);
  if (ccpcf) {
    for (const channel of model.channels) {
      const label = channel.number === 1 ? "实线框：第一名额出线区域" : "虚线框：第二名额出线区域";
      const key = el("span", `qualification-key qualification-channel-${channel.number}-key`, label);
      key.title = "按本渠道入选学校的最佳站内名次划定，包含边界并列；框内可能有重复队伍或待赛空位，不表示每格都获名额。";
      legend.append(key);
    }
  }
  if (mode === "ecf") {
    const rankKey = el("span", "qualification-key qualification-rank-key", "校内顺位（仅当前出线队伍）");
    rankKey.title = "同校队伍按遍历先后排序：第 1 队、第 2 队、第 3 队（达到每校 3 队上限）。";
    for (const n of [1, 2, 3]) rankKey.append(el("span", `qualification-school-rank school-rank-${n}`, `校内 ${n}`));
    legend.append(rankKey);
  }
  if (mode === "wf") {
    const hostKey = el("span", "qualification-key qualification-host-key", "承办学校资格：其他站校排前 10");
    hostKey.title = "标记达到普通区域赛成绩门槛的格子；Hosting Team 名额仍待申请与资格核验。";
    legend.append(hostKey);
  }
  const channels = el("div", "qualification-channels");
  const quotaBox = items => {
    const box = el("div", "qualification-channel");
    const channelHeading = el("div", "qualification-channel-heading");
    channelHeading.append(el("h3", "", "名额类别"), ruleLink);
    box.append(channelHeading);
    const list = el("ul", "qualification-quota-list");
    for (const [name, count, description, excluded = false] of items) {
      const li = el("li");
      li.append(el("strong", "", `${name}${excluded ? "（本页不包含）" : ""} · ${count}`), el("span", "", description));
      list.append(li);
    }
    box.append(list);
    channels.append(box);
  };
  if (mode === "wf") {
    quotaBox([
      ["区域赛", `${model.quota} 个`, "按各站高校排名轮流分配，同校只计一次。"],
      ["EC Final", `${16 - model.quota - 3}–${16 - model.quota} 个`, "按 EC Final 高校排名分配，跳过已晋级学校。"],
      ["承办优惠", "0–2 个", "分配给满足成绩与申请条件的承办高校。"],
      ["港澳保底", "0–1 个", "其他渠道无港澳高校晋级时，择优分配。"],
    ]);
  } else if (ccpcf) {
    quotaBox(model.channels.map(channel => [
      `学校第 ${channel.number} 名额`, `前 ${channel.quota} 名（含并列）`,
      channel.number === 1 ? "各校最佳队伍按全国赛最好名次排名。" : "各校第二支独立队伍按全国赛最好名次排名。",
    ]).concat([
      ["女生专场", "≤5 个", "按女生赛学校排名分配，仅限女队参赛。", true],
      ["高职高专", "≤5 个", "按高职赛学校排名分配，仅限专科队参赛。", true],
      ["承办奖励", "每校 1 个", "分配给未从成绩渠道获得名额的相关赛事承办高校。", true],
      ["港澳台及海外学校", "每校 ≤2 个", "面向参加比赛的香港、澳门、台湾及海外高校。", true],
    ]));
  } else {
    quotaBox([
      ["大陆赛站成绩", `${model.quota} 个`, `按大陆赛站成绩逐行录取，每校最多 ${model.cap} 队。`],
      ["香港第二轮", "≤10 个", "按香港站获奖队伍名次补充录取。"],
      ...(published ? [
        ["奖励", "40 个", "获奖励高校每校最多 4 队，扣除超出上限的名额后，32 校共增加 32 席。", true],
        ["推广", "申请制", "未获晋级或奖励名额的高校可向组委会申请。", true],
      ] : [
        ["贡献奖励", "≤40 个", "奖励近三年晋级 WF 的高校及当年区域赛承办、出题高校。", true],
        ["激励", "≤10 个", "从剩余名额中分配给未获成绩或贡献奖励名额的高校，每校最多 1 个。", true],
      ]),
    ]);
  }
  const toolbar = el("div", "qualification-toolbar");
  const searchLabel = el("label", "", "查找学校、队名或成员");
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "查找并突出显示，保留原顺位";
  search.setAttribute("aria-label", "盘点搜索学校队伍成员");
  searchLabel.append(search);
  const scopeLabel = el("label", "", "显示范围");
  const scope = document.createElement("select");
  scope.setAttribute("aria-label", "盘点显示范围");
  for (const [value, text] of [["boundary", "出线区域及附近"], ["all", "完整榜单"]]) {
    const option = el("option", "", ccpcf && value === "boundary" ? "当前入围成绩及附近" : text);
    option.value = value;
    scope.append(option);
  }
  scopeLabel.append(scope);
  const result = el("p", "section-note");
  result.setAttribute("aria-live", "polite");
  const navigation = el("div", "qualification-search-navigation");
  const previous = el("button", "", "↑");
  const next = el("button", "", "↓");
  for (const [button, label] of [[previous, "上一个搜索结果"], [next, "下一个搜索结果"]]) {
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.title = label;
  }
  navigation.append(previous, next);
  toolbar.append(searchLabel, navigation, scopeLabel, result);
  const shell = el("div", "qualification-scroll");
  shell.id = "qualification-scroll";
  shell.tabIndex = 0;
  shell.setAttribute("aria-label", "名额盘点表，可横向和纵向滚动");
  const table = el("table", "qualification-table");
  const caption = el("caption", "visually-hidden", ccpcf
    ? "各站正式队伍按成绩排列，跨站合并成员重叠队伍后按最好名次分配学校名额；赛站按日期排列。"
    : `${mode === "wf" ? "高校" : "队伍"}排名逐行分配，赛站按有效规模从大到小排列。`);
  table.append(caption);
  const columns = el("colgroup");
  columns.append(el("col", "qualification-rank-column"));
  for (let i = 0; i < model.stations.length; i++) columns.append(el("col"));
  if (mode === "wf" || model.hongkong) columns.append(el("col"));
  table.append(columns);
  const head = el("thead");
  const header = el("tr");
  const rankHeader = el("th", "qualification-row-rank", mode === "wf" ? "校排" : "顺位");
  rankHeader.scope = "col";
  header.append(rankHeader);
  for (const station of model.stations) {
    const th = el("th");
    th.scope = "col";
    const pending = station.status === "pending";
    const sizeLabel = pending && station.officialCount !== undefined ? `正式名单 ${station.officialCount} 队`
      : `${pending ? "估计 " : ""}${stationSize(station)} 队`;
    th.append(el("span", "qualification-station-title", station.title),
      el("span", `qualification-size ${pending && station.officialCount === undefined ? "is-estimate" : ""}`, ccpcf
        ? pending ? station.entries.length ? `前瞻 · ${station.entries.length} 支正式队` : "待赛" : `${station.officialCount} 支正式队`
        : sizeLabel),
      el("small", "", station.date.slice(5)));
    header.append(th);
  }
  if (mode === "wf") {
    const finalHeader = el("th", "qualification-final-header", "EC Final");
    finalHeader.scope = "col";
    finalHeader.append(el("small", "", "待赛"));
    header.append(finalHeader);
  }
  if (model.hongkong) {
    const hk = model.hongkong;
    const hkHeader = el("th", hk.entries.length ? "" : "qualification-final-header");
    const estimate = hk.status === "pending" && hk.officialCount === undefined;
    hkHeader.scope = "col";
    hkHeader.append(el("span", "qualification-station-title", hk.title),
      el("span", `qualification-size ${estimate ? "is-estimate" : ""}`, `${estimate ? "估计 " : ""}${stationSize(hk)} 队`),
      el("small", "", `${hk.date.slice(5)} · 第二轮`));
    header.append(hkHeader);
  }
  head.append(header);
  const body = el("tbody");
  table.append(head, body);
  shell.append(table);
  let matches = [];
  let activeMatch = -1;
  const navigate = (step, reveal = true) => {
    if (!matches.length) return;
    matches[activeMatch]?.classList.remove("qualification-match-active");
    activeMatch = (activeMatch + step + matches.length) % matches.length;
    const cell = matches[activeMatch];
    cell.classList.add("qualification-match-active");
    // Scroll only the table so the search controls remain in place.
    if (reveal) {
      const top = cell.offsetTop - head.offsetHeight;
      if (top < shell.scrollTop || cell.offsetTop + cell.offsetHeight > shell.scrollTop + shell.clientHeight) shell.scrollTop = top;
      const left = cell.offsetLeft - rankHeader.offsetWidth;
      if (left < shell.scrollLeft || cell.offsetLeft + cell.offsetWidth > shell.scrollLeft + shell.clientWidth) shell.scrollLeft = left;
    }
    result.textContent = `${activeMatch + 1} / ${matches.length} 个匹配位置`;
  };
  const draw = (keepPosition = false) => {
    const position = keepPosition ? { top: shell.scrollTop, left: shell.scrollLeft } : null;
    const selectedKey = keepPosition ? matches[activeMatch]?.dataset.matchKey : null;
    const query = search.value.trim().toLocaleLowerCase();
    const count = query || scope.value === "all" ? model.maxRows : Math.min(model.maxRows, Math.max(mode === "wf" ? 10 : 5, model.boundaryRow + 3));
    matches = [];
    activeMatch = -1;
    const fragment = document.createDocumentFragment();
    const displayStations = model.hongkong ? [...model.stations, model.hongkong] : model.stations;
    for (let row = 0; row < count; row++) {
      const tr = el("tr");
      const rank = el("th", "qualification-row-rank", String(row + 1));
      rank.scope = "row";
      tr.append(rank);
      for (const [column, station] of displayStations.entries()) {
        const secondRound = station === model.hongkong;
        const position = row * model.stations.length + column;
        const cell = secondRound ? station.cells[row] : model.cells.get(position);
        const td = el("td");
        if (station.status === "pending" && !station.entries.length) {
          td.className = "qualification-pending";
          if (row === 0) td.append(el("span", "", "待结果"));
          else td.append(el("span", "qualification-placeholder", "—"));
        } else if (cell) {
          const forecast = cell.role === "forecast";
          const presentation = forecast ? { className: "forecast", label: !ccpcf
            ? cell.team.rank ? `前瞻 #${cell.team.rank}` : "前瞻无排名" : "前瞻排名" }
            : cell.outlook ? { className: cell.outlook, label: forecastOutlooks[cell.outlook].badge }
            : cellPresentation(cell, mode);
          const icpcOutlook = cell.wfOutlook ?? cell.ecfOutlook;
          td.className = `qualification-${presentation.className}`;
          if (cell.forecastSlot) td.classList.add("qualification-forecast-qualified");
          td.dataset.role = cell.role;
          td.dataset.certainty = icpcOutlook && icpcOutlook !== "duplicate"
            ? (icpcOutlook === "safe" ? "safe" : "risk") : cell.certainty ?? "";
          td.dataset.pressure = cell.pressure?.level ?? "";
          const matchesQuery = query && [cell.team.school, cell.team.name, ...cell.team.members, cell.searchText ?? ""].some(s => s.toLocaleLowerCase().includes(query));
          if (matchesQuery) {
            td.classList.add("qualification-match");
            td.dataset.matchKey = JSON.stringify([station.id, cell.team.key]);
            matches.push(td);
          }
          else if (query) td.classList.add("qualification-dim");
          const card = el("div", "qualification-team");
          const badge = el("span", "qualification-badge", presentation.label);
          if (forecast) badge.title = cell.team.rank ? `${station.title}站前瞻第 ${cell.team.rank} 名` : "前瞻无排名";
          else if (ccpcf) badge.title = cell.reason;
          else if (icpcOutlook || cell.skipReason) badge.title = presentation.detail;
          const identity = el("div", "qualification-team-heading");
          const school = el("strong", "qualification-school", cell.team.school);
          const name = el("span", "qualification-team-name", cell.team.name);
          const members = el("small", "qualification-members", cell.team.members.join(" · "));
          for (const item of [school, name, members]) item.title = item.textContent;
          const tags = el("div", "qualification-tags");
          if (secondRound && cell.reason) badge.title += " · " + cell.reason;
          if (secondRound && cell.skipReason) {
            const label = qualificationDuplicateLabel(mode, cell.skipReason);
            badge.title += " · " + label;
            tags.append(el("span", "qualification-badge", label));
          }
          if (cell.forecastSlot) {
            const slotTag = el("span", "qualification-badge", "预计出线");
            slotTag.title = secondRound ? `预计香港第二轮第 ${cell.secondRoundOrder} 席，校内第 ${cell.forecastSlot} 队`
              : mode === "wf" ? "按当前指标，本校预计在本站取得区域赛名额。" : ccpcf ? `预计获得学校第 ${cell.forecastSlot} 名额` : `按当前指标预计出线，校内第 ${cell.forecastSlot} 队`;
            tags.append(slotTag);
          }
          if (cell.schoolRank && cell.role === "selected") {
            const rankTag = el("span", `qualification-school-rank school-rank-${Math.min(cell.schoolRank, 3)}`, ccpcf ? `第 ${cell.schoolRank} 名额` : `校内 ${cell.schoolRank}`);
            rankTag.title = ccpcf ? `本渠道第 ${cell.channelRank} 名；名额归学校` : `校内顺位：${cell.team.school}第 ${cell.schoolRank} 支队伍`;
            tags.append(rankTag);
          }
          if (cell.hosting) {
            td.classList.add("qualification-host-performance");
            badge.textContent = "承办学校资格";
            badge.classList.add("qualification-host-mark");
            badge.title = `承办${cell.hosting.stations.join("、")}站；${station.title}站校排第 ${cell.hosting.schoolRank}，达到普通区域赛成绩门槛，优惠资格待核验。`;
          }
          tags.append(badge);
          identity.append(school, tags);
          card.append(identity, name, members);
          if (ccpcf && !forecast) card.append(el("small", "qualification-members", `本站 #${cell.team.rank} · 合并后最佳 #${cell.bestRank}`));
          td.append(card);
        } else td.append(el("span", "qualification-placeholder", "—"));
        for (const edge of secondRound ? [] : qualificationRegionEdges(position, model.stations.length, model.current.frontier)) {
          td.classList.add("qualification-region-edge", `qualification-region-${edge}`);
        }
        if (ccpcf) {
          for (const channel of model.channels) {
            for (const edge of ccpcfRegionEdges(row, column, channel.regionRows)) {
              td.classList.add(`qualification-channel-${channel.number}`, `qualification-channel-${channel.number}-${edge}`);
            }
          }
        }
        tr.append(td);
      }
      if (mode === "wf") {
        const td = el("td", "qualification-pending qualification-final");
        if (row === 0) td.append(el("span", "", "待结果"));
        tr.append(td);
      }
      fragment.append(tr);
    }
    body.replaceChildren(fragment);
    previous.disabled = next.disabled = matches.length === 0;
    result.textContent = query ? "0 个匹配位置" : ccpcf ? `显示 ${count} 行` : `显示 ${count} 行 · 出线区域至第 ${model.boundaryRow} 行`;
    if (matches.length) {
      const index = selectedKey ? matches.findIndex(cell => cell.dataset.matchKey === selectedKey) : 0;
      navigate(Math.max(0, index) + 1, !keepPosition);
    }
    if (position) shell.scrollTo(position);
  };
  previous.addEventListener("click", () => navigate(-1));
  next.addEventListener("click", () => navigate(1));
  search.addEventListener("keydown", event => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    navigate(event.shiftKey ? -1 : 1);
  });
  search.addEventListener("input", () => draw());
  scope.addEventListener("change", () => draw());
  container.append(disclaimer, legend);
  if (model.forecastMetrics?.length) {
    const controls = el("div", "qualification-forecast-metrics");
    const label = el("span", "review-metric-title", "前瞻排名指标");
    label.id = "qualification-forecast-metrics-title";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-labelledby", label.id);
    controls.append(label);
    for (const { id, title } of model.forecastMetrics) {
      const button = el("button", "review-metric-card review-metric-title", title);
      button.type = "button";
      button.setAttribute("aria-pressed", String(id === "power"));
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-pressed") === "true") return;
        model = buildModel(id);
        controls.querySelector('[aria-pressed="true"]').setAttribute("aria-pressed", "false");
        button.setAttribute("aria-pressed", "true");
        draw(true);
      });
      controls.append(button);
    }
    container.append(controls);
    if (model.hongkong?.cells.length) {
      controls.append(el("small", "section-note",
        `按香港前瞻推演第二轮，预计获奖队中最多取 10 队。暂以大陆 ${model.quota} 队代替第一轮报名名单，同校队员重复则跳过，每校合计最多 ${model.cap} 队，未计奖励名额。`));
    } else if (icpcForecast) {
      const pending = model.stations.filter(s => s.status === "pending");
      const ranked = pending.filter(s => s.previewId).map(s => s.title).join("、");
      const unknown = pending.filter(s => !s.previewId).map(s => s.title).join("、");
      controls.append(el("small", "section-note", `按${ranked}前瞻推演${unknown ? `，${unknown}暂留空` : ""}。`));
    }
  }
  container.append(toolbar, shell, channels);
  draw();
  return model;
}
