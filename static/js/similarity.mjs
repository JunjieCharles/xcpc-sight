export function readSimilarityQuery(url) {
  const params = new URL(url, "http://localhost/").searchParams;
  if (params.get("view") !== "similarity") return {};
  return {
    view: "similarity",
    similarTo: params.get("similarTo") || "",
  };
}

export function writeSimilarityQuery(url, view, similarTo) {
  const next = new URL(url, "http://localhost/");
  const params = next.searchParams;
  for (const key of ["similarTo", "includeSchool", "includeOnline"]) params.delete(key);
  if (view === "similarity") {
    params.set("view", view);
    if (similarTo) params.set("similarTo", similarTo);
  } else if (params.get("view") === "similarity") params.delete("view");
  return next;
}

const normalize = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function addToIndex(map, key, value) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

function indexTeams(preview, active) {
  const roster = new Map(preview.teams.map(team => [team.id, team]));
  const byRank = new Map(), byMember = new Map();
  for (const { previewTeamId, actualRank, actualMedal } of active) {
    const team = roster.get(previewTeamId);
    const school = normalize(team.school);
    const names = new Set(team.members.map(m => normalize(m.name)));
    const entry = { school, names, ids: [], actualRank, actualMedal };
    addToIndex(byRank, actualRank, entry);
    for (const name of names) addToIndex(byMember, school + "\0" + name, entry);
  }
  return { byRank, byMember };
}

function teamsFor(person, rank, teams, title) {
  const school = normalize(person.school), name = normalize(person.member);
  const tied = teams.byRank.get(rank) ?? [];
  const matches = teams.byMember.get(school + "\0" + name);
  // Rating retains only the best finish of a duplicated identity.
  if (matches?.some(team => tied.includes(team))) return matches;
  // Roster spellings can differ from the final standings.
  if (tied.length === 1) return tied;
  const sameSchool = tied.filter(t => t.school === school);
  const sameName = tied.filter(t => t.names.has(name));
  if (sameSchool.length === 1 && !sameName.length) return sameSchool;
  if (sameName.length === 1 && !sameSchool.length) return sameName;
  throw new Error(`${title} 无法区分第 ${rank} 名的队伍（${person.school} ${person.member}）`);
}

// The order of same-day contests can differ between Rating and review.
export function buildSimilarityData(series, review, previews) {
  const byId = new Map(review.contests.map(c => [c.id, c]));
  const teams = [];
  const contests = series.contests.map(({ id, title }, index) => {
    const contest = byId.get(id);
    const preview = previews.find(p => p.id === contest?.previewId);
    const active = contest?.teams.filter(team => team.hasActivity);
    if (!preview || !active?.length) throw new Error(`${title} 缺少有效的赛后复盘数据`);
    teams.push(indexTeams(preview, active));
    return { index, title, preview, size: active.length, online: preview.contestStage !== "regional", medals: new Map() };
  });
  const teammates = new Map();
  for (const person of series.competitors) {
    teammates.set(person.id, new Set());
    for (const { contestIndex, contestRank } of person.participations) {
      const contest = contests[contestIndex];
      if (contestRank > contest.size) throw new Error(`${contest.title} 的名次 ${contestRank} 超出有效队伍数 ${contest.size}`);
      for (const team of teamsFor(person, contestRank, teams[contestIndex], contest.title)) {
        // The same rank can be on both sides of a medal cutoff.
        if (team.actualRank === contestRank && team.actualMedal) contest.medals.set(person.id, team.actualMedal);
        for (const prior of team.ids) {
          teammates.get(person.id).add(prior);
          teammates.get(prior).add(person.id);
        }
        team.ids.push(person.id);
      }
    }
  }
  return { contests: contests.filter(c => !c.online), teammates };
}

export function similarityCandidates(competitors, contests) {
  const stations = new Set(contests.map(c => c.index));
  return competitors.filter(person => person.participations.some(p => stations.has(p.contestIndex)));
}

export function findSimilar(competitors, target, { contests: events, teammates }) {
  const excluded = teammates.get(target.id);
  const ranksOf = person => {
    const ranks = new Map(person.participations.map(p => [p.contestIndex, p.contestRank]));
    return events.map(c => ranks.get(c.index) ?? null);
  };
  const baseline = ranksOf(target);
  const selected = events.flatMap((c, i) => baseline[i]
    ? [{ ...c, rank: baseline[i], medal: c.medals.get(target.id), slot: i }] : []);
  const groups = new Map();
  if (selected.length) {
    for (const person of competitors) {
      if (person.id === target.id || excluded.has(person.id)) continue;
      const ranks = ranksOf(person);
      const medals = events.map(c => c.medals.get(person.id));
      const key = JSON.stringify([person.school, ranks, medals]);
      const existing = groups.get(key);
      if (existing) {
        existing.members.push(person);
        continue;
      }
      let common = 0, total = selected.length, gap = 0;
      const extra = [];
      for (const [i, rank] of ranks.entries()) {
        if (rank === null) continue;
        const event = events[i];
        if (!baseline[i]) {
          total++;
          extra.push({ ...event, rank, medal: medals[i] });
        } else {
          common++;
          gap += Math.abs(baseline[i] - rank) / Math.max(1, event.size - 1);
        }
      }
      if (!common) continue;
      groups.set(key, {
        school: person.school, members: [person], ranks, medals, extra, common, total,
        overlap: common / total, performance: 1 - gap / common,
      });
    }
  }
  const rows = [...groups.values()];
  rows.sort((a, b) => b.overlap - a.overlap || b.performance - a.performance);
  for (const [i, row] of rows.entries()) {
    const prev = rows[i - 1];
    row.place = prev && prev.overlap === row.overlap && prev.performance === row.performance
      ? prev.place : i + 1;
  }
  return { selected, rows };
}
