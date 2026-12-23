// Qualification uses official results; pending stations can also show a preview.
import { fetchJson, resolveDataUrl } from "./data.mjs?v=20261224-130";
import { previewMedalEnds } from "./preview.mjs?v=20261224-130";
import { applyStationForecasts, forecastOutlooks } from "./qualification-forecast.mjs?v=20261224-130";

export const ecfForecastOutlooks = {
  safe: forecastOutlooks.safe,
  "school-risk": { legend: "仅可能被同校队伍挤出", badge: "待定出线" },
  uncertain: { legend: "当前出线，仍有其他风险", badge: "待定出线" },
  displaced: forecastOutlooks.displaced,
};

export const wfForecastOutlooks = {
  safe: { legend: "任意顺序本校均出线", badge: "确定出线" },
  uncertain: { legend: "当前出线，本校仍有风险", badge: "待定出线" },
  displaced: { legend: "按前瞻本校将被挤出", badge: "待定出线" },
};

const check = (condition, path, message) => {
  if (!condition) throw new TypeError(`${path}: ${message}`);
};
const nonempty = value => typeof value === "string" && value.length > 0;
const integer = (value, min = 0) => Number.isSafeInteger(value) && value >= min;

export function validateQualification(data) {
  check(data?.schemaVersion === 1, "qualification.schemaVersion", "unsupported version");
  check(nonempty(data.seriesId) && /^\d{4}-\d{2}-\d{2}$/.test(data.asOf), "qualification", "invalid series/date");
  check(data.disclaimer === "民间数据，仅供参考，不代表官方结果", "qualification.disclaimer", "required notice");
  const ccpcf = data.kind === "ccpcf";
  if (ccpcf) {
    check(integer(data.firstQuota, 1) && integer(data.secondQuota, 1), "qualification", "invalid CCPCF quota");
    check(nonempty(data.ruleSeason) && nonempty(data.ruleNotice), "qualification", "missing rule version");
  } else {
    check(integer(data.ecfMainlandQuota, 1) && integer(data.ecfSchoolCap, 1), "qualification", "invalid quota");
  }
  check(Array.isArray(data.rules) && data.rules.length >= (ccpcf ? 1 : 2), "qualification.rules", "missing rules");
  check(data.rules.every(rule => nonempty(rule.title) && /^https:\/\//.test(rule.url)), "qualification.rules", "invalid rule source");
  check(Array.isArray(data.stations) && data.stations.length > 0, "qualification.stations", "empty stations");
  const ids = new Set();
  for (const [index, station] of data.stations.entries()) {
    const path = `qualification.stations[${index}]`;
    check(nonempty(station.id) && !ids.has(station.id), path, "duplicate/missing station ID");
    ids.add(station.id);
    check(nonempty(station.title) && !Number.isNaN(Date.parse(station.date)), path, "invalid title/date");
    check(["mainland", "hongkong"].includes(station.region), path, "invalid region");
    check(["finished", "pending"].includes(station.status), path, "invalid status");
    check(Array.isArray(station.teams), path, "missing teams");
    const sourceUrl = station.source?.url;
    check(nonempty(station.source?.title) && (/^https:\/\//.test(sourceUrl)
      || /^\.\/sources\/[\w.-]+\.pdf$/.test(sourceUrl)), path, "missing source");
    if (station.hostSchool !== undefined || station.hostSource !== undefined) {
      check(nonempty(station.hostSchool) && /^https:\/\//.test(station.hostSource), path, "invalid host school/source");
    }
    if (station.status === "pending") {
      check((ccpcf || integer(stationSize(station), 1)) && station.teams.length === 0, path, "pending requires size and no results");
      continue;
    }
    check(integer(station.officialCount) && station.officialCount === station.teams.length, path, "official count mismatch");
    const keys = new Set();
    let lastRank = 0;
    for (const team of station.teams) {
      check(nonempty(team.key) && !keys.has(team.key), path, "duplicate/missing team key");
      keys.add(team.key);
      check([team.schoolKey, team.school, team.name].every(nonempty), path, "missing team identity");
      check(Array.isArray(team.members) && team.members.length >= 1 && team.members.length <= 3 && team.members.every(nonempty), path, "invalid members");
      check(typeof team.identityComplete === "boolean" && team.identityComplete === (team.members.length === 3), path, "invalid identity completeness");
      check(integer(team.rank, ccpcf ? 0 : 1) && team.rank >= lastRank && integer(team.solved), path, "invalid/unsorted result");
      if (ccpcf) {
        check(Array.isArray(team.memberKeys) && team.memberKeys.length === team.members.length
          && team.memberKeys.every(nonempty) && new Set(team.memberKeys).size === team.memberKeys.length, path, "invalid member keys");
        check(team.rank > 0 || team.solved === 0, path, "scoring team requires positive rank");
      }
      lastRank = team.rank;
    }
    check(station.effectiveCount === station.teams.filter(t => t.solved > 0).length, path, "effective count mismatch");
  }
  return data;
}

export async function loadQualification(entry, indexUrl, mode = "wf") {
  const path = mode === "ccpcf" ? entry.ccpcfQualificationPath : entry.qualificationPath;
  const data = validateQualification(await fetchJson(resolveDataUrl(path, indexUrl)));
  check(data.seriesId === entry.id, "qualification.seriesId", "series mismatch");
  check((data.kind === "ccpcf") === (mode === "ccpcf"), "qualification.kind", "mode mismatch");
  return data;
}

export function stationSize(station) {
  return station.status === "finished" ? station.effectiveCount : station.officialCount ?? station.estimatedCount;
}

// A skipped roster never contributes its other members to later comparisons.
// This is a direct overlap check against retained teams, not a union of rosters.
function sameIcpcTeam(a, b) {
  if (a.schoolKey !== b.schoolKey) return false;
  if (a.key === b.key) return true;
  const names = team => team.members.map(name => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
  const members = new Set(names(a));
  return names(b).some(member => member && members.has(member));
}

function schoolRepresentatives(teams) {
  const seen = new Set();
  return teams.filter(team => {
    if (seen.has(team.schoolKey)) return false;
    seen.add(team.schoolKey);
    return true;
  });
}

// Table 2 of the Dec 22 notice puts Nanchang before Xi'an (both 393).
// This order is specific to the published ECF round, not a WF tie-break.
export function hasEcfRoundOneNotice(data, mode) {
  return mode === "ecf" && data.seriesId === "2026-2027" && data.asOf === "2026-12-20"
    && data.stations.every(s => s.region !== "mainland" || s.status === "finished");
}

export function orderedStations(data, mode) {
  const published = hasEcfRoundOneNotice(data, mode);
  const priority = s => published && s.id === "icpc2026nanchang" && s.effectiveCount === 393 ? 0 : 1;
  return data.stations.filter(s => mode === "wf" || s.region === "mainland")
    .toSorted((a, b) => stationSize(b) - stationSize(a) || priority(a) - priority(b)
      || a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map(station => {
      const scored = station.teams.filter(team => team.solved > 0);
      return { ...station, entries: mode === "wf" ? schoolRepresentatives(scored) : scored };
    });
}

// All pending cells in the pessimistic run take a new slot (distinct school/team).
// This yields a conservative school-quota bound, not a forecast of future results.
export function scanQualification(stations, mode, quota, cap, reservePending = false) {
  const selected = new Map();
  const schools = new Map();
  const visited = new Map();
  let used = 0;
  let pendingBefore = 0;
  let frontier = -1;
  const maxRows = Math.max(...stations.map(s => s.status === "pending" ? stationSize(s) : s.entries.length));
  for (let row = 0; row < maxRows && used < quota; row++) {
    for (let column = 0; column < stations.length && used < quota; column++) {
      const station = stations[column];
      const position = row * stations.length + column;
      frontier = position;
      if (station.status === "pending") {
        if (row < stationSize(station)) {
          pendingBefore++;
          if (reservePending) used++;
        }
        continue;
      }
      const team = station.entries[row];
      if (!team) continue;
      const key = mode === "wf" ? team.schoolKey : team.key;
      const duplicate = mode === "ecf"
        ? [...selected.values()].find(entry => sameIcpcTeam(entry.team, team)) : selected.get(key);
      const reason = duplicate ? "duplicate" : (schools.get(team.schoolKey) ?? 0) >= cap ? "cap" : "selected";
      visited.set(position, { reason, pendingBefore, duplicateOf: duplicate?.team.key ?? null });
      if (reason !== "selected") continue;
      used++;
      selected.set(key, { team, position, row, column, order: used, pendingBefore,
        schoolRank: (schools.get(team.schoolKey) ?? 0) + 1 });
      schools.set(team.schoolKey, (schools.get(team.schoolKey) ?? 0) + 1);
    }
  }
  return { selected, schools, visited, frontier, used, reserved: used - selected.size };
}

function lastTiedRow(entries, row) {
  while (row + 1 < entries.length && entries[row + 1].rank === entries[row].rank) row++;
  return row;
}

// An earlier directly overlapping admission already qualifies the target team.
// Bound the slots that could fill before this result without such an admission.
function retainedEcfOutlook(stations, forecasts, cell, quota, cap) {
  const { team, row, column } = cell;
  if (!team.identityComplete) return "uncertain";
  const latestRow = lastTiedRow(stations[column].entries, row);
  const knownBySchool = new Map();
  let placesBefore = 0;
  let possibleTeams = 0;
  let schoolRivals = 0;
  const rival = other => other.schoolKey === team.schoolKey && !sameIcpcTeam(team, other);
  for (const [i, station] of stations.entries()) {
    const before = Math.min(latestRow + Number(i < column), stationSize(station));
    if (before === 0) continue;
    placesBefore += before;
    if (station.status === "finished") {
      // Any member of a tie crossing this station's prefix can occupy its last slot.
      const end = lastTiedRow(station.entries, before - 1);
      for (const entry of station.entries.slice(0, end + 1)) {
        if (sameIcpcTeam(team, entry)) continue;
        if (!knownBySchool.has(entry.schoolKey)) knownBySchool.set(entry.schoolKey, new Set());
        const seen = knownBySchool.get(entry.schoolKey);
        if (seen.has(entry.key) || seen.size >= cap) continue;
        seen.add(entry.key);
        possibleTeams++;
        if (entry.schoolKey === team.schoolKey) schoolRivals++;
      }
    } else {
      possibleTeams += before;
      schoolRivals += forecasts.has(station) ? Math.min(before, station.entries.filter(rival).length) : before;
    }
    if (Math.min(placesBefore, possibleTeams) >= quota) return "uncertain";
  }
  return schoolRivals >= cap ? "school-risk" : "safe";
}

function applyIcpcProjection(stations, forecasts, cells, current, quota, cap, mode) {
  // Keep each display position, including ties. Unranked teams supply no result.
  const projectedStations = stations.map(s => forecasts.has(s) ? {
    ...s, status: "finished", entries: s.entries.map(t => t.rank === null ? null
      : { ...t, key: JSON.stringify([s.id, t.key]) }),
  } : s);
  const projection = forecasts.size ? scanQualification(projectedStations, mode, quota, cap) : current;
  const retained = [...projection.selected.values()];
  const hasPending = stations.some(s => s.status === "pending");
  for (const entry of retained) {
    if (entry.team.forecast) cells.get(entry.position).forecastSlot = entry.schoolRank;
  }
  for (const { team, position } of current.selected.values()) {
    const cell = cells.get(position);
    const outlook = mode === "wf" ? "wfOutlook" : "ecfOutlook";
    cell[outlook] = mode === "ecf" && hasPending
      ? retainedEcfOutlook(stations, forecasts, cell, quota, cap)
      : cell.certainty === "safe" ? "safe" : "uncertain";
    if (projection.visited.get(position)?.reason !== "selected") {
      // Qualification is independent of which station supplies the place.
      const counted = mode === "wf" ? projection.selected.get(team.schoolKey)
        : retained.find(entry => sameIcpcTeam(team, entry.team));
      if (counted) cell.countedAt = stations[counted.column].title;
      if (cell[outlook] !== "safe") cell[outlook] = counted ? "duplicate" : "displaced";
    }
  }
}

// Only a projection: the actual round-one registrations and bonus caps are unknown.
// Hong Kong does not take part in the mainland scan, including its frontier.
function projectHongKongRound(station, preview, current, cap) {
  const schools = new Map(current.schools);
  const admitted = [...current.selected.values()].map(entry => entry.team);
  const { bronze } = previewMedalEnds(station.entries.length, preview.medalQuotas);
  let awarded = 0;
  return station.entries.map((team, row) => {
    const cell = { role: "forecast", team, row };
    const used = schools.get(team.schoolKey) ?? 0;
    if (!team.rank) cell.reason = "该指标无排名";
    else if (row >= bronze) cell.reason = "预计未获奖";
    else if (awarded >= 10) cell.reason = "第二轮已满";
    else if (admitted.some(other => sameIcpcTeam(team, other))) cell.skipReason = "duplicate";
    else if (used >= cap) cell.skipReason = "cap";
    else {
      cell.forecastSlot = used + 1;
      cell.secondRoundOrder = ++awarded;
      schools.set(team.schoolKey, used + 1);
      admitted.push(team);
    }
    return cell;
  });
}

export function buildQualification(data, mode, previews = null, metric = "power") {
  check(["wf", "ecf"].includes(mode), "mode", "expected wf or ecf");
  validateQualification(data);
  const stations = orderedStations(data, mode);
  const quota = mode === "wf" ? data.stations.length : data.ecfMainlandQuota;
  const cap = mode === "wf" ? 1 : data.ecfSchoolCap;
  const current = scanQualification(stations, mode, quota, cap);
  const conservative = scanQualification(stations, mode, quota, cap, true);
  const hk = mode === "ecf" && data.stations.find(s => s.region === "hongkong");
  const hongkong = hk ? { ...hk, entries: [], cells: [] } : null;
  const { forecasts, forecastMetrics } = applyStationForecasts(
    hongkong ? [...stations, hongkong] : stations, previews, metric,
  );
  if (forecasts.has(hongkong)) {
    hongkong.cells = projectHongKongRound(hongkong, forecasts.get(hongkong), current, cap);
    forecasts.delete(hongkong);
  }
  if (mode === "wf") {
    for (const station of forecasts.keys()) {
      station.entries = schoolRepresentatives(station.entries);
      let schoolRank = null;
      station.entries = station.entries.map((team, index, teams) => {
        if (index === 0 || team.rank !== teams[index - 1].rank) schoolRank = index + 1;
        return { ...team, rank: team.rank === null ? null : schoolRank };
      });
    }
  }
  const pendingCount = stations.filter(s => s.status === "pending").length;
  const safe = new Set();
  const cells = new Map();
  // Known teams keep relative traversal order. Future teams may take a school's
  // remaining slots; an ECF team is certain only if even that cannot fill its cap.
  const earlierSchoolTeams = new Map();
  const maxRows = Math.max(...stations.map(s => s.entries.length), hongkong?.cells.length ?? 0, 1);
  let unknownBefore = 0;
  for (let row = 0; row < maxRows; row++) {
    for (let column = 0; column < stations.length; column++) {
      const station = stations[column];
      const position = row * stations.length + column;
      if (station.status === "pending") {
        if (row < stationSize(station)) unknownBefore++;
        const team = station.entries[row];
        if (team) cells.set(position, { team, row, column, position, role: "forecast" });
        continue;
      }
      const team = station.entries[row];
      if (!team) continue;
      const key = mode === "wf" ? team.schoolKey : team.key;
      const visit = current.visited.get(position);
      const selected = current.selected.get(mode === "ecf" && visit?.duplicateOf ? visit.duplicateOf : key);
      const hostStations = mode === "wf" ? stations.filter(s => s.hostSchool === team.schoolKey) : [];
      // Record only the ordinary regional performance threshold, not C-slot eligibility.
      // A school's own host station cannot supply the qualifying performance.
      const hosting = row < 10 && hostStations.length && !hostStations.some(s => s.id === station.id)
        ? { schoolRank: row + 1, stations: hostStations.map(s => s.title) } : null;
      const schoolTeams = earlierSchoolTeams.get(team.schoolKey) ?? [];
      const atOwnPosition = selected?.position === position;
      let role = "outside";
      let reason = "当前成绩尚未进入此渠道的出线区域，后续比赛仍可能改变结果。";
      let certainty = null;
      let pressure = null;
      if (selected) {
        if (atOwnPosition) {
          role = "selected";
          const quotaSafe = conservative.selected.has(key);
          const capSafe = mode === "wf" || schoolTeams.length + unknownBefore < cap;
          const identitySafe = mode === "wf" || team.identityComplete;
          // An earlier future roster could overlap this team and take its place,
          // even when both the overall quota and the school cap have room.
          const overlapSafe = mode === "wf" || unknownBefore === 0;
          certainty = quotaSafe && capSafe && identitySafe && overlapSafe ? "safe" : "risk";
          pressure = {
            level: quota - selected.order >= selected.pendingBefore ? "low"
              : (quota - selected.order + 1) / selected.pendingBefore > 0.5 ? "medium" : "high",
            slotTolerance: quota - selected.order,
            pendingBefore: selected.pendingBefore,
            schoolTolerance: mode === "ecf" ? Math.max(0, cap - 1 - schoolTeams.length) : null,
            schoolRisk: !capSafe,
            overlapRisk: !overlapSafe,
          };
          if (certainty === "safe") safe.add(key);
          reason = certainty === "safe"
            ? mode === "wf" ? "按当前规模估计，即使未赛站逐行新增高校占位，本校仍获区域赛名额；参赛队由学校从候选队中选择。" : "按当前规模估计，未赛站新增占位和同校队伍上限均不会挤掉该队。"
            : !identitySafe ? "成员资料不完整，跨站身份需核实，暂不标记确定。"
              : !capSafe ? "当前处于出线区域，但后续同校其他队伍可能先达到每校上限，具体队伍尚未锁定。"
                : !overlapSafe ? "前方未赛位置可能出现同校成员重叠的队伍并先获名额，当前具体队伍尚未锁定。"
                : "当前处于出线区域；未赛站新增名额占位后可能跌出。";
        } else if (mode === "wf" && position <= current.frontier && !schoolTeams.some(previous => sameIcpcTeam(previous, team))) {
          role = "candidate";
          certainty = safe.has(key) ? "safe" : "risk";
          reason = "本校在当前出线区域内的另一支候选队，学校只能选一队；候选范围随后续结果变化。";
        } else if (position <= current.frontier) {
          role = "duplicate";
          reason = "与前方已保留队伍有同校成员重复，按暂定口径视为同队；跳过当前记录，不合并其他成员或成绩。";
        }
      } else if (current.visited.get(position)?.reason === "cap") {
        role = "duplicate";
        reason = "本校在当前成绩推演中已达到 3 支队伍的成绩渠道上限。";
      }
      // Skipped overlapping rosters neither occupy school slots nor extend identity.
      const schoolRank = mode === "ecf" && role === "selected" ? selected.schoolRank : null;
      const skipReason = role === "duplicate" ? visit?.reason : undefined;
      cells.set(position, { team, role, certainty, reason, skipReason, pressure, hosting, schoolRank, row, column, position, order: atOwnPosition ? selected.order : null });
      if (role === "selected" || role === "candidate") schoolTeams.push(team);
      earlierSchoolTeams.set(team.schoolKey, schoolTeams);
    }
  }
  // Equal ranks at a frontier have no official tie-break in the archived rules.
  for (const [key, selected] of current.selected) {
    const entries = stations[selected.column].entries;
    if (entries.some((team, row) => row !== selected.row && team.rank === selected.team.rank)) {
      const cell = cells.get(selected.position);
      cell.certainty = "risk";
      cell.reason += " 同成绩并列的处理需以组委会为准。";
      safe.delete(key);
    }
  }
  for (const cell of cells.values()) {
    if (cell.role === "candidate") cell.certainty = safe.has(cell.team.schoolKey) ? "safe" : "risk";
  }
  applyIcpcProjection(stations, forecasts, cells, current, quota, cap, mode);
  return { mode, stations, quota, cap, current, conservative, cells, safe, pendingCount, maxRows, forecastMetrics,
    hongkong,
    boundaryRow: Math.floor(current.frontier / stations.length) + 1 };
}

// Edges of the row-major prefix, including its stepped final row.
export function qualificationRegionEdges(position, columns, frontier) {
  if (position < 0 || position > frontier) return [];
  const edges = [];
  if (position < columns) edges.push("top");
  if (position % columns === 0) edges.push("left");
  if (position % columns === columns - 1 || position === frontier) edges.push("right");
  if (position + columns > frontier) edges.push("bottom");
  return edges;
}

export function qualificationDuplicateLabel(mode, skipReason) {
  return mode === "ecf" && skipReason === "cap" ? "达上限" : "重复";
}

export function cellPresentation(cell, mode = "ecf") {
  const outlook = cell.wfOutlook ?? cell.ecfOutlook;
  const style = (cell.wfOutlook ? wfForecastOutlooks : ecfForecastOutlooks)[outlook];
  if (style) {
    return { className: outlook, label: style.badge, detail: style.legend };
  }
  if (cell.wfOutlook === "duplicate") return { className: "duplicate", label: `已在${cell.countedAt}计入`, detail: `按当前指标，本校预计在${cell.countedAt}站取得区域赛名额。` };
  if (cell.ecfOutlook === "duplicate") return { className: "duplicate", label: `已在${cell.countedAt}计入`, detail: `按当前指标，同校成员重叠的队伍预计在${cell.countedAt}站取得名额。` };
  if (cell.role === "candidate") return { className: "candidate", label: "可选队伍", detail: cell.certainty === "safe" ? "本校确定有名额" : "本校名额仍待定" };
  if (cell.role === "selected") {
    if (cell.certainty === "safe") return { className: "safe", label: "确定出线", detail: "当前出线位置" };
    return { className: mode === "ccpcf" ? `pressure-${cell.pressure?.level ?? "low"}` : "uncertain",
      label: "待定出线", detail: "具体名额尚未锁定" };
  }
  return cell.role === "duplicate"
    ? { className: "duplicate", label: qualificationDuplicateLabel(mode, cell.skipReason), detail: cell.reason ?? "不新增名额" }
    : { className: "outside", label: "未出线", detail: "" };
}
