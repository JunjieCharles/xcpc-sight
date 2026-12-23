import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import test from "node:test";

test("ICPC boards never color a selected place by slot pressure", () => {
  for (const level of ["low", "medium", "high"]) {
    const cell = { role: "selected", certainty: "risk", pressure: { level } };
    for (const mode of ["wf", "ecf"]) assert.equal(cellPresentation(cell, mode).className, "uncertain");
    assert.equal(cell.certainty, "risk");
    assert.equal(cellPresentation({ ...cell, certainty: "safe" }, "wf").label, "确定出线");
  }
  for (const role of ["duplicate", "outside"]) {
    assert.equal(cellPresentation({ role }).className, role);
  }
});
import { buildQualification, scanQualification, orderedStations, validateQualification, cellPresentation, hasEcfRoundOneNotice, qualificationRegionEdges } from "../static/js/qualification.mjs";

test("ECF labels distinguish the cap without changing duplicate colors", () => {
  const cell = { role: "duplicate" };
  assert.equal(cellPresentation(cell, "wf").label, "重复");
  assert.equal(cellPresentation(cell, "ecf").label, "重复");
  const capped = cellPresentation({ ...cell, skipReason: "cap" }, "ecf");
  assert.equal(capped.label, "达上限");
  assert.equal(capped.className, cellPresentation(cell, "ecf").className);
  assert.equal(cellPresentation(cell, "ccpcf").label, "重复");
});

test("qualification outline follows the prefix perimeter including a stepped last row", () => {
  assert.deepEqual(qualificationRegionEdges(0, 4, 0), ["top", "left", "right", "bottom"]);
  assert.deepEqual(qualificationRegionEdges(0, 4, 5), ["top", "left"]);
  assert.deepEqual(qualificationRegionEdges(1, 4, 5), ["top"]);
  assert.deepEqual(qualificationRegionEdges(2, 4, 5), ["top", "bottom"]);
  assert.deepEqual(qualificationRegionEdges(3, 4, 5), ["top", "right", "bottom"]);
  assert.deepEqual(qualificationRegionEdges(4, 4, 5), ["left", "bottom"]);
  assert.deepEqual(qualificationRegionEdges(5, 4, 5), ["right", "bottom"]);
  assert.deepEqual(qualificationRegionEdges(6, 4, 5), []);
  assert.deepEqual(qualificationRegionEdges(3, 4, 7), ["top", "right"]);
  assert.deepEqual(qualificationRegionEdges(7, 4, 7), ["right", "bottom"]);
  assert.deepEqual(qualificationRegionEdges(0, 4, -1), []);
});

const source = { title: "fixture", url: "https://example.org/rules" };
function team(school, number = 1, rank = 1, solved = 1) {
  return { key: `${school}-${number}`, schoolKey: school, school, name: `${school} team ${number}`,
    members: [`${school}${number}a`, `${school}${number}b`, `${school}${number}c`], identityComplete: true, rank, solved };
}
function station(id, teams, options = {}) {
  return { id, title: id, date: "2026-11-01", region: "mainland", status: "finished",
    officialCount: teams.length, effectiveCount: teams.filter(t => t.solved > 0).length, teams, source, ...options };
}
function data(stations, extra = {}) {
  return { schemaVersion: 1, seriesId: "test", asOf: "2026-11-16", disclaimer: "民间数据，仅供参考，不代表官方结果",
    ecfMainlandQuota: 3, ecfSchoolCap: 3, rules: [source, source], stations, ...extra };
}
const pending = (id, n = 2) => ({
  id, title: id, date: "2026-11-01", region: "mainland", status: "pending", estimatedCount: n, teams: [], source,
});

test("hosting marks use other-station school top ten without allocating C slots", () => {
  const teams = [team("First", 1, 1), team("First", 2, 2),
    ...Array.from({ length: 8 }, (_, i) => team(`Other${i}`, 1, i + 3)),
    team("Host10", 1, 20), team("Host11", 1, 21)];
  const hostMetadata = school => ({ hostSchool: school, hostSource: "https://example.org/invitation" });
  const d = data([station("away", teams),
    station("own", [team("Host10")], hostMetadata("Host10")),
    { ...pending("future"), ...hostMetadata("Host11") }]);
  const plain = structuredClone(d);
  plain.stations.forEach(s => { delete s.hostSchool; delete s.hostSource; });
  const model = buildQualification(d, "wf");
  const marked = [...model.cells.values()].filter(c => c.hosting);
  assert.equal(marked.length, 1);
  assert.equal(marked[0].team.schoolKey, "Host10");
  assert.equal(marked[0].team.rank, 20, "threshold uses school rank, not raw team rank");
  assert.deepEqual(marked[0].hosting, { schoolRank: 10, stations: ["own"] });
  assert.deepEqual(model.current, buildQualification(plain, "wf").current);
  assert.deepEqual(model.safe, buildQualification(plain, "wf").safe);
  assert.ok([...buildQualification(d, "ecf").cells.values()].every(c => c.hosting === null));
  d.stations[2].hostSchool = "First";
  assert.ok([...buildQualification(d, "wf").cells.values()].some(c => c.hosting?.stations.includes("future")), "pending hosts count");
  d.stations[2].hostSource = "";
  assert.throws(() => validateQualification(d), /host school\/source/);
});

test("published host marks include Wuhan in Shenyang and UESTC in Shanghai", () => {
  const snapshot = JSON.parse(fs.readFileSync(new URL("../static/data/qualification/2026-2027.json", import.meta.url)));
  const model = buildQualification(snapshot, "wf");
  const marked = [...model.cells.values()].filter(c => c.hosting);
  assert.deepEqual(marked.map(c => [c.team.schoolKey, model.stations[c.column].title, c.hosting.schoolRank]), [["武汉大学", "沈阳", 7], ["电子科技大学", "上海", 8]]);
});

function beforeHongKongPreview(snapshot) {
  const hk = snapshot.stations.find(s => s.region === "hongkong");
  delete hk.previewId;
  delete hk.previewIdentities;
  return snapshot;
}

function restorePendingStation(station, preview) {
  const schoolKeys = new Map(station.teams.map(t => [t.school, t.schoolKey]));
  const memberKey = name => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  Object.assign(station, {
    status: "pending", teams: [], previewId: preview.id, source: preview.teamSource,
    previewIdentities: Object.fromEntries(preview.teams.filter(t => !t.excluded).map(t => [t.id, {
      schoolKey: schoolKeys.get(t.school) ?? t.school,
      memberKeys: t.members.map(m => memberKey(m.name)).sort(),
    }])),
  });
  delete station.effectiveCount;
}

test("Shanghai preview ranks official teams independently of ECF slot allocation", () => {
  const read = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
  const snapshot = beforeHongKongPreview(read("../static/data/qualification/2026-2027.json"));
  const preview = read("../static/data/previews/icpc-2026-shanghai.json");
  // Recreate the December 3 pending columns from the frozen Shanghai roster.
  const shanghai = snapshot.stations.find(s => s.title === "上海");
  restorePendingStation(shanghai, preview);
  const nanchang = snapshot.stations.find(s => s.title === "南昌");
  nanchang.status = "pending";
  nanchang.teams = [];
  delete nanchang.effectiveCount;
  delete nanchang.officialCount;
  nanchang.estimatedCount = 360;
  const baseline = buildQualification(snapshot, "ecf");
  const official = new Set(preview.teams.filter(t => !t.excluded).map(t => t.id));
  for (const [metric, secondTeam, missing, displaced, moved, forecastSlots, schoolRisk] of [
    ["power", "PERFECT GIRL", 3, 19, 7, 26, 123], ["xcpcrating", "随机匹配", 3, 20, 8, 28, 123],
    ["xcpcElo", "PERFECT GIRL", 3, 16, 7, 23, 122], ["currentSeason", "PERFECT GIRL", 7, 17, 6, 23, 124],
    ["onlineRanks", "飞带不长队", 15, 22, 7, 29, 122],
  ]) {
    const model = buildQualification(snapshot, "ecf", [preview], metric);
    assert.deepEqual(model.forecastMetrics.map(m => m.id), ["power", ...preview.powerMetrics]);
    assert.deepEqual(model.current, baseline.current);
    assert.deepEqual(model.conservative, baseline.conservative);
    assert.equal(model.boundaryRow, baseline.boundaryRow);
    for (const [position, cell] of baseline.cells) {
      const { ecfOutlook, countedAt, ...actual } = model.cells.get(position);
      const { ecfOutlook: baselineOutlook, ...baselineCell } = cell;
      assert.deepEqual(actual, baselineCell);
      if (cell.role === "selected") assert.ok(["safe", "school-risk", "uncertain"].includes(baselineOutlook));
      if (cell.role !== "selected") assert.equal(ecfOutlook, undefined);
      if (ecfOutlook === "duplicate") assert.equal(countedAt, "上海");
    }
    const cells = [...model.cells.values()];
    assert.deepEqual(["safe", "displaced", "duplicate", "school-risk", "uncertain"].map(status =>
      cells.filter(c => c.ecfOutlook === status).length), [3, displaced, moved, schoolRisk, 227 - displaced - moved - schoolRisk]);
    const nanjingWinner = cells.find(c => c.team.name === "零基础新生 1 队" && c.role === "selected");
    assert.equal(nanjingWinner.team.rank, 1);
    assert.equal(nanjingWinner.ecfOutlook, "safe");
    assert.equal(cellPresentation(nanjingWinner).label, "确定出线");
    assert.equal(cells.filter(c => c.forecastSlot).length, forecastSlots);
    assert.ok(cells.filter(c => c.forecastSlot).every(c => c.team.rank > 0 && c.forecastSlot <= model.cap));
    if (metric === "power") {
      const result = (name, outlook) => cells.find(c => c.team.name === name && c.ecfOutlook === outlook);
      assert.ok(result("茉莉雨", "displaced"));
      const shenyang = model.stations.find(s => s.title === "沈阳");
      assert.deepEqual([15, 16, 20, 21].map(n => [shenyang.entries[n - 1].rank, shenyang.entries[n - 1].name]),
        [[15, "路边大狗疯狂撕咬"], [16, "大家觉得呢？"], [20, "面包"], [21, "SYSU_ucup-team7102"]]);
      for (const row of [15, 16, 20]) assert.equal(model.cells.get((row - 1) * model.stations.length).ecfOutlook, "school-risk");
      assert.equal(cellPresentation(result("击中月亮", "school-risk")).detail, "仅可能被同校队伍挤出");
      assert.equal(cellPresentation(result("至亮之焰+", "duplicate")).label, "已在上海计入");
      assert.ok(cells.some(c => c.team.name === "至亮之焰+" && c.forecastSlot));
    }
    const column = model.stations.findIndex(s => s.previewId === preview.id);
    const station = model.stations[column];
    assert.equal(station.entries.length, 361);
    assert.deepEqual(new Set(station.entries.map(t => t.key)), official);
    assert.equal(station.entries[1].name, secondTeam);
    assert.equal(station.entries.filter(t => t.rank === null).length, missing);
    assert.ok(station.entries.slice(-missing).every(t => t.rank === null));
    station.entries.forEach((team, row) => {
      const cell = model.cells.get(row * model.stations.length + column);
      assert.equal(cell.role, "forecast");
      assert.equal(cell.team, team);
    });
  }
  assert.deepEqual(buildQualification(snapshot, "wf", [preview]).current, buildQualification(snapshot, "wf").current);
});

test("WF counts one ranked representative per school and tracks a school changing stations", () => {
  const teams = [team("A", 2), team("A", 3), team("X"), team("Y")];
  const preview = { id: "p", metricSources: [{ id: "rating", title: "Rating" }], powerMetrics: ["rating"],
    teams: teams.map((t, i) => ({ id: t.key, name: t.name, school: t.school, sourceIndex: i,
      members: t.members.map(name => ({ name })), medals: { gold: 0, silver: 0, bronze: 0 },
      ratings: { rating: [4, 3, 2, null][i] } })) };
  const future = { ...pending("new", 4), previewId: "p",
    previewIdentities: Object.fromEntries(teams.map(t => [t.key, { schoolKey: t.schoolKey, memberKeys: t.members }])) };
  const d = data([future, station("completed", [team("A"), team("B", 1, 2)])]);
  const model = buildQualification(d, "wf", [preview], "rating");
  assert.deepEqual(model.stations[0].entries.map(t => [t.schoolKey, t.rank]), [["A", 1], ["X", 2], ["Y", null]]);
  assert.deepEqual([...model.current.selected.keys()], ["A", "B"]);
  assert.equal(model.cells.get(1).wfOutlook, "safe");
  assert.equal(model.cells.get(1).countedAt, "new");
  assert.equal(model.cells.get(3).wfOutlook, "displaced");
  assert.deepEqual([0, 2, 4].map(i => model.cells.get(i).forecastSlot ?? 0), [1, 1, 0]);
});

test("Hong Kong awards only ranked medal candidates after checking members and cumulative school caps", () => {
  const first = team("A");
  const overlap = { ...team("A", 2), members: ["a1A", "x", "y"] };
  const ranked = [overlap, team("A", 3), team("A", 4), team("B"), team("C")];
  const preview = { id: "hk", metricSources: [{ id: "rating", title: "Rating" }],
    powerMetrics: ["rating"], medalQuotas: { gold: 1, silver: 1, bronze: 1 },
    teams: ranked.map((t, i) => ({ id: t.key, school: t.school, name: t.name,
      members: t.members.map(name => ({ name })), sourceIndex: i, medals: { gold: 0, silver: 0, bronze: 0 }, ratings: { rating: i === 4 ? null : 5 - i } })) };
  const hk = { ...pending("hk", 5), region: "hongkong", previewId: preview.id,
    previewIdentities: Object.fromEntries(ranked.map(t => [t.key, { schoolKey: t.schoolKey, memberKeys: t.members }])) };
  const d = data([station("one", [first]), hk], { ecfSchoolCap: 2, ecfMainlandQuota: 1 });
  const result = buildQualification(d, "ecf", [preview], "rating");
  assert.deepEqual(result.hongkong.cells.map(c => c.skipReason ?? c.reason ?? c.forecastSlot),
    ["duplicate", 2, "cap", "预计未获奖", "该指标无排名"]);
  assert.equal(result.hongkong.cells[1].secondRoundOrder, 1);
  assert.equal(result.maxRows, 5);
  assert.equal(result.current.schools.get("A"), 1);
  assert.equal(result.current.frontier, 0);
  assert.equal(result.stations.length, 1);
  assert.equal(hk.entries, undefined);
});

test("ECF forecast guarantees a team across stations only within both slot limits", () => {
  const target = team("A");
  const sibling = team("A", 2);
  const overlap = { ...team("A", 3), members: [target.members[0], "new1", "new2"] };
  const ranked = [sibling, overlap];
  const preview = { id: "preview", metricSources: [{ id: "rating", title: "Rating" }],
    powerMetrics: ["rating"], teams: ranked.map((t, i) => ({
      id: t.key, school: t.school, name: t.name, members: t.members.map(name => ({ name })),
      sourceIndex: i, ratings: { rating: 2 - i },
    })) };
  const future = { ...pending("forecast", 2), previewId: preview.id,
    previewIdentities: Object.fromEntries(ranked.map(t => [t.key, { schoolKey: t.schoolKey, memberKeys: t.members }])) };
  const d = data([future, pending("unknown", 2), station("known", [target])]);
  const outlook = overrides => buildQualification({ ...d, ...overrides }, "ecf", [preview]).cells.get(2).ecfOutlook;
  assert.equal(outlook({}), "safe");
  assert.equal(outlook({ ecfSchoolCap: 2 }), "school-risk");
  assert.equal(outlook({ ecfMainlandQuota: 2 }), "uncertain");
  assert.equal(outlook({ ecfMainlandQuota: 2, ecfSchoolCap: 2 }), "uncertain");
  const sameRival = team("X");
  const repeat = data([...d.stations, station("a", [sameRival]), station("b", [sameRival])],
    { ecfSchoolCap: 2, ecfMainlandQuota: 4 });
  assert.equal(buildQualification(repeat, "ecf", [preview]).cells.get(4).ecfOutlook, "school-risk");
  for (const first of [sibling, overlap]) {
    for (const second of [team("A", 4), overlap, team("B")]) {
      const stations = [[first], [second], [target]].map(entries => ({ status: "finished", entries }));
      const admitted = [...scanQualification(stations, "ecf", 3, 3).selected.values()];
      assert.ok(admitted.some(({ team: t }) => t.school === target.school && t.members.some(n => target.members.includes(n))));
      const limited = scanQualification(stations, "ecf", 3, 2);
      if (first === sibling && second.school === "A" && second !== overlap) {
        assert.equal(limited.visited.get(2).reason, "cap");
      } else {
        assert.ok([...limited.selected.values()].some(({ team: t }) =>
          t.school === target.school && t.members.some(n => target.members.includes(n))));
      }
    }
  }
});

test("ECF evaluates the last position in a tie and competitors tied across another station's cutoff", () => {
  const forecast = { ...pending("z", 1), previewId: "p", previewIdentities: { z: { schoolKey: "Z", memberKeys: ["z"] } } };
  const previews = [{ id: "p", metricSources: [{ id: "rating", title: "Rating" }], powerMetrics: ["rating"],
    teams: [{ id: "z", school: "Z", name: "Z", members: [{ name: "z" }], sourceIndex: 0, ratings: { rating: 1 } }] }];
  const outlook = (stations, quota, cap) => [...buildQualification(data([...stations, forecast],
    { ecfMainlandQuota: quota, ecfSchoolCap: cap }), "ecf", previews).cells.values()]
    .find(c => c.team.key === "A-1").ecfOutlook;
  const target = team("A");
  const tied = station("a", [target, team("B")]);
  const known = station("b", [team("C"), team("D", 1, 2)]);
  assert.equal(outlook([tied, known], 4, 3), "safe");
  assert.equal(outlook([tied, known], 3, 3), "uncertain");
  const rivals = station("a", [team("B"), team("A", 2)]);
  const winner = station("b", [target, team("D", 1, 2)]);
  assert.equal(outlook([rivals, winner], 3, 1), "school-risk");
});

test("station order uses scored formal counts and estimates, with date tie-break", () => {
  const d = data([station("large-roster", [team("A"), team("B", 1, 2, 0), team("C", 1, 3, 0)]),
    station("earlier", [team("D"), team("E", 1, 2)], { date: "2026-10-01" }), pending("future", 2)]);
  assert.deepEqual(orderedStations(d, "wf").map(s => s.id), ["earlier", "future", "large-roster"]);
  assert.equal(orderedStations(d, "ecf").at(-1).entries.length, 1);
});

test("WF traverses school rows, not raw ranks, and exposes alternative teams only inside frontier", () => {
  const d = data([station("one", [team("A"), team("A", 2, 2), team("B", 1, 3)]),
    station("two", [team("A", 3), team("C", 1, 2)])]);
  const m = buildQualification(d, "wf");
  assert.deepEqual([...m.current.selected.keys()], ["A", "B"]);
  assert.equal(m.cells.get(1).role, "candidate");
  assert.equal(m.cells.get(3).role, "outside");
  assert.equal(cellPresentation(m.cells.get(1)).label, "可选队伍");
});

test("ECF deduplicates roster across stations, limits schools to three, excludes HK", () => {
  const d = data([station("one", [team("A"), team("A", 2, 2), team("A", 3, 3), team("A", 4, 4), team("B", 1, 5)]),
    station("two", [team("A"), team("C", 1, 2)]),
    station("hk", [team("HK")], { region: "hongkong" })], { ecfMainlandQuota: 5 });
  const m = buildQualification(d, "ecf");
  assert.equal(m.stations.length, 2);
  assert.deepEqual([...m.current.selected.keys()], ["A-1", "A-2", "C-1", "A-3", "B-1"]);
  assert.equal(m.cells.get(1).role, "duplicate");
  assert.equal(m.cells.get(6).role, "duplicate");
  assert.equal(cellPresentation(m.cells.get(1), "ecf").label, "重复");
  assert.equal(cellPresentation(m.cells.get(6), "ecf").label, "达上限");
});

test("outside takes priority over duplicate beyond the frontier and ECF shows school order", () => {
  const d = data([station("one", [team("A"), team("A", 2, 2)]), station("two", [team("C"), team("A", 1, 2)])], { ecfMainlandQuota: 2 });
  const ecf = buildQualification(d, "ecf");
  assert.equal(ecf.current.frontier, 1);
  assert.equal(ecf.cells.get(3).role, "outside");
  assert.equal(ecf.cells.get(2).role, "outside");
  assert.deepEqual([0, 1, 2, 3].map(p => ecf.cells.get(p).schoolRank), [1, 1, null, null]);
  assert.ok([...buildQualification(d, "wf").cells.values()].every(c => c.schoolRank === null));
  const hk = { ...pending("hk", 115), region: "hongkong" };
  assert.equal(buildQualification(data([...d.stations, hk], { ecfMainlandQuota: 2 }), "ecf").hongkong.id, "hk");
  assert.equal(ecf.hongkong, null);
});

test("pending unique schools bound WF slots; already qualified schools remain alternatives", () => {
  const d = data([station("known", [team("A"), team("B", 1, 2), team("C", 1, 3)]), pending("future", 2)]);
  const m = buildQualification(d, "wf");
  assert.deepEqual([...m.safe], ["A"]);
  assert.equal(m.cells.get(2).certainty, "risk");
  assert.equal(m.conservative.reserved, 1);
});

test("ECF school-cap risk is separate from competition for the overall quota", () => {
  const d = data([station("known", [team("A"), team("A", 2, 2), team("A", 3, 3), team("B", 1, 4)]), pending("future", 3)], { ecfMainlandQuota: 20 });
  const m = buildQualification(d, "ecf");
  assert.ok(m.safe.has("A-1"));
  assert.ok(!m.safe.has("A-2"), "earlier future roster may overlap the second team");
  assert.ok(!m.safe.has("A-3"));
  assert.match(m.cells.get(4).reason, /同校/);
  assert.equal(m.cells.get(4).pressure.level, "low");
  assert.equal(m.cells.get(4).pressure.schoolTolerance, 0);
  assert.equal(m.cells.get(4).pressure.schoolRisk, true);
});

test("ECF skips direct member overlap without transitive merging or spending school slots", () => {
  const roster = (number, members, rank) => ({ ...team("A", number, rank), members });
  const a = roster(1, ["a", "b", "c"], 1);
  const b = roster(2, ["c", "d", "e"], 2);
  const c = roster(3, ["e", "f", "g"], 3);
  const d = data([station("one", [a, b, c, roster(4, ["h", "i", "j"], 4), team("B", 1, 5)])], { ecfMainlandQuota: 4 });
  const before = structuredClone(d);
  const m = buildQualification(d, "ecf");
  assert.deepEqual([...m.current.selected.keys()], ["A-1", "A-3", "A-4", "B-1"]);
  assert.equal(m.cells.get(1).role, "duplicate");
  assert.equal(m.current.visited.get(1).duplicateOf, "A-1");
  assert.equal(m.cells.get(2).schoolRank, 2);
  assert.equal(m.cells.get(3).schoolRank, 3);
  assert.equal(m.cells.get(2).pressure.schoolTolerance, 1);
  assert.deepEqual(d, before);
  assert.deepEqual([...m.conservative.selected.keys()], [...m.current.selected.keys()]);
});

test("ICPC overlap is scoped to school, normalizes visible names and preserves retained roster", () => {
  const a = { ...team("A"), members: ["Ａｌｉｃｅ", "b", "c"] };
  const b = { ...team("A", 2, 2), members: [" alice ", "d", "e"] };
  const foreign = { ...team("B", 1, 3), members: ["Alice", "d", "e"] };
  const m = buildQualification(data([station("one", [a, b, foreign])]), "ecf");
  assert.deepEqual([...m.current.selected.keys()], ["A-1", "B-1"]);
  assert.deepEqual(m.current.selected.get("A-1").team.members, a.members);
  assert.equal(m.current.selected.get("A-1").team.rank, 1);
  const partial = { ...b, members: ["Alice"], identityComplete: false };
  assert.equal(buildQualification(data([station("one", [a, partial])]), "ecf").cells.get(1).role, "duplicate");
});

test("WF overlap suppresses duplicate candidates without changing school allocation", () => {
  const a = { ...team("A"), members: ["a", "b", "c"] };
  const b = { ...team("A", 2), members: ["c", "d", "e"] };
  const c = { ...team("A", 3), members: ["e", "f", "g"] };
  const d = data([station("a", [a, team("B", 1, 2)]), station("b", [b, team("C", 1, 2)]),
    station("c", [c, team("D", 1, 2)])]);
  const m = buildQualification(d, "wf");
  assert.deepEqual([...m.current.selected.keys()], ["A", "B", "C"]);
  assert.equal(m.cells.get(1).role, "duplicate");
  assert.equal(m.cells.get(2).role, "candidate", "discarded B does not connect A to C");
});

test("future overlapping roster can replace an ECF team even with ample quotas", () => {
  const a = team("A");
  const d = data([pending("first", 2), station("known", [a])], { ecfMainlandQuota: 20 });
  const m = buildQualification(d, "ecf");
  const cell = [...m.cells.values()][0];
  assert.equal(cell.certainty, "risk");
  assert.equal(cell.pressure.level, "low");
  assert.equal(cell.pressure.schoolRisk, false);
  assert.equal(cell.pressure.overlapRisk, true);
  const future = { ...team("A", 2), members: [a.members[0], "new1", "new2"] };
  const completed = [{ ...m.stations[0], status: "finished", entries: [future] }, m.stations[1]];
  assert.equal(scanQualification(completed, "ecf", 20, 3).selected.has(a.key), false);
});

test("Zhejiang Sci-Tech keeps Wuhan and skips overlapping Chengdu without consuming a second slot", () => {
  const snapshot = JSON.parse(fs.readFileSync(new URL("../static/data/qualification/2026-2027.json", import.meta.url)));
  const m = buildQualification(snapshot, "ecf");
  const cells = [...m.cells.values()].filter(c => c.team.school === "浙江理工大学");
  const wuhan = cells.find(c => c.team.name === "是啊，吃什么");
  const chengdu = cells.find(c => c.team.name === "happy baby");
  assert.equal(wuhan.role, "selected");
  assert.equal(wuhan.schoolRank, 1);
  assert.equal(chengdu.role, "duplicate");
  assert.equal(chengdu.schoolRank, null);
  assert.equal(m.current.visited.get(chengdu.position).duplicateOf, wuhan.team.key);
  assert.equal(m.current.selected.size, 230);
  const chosen = [...m.current.selected.values()].map(e => e.team);
  for (let i = 0; i < chosen.length; i++) for (let j = 0; j < i; j++) {
    if (chosen[i].schoolKey === chosen[j].schoolKey) assert.ok(!chosen[i].members.some(name => chosen[j].members.includes(name)));
  }
});

test("slot pressure distinguishes robust, majority-insertion and half-or-less insertion cases", () => {
  const d = data([station("known", ["A", "B", "C", "D", "E", "F"].map((s, i) => team(s, 1, i + 1))), pending("future", 5)], { ecfMainlandQuota: 6 });
  const m = buildQualification(d, "ecf");
  const p = [...m.cells.values()].filter(c => c.role === "selected").map(c => c.pressure);
  assert.deepEqual(p.map(p => [p.slotTolerance, p.pendingBefore, p.level]), [
    [5, 0, "low"], [4, 1, "low"], [3, 2, "low"], [2, 3, "medium"], [1, 4, "high"], [0, 5, "high"],
  ]);
  assert.ok(p.every(p => p.schoolTolerance === 2));
  assert.equal(m.current.selected.size, 6);
});

test("every claimed safe ECF team survives exhaustive small future outcomes", () => {
  const known = station("known", [team("A"), team("B", 1, 2), team("A", 2, 3), team("C", 1, 4)]);
  const d = data([known, pending("future", 2)], { ecfMainlandQuota: 5 });
  const m = buildQualification(d, "ecf");
  const choices = [team("A"), team("A", 2), team("A", 3), team("B"), team("C"), team("X"),
    { ...team("A", 4), members: ["A1a", "A2a", "bridge"] }];
  for (const first of choices) for (const second of choices) {
    if (first.key === second.key) continue;
    const completed = [m.stations[0], { ...m.stations[1], status: "finished", entries: [first, second] }];
    const result = scanQualification(completed, "ecf", 5, 3);
    for (const key of m.safe) assert.ok(result.selected.has(key), `${key} lost for ${first.key}/${second.key}`);
  }
});

test("ties and incomplete identity cannot produce false certainty; invalid snapshots fail", () => {
  const partial = { ...team("A"), members: ["a", "b"], identityComplete: false };
  const m = buildQualification(data([station("one", [partial, team("B", 1, 1)])]), "ecf");
  assert.equal(m.safe.size, 0);
  const bad = data([station("one", [team("A")])]);
  bad.stations[0].effectiveCount = 3;
  assert.throws(() => validateQualification(bad), /effective count/);
  const fake = data([pending("future")]);
  fake.stations[0].teams.push(team("X"));
  assert.throws(() => validateQualification(fake), /no results/);
});

test("ECF round one matches the attached Dec 22 notice in Table 2 order", () => {
  const d = JSON.parse(fs.readFileSync(new URL("../static/data/qualification/2026-2027.json", import.meta.url)));
  const sha256 = value => createHash("sha256").update(value).digest("hex");
  const pdf = fs.readFileSync(new URL("../static/sources/icpc-2026-ecf-round1.pdf", import.meta.url));
  assert.equal(sha256(pdf), "618eed98684a69b2ecebf9d2e637419e8911ca72ccb6b152e1527a64b01756c1");
  assert.equal(hasEcfRoundOneNotice(d, "ecf"), true);
  assert.equal(hasEcfRoundOneNotice(d, "wf"), false);
  assert.equal(hasEcfRoundOneNotice({ ...d, seriesId: "2027-2028" }, "ecf"), false);
  // Digest derived independently from the PDF, sorting only members within each row.
  const rows = [...buildQualification(d, "ecf").current.selected.values()]
    .map(({ team }) => [team.school, team.name, ...team.members.toSorted()]);
  assert.equal(sha256(JSON.stringify(rows)), "addf461ab493369f58b09180e623390bc17c582728277b13969a1cc506bb8dd9");
  d.stations.find(s => s.title === "南昌").status = "pending";
  assert.equal(hasEcfRoundOneNotice(d, "ecf"), false);
});

test("published Nanchang snapshot is deterministic, excludes stars, and preserves inputs", () => {
  const d = JSON.parse(fs.readFileSync(new URL("../static/data/qualification/2026-2027.json", import.meta.url)));
  const before = JSON.stringify(d);
  const wf = buildQualification(d, "wf");
  const ecf = buildQualification(d, "ecf");
  assert.deepEqual(wf.stations.map(s => s.title), ["沈阳", "西安", "南昌", "武汉", "上海", "南京", "成都", "香港"]);
  assert.deepEqual(wf.stations.filter(s => s.status === "finished").map(s => [s.officialCount, s.effectiveCount]), [[401, 398], [402, 393], [397, 393], [369, 369], [361, 360], [332, 326], [319, 315]]);
  assert.deepEqual([...wf.safe], ["北京大学", "清华大学", "浙江大学", "同济大学", "上海交通大学", "哈尔滨工业大学"]);
  assert.equal(wf.current.selected.size, 8);
  assert.equal(ecf.current.selected.size, 230);
  assert.deepEqual([...wf.current.selected.keys()].slice(6), ["广东工业大学", "南京大学"]);
  assert.deepEqual(wf.forecastMetrics, []);
  assert.equal(wf.pendingCount, 1);
  assert.equal(ecf.pendingCount, 0);
  assert.equal(wf.stations[2].entries.length, 234);
  const shanghai = ecf.stations.find(s => s.title === "上海");
  assert.equal(shanghai.entries[0].name, "PERFECT GIRL");
  const entries = [...ecf.current.selected.values()];
  assert.deepEqual(ecf.stations.map((s, i) => [s.title, entries.filter(e => e.column === i).length]),
    [["沈阳", 31], ["南昌", 31], ["西安", 43], ["武汉", 37], ["上海", 25], ["南京", 28], ["成都", 35]]);
  assert.equal(new Set(entries.map(e => e.team.schoolKey)).size, 118);
  assert.equal(entries.at(-1).team.name, "咕咕嘎嘎");
  assert.deepEqual(ecf.forecastMetrics, []);
  const cells = [...ecf.cells.values()];
  assert.ok(cells.every(cell => !cell.forecastSlot));
  const selected = cells.filter(cell => cell.role === "selected");
  assert.deepEqual(["safe", "school-risk", "uncertain", "displaced"].map(outlook =>
    selected.filter(cell => cellPresentation(cell, "ecf").className === outlook).length), [230, 0, 0, 0]);
  assert.equal(ecf.boundaryRow, 81);
  assert.equal(ecf.safe.size, 230);
  assert.equal(JSON.stringify(d), before);
  assert.deepEqual(buildQualification(d, "wf").safe, wf.safe);
});

test("Nanchang forecast switches metrics without moving the actual WF or ECF boundary", () => {
  const read = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
  const snapshot = beforeHongKongPreview(read("../static/data/qualification/2026-2027.json"));
  const preview = read("../static/data/previews/icpc-2026-nanchang.json");
  restorePendingStation(snapshot.stations.find(s => s.title === "南昌"), preview);
  for (const [mode, expectedSlots] of [["wf", [3, 3, 3, 2, 3]], ["ecf", [29, 30, 31, 28, 31]]]) {
    const baseline = buildQualification(snapshot, mode);
    const greenPositions = model => new Set([...model.cells].filter(([, cell]) =>
      cell.role === "selected" && cellPresentation(cell, mode).className === "safe").map(([id]) => id));
    const originalGreens = greenPositions(baseline);
    let forecastGreens;
    for (const [index, metric] of ["power", ...preview.powerMetrics].entries()) {
      const model = buildQualification(snapshot, mode, [preview], metric);
      const station = model.stations.find(s => s.previewId === preview.id);
      assert.equal(station.entries.length, mode === "wf" ? 236 : 397);
      assert.equal(new Set(station.entries.map(t => t.schoolKey)).size, 236);
      assert.deepEqual(model.current, baseline.current);
      assert.equal(model.boundaryRow, baseline.boundaryRow);
      const greens = greenPositions(model);
      for (const id of originalGreens) assert.ok(greens.has(id), `lost green position ${id} under ${metric}`);
      if (index === 0) {
        forecastGreens = greens;
        assert.equal(greens.size, mode === "wf" ? 4 : 74);
        assert.equal([...greens].filter(id => model.cells.get(id).countedAt === "南昌").length, mode === "wf" ? 1 : 8);
      } else {
        assert.deepEqual(greens, forecastGreens);
      }
      const projected = [...model.cells.values()].filter(c => c.forecastSlot);
      assert.equal(projected.length, expectedSlots[index]);
      assert.ok(projected.every(c => c.team.rank > 0));
    }
  }
});

test("Hong Kong projects WF schools and a separate ECF round without changing the mainland allocation", () => {
  const read = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
  const snapshot = read("../static/data/qualification/2026-2027.json");
  const preview = read("../static/data/previews/icpc-2026-hongkong.json");
  const before = JSON.stringify([snapshot, preview]);
  const baseline = buildQualification(snapshot, "ecf");
  for (const [metric, last, missing] of [
    ["power", 35, 3], ["xcpcrating", 42, 3], ["xcpcElo", 41, 3], ["currentSeason", 39, 11], ["onlineRanks", 29, 18],
  ]) {
    const wf = buildQualification(snapshot, "wf", [preview], metric);
    assert.equal(wf.stations.at(-1).entries.length, 108);
    assert.equal(wf.safe.size, 6);
    const cells = [...wf.cells.values()];
    assert.deepEqual(cells.filter(c => c.forecastSlot).map(c => c.team.school), ["香港中文大学（深圳）"]);
    assert.deepEqual(cells.filter(c => c.wfOutlook === "displaced").map(c => c.team.school), ["南京大学"]);
    const ecf = buildQualification(snapshot, "ecf", [preview], metric);
    assert.deepEqual(ecf.current, baseline.current);
    assert.deepEqual(ecf.safe, baseline.safe);
    assert.equal(ecf.boundaryRow, 81);
    assert.equal(ecf.hongkong.cells.length, 115);
    assert.equal(ecf.hongkong.cells.filter(c => !c.team.rank).length, missing);
    const selected = ecf.hongkong.cells.filter(c => c.forecastSlot);
    assert.equal(selected.length, 10);
    assert.equal(selected.at(-1).team.rank, last);
    assert.ok(selected.every(c => c.team.rank && c.forecastSlot <= 3));
    if (metric === "power") {
      assert.deepEqual(selected.map(c => c.team.rank), [10, 17, 23, 24, 28, 29, 30, 31, 33, 35]);
      assert.deepEqual(ecf.hongkong.cells.slice(0, 2).map(c => c.skipReason), ["cap", "duplicate"]);
    }
  }
  assert.equal(JSON.stringify([snapshot, preview]), before);
});
