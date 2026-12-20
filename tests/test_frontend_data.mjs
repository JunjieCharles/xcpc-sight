import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

import {
  carriedRatings,
  clearJsonCache,
  createDataStore,
  fetchJson,
  formatDelta,
  indexSeries,
  listSchools,
  ratingTier,
  ratingTimeline,
  readQueryState,
  resolveDataUrl,
  searchCompetitors,
  validateIndex,
  validateSeries,
  writeQueryState,
} from "../static/js/data.mjs";

test("virtual rows retain both scroll offsets after WebKit resets them during replacement", async () => {
  const source = await readFile(new URL("../static/js/app.mjs", import.meta.url), "utf8");
  const fn = source.match(/function renderVirtualRows\([^]*?\n\}/)[0];
  const render = runInNewContext(`${fn}\nrenderVirtualRows`, {
    ROW_HEIGHT: 44, OVERSCAN: 8,
    document: { createDocumentFragment: () => ({ children: [], append(child) { this.children.push(child); } }) },
    spacer: (height) => ({ height }),
  });
  for (const resets of [true, false]) {
    let top = 4400, left = 240;
    const writes = [], rendered = [];
    const container = {
      clientHeight: 440,
      get scrollTop() { return top; },
      set scrollTop(value) { writes.push(["top", value]); top = value; },
      get scrollLeft() { return left; },
      set scrollLeft(value) { writes.push(["left", value]); left = value; },
    };
    const body = { replaceChildren(fragment) {
      rendered.push(...fragment.children);
      if (resets) { top = 0; left = 0; }
    } };
    const items = Array.from({ length: 1000 }, (_, index) => index);
    render({ container, body, items, columns: 5, createRow: (item) => ({ item }) });
    assert.equal(top, 4400);
    assert.equal(left, 240);
    assert.equal(rendered[0].height, 92 * 44);
    assert.equal(rendered[1].item, 92);
    assert.equal(rendered.at(-1).height, (1000 - 118) * 44);
    assert.deepEqual(writes, resets ? [["top", 4400], ["left", 240]] : []);
    // An intentional filter reset must remain at the top, including no results.
    top = 0; left = 0; writes.length = 0;
    render({ container, body, items: [], columns: 5, createRow: () => assert.fail() });
    assert.equal(top, 0);
    assert.deepEqual(writes, []);
  }
});

test("published 2026-2027 ratings start a new season alongside its preview", async () => {
  const index = validateIndex(JSON.parse(await readFile(
    new URL("../static/data/index.json", import.meta.url), "utf8",
  )));
  const entry = index.series.find((series) => series.id === "2026-2027");
  assert.equal(index.defaultSeriesId, entry.id);
  assert.equal(entry.path, "series/2026-2027.json");
  assert.equal(entry.previewPath, "previews/2026-2027.json");
  const series = validateSeries(JSON.parse(await readFile(
    new URL(`../static/data/${entry.path}`, import.meta.url), "utf8",
  )));
  assert.equal(series.contests[0].id, "icpc2026preliminary-1");
  assert.equal(series.contests[0].startAt, "2026-09-06T13:00:00+08:00");
  assert.deepEqual(series.contests.map(c => c.id), ["icpc2026preliminary-1", "icpc2026preliminary-2", "ccpc2026preliminary", "ccpc2026changchun", "icpc2026xi_an", "icpc2026chengdu", "icpc2026wuhan", "ccpc2026leshan", "icpc2026nanjing", "ccpc2026jingzhou", "icpc2026shenyang", "ccpc2026xiamen", "icpc2026shanghai", "icpc2026nanchang"]);
  assert.equal(series.contests[1].startAt, "2026-09-12T13:00:00+08:00");
  assert.equal(series.competitors.length, 9617);
  const participants = series.competitors.flatMap((person) => person.participations)
    .filter((participation) => participation.contestIndex === 0);
  assert.equal(participants.length, 7380);
  assert.ok(participants.every((participation) => participation.before === 1400));
  assert.ok(participants.some((participation) => participation.delta !== 0));
  const second = series.competitors.flatMap(person => person.participations)
    .filter(p => p.contestIndex === 1);
  assert.equal(second.length, 7464);
  const both = series.competitors.filter(c => c.participations.some(p => p.contestIndex === 0)
    && c.participations.some(p => p.contestIndex === 1));
  assert.equal(both.length, 6445);
  assert.ok(both.every(c => c.participations[1].before === c.participations[0].after));
  const newcomers = series.competitors.filter(c => c.participations[0].contestIndex === 1);
  assert.equal(newcomers.length, 1019);
  assert.ok(newcomers.every(c => c.participations[0].before === 1400));
  const absent = series.competitors.filter(c => c.participations[0].contestIndex === 0
    && !c.participations.some(p => p.contestIndex === 1));
  assert.equal(absent.length, 935);
  assert.equal(series.contests[2].startAt, "2026-09-19T13:00:00+08:00");
  const third = series.competitors.filter(c => c.participations.some(p => p.contestIndex === 2));
  assert.equal(third.length, 6251);
  const debut = third.filter(c => c.participations[0].contestIndex === 2);
  assert.equal(debut.length, 527);
  assert.ok(debut.every(c => c.participations[0].before === 1400));
  assert.equal(series.competitors.flatMap(c => c.participations).filter(p => p.contestIndex === 3).length, 894);
  assert.equal(series.competitors.flatMap(c => c.participations).filter(p => p.contestIndex === 4).length, 1205);
  assert.equal(series.contests[5].startAt, "2026-10-25T09:10:00+08:00");
  assert.equal(series.competitors.flatMap(c => c.participations).filter(p => p.contestIndex === 5).length, 957);
  assert.equal(series.competitors.filter(c => c.participations[0].contestIndex === 5).length, 52);
  assert.equal(series.contests[6].startAt, "2026-11-01T10:00:00+08:00");
  assert.equal(series.competitors.flatMap(c => c.participations).filter(p => p.contestIndex === 6).length, 1105);
  assert.equal(series.competitors.filter(c => c.participations[0].contestIndex === 6).length, 61);
  assert.equal(series.contests[7].id, "ccpc2026leshan");
  assert.equal(series.contests[7].startAt, "2026-11-08T09:00:00+08:00");
  assert.equal(series.competitors.flatMap(c => c.participations).filter(p => p.contestIndex === 7).length, 895);
  assert.equal(series.competitors.filter(c => c.participations[0].contestIndex === 7).length, 44);
  assert.equal(series.contests[8].startAt, "2026-11-08T09:30:00+08:00");
  assert.equal(series.competitors.flatMap(c => c.participations).filter(p => p.contestIndex === 8).length, 996);
  assert.equal(series.competitors.filter(c => c.participations[0].contestIndex === 8).length, 62);
  for (const [i, startAt, participants, debut] of [
    [9, "2026-11-15T09:40:00+08:00", 897, 48],
    [10, "2026-11-15T09:00:00+08:00", 1203, 95],
    [11, "2026-11-22T09:00:00+08:00", 900, 23],
    [12, "2026-12-06T09:00:00+08:00", 1083, 65],
    [13, "2026-12-20T09:00:00+08:00", 1189, 68],
  ]) {
    assert.equal(series.contests[i].startAt, startAt);
    assert.equal(series.competitors.flatMap(c => c.participations).filter(p => p.contestIndex === i).length, participants);
    assert.equal(series.competitors.filter(c => c.participations[0].contestIndex === i).length, debut);
  }
  for (const [school, member] of [["长沙理工大学", "邓泽林"], ["佛山大学", "闫凯"]]) {
    assert.ok(!series.competitors.some(c => c.school === school && c.member === member));
  }
  assert.equal(series.competitors.find(c => c.school === "清华大学" && c.member === "王翔羚").finalRating, 1726);
  for (const person of series.competitors) {
    const history = person.participations;
    for (let i = 1; i < history.length; i++) assert.equal(history[i].before, history[i - 1].after);
    assert.equal(person.finalRating, history.at(-1).after);
  }
  assert.equal(Math.min(...series.competitors.map(c => c.finalRating)), 1236);
  assert.equal(Math.max(...series.competitors.map(c => c.finalRating)), 2118);
  const removedOnly = [
    "c_c439791f8573ea5031da75fcf95edbee77783ff94d187ce5b3087026d510ea2e",
    "c_1fb32128d4959beb18b40384d92df5a893077874ddef65d3c3df82d6c61876ad",
    "c_05f8600ba4bc226303dd830341bd90fa472da1a1fc948940a40fd6915d934d62",
  ];
  assert.ok(removedOnly.every(id => !series.competitors.some(c => c.id === id)));
  // Removing this contest must preserve these six competitors' earlier ICPC results.
  const retained = [
    ["c_7127b42ea5c65c0ff84c1e5a95d418aeb194a66f72106cfe52accd865eb5318e", 1348],
    ["c_c18c096fca4c6b2872d9d1c5e8c7894bfde1f3822a76aa81677c69d510e15abf", 1348],
    ["c_e6e038b2b0a409d9a1980fd695f6ae031438a3aefd2e802ba7fe60996badc772", 1348],
    ["c_79e7171285586b770bce9683d81f44b3e7ba36baedb8c4cfa100eb9e4df58bf3", 1323],
    ["c_7fd032e5aaddac609ef3e9b99a8cbad3bc87b41379fd120ae4c5a7912e41c560", 1323],
    ["c_deac00d2b066e85201025d2f91b9cf27243f295cd4daa06cda64c9ffdcdbaec2", 1323],
  ];
  for (const [id, rating] of retained) {
    const person = series.competitors.find(c => c.id === id);
    assert.deepEqual(person.participations.filter(p => p.contestIndex < 3).map(p => p.contestIndex), [0, 1]);
    assert.equal(person.participations[1].after, rating);
  }
});

test("header and favicon share an outlined SVG with the header background color", async () => {
  const base = new URL("../static/index.html", import.meta.url);
  const [html, css] = await Promise.all([
    readFile(base, "utf8"),
    readFile(new URL("./styles.css", base), "utf8"),
  ]);
  const favicon = html.match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1];
  const logo = html.match(/<img class="site-logo"[^>]*src="([^"]+)"/)?.[1];
  assert.ok(favicon);
  assert.equal(logo, favicon);
  const svg = await readFile(new URL(logo, base), "utf8");
  const headerColor = css.match(/--ink:\s*(#[\da-f]+)/i)?.[1];
  assert.match(css, /\.site-header\s*\{[^}]*background:\s*var\(--ink\)/);
  assert.ok(svg.includes(`id="cube" fill="${headerColor}" stroke="#fff"`));
  assert.match(svg, /viewBox="0 0 128 128"/);
  for (const motif of ["thought-bubble", "balloon", "lightbulb"]) {
    assert.ok(svg.includes(`id="${motif}"`));
  }
  // Fixed screen-space strokes would obscure the motifs at favicon sizes.
  assert.doesNotMatch(svg, /non-scaling-stroke/);
});

test("versions cache-sensitive frontend assets consistently", async () => {
  const [indexHtml, appModule, problemRatingModule, previewModule] = await Promise.all([
    readFile(new URL("../static/index.html", import.meta.url), "utf8"),
    readFile(new URL("../static/js/app.mjs", import.meta.url), "utf8"),
    readFile(new URL("../static/js/problem-rating.mjs", import.meta.url), "utf8"),
    readFile(new URL("../static/js/preview.mjs", import.meta.url), "utf8"),
  ]);
  const stylesheetRevision = indexHtml.match(/styles\.css\?v=([\w-]+)/)?.[1];
  const applicationRevision = indexHtml.match(/app\.mjs\?v=([\w-]+)/)?.[1];

  assert.ok(stylesheetRevision);
  assert.equal(applicationRevision, stylesheetRevision);
  assert.match(appModule, new RegExp(`data\\.mjs\\?v=${applicationRevision}`));
  assert.match(appModule, new RegExp(`problem-rating\\.mjs\\?v=${applicationRevision}`));
  assert.match(appModule, new RegExp(`preview\\.mjs\\?v=${applicationRevision}`));
  assert.match(problemRatingModule, new RegExp(`data\\.mjs\\?v=${applicationRevision}`));
  assert.match(previewModule, new RegExp(`data\\.mjs\\?v=${applicationRevision}`));
});

test("states the rating comparison scope beside the site title", async () => {
  const indexHtml = await readFile(new URL("../static/index.html", import.meta.url), "utf8");
  assert.match(
    indexHtml,
    /class="site-rating-note"[^>]*>[\s\S]*Rating 仅在同一系列比赛范围内有效，不与 Codeforces 等平台 Rating 对标。/,
  );
});

test("provides an integrated problem-rating chart filter and sortable table headers", async () => {
  const [indexHtml, stylesheet, appModule] = await Promise.all([
    readFile(new URL("../static/index.html", import.meta.url), "utf8"),
    readFile(new URL("../static/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../static/js/app.mjs", import.meta.url), "utf8"),
  ]);
  assert.match(indexHtml, /id="problem-rating-tab"[^>]*aria-controls="problem-rating-view"/);
  assert.doesNotMatch(indexHtml, /class="problem-controls"/);
  assert.match(indexHtml, /id="problem-contest-sort"[^>]*class="table-sort-button"/);
  assert.match(indexHtml, /id="problem-rating-sort"[^>]*class="table-sort-button"/);
  assert.match(indexHtml, /通过队伍\/有效队伍/);
  assert.match(indexHtml, /id="problem-name-column"[^>]*>题名<\/th>/);
  assert.match(appModule, /problemNameColumn\.hidden = !showProblemNames/);
  assert.match(appModule, /colSpan: showProblemNames \? 5 : 4/);
  assert.match(appModule, /className: "problem-chart-legend"/);
  assert.match(appModule, /text: shortContestTitle\(contest, contestIndex\)/);
  assert.doesNotMatch(appModule, /shortContestTitle\(contest, contestIndex\).*problems\.length/);
  assert.match(appModule, /if \(contest\.shortTitle\) return contest\.shortTitle/);
  assert.match(appModule, /text: "全选"/);
  assert.match(appModule, /text: "全不选"/);
  assert.match(appModule, /text: "仅 ICPC"/);
  assert.match(appModule, /contestId\.startsWith\("icpc"\)/);
  assert.match(appModule, /text: "仅 CCPC"/);
  assert.match(appModule, /contestId\.startsWith\("ccpc"\)/);
  assert.match(appModule, /state\.problemSeries\.seriesId === "2025-2026"/);
  assert.match(appModule, /const slotWidth = \(width - left - right\) \/ maxSlots/);
  assert.doesNotMatch(appModule, /PROBLEM_CURVE_COLORS/);
  assert.match(appModule, /problemCurveColor\(contestIndex\)/);
  assert.doesNotMatch(appModule, /svgNode\("title", \{ id: "problem-chart-title" \}\)/);
  assert.match(appModule, /class: "problem-curve-hover-target"/);
  assert.match(appModule, /tooltip\.replaceChildren\(node\("strong", \{ text: curve\.contest\.title \}\)\)/);
  assert.match(appModule, /text: `\$\{curve\.contest\.title\} · \$\{point\.problem\.index\}`/);
  assert.doesNotMatch(appModule, /shortContestTitle\(curve\.contest, curve\.contestIndex\)/);
  assert.match(stylesheet, /\.problem-curve-hover-target\s*\{[^}]*stroke-width:\s*14/);
  assert.match(stylesheet, /\.problem-rating-chart\s*\{[^}]*width:\s*100%/);
  assert.match(stylesheet, /\.problem-table-shell\s*\{[^}]*overflow:\s*auto/);
  assert.match(
    stylesheet,
    /\.app-layout\s*\{[^}]*grid-template-columns:\s*minmax\(13rem, 17rem\) minmax\(0, 1fr\)/,
  );
  assert.match(stylesheet, /\.series-sidebar\s*\{[^}]*position:\s*sticky/);
  assert.match(stylesheet, /\.detail-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
});

test("provides a combined clear control and emphasizes zero deltas", async () => {
  const [indexHtml, stylesheet, appModule] = await Promise.all([
    readFile(new URL("../static/index.html", import.meta.url), "utf8"),
    readFile(new URL("../static/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../static/js/app.mjs", import.meta.url), "utf8"),
  ]);
  assert.match(indexHtml, /id="clear-search-button"[^>]*disabled/);
  assert.match(appModule, /state\.schools = \[\];/);
  assert.match(stylesheet, /\.delta-zero\s*\{[^}]*font-weight:\s*650/);
});

test("uses one composite identity column for narrow rating tables", async () => {
  const [stylesheet, appModule] = await Promise.all([
    readFile(new URL("../static/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../static/js/app.mjs", import.meta.url), "utf8"),
  ]);

  assert.match(stylesheet, /\.wide-table td:nth-child\(4\)[^{]*\{[^}]*position:\s*sticky/);
  assert.match(stylesheet, /@container \(max-width:\s*924px\)/);
  assert.match(stylesheet, /--series-rank-width:\s*min\(62px,\s*20cqw\)/);
  assert.match(stylesheet, /--series-person-width:\s*min\(220px,\s*30cqw\)/);
  assert.match(stylesheet, /\.wide-table tbody td:nth-child\(3\)[^{]*\{[^}]*position:\s*static/);
  assert.match(stylesheet, /\.wide-table thead th:nth-child\(3\)[^{]*\{[^}]*left:\s*auto/);
  assert.match(stylesheet, /@container \(max-width:\s*600px\)/);
  assert.match(stylesheet, /--mobile-identity-width:\s*clamp\(150px,\s*42cqw,\s*176px\)/);
  assert.match(stylesheet, /\.wide-table col:nth-child\(1\)[^{]*\{[^}]*display:\s*none/);
  assert.match(stylesheet, /\.wide-table th:nth-child\(2\)[^{]*\{[^}]*left:\s*0/);
  assert.match(stylesheet, /\.contest-table col:nth-child\(1\)[^{]*\{[^}]*display:\s*none/);
  assert.match(stylesheet, /\.contest-table th:nth-child\(2\)[^{]*\{[^}]*position:\s*sticky/);
  assert.match(stylesheet, /\.mobile-rank\s*\{[^}]*display:\s*inline/);
  assert.match(stylesheet, /\.person-context\s*\{[^}]*gap:\s*\.3rem/);
  assert.match(appModule, /function personButton\(competitor, rank\)/);
  assert.match(appModule, /className: "mobile-rank", text: `#\$\{rank\}`[\s\S]*className: "person-school"/);
  assert.match(appModule, /personButton\(competitor, competitor\.rank\)/);
  assert.match(appModule, /personButton\(competitor, participation\.contestRank\)/);
  assert.match(appModule, /--series-contest-width/);
});

test("mobile hidden columns preserve virtual scroll spacer cells in every virtual table", async () => {
  const stylesheet = await readFile(new URL("../static/styles.css", import.meta.url), "utf8");
  const mobileRules = stylesheet.split("@container (max-width: 600px)")[1];
  // A spacer has only one td, so hiding every first td collapses the scroll extent.
  for (const table of ["wide-table", "contest-table", "preview-table"]) {
    const hiddenRules = [...mobileRules.matchAll(/([^{}]+)\{([^{}]+)\}/g)]
      .filter(([, , declarations]) => /display:\s*none/.test(declarations))
      .flatMap(([, selectors]) => selectors.split(",").map((selector) => selector.trim()))
      .filter((selector) => selector.startsWith(`.${table} `) && selector.includes("td"));
    assert.ok(hiddenRules.length > 0, `${table} hides its data column`);
    assert.ok(hiddenRules.every((selector) => selector.includes("tr:not(.virtual-spacer)")),
      `${table} must keep the virtual spacer cell visible`);
  }
});

function fixture() {
  return {
    schemaVersion: 1,
    id: "season",
    title: "Season",
    initialRating: 1400,
    contests: [
      { id: "a", title: "A", collection: "icpc", startAt: "2025-01-01T10:00:00+08:00" },
      { id: "b", title: "B", collection: "ccpc", startAt: "2025-01-02T10:00:00+08:00" },
      { id: "c", title: "C", collection: "icpc", startAt: "2025-01-03T10:00:00+08:00" },
    ],
    competitors: [{
      id: "c_1", rank: 1, school: "Example University", member: "Alice", finalRating: 1430,
      contestsParticipated: 2,
      participations: [
        { contestIndex: 0, contestRank: 2, before: 1400, delta: 20, after: 1420 },
        { contestIndex: 2, contestRank: 1, before: 1420, delta: 10, after: 1430 },
      ],
    }],
  };
}

test("validates and indexes a series once", () => {
  const series = fixture();
  assert.equal(validateSeries(series), series);
  assert.equal(validateSeries(series), series);
  const first = indexSeries(series);
  assert.equal(indexSeries(series), first);
  assert.equal(first.competitorById.get("c_1"), series.competitors[0]);
  assert.equal(first.participantsByContest[1].length, 0);
  assert.equal(first.participantsByContest[2][0].participation.after, 1430);
});

test("rating and contest ties use Chinese school order before stable IDs", () => {
  const series = fixture();
  const base = series.competitors[0];
  series.competitors = [
    { ...base, id: "a", school: "浙江大学" },
    { ...base, id: "c", school: "北京大学" },
    { ...base, id: "b", school: "北京大学" },
    { ...base, id: "d", rank: 2, school: "安徽大学",
      participations: base.participations.map(p => ({ ...p, contestRank: 3 })) },
  ];
  const original = [...series.competitors];
  const indexed = indexSeries(series);
  assert.deepEqual(indexed.rankedCompetitors.map(c => c.id), ["b", "c", "a", "d"]);
  assert.deepEqual(indexed.participantsByContest[0].map(p => p.competitor.id), ["b", "c", "a", "d"]);
  assert.deepEqual(searchCompetitors(indexed.rankedCompetitors, "北京").map(c => c.id), ["b", "c"]);
  assert.deepEqual(series.competitors, original);
  assert.deepEqual(indexed.rankedCompetitors.map(c => c.rank), [1, 1, 1, 2]);
});

test("accepts an empty display school", () => {
  const document = fixture();
  document.competitors[0].school = "";
  assert.equal(validateSeries(document).competitors[0].school, "");
});

test("validates unrated contest metadata", () => {
  const document = fixture();
  document.contests[1].rated = false;
  document.contests[1].unratedReason = "checker挂了";
  document.competitors[0].participations = [{ contestIndex: 1, contestRank: 2, before: 1400, delta: 0, after: 1400 }];
  document.competitors[0].contestsParticipated = 1;
  document.competitors[0].finalRating = 1400;
  assert.equal(validateSeries(document), document);

  const missingReason = fixture();
  missingReason.contests[1].rated = false;
  assert.throws(() => validateSeries(missingReason), /unratedReason/);

  const orphanReason = fixture();
  orphanReason.contests[1].unratedReason = "checker挂了";
  assert.throws(() => validateSeries(orphanReason), /requires rated=false/);

  const changedRating = fixture();
  changedRating.contests[0].rated = false;
  changedRating.contests[0].unratedReason = "checker挂了";
  assert.throws(() => validateSeries(changedRating), /must be zero for an unrated contest/);
});

test("rejects broken rating continuity", () => {
  const series = fixture();
  series.competitors[0].participations[1].before = 1410;
  series.competitors[0].participations[1].delta = 20;
  assert.throws(() => validateSeries(series), /rating is not continuous/);
});

test("validates index references and resolves paths relative to it", () => {
  const index = { schemaVersion: 2, defaultSeriesId: "season", series: [{ id: "season", title: "Season", path: "series/season.json" }] };
  assert.equal(validateIndex(index), index);
  assert.equal(resolveDataUrl(index.series[0].path, "https://example.test/site/data/index.json"), "https://example.test/site/data/series/season.json");
  assert.throws(() => validateIndex({ ...index, defaultSeriesId: "missing" }), /does not reference/);
  assert.equal(validateIndex({
    schemaVersion: 2,
    defaultSeriesId: "preview",
    series: [{ id: "preview", title: "Preview", previewPath: "previews/preview.json" }],
  }).series[0].previewPath, "previews/preview.json");
});

test("derives initial and carried ratings with participation state", () => {
  const series = fixture();
  assert.deepEqual(carriedRatings(series.competitors[0], 3, series.initialRating), [1420, 1420, 1430]);
  const timeline = ratingTimeline(series.competitors[0], series.contests, series.initialRating);
  assert.deepEqual(timeline.map(({ rating, participated }) => ({ rating, participated })), [
    { rating: 1420, participated: true },
    { rating: 1420, participated: false },
    { rating: 1430, participated: true },
  ]);
  assert.equal(formatDelta(12), "+12");
  assert.equal(formatDelta(0), "0");
  assert.equal(formatDelta(-8), "-8");
});

test("shows initial rating before debut and zero-delta participation explicitly", () => {
  const series = fixture();
  const competitor = {
    ...series.competitors[0],
    finalRating: 1400,
    contestsParticipated: 1,
    participations: [{ contestIndex: 1, contestRank: 3, before: 1400, delta: 0, after: 1400 }],
  };
  const timeline = ratingTimeline(competitor, series.contests, series.initialRating);
  assert.equal(timeline[0].rating, 1400);
  assert.equal(timeline[0].participated, false);
  assert.equal(timeline[1].rating, 1400);
  assert.equal(timeline[1].participated, true);
  assert.equal(timeline[1].participation.delta, 0);
  assert.equal(timeline[2].rating, 1400);
  assert.equal(timeline[2].participated, false);
});

test("classifies Codeforces-style rating boundaries", () => {
  const expected = [
    [1199, "rating-gray", "#808080", false], [1200, "rating-green", "#008000", false],
    [1399, "rating-green", "#008000", false], [1400, "rating-cyan", "#03a89e", false],
    [1599, "rating-cyan", "#03a89e", false], [1600, "rating-blue", "#0000ff", false],
    [1899, "rating-blue", "#0000ff", false], [1900, "rating-purple", "#aa00aa", false],
    [2099, "rating-purple", "#aa00aa", false], [2100, "rating-orange", "#ffc000", false],
    [2399, "rating-orange", "#ffc000", false], [2400, "rating-red", "#ff0000", false],
    [2999, "rating-red", "#ff0000", false], [3000, "rating-legendary", "#000000", true],
  ];
  for (const [rating, className, color, legendary] of expected) {
    assert.deepEqual(ratingTier(rating), { className, color, legendary });
  }
});

test("searches all terms across member and school", () => {
  const competitors = [
    ...fixture().competitors,
    { ...fixture().competitors[0], id: "c_2", member: "Bob", school: "Hangzhou Example University" },
  ];
  assert.equal(searchCompetitors(competitors, "alice university").length, 1);
  assert.equal(searchCompetitors(competitors, "alice missing").length, 0);
  assert.equal(searchCompetitors(competitors, "  "), competitors);
  assert.deepEqual(listSchools(competitors), ["Example University", "Hangzhou Example University"]);
  assert.deepEqual(searchCompetitors(competitors, "", ["Example University"]).map(({ id }) => id), ["c_1"]);
  assert.deepEqual(searchCompetitors(competitors, "", ["Example University", "Hangzhou Example University"]), competitors);
  assert.equal(searchCompetitors(competitors, "Bob", ["Example University"]).length, 0);
});

test("round trips URL state without dropping unrelated parameters", () => {
  const next = writeQueryState("https://example.test/site/?keep=1&school=旧学校", {
    series: "season",
    query: "Alice 王",
    schools: ["电子科技大学", "杭州电子科技大学"],
    contest: "",
    competitor: "c_1",
  });
  assert.equal(next.searchParams.get("keep"), "1");
  assert.deepEqual(readQueryState(next), {
    series: "season",
    query: "Alice 王",
    schools: ["电子科技大学", "杭州电子科技大学"],
    contest: "",
    competitor: "c_1",
  });
});

test("caches in-flight JSON requests and evicts failures", async () => {
  clearJsonCache();
  let calls = 0;
  const requests = [];
  const fetchImpl = async (url, options) => { calls += 1; requests.push({ url, options }); return { ok: true, json: async () => ({ value: 1 }) }; };
  const one = fetchJson("https://example.test/data.json", fetchImpl);
  const two = fetchJson("https://example.test/data.json", fetchImpl);
  assert.equal(one, two);
  assert.deepEqual(await one, { value: 1 });
  assert.equal(calls, 1);
  assert.deepEqual(requests, [{ url: "https://example.test/data.json", options: { cache: "no-cache" } }]);

  clearJsonCache();
  const failing = async () => { calls += 1; return { ok: false, status: 500 }; };
  await assert.rejects(fetchJson("https://example.test/fail.json", failing), /500/);
  await assert.rejects(fetchJson("https://example.test/fail.json", failing), /500/);
  assert.equal(calls, 3);
});

test("data store preserves index order and loads any series by ID", async () => {
  clearJsonCache();
  const nowcoder = { ...fixture(), id: "nowcoder-summer-2026", title: "2026牛客暑期多校训练营" };
  const hdu = {
    ...fixture(),
    id: "hdu-summer-2026",
    title: "2026“钉耙编程”中国大学生算法设计暑期联赛",
  };
  const index = {
    schemaVersion: 2,
    defaultSeriesId: "nowcoder-summer-2026",
    series: [
      { id: "nowcoder-summer-2026", title: nowcoder.title, path: "series/nowcoder-summer-2026.json" },
      { id: "hdu-summer-2026", title: hdu.title, path: "series/hdu-summer-2026.json" },
      { id: "season", title: "Season", path: "series/season.json" },
    ],
  };
  const responses = new Map([
    ["https://example.test/sub/data/index.json", index],
    ["https://example.test/sub/data/series/nowcoder-summer-2026.json", nowcoder],
    ["https://example.test/sub/data/series/hdu-summer-2026.json", hdu],
    ["https://example.test/sub/data/series/season.json", fixture()],
  ]);
  const fetchImpl = async (url) => ({ ok: responses.has(url), status: responses.has(url) ? 200 : 404, json: async () => responses.get(url) });
  const store = createDataStore("https://example.test/sub/data/index.json", fetchImpl);
  const loadedIndex = await store.getIndex();
  assert.deepEqual(loadedIndex.series.map(({ id }) => id), ["nowcoder-summer-2026", "hdu-summer-2026", "season"]);
  const loaded = await store.getSeries("hdu-summer-2026");
  assert.equal(loaded.series.id, "hdu-summer-2026");
  assert.equal(loaded.index.competitorById.size, 1);
});
