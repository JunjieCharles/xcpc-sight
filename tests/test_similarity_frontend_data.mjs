import assert from "node:assert/strict";
import test from "node:test";
import {
  findSimilar, readSimilarityQuery, buildSimilarityData, similarityCandidates, writeSimilarityQuery,
} from "../static/js/similarity.mjs";
import { listSchools, readQueryState, searchCompetitors, writeQueryState } from "../static/js/data.mjs";

const contests = [101, 201, 51].map((size, i) => ({ index: i + 1, size, medals: new Map() }));
const data = { contests, teammates: new Map([["self", new Set(["teammate"])], ["net", new Set()]]) };
const person = (id, school, ranks) => ({
  id, school, member: id,
  participations: ranks.flatMap((contestRank, contestIndex) => contestRank ? [{ contestIndex, contestRank }] : []),
});
const target = person("self", "A", [20, 1, 51]);

test("selection precedes performance, with missing, extra and disjoint stations", () => {
  const candidates = [
    target, person("extra", "B", [0, 1, 51, 2]), person("missing", "C", [0, 1]),
    person("far", "D", [0, 101, 151]), person("close", "D", [0, 11, 11]),
    person("none", "B", [20, 0, 0, 1]), person("teammate", "A", [20, 1, 51]),
  ];
  const { rows, selected } = findSimilar(candidates, target, data);
  assert.deepEqual(selected.map(c => c.rank), [1, 51]);
  assert.deepEqual(rows.map(r => r.members[0].id), ["close", "far", "extra", "missing"]);
  assert.deepEqual(rows.map(r => r.overlap), [1, 1, 2/3, 1/2]);
  assert.deepEqual(rows.map(r => r.performance), [0.85, 0.25, 1, 1]);
  assert.equal(rows[2].extra[0].rank, 2);
  assert.equal(rows[3].ranks[1], null);
});

test("group only identical same-school records in scope, give ties the same place", () => {
  const candidates = [target, person("a", "A", [1, 1, 51]), person("b", "A", [20, 1, 51]),
    person("c", "B", [0, 1, 51]), person("d", "B", [0, 1, 52])];
  const { rows } = findSimilar(candidates, target, data);
  assert.deepEqual(rows.map(r => r.place), [1, 1, 3]);
  assert.deepEqual(rows[0].members.map(p => p.id), ["a", "b"]);
  const online = person("net", "N", [5]);
  assert.deepEqual(findSimilar(candidates, online, data), { selected: [], rows: [] });
});

const team = (id, ...names) => ({ id, school: "A", members: names.map(name => ({ name })) });
const result = (previewTeamId, actualRank) => ({ previewTeamId, actualRank, hasActivity: true });

test("use actual team medals for headers, shared and extra stations even across tied cutoffs", () => {
  const people = [person("self", "A", [1]), person("a", "A", [2, 1]), person("b", "A", [2, 1])];
  const series = { contests: [{ id: "first" }, { id: "second" }], competitors: people };
  const previews = [
    { id: "x", contestStage: "regional", teams: [team("s", "self"), team("a", "a"), team("b", "b")] },
    { id: "y", contestStage: "regional", teams: [team("ab", "a", "b")] },
  ];
  const review = { contests: [
    { id: "first", previewId: "x", teams: [
      { ...result("s", 1), actualMedal: "gold" },
      { ...result("a", 2), actualMedal: "bronze" },
      { ...result("b", 2), actualMedal: null },
    ] },
    { id: "second", previewId: "y", teams: [{ ...result("ab", 1), actualMedal: "silver" }] },
  ] };
  const { selected, rows } = findSimilar(people, people[0], buildSimilarityData(series, review, previews));
  assert.equal(selected[0].medal, "gold");
  assert.deepEqual(rows.map(r => r.medals[0]), ["bronze", undefined]);
  assert.deepEqual(rows.map(r => r.extra[0].medal), ["silver", "silver"]);
  assert.deepEqual(rows.map(r => [r.place, r.overlap]), [[1, 0.5], [1, 0.5]]);
});

test("exclude all direct teammates before grouping, including online and duplicate rosters, not tied peers", () => {
  const people = [person("self","A",[1,1]), person("former","A",[1,1]), person("duplicate","A",[2,1]),
    person("current","A",[0,1]), person("other","A",[0,1])];
  const series = { contests: [{ id: "net" }, { id: "site" }], competitors: people };
  const review = { contests: [
    { id: "site", previewId: "y", teams: [result("s", 1), result("t", 1)] },
    { id: "net", previewId: "x", teams: [result("a", 1), result("b", 2), { previewTeamId: "c", hasActivity: false }] },
  ] };
  const previews = [
    { id: "y", contestStage: "regional", teams: [team("s","self","current"), team("t","former","duplicate","other")] },
    { id: "x", teams: [team("a","self","former"), team("b","self","duplicate"), team("c","self","other")] },
  ];
  const season = buildSimilarityData(series, review, previews);
  assert.deepEqual(season.teammates.get("self"), new Set(["former","duplicate","current"]));
  assert.ok(season.teammates.get("duplicate").has("self"));
  const { rows, selected } = findSimilar(people, people[0], season);
  assert.equal(selected.length, 1);
  assert.deepEqual(rows.map(row => row.members.map(p => p.id)), [["other"]]);
  assert.equal(rows[0].performance, 1);
  assert.equal(rows[0].overlap, 1);
  assert.equal(findSimilar(people, people[3], season).rows[0].members.length, 3);
  previews[0].teams[0].members = [];
  assert.throws(() => buildSimilarityData(series, review, previews), /无法区分/);
});

test("join by ID, count active teams including tied ranks, reject incompatible sizes", () => {
  const series = { contests: [{ id: "a", title: "甲" }, { id: "b", title: "乙" }], competitors: [] };
  const review = { contests: [
    { id: "b", previewId: "y", teams: [result("b", 1)] },
    { id: "a", previewId: "x", teams: [result("a", 1), result("c", 1), { hasActivity: null }, { hasActivity: false }] },
  ] };
  const previews = [{ id: "y", contestStage: "regional", teams: [team("b")] },
    { id: "x", contestStage: "regional", teams: [team("a"), team("c")] }];
  const events = buildSimilarityData(series, review, previews).contests;
  assert.deepEqual(events.map(c => c.size), [2, 1]);
  assert.throws(() => buildSimilarityData(series, review, []), /甲/);
  series.competitors = [person("a", "A", [0, 2])];
  assert.throws(() => buildSimilarityData(series, review, previews), /乙/);
});

test("school and keyword filters select an offline target without restricting comparison schools", () => {
  const all = [target, person("alice", "AB", [0, 2]), person("alex", "B", [0, 3]), person("net", "C", [1])];
  const pool = similarityCandidates(all, contests);
  assert.deepEqual(listSchools(pool), ["A", "AB", "B"]);
  assert.deepEqual(searchCompetitors(pool, "al", ["A", "B"]).map(p => p.id), ["alex"]);
  assert.deepEqual(searchCompetitors(pool, "", ["A", "B"]), [target, all[2]]);
  assert.deepEqual(findSimilar(pool, target, data).rows.map(r => r.school), ["AB", "B"]);
});

test("returning to the picker preserves query and schools, clearing only the selected ID", () => {
  const filters = { series: "2026-2027", query: "王", schools: ["A", "B"], contest: "", competitor: "" };
  const detail = writeSimilarityQuery(writeQueryState("/", filters), "similarity", "c_a");
  assert.deepEqual(readQueryState(detail), filters);
  const list = writeSimilarityQuery(detail, "similarity", "");
  assert.deepEqual(readQueryState(list), filters);
  assert.deepEqual(readSimilarityQuery(list), { view: "similarity", similarTo: "" });
});

test("deep links keep the selected person and discard obsolete options", () => {
  const url = writeSimilarityQuery("/site/?series=2026-2027&includeSchool=1&includeOnline=1", "similarity", "c_a");
  assert.equal(url.search, "?series=2026-2027&view=similarity&similarTo=c_a");
  assert.deepEqual(readSimilarityQuery(url), { view: "similarity", similarTo: "c_a" });
  assert.equal(writeSimilarityQuery(url, "participants").search, "?series=2026-2027");
  assert.deepEqual(readSimilarityQuery("?view=review&similarTo=x"), {});
});
