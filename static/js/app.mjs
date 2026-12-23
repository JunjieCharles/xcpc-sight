import {
  carriedRatings,
  createDataStore,
  formatDelta,
  listSchools,
  ratingTier,
  ratingTimeline,
  readQueryState,
  searchCompetitors,
  writeQueryState,
} from "./data.mjs?v=20261224-130";
import {
  buildDifficultyCurves,
  createProblemRatingStore,
  flattenProblemRatings,
  monotoneCubicPath,
  problemCurveColor,
  problemSeriesHasNames,
  readProblemRatingQuery,
  sortProblemRows,
  writeProblemRatingQuery,
} from "./problem-rating.mjs?v=20261224-130";
import {
  achievementDisplayParts,
  buildPreviewCutoffs,
  previewMedalEnds,
  previewOfficialTeamCount,
  previewNavigationGroups,
  previewContestDate,
  selectPreviewContest,
  buildPreviewPower,
  buildPreviewRanks,
  buildPreviewSchoolRanks,
  bestAchievementMedal,
  createPreviewStore,
  formatPreviewTime,
  listPreviewSchools,
  previewHistoryTitle,
  previewPowerMetricIds,
  previewPowerDimensions,
  readPreviewQuery,
  searchPreviewTeams,
  sortPreviewTeams,
  writePreviewQuery,
} from "./preview.mjs?v=20261224-130";

import {
  createReviewStore, buildReviewAnalysis, reviewMetrics, reviewComparisonMetrics, reviewComparisonValues,
  sortReviewContests, selectReviewRows, readReviewQuery, writeReviewQuery,
} from "./review.mjs?v=20261224-130";

import { loadQualification } from "./qualification.mjs?v=20261224-130";
import { renderQualification } from "./qualification-view.mjs?v=20261224-130";
import { readSimilarityQuery, writeSimilarityQuery, buildSimilarityData } from "./similarity.mjs?v=20261224-130";
import { renderSimilarity } from "./similarity-view.mjs?v=20261224-130";

const ROW_HEIGHT = 44;
const OVERSCAN = 8;
const INDEX_URL = new URL("../data/index.json", import.meta.url).href;
const PROBLEM_RATING_INDEX_URL = new URL("../data/problem-rating/index.json", import.meta.url).href;
const store = createDataStore(INDEX_URL);
const problemRatingStore = createProblemRatingStore(PROBLEM_RATING_INDEX_URL);
const previewStore = createPreviewStore(INDEX_URL);
const reviewStore = createReviewStore(INDEX_URL);
const elements = {
  seriesList: document.querySelector("#series-list"),
  seriesModeSwitch: document.querySelector("#series-mode-switch"),
  participantRatingTab: document.querySelector("#participant-rating-tab"),
  problemRatingTab: document.querySelector("#problem-rating-tab"),
  previewTab: document.querySelector("#preview-tab"),
  reviewTab: document.querySelector("#review-tab"),
  wfTab: document.querySelector("#wf-tab"),
  ecfTab: document.querySelector("#ecf-tab"),
  ccpcfTab: document.querySelector("#ccpcf-tab"),
  similarityTab: document.querySelector("#similarity-tab"),
  similarityView: document.querySelector("#similarity-view"),
  qualificationView: document.querySelector("#qualification-view"),
  reviewView: document.querySelector("#review-view"),
  reviewTitle: document.querySelector("#review-title"),
  reviewNavigation: document.querySelector("#review-navigation"),
  reviewMetrics: document.querySelector("#review-metrics"),
  reviewAgreement: document.querySelector("#review-agreement"),
  reviewCoverage: document.querySelector("#review-coverage"),
  reviewSources: document.querySelector("#review-sources"),
  reviewEmpty: document.querySelector("#review-empty"),
  reviewScroll: document.querySelector("#review-scroll"),
  reviewHead: document.querySelector("#review-head"),
  reviewBody: document.querySelector("#review-body"),
  participantControls: document.querySelector("#participant-controls"),
  searchLabelText: document.querySelector("#search-label-text"),
  searchInput: document.querySelector("#search-input"),
  clearSearchButton: document.querySelector("#clear-search-button"),
  schoolTags: document.querySelector("#school-tags"),
  schoolFilter: document.querySelector(".school-filter"),
  schoolFilterButton: document.querySelector("#school-filter-button"),
  schoolFilterMenu: document.querySelector("#school-filter-menu"),
  schoolFilterSearch: document.querySelector("#school-filter-search"),
  schoolOptions: document.querySelector("#school-options"),
  resultCount: document.querySelector("#result-count"),
  status: document.querySelector("#status"),
  seriesView: document.querySelector("#series-view"),
  seriesTitle: document.querySelector("#series-title"),
  seriesSummary: document.querySelector("#series-summary"),
  seriesHead: document.querySelector("#series-head"),
  seriesBody: document.querySelector("#series-body"),
  seriesScroll: document.querySelector("#series-scroll"),
  problemRatingView: document.querySelector("#problem-rating-view"),
  problemRatingTitle: document.querySelector("#problem-rating-title"),
  problemRatingSummary: document.querySelector("#problem-rating-summary"),
  problemResultCount: document.querySelector("#problem-result-count"),
  problemChart: document.querySelector("#problem-chart"),
  problemTableBody: document.querySelector("#problem-table-body"),
  problemNameCol: document.querySelector("#problem-name-col"),
  problemNameColumn: document.querySelector("#problem-name-column"),
  problemContestColumn: document.querySelector("#problem-contest-column"),
  problemContestSort: document.querySelector("#problem-contest-sort"),
  problemContestSortIndicator: document.querySelector("#problem-contest-sort-indicator"),
  problemRatingColumn: document.querySelector("#problem-rating-column"),
  problemRatingSort: document.querySelector("#problem-rating-sort"),
  problemRatingSortIndicator: document.querySelector("#problem-rating-sort-indicator"),
  previewView: document.querySelector("#preview-view"),
  previewTitle: document.querySelector("#preview-title"),
  previewNavigation: document.querySelector("#preview-navigation"),
  previewOnlineNavigation: document.querySelector("#preview-online-navigation"),
  previewRegionalNavigation: document.querySelector("#preview-regional-navigation"),
  previewMetricSources: document.querySelector("#preview-metric-sources"),
  previewTeamSource: document.querySelector("#preview-team-source"),
  previewScroll: document.querySelector("#preview-scroll"),
  previewHead: document.querySelector("#preview-head"),
  previewBody: document.querySelector("#preview-body"),
  detailView: document.querySelector("#detail-view"),
  errorTemplate: document.querySelector("#error-template"),
};

const state = {
  seriesId: "",
  seriesEntry: null,
  view: "participants",
  query: "",
  schools: [],
  availableSchools: [],
  contestId: "",
  competitorId: "",
  series: null,
  index: null,
  siteIndex: null,
  qualification: null,
  ccpcfQualification: null,
  similarTo: "",
  similarityPicker: null,
  filtered: [],
  renderFrame: 0,
  problemAvailableSeries: new Set(),
  problemSeries: null,
  problemSelectedContestIds: new Set(),
  problemSort: "contest",
  problemOrder: "asc",
  problemChartFrame: 0,
  previews: [],
  review: null,
  reviewContest: null,
  reviewAnalysis: null,
  reviewMetric: "power",
  reviewSort: "actualRank",
  reviewOrder: "asc",
  reviewRenderFrame: 0,
  preview: null,
  previewContestId: null,
  previewPower: new Map(),
  previewRanks: new Map(),
  previewSchoolRanks: new Map(),
  previewSort: "power",
  previewTeamType: "all",
  previewOrder: "desc",
  previewRenderFrame: 0,
};
let activePreviewTooltip = null;
let seriesLoadVersion = 0;

function node(tag, properties = {}, children = []) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(properties)) {
    if (key === "className") element.className = value;
    else if (key === "text") element.textContent = value;
    else if (key.startsWith("aria-") || key.startsWith("data-")) element.setAttribute(key, value);
    else element[key] = value;
  }
  for (const child of children) element.append(child);
  return element;
}

function ratingNode(rating, className = "", value = String(rating)) {
  const tier = ratingTier(rating);
  const ratingElement = node("span", { className: ["rating-value", tier.className, className].filter(Boolean).join(" ") });
  if (tier.legendary) {
    ratingElement.append(
      node("span", { className: "rating-legendary-first", text: value[0] }),
      document.createTextNode(value.slice(1)),
    );
  } else {
    ratingElement.textContent = value;
  }
  return ratingElement;
}

function deltaNode(delta) {
  return node("span", {
    className: deltaClass(delta),
    text: `(${formatDelta(delta)})`,
  });
}

function deltaClass(delta) {
  return delta > 0 ? "positive" : delta < 0 ? "negative" : "delta-zero";
}

function columnGroup(widths) {
  const group = node("colgroup");
  widths.forEach((width) => {
    const column = node("col");
    column.style.width = `${width}px`;
    group.append(column);
  });
  return group;
}

function setUrl(mode = "replace") {
  let url = writeQueryState(location.href, {
    series: state.seriesId,
    query: state.query,
    schools: state.schools,
    contest: state.contestId,
    competitor: state.competitorId,
  });
  url = writeProblemRatingQuery(url, {
    view: state.view,
    allContestIds: state.problemSeries?.contests.map(({ id }) => id) ?? [],
    selectedContestIds: state.problemSeries
      ? state.problemSeries.contests
        .filter(({ id }) => state.problemSelectedContestIds.has(id))
        .map(({ id }) => id)
      : [],
    sort: state.problemSort,
    order: state.problemOrder,
  });
  url = writePreviewQuery(url, {
    view: state.view,
    sort: state.previewSort,
    teamType: state.previewTeamType,
    order: state.previewOrder,
    contest: state.preview?.id,
  });
  url = writeReviewQuery(url, {
    view: state.view, contest: state.reviewContest?.id, metric: state.reviewMetric,
    sort: state.reviewSort, order: state.reviewOrder,
  });
  if (["wf", "ecf", "ccpcf"].includes(state.view)) url.searchParams.set("view", state.view);
  url = writeSimilarityQuery(url, state.view, state.similarTo);
  history[mode === "push" ? "pushState" : "replaceState"](null, "", `${url.pathname}${url.search}${url.hash}`);
}

function showError(error) {
  elements.similarityView.hidden = true;
  elements.qualificationView.hidden = true;
  console.error(error);
  elements.status.hidden = true;
  elements.seriesView.hidden = true;
  elements.problemRatingView.hidden = true;
  elements.previewView.hidden = true;
  elements.reviewView.hidden = true;
  elements.participantControls.hidden = true;
  elements.detailView.hidden = false;
  elements.detailView.replaceChildren();
  const panel = elements.errorTemplate.content.firstElementChild.cloneNode(true);
  panel.querySelector("p").textContent = error instanceof Error ? error.message : String(error);
  panel.querySelector("button").addEventListener("click", () => location.reload());
  elements.detailView.append(panel);
}

function spacer(height, columns) {
  const row = node("tr", { className: "virtual-spacer" });
  row.style.setProperty("--spacer-height", `${height}px`);
  row.append(node("td", { colSpan: columns, "aria-hidden": "true" }));
  return row;
}

function renderVirtualRows({ container, body, items, columns, createRow }) {
  const visible = Math.ceil(container.clientHeight / ROW_HEIGHT);
  const start = Math.max(0, Math.floor(container.scrollTop / ROW_HEIGHT) - OVERSCAN);
  const end = Math.min(items.length, start + visible + OVERSCAN * 2);
  const fragment = document.createDocumentFragment();
  if (start) fragment.append(spacer(start * ROW_HEIGHT, columns));
  for (let index = start; index < end; index += 1) fragment.append(createRow(items[index], index));
  if (end < items.length) fragment.append(spacer((items.length - end) * ROW_HEIGHT, columns));
  const scrollTop = container.scrollTop;
  const scrollLeft = container.scrollLeft;
  body.replaceChildren(fragment);
  // WebKit can reset the scroll offset when replacing a sticky table's rows.
  // Read the resulting layout and restore only changed offsets, so ordinary
  // scrolling does not receive redundant writes that interrupt momentum.
  if (container.scrollTop !== scrollTop) container.scrollTop = scrollTop;
  if (container.scrollLeft !== scrollLeft) container.scrollLeft = scrollLeft;
}

function scheduleSeriesRows() {
  cancelAnimationFrame(state.renderFrame);
  state.renderFrame = requestAnimationFrame(renderSeriesRows);
}

function personButton(competitor, rank) {
  const children = [node("span", { text: competitor.member })];
  children.push(node("small", {
    className: `person-context${competitor.school ? "" : " person-context-rank-only"}`,
  }, [
    node("span", { className: "mobile-rank", text: `#${rank}` }),
    ...(competitor.school ? [node("span", { className: "person-school", text: competitor.school })] : []),
  ]));
  const button = node("button", { className: "link-button person", type: "button" }, children);
  button.addEventListener("click", () => openCompetitor(competitor.id));
  return button;
}

function renderSeriesRows() {
  if (!state.series || state.view !== "participants" || elements.seriesView.hidden) return;
  const columns = state.series.contests.length * 2 + 4;
  renderVirtualRows({
    container: elements.seriesScroll,
    body: elements.seriesBody,
    items: state.filtered,
    columns,
    createRow(competitor, index) {
      const row = node("tr");
      row.dataset.competitorId = competitor.id;
      row.setAttribute("aria-rowindex", String(index + 2));
      row.append(node("td", { text: String(competitor.rank) }));
      row.append(node("td", {}, [personButton(competitor, competitor.rank)]));
      row.append(node("td", {}, [ratingNode(competitor.finalRating)]));
      row.append(node("td", { text: String(competitor.contestsParticipated) }));
      const participationByContest = new Map(competitor.participations.map((item) => [item.contestIndex, item]));
      const ratings = carriedRatings(competitor, state.series.contests.length, state.series.initialRating);
      ratings.forEach((rating, contestIndex) => {
        const contest = state.series.contests[contestIndex];
        const participation = participationByContest.get(contestIndex);
        const participationTitle = contest.rated === false
          ? `已参赛，本场 Unrated（${contest.unratedReason}），Rating 不变`
          : `已参赛，变化 ${formatDelta(participation?.delta ?? 0)}`;
        const ratingCell = node("td", {
          className: participation ? "rating-participated" : "rating-absent",
          title: participation ? participationTitle : "本场未参加，Rating 沿用",
        }, [ratingNode(rating)]);
        const deltaCell = node("td", {
          className: participation ? "rating-participated rating-delta" : "rating-absent rating-delta",
          title: participation ? participationTitle : "本场未参加",
        }, participation ? [deltaNode(participation.delta)] : []);
        row.append(ratingCell, deltaCell);
      });
      return row;
    },
  });
  elements.seriesBody.closest("table").setAttribute("aria-rowcount", String(state.filtered.length + 1));
}

function renderSeriesHeader() {
  const contestRow = node("tr");
  ["排名", "参赛者 / 学校", "最终 Rating", "参赛"].forEach((label) => contestRow.append(node("th", { scope: "col", text: label })));
  state.series.contests.forEach((contest) => {
    const label = contest.rated === false ? `${contest.title}（Unrated）` : contest.title;
    const title = contest.rated === false ? `${contest.title} · Unrated：${contest.unratedReason}` : contest.title;
    const button = node("button", { type: "button", className: "contest-button", text: label, title });
    button.addEventListener("click", () => openContest(contest.id));
    contestRow.append(node("th", { className: "contest-heading", scope: "colgroup", colSpan: 2 }, [button]));
  });
  elements.seriesHead.replaceChildren(contestRow);
  const table = elements.seriesHead.closest("table");
  table.querySelector("colgroup")?.remove();
  table.prepend(columnGroup([62, 220, 104, 76, ...state.series.contests.flatMap(() => [72, 80])]));
  table.style.setProperty("--series-contest-width", `${state.series.contests.length * 152}px`);
}

function renderSchoolTags() {
  const fragment = document.createDocumentFragment();
  for (const school of state.schools) {
    const remove = node("button", {
      className: "school-tag-remove",
      type: "button",
      text: "×",
      title: `移除 ${school}`,
      "aria-label": `移除学校筛选：${school}`,
    });
    remove.addEventListener("click", () => {
      state.schools = state.schools.filter((item) => item !== school);
      renderSchoolControls();
      applySearch();
      elements.searchInput.focus();
    });
    fragment.append(node("span", { className: "school-tag" }, [
      node("span", { text: school }),
      remove,
    ]));
  }
  elements.schoolTags.replaceChildren(fragment);
}

function renderSchoolOptions() {
  const query = elements.schoolFilterSearch.value.trim().toLocaleLowerCase();
  const schools = state.availableSchools.filter((school) => school.toLocaleLowerCase().includes(query));
  const fragment = document.createDocumentFragment();
  for (const school of schools) {
    const selected = state.schools.includes(school);
    const option = node("button", {
      className: "school-option",
      type: "button",
      role: "option",
      "aria-selected": String(selected),
    }, [
      node("span", { text: school }),
      node("span", { className: "school-option-mark", text: selected ? "✓" : "" }),
    ]);
    option.dataset.school = school;
    option.addEventListener("click", () => {
      state.schools = selected
        ? state.schools.filter((item) => item !== school)
        : [...state.schools, school];
      renderSchoolControls();
      applySearch();
      [...elements.schoolOptions.querySelectorAll(".school-option")]
        .find((item) => item.dataset.school === school)?.focus();
    });
    fragment.append(option);
  }
  if (!schools.length) fragment.append(node("p", { className: "school-options-empty", text: "没有匹配的学校" }));
  elements.schoolOptions.replaceChildren(fragment);
}

function renderSchoolControls() {
  renderSchoolTags();
  renderSchoolOptions();
  elements.schoolFilterButton.textContent = state.schools.length
    ? `已选 ${state.schools.length} 所学校`
    : "选择学校";
  elements.clearSearchButton.disabled = !elements.searchInput.value
    && !state.schools.length;
}

function setSchoolMenu(open) {
  elements.schoolFilterMenu.hidden = !open;
  elements.schoolFilterButton.setAttribute("aria-expanded", String(open));
  if (open) {
    elements.schoolFilterSearch.value = "";
    renderSchoolOptions();
    elements.schoolFilterSearch.focus();
  }
}

function applySearch({ resetScroll = true, updateUrl = true } = {}) {
  state.query = elements.searchInput.value;
  if (state.view === "similarity") {
    const returning = Boolean(state.similarTo);
    state.similarTo = "";
    filterSimilarity();
    if (updateUrl) setUrl(returning ? "push" : "replace");
    return;
  }
  if (state.view === "review") {
    state.filtered = selectReviewRows(state.reviewAnalysis, {
      sort: state.reviewSort, order: state.reviewOrder, query: state.query, schools: state.schools,
    });
    elements.resultCount.textContent = `${state.filtered.length.toLocaleString("zh-CN")} 支队伍`;
    elements.clearSearchButton.disabled = !state.query && !state.schools.length;
    elements.reviewEmpty.hidden = Boolean(state.filtered.length);
    elements.reviewEmpty.textContent = state.reviewAnalysis.rows.length ? "没有符合搜索条件的队伍。" : "没有实际参赛且当前指标有效的队伍。";
    if (resetScroll) elements.reviewScroll.scrollTop = 0;
    else {
      const maximum = Math.max(0, state.filtered.length * ROW_HEIGHT
        + elements.reviewHead.offsetHeight - elements.reviewScroll.clientHeight);
      elements.reviewScroll.scrollTop = Math.min(elements.reviewScroll.scrollTop, maximum);
    }
    scheduleReviewRows();
    if (updateUrl) setUrl();
    return;
  }
  if (state.view === "preview") {
    const sortedTeams = sortPreviewTeams(
      state.preview.teams,
      state.previewSort,
      state.previewOrder,
      state.previewPower,
    );
    state.previewSchoolRanks = buildPreviewSchoolRanks(
      sortedTeams,
      state.previewSort,
      state.previewPower,
    );
    state.filtered = searchPreviewTeams(
      sortedTeams,
      state.query,
      state.schools,
      state.previewTeamType,
    );
    document.querySelectorAll('#preview-team-filter button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.teamType === state.previewTeamType));
    });
    elements.resultCount.textContent = `${state.filtered.length.toLocaleString("zh-CN")} 支队伍`;
  } else {
    state.filtered = searchCompetitors(state.index.rankedCompetitors, state.query, state.schools);
    elements.resultCount.textContent = `${state.filtered.length.toLocaleString("zh-CN")} 位参赛者`;
  }
  elements.clearSearchButton.disabled = !state.query
    && !state.schools.length;
  if (state.view === "preview") {
    if (resetScroll) elements.previewScroll.scrollTop = 0;
    schedulePreviewRows();
  } else {
    if (resetScroll) elements.seriesScroll.scrollTop = 0;
    scheduleSeriesRows();
  }
  if (updateUrl) setUrl();
}

function supportsSimilarity(entry) {
  return entry?.id === "2026-2027" && entry.path && entry.reviewPath;
}

function updateSeriesMode() {
  elements.similarityTab.hidden = !supportsSimilarity(state.seriesEntry);
  elements.similarityTab.setAttribute("aria-selected", String(state.view === "similarity"));
  if (state.view !== "similarity") elements.similarityView.hidden = true;
  const qualificationSupported = Boolean(state.seriesEntry?.qualificationPath);
  elements.wfTab.hidden = !qualificationSupported;
  elements.ecfTab.hidden = !qualificationSupported;
  elements.ccpcfTab.hidden = !state.seriesEntry?.ccpcfQualificationPath;
  elements.ccpcfTab.setAttribute("aria-selected", String(state.view === "ccpcf"));
  elements.wfTab.setAttribute("aria-selected", String(state.view === "wf"));
  elements.ecfTab.setAttribute("aria-selected", String(state.view === "ecf"));
  if (!["wf", "ecf", "ccpcf"].includes(state.view)) elements.qualificationView.hidden = true;
  const participantsSupported = Boolean(state.seriesEntry?.path);
  const problemSupported = participantsSupported && state.problemAvailableSeries.has(state.seriesId);
  const previewSupported = Boolean(state.previews.length);
  const reviewSupported = Boolean(state.seriesEntry?.reviewPath);
  const supportedCount = [participantsSupported, problemSupported, previewSupported, reviewSupported].filter(Boolean).length;
  elements.seriesModeSwitch.hidden = supportedCount === 0;
  elements.participantRatingTab.hidden = !participantsSupported;
  elements.problemRatingTab.hidden = !problemSupported;
  elements.previewTab.hidden = !previewSupported;
  elements.reviewTab.hidden = !reviewSupported;
  elements.reviewTab.setAttribute("aria-selected", String(state.view === "review"));
  elements.participantRatingTab.setAttribute(
    "aria-selected",
    String(state.view === "participants"),
  );
  elements.problemRatingTab.setAttribute(
    "aria-selected",
    String(state.view === "problem-rating"),
  );
  elements.previewTab.setAttribute("aria-selected", String(state.view === "preview"));
}

function showSeries() {
  if (!state.series) return showPreview();
  state.view = "participants";
  state.contestId = "";
  state.competitorId = "";
  elements.participantControls.hidden = false;
  elements.detailView.hidden = true;
  elements.problemRatingView.hidden = true;
  elements.previewView.hidden = true;
  elements.reviewView.hidden = true;
  elements.seriesView.hidden = false;
  state.availableSchools = listSchools(state.series.competitors);
  state.schools = state.schools.filter((school) => state.availableSchools.includes(school));
  elements.searchLabelText.textContent = "搜索参赛者或学校";
  elements.searchInput.placeholder = "输入参赛者名称或学校";
  renderSchoolControls();
  updateSeriesMode();
  elements.seriesTitle.textContent = state.series.title;
  elements.seriesSummary.textContent = `${state.series.contests.length} 场比赛 · ${state.series.competitors.length.toLocaleString("zh-CN")} 位参赛者`;
  renderSeriesHeader();
  applySearch({ resetScroll: false });
}

function formatPreviewRating(value, minimumFractionDigits = 2) {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("zh-CN", {
    useGrouping: false,
    minimumFractionDigits,
    maximumFractionDigits: 2,
  }).format(value);
}

function previewRatingNode(sourceId, value, isMember = false) {
  if (value === null || value === undefined) {
    return node("span", { className: "preview-rating preview-missing", text: "—" });
  }
  const integerMember = isMember && Number.isInteger(value)
    && ["xcpcElo", "previousSeason", "currentSeason"].includes(sourceId);
  const text = formatPreviewRating(value, integerMember ? 0 : 2);
  if (["previousSeason", "currentSeason"].includes(sourceId)) {
    return ratingNode(value, "preview-rating preview-rating-previous-season", text);
  }
  if (sourceId === "xcpcElo") {
    if (value >= 3000) {
      return node("span", {
        className: "preview-rating preview-rating-xcpc-elo preview-rating-xcpc-elo-legendary",
      }, [
        node("span", { className: "preview-rating-xcpc-elo-first", text: text[0] }),
        document.createTextNode(text.slice(1)),
      ]);
    }
    const ratingElement = ratingNode(value, "preview-rating preview-rating-xcpc-elo", text);
    if (value >= 2300 && value < 2400) {
      ratingElement.classList.remove("rating-orange");
      ratingElement.classList.add("rating-red");
    }
    return ratingElement;
  }
  return node("span", {
    className: `preview-rating preview-rating-${sourceId}`,
    text,
  });
}

function previewRankedValue(displayed, rank) {
  return node("span", { className: "preview-ranked-value" }, [
    displayed,
    node("small", { className: "preview-global-rank", text: rank === null ? "" : `#${rank}` }),
  ]);
}

function previewValueControl(team, value, rank, memberValue, renderValue) {
  const tooltip = node("span", { className: "preview-member-tooltip", role: "tooltip" });
  for (const member of team.members) {
    tooltip.append(node("span", {}, [
      node("strong", { text: member.name }),
      renderValue(memberValue(member), true),
    ]));
  }
  const displayed = renderValue(value);
  const rankLabel = rank === null ? "" : `；全体队伍第 ${rank} 名`;
  const control = node("span", {
    className: "preview-value-control",
    tabIndex: 0,
    "aria-label": `${displayed.textContent}${rankLabel}；悬浮或聚焦查看所有成员明细`,
  }, [previewRankedValue(displayed, rank), tooltip]);
  attachPreviewTooltip(control, tooltip);
  return control;
}

function positionPreviewTooltip(control, tooltip) {
  const viewportMargin = 8;
  const gap = 6;
  const controlRect = control.getBoundingClientRect();
  const tooltipRect = tooltip.getBoundingClientRect();
  const maximumLeft = Math.max(viewportMargin, window.innerWidth - tooltipRect.width - viewportMargin);
  const left = Math.min(Math.max(viewportMargin, controlRect.right - tooltipRect.width), maximumLeft);
  const below = controlRect.bottom + gap;
  const above = controlRect.top - tooltipRect.height - gap;
  const top = below + tooltipRect.height <= window.innerHeight - viewportMargin
    ? below
    : Math.max(viewportMargin, above);
  tooltip.style.left = `${Math.round(left)}px`;
  tooltip.style.top = `${Math.round(top)}px`;
}

function attachPreviewTooltip(control, tooltip) {
  let hovering = false;
  let focused = false;
  const show = () => {
    if (activePreviewTooltip && activePreviewTooltip !== tooltip) {
      activePreviewTooltip.classList.remove("preview-tooltip-visible");
      activePreviewTooltip.remove();
    }
    document.body.append(tooltip);
    positionPreviewTooltip(control, tooltip);
    tooltip.classList.add("preview-tooltip-visible");
    activePreviewTooltip = tooltip;
  };
  const hide = () => {
    if (hovering || focused) return;
    tooltip.classList.remove("preview-tooltip-visible");
    tooltip.remove();
    if (activePreviewTooltip === tooltip) activePreviewTooltip = null;
  };
  control.addEventListener("mouseenter", () => {
    hovering = true;
    show();
  });
  control.addEventListener("mouseleave", () => {
    hovering = false;
    hide();
  });
  control.addEventListener("focus", () => {
    focused = true;
    show();
  });
  control.addEventListener("blur", () => {
    focused = false;
    hide();
  });
}

function previewOnlineRankNode(ranks) {
  return node("span", {
    className: "preview-online-values",
    "aria-label": ranks.map((rank, i) => `${state.preview.onlineContests[i].title}：${rank ?? "无记录"}`).join("；"),
  }, ranks.flatMap((rank, i) => [
    ...(i ? [node("span", { className: "preview-online-separator", text: " / ", "aria-hidden": "true" })] : []),
    node("span", { className: "preview-online-rank", text: String(rank ?? "—") }),
  ]));
}

function previewMedalNode(medals) {
  const display = node("span", {
    className: "medal-values",
    "aria-label": `金牌 ${medals.gold}，银牌 ${medals.silver}，铜牌 ${medals.bronze}`,
  });
  for (const [medal, icon] of [["gold", "🥇"], ["silver", "🥈"], ["bronze", "🥉"]]) {
    display.append(
      node("span", { className: "medal-icon", text: icon, "aria-hidden": "true" }),
      node("span", { className: "medal-count", text: String(medals[medal]), "aria-hidden": "true" }),
    );
  }
  return display;
}

function achievementLabel(achievement) {
  return achievementDisplayParts(achievement).join(" · ");
}

function achievementRow(achievement) {
  const parts = achievementDisplayParts(achievement);
  if (parts.length === 1) {
    return node("span", { className: "preview-achievement-row" }, [
      node("span", { className: "preview-achievement-competition", text: parts[0] }),
    ]);
  }
  return node("span", { className: "preview-achievement-row" }, [
    node("span", { className: "preview-achievement-competition", text: parts[0] }),
    node("span", { className: "preview-achievement-separator", text: "·" }),
    node("span", { className: "preview-achievement-result", text: parts[1] }),
    node("span", { className: "preview-achievement-separator", text: "·" }),
    node("span", { className: "preview-achievement-score", text: parts[2] }),
  ]);
}

function previewMemberControl(member) {
  const noiMedal = bestAchievementMedal(member.achievements, "noi");
  const ioiMedal = bestAchievementMedal(member.achievements, "ioi");
  const classes = [
    "preview-member-name",
    noiMedal ? `has-noi noi-${noiMedal}` : "",
    ioiMedal ? `has-ioi ioi-${ioiMedal}` : "",
  ].filter(Boolean).join(" ");
  const name = node("span", { className: classes, text: member.name });
  if (!member.achievements.length) return name;

  const tooltip = node("span", {
    className: "preview-member-tooltip preview-achievement-tooltip",
    role: "tooltip",
  }, [
    node("strong", { text: member.name }),
    node("span", { className: "preview-achievement-list" }, [
      ...member.achievements.map(achievementRow),
    ]),
  ]);
  const control = node("span", {
    className: "preview-member-control",
    tabIndex: 0,
    "aria-label": `${member.name}；${member.achievements.map(achievementLabel).join("；")}`,
  }, [name, tooltip]);
  attachPreviewTooltip(control, tooltip);
  return control;
}

function radarPoint(index, count, dimensionCount, maximum, radius, centerX, centerY) {
  const angle = -Math.PI / 2 + index * Math.PI * 2 / dimensionCount;
  const distance = radius * count / maximum;
  return [centerX + Math.cos(angle) * distance, centerY + Math.sin(angle) * distance];
}

function radarPoints(counts, maximum, radius, centerX, centerY) {
  return counts.map((count, index) => (
    radarPoint(index, count, counts.length, maximum, radius, centerX, centerY).join(",")
  )).join(" ");
}

function previewPowerRadar(power) {
  const labels = previewPowerDimensions(state.preview).map(source => source.title);
  const maximum = Math.max(1, state.preview.teams.filter(team => !team.excluded).length - 1);
  const width = labels.length > 5 ? 340 : 300;
  const centerX = width / 2;
  const centerY = 105;
  const radius = 58;
  const labelRadius = 87;
  const svg = svgNode("svg", {
    class: "preview-power-radar",
    viewBox: `0 0 ${width} 215`,
    role: "img",
    "aria-label": `${labels.length}维综合战力雷达图，超过队伍数：${power.counts.join("、")}`,
  });
  for (const scale of [0.5, 1]) {
    svg.append(svgNode("polygon", {
      class: "preview-power-grid",
      points: radarPoints(labels.map(() => maximum * scale), maximum, radius, centerX, centerY),
    }));
  }
  labels.forEach((label, index) => {
    const outer = radarPoint(index, maximum, labels.length, maximum, radius, centerX, centerY);
    const labelPoint = radarPoint(
      index,
      maximum,
      labels.length,
      maximum,
      labelRadius,
      centerX,
      centerY,
    );
    svg.append(svgNode("line", {
      class: "preview-power-axis",
      x1: centerX,
      y1: centerY,
      x2: outer[0],
      y2: outer[1],
    }));
    const text = svgNode("text", {
      class: "preview-power-label",
      x: labelPoint[0],
      y: labelPoint[1],
      "text-anchor": labelPoint[0] < centerX - 8
        ? "end"
        : labelPoint[0] > centerX + 8 ? "start" : "middle",
    });
    text.textContent = label;
    svg.append(text);
  });
  svg.append(svgNode("polygon", {
    class: "preview-power-shape",
    points: radarPoints(power.counts, maximum, radius, centerX, centerY),
  }));
  return svg;
}

function previewPowerControl(team) {
  const power = state.previewPower.get(team.id);
  if (team.excluded) return node("span", { className: "preview-excluded-label", text: "打星" });
  if (power.rank === null) return node("span", { className: "preview-missing", text: "—" });
  const tooltip = node("span", { className: "preview-power-tooltip", role: "tooltip" }, [
    node("strong", { text: `综合战力 #${power.rank}` }),
    previewPowerRadar(power),
  ]);
  const control = node("span", {
    className: "preview-power-control",
    tabIndex: 0,
    "aria-label": `综合战力第 ${power.rank} 名；悬浮或聚焦查看${power.counts.length}维雷达图`,
  }, [document.createTextNode(`#${power.rank}`), tooltip]);
  attachPreviewTooltip(control, tooltip);
  return control;
}

function previewColumnSources(sources) {
  const ordered = [...sources];
  const current = ordered.findIndex(source => source.id === "currentSeason");
  const previous = ordered.findIndex(source => source.id === "previousSeason");
  if (previous >= 0 && current > previous) {
    ordered.splice(previous, 0, ordered.splice(current, 1)[0]);
  }
  return ordered;
}

function previewRankMedalClass(metric, rank, teamCount, excluded, stage, powerMetrics, ends) {
  if (stage !== "regional" || excluded || (metric !== "power" && !powerMetrics.includes(metric))
    || !Number.isInteger(rank) || rank < 1 || rank > teamCount) return "";
  const medal = rank <= ends.gold ? "gold" : rank <= ends.silver ? "silver"
    : rank <= ends.bronze ? "bronze" : null;
  return medal ? ` preview-medal-${medal}` : "";
}

function renderPreviewRows() {
  if (!state.preview || state.view !== "preview") return;
  const table = elements.previewBody.closest("table");
  const baseWidth = parseFloat(table.style.getPropertyValue("--preview-table-width"));
  const dataColumns = table.querySelectorAll("col").length - 3;
  // Share spare space among data columns; keep frozen widths and offsets aligned.
  table.style.setProperty("--preview-column-extra", `${Math.max(0, (elements.previewScroll.clientWidth - baseWidth) / dataColumns)}px`);
  if (activePreviewTooltip) {
    activePreviewTooltip.classList.remove("preview-tooltip-visible");
    activePreviewTooltip.remove();
    activePreviewTooltip = null;
  }
  const onlineOnly = state.preview.onlineRanksOnly === true;
  const columns = onlineOnly ? 4 : state.preview.metricSources.length + 5 + (state.preview.onlineContests ? 1 : 0);
  const teamCount = state.preview.teams.filter(team => !team.excluded).length;
  const ends = previewMedalEnds(teamCount, state.preview.medalQuotas);
  const powerMetrics = previewPowerMetricIds(state.preview);
  renderVirtualRows({
    container: elements.previewScroll,
    body: elements.previewBody,
    items: state.filtered,
    columns,
    createRow(team, index) {
      const row = node("tr", { className: team.excluded ? "preview-excluded" : "" });
      row.dataset.teamId = team.id;
      row.setAttribute("aria-rowindex", String(index + 2));
      const schoolRank = state.previewSchoolRanks.get(team.id);
      row.append(node("td", { className: "preview-school-cell", title: team.school }, [
        node("span", { className: "preview-school-content" }, [
          node("small", { className: "preview-school-rank", text: schoolRank ? `#${schoolRank}` : "" }),
          node("span", { text: team.school }),
        ]),
      ]));
      const memberNames = team.members.map(({ name }) => name).join(" / ");
      const identityTooltip = node("span", { className: "preview-member-tooltip preview-history-tooltip", role: "tooltip" }, [
        ...[["currentSeasonHistory", "本赛季比赛记录"], ["previousSeasonHistory", "上赛季比赛记录"]].flatMap(([field, title]) => [
        node("strong", { text: title }),
        ...(team[field]?.length ? team[field].map((record) =>
          node("span", { className: "preview-history-row" }, [
            node("span", { text: previewHistoryTitle(record), title: record.contestTitle }),
            node("span", { className: `preview-history-rank ${record.medal || ""}`, text: `#${record.rank}` }),
            node("span", { text: `${record.teamName} (${record.matchedMembers}/${team.members.length})` }),
          ])) : [node("span", { text: team[field] ? "暂无" : `尚未收录${title}` })]),
        ]),
      ]);
      const identityControl = node("span", {
        className: "preview-team-identity",
        tabIndex: 0,
        "aria-label": `${team.excluded ? "打星队伍，不计排名；" : ""}${team.name}，${team.school}，成员：${memberNames}`,
      }, [
        node("span", { className: "identity-primary", text: `${team.excluded ? "★ " : ""}${team.name}` }),
        node("small", {
          className: "identity-secondary",
          text: `${schoolRank ? `#${schoolRank} ` : ""}${team.school}`,
        }),
        identityTooltip,
      ]);
      attachPreviewTooltip(identityControl, identityTooltip);
      row.append(node("td", { className: "preview-team-cell" }, [identityControl]));
      const memberChildren = [];
      team.members.forEach((member, memberIndex) => {
        if (memberIndex) memberChildren.push(document.createTextNode(" / "));
        memberChildren.push(previewMemberControl(member));
      });
      row.append(node("td", {
        className: "preview-members-cell",
        title: memberNames,
      }, memberChildren));
      if (!onlineOnly) row.append(node("td", { className: "preview-metric-cell preview-power-cell"
        + previewRankMedalClass("power", state.previewPower.get(team.id).rank, teamCount, team.excluded, state.preview.contestStage, powerMetrics, ends) }, [
        previewPowerControl(team),
      ]));
      if (state.preview.onlineContests) {
        row.append(node("td", { className: "preview-metric-cell preview-online-ranks"
          + previewRankMedalClass("onlineRanks", state.previewRanks.get(team.id).onlineRanks, teamCount, team.excluded, state.preview.contestStage, powerMetrics, ends) }, [
          previewValueControl(team, team.onlineRanks, state.previewRanks.get(team.id).onlineRanks,
            member => member.onlineRanks, previewOnlineRankNode),
        ]));
      }
      for (const source of previewColumnSources(state.preview.metricSources)) {
        const value = team.ratings[source.id];
        const rank = state.previewRanks.get(team.id).ratings[source.id];
        row.append(node("td", {
          className: `preview-metric-cell${value === null ? " preview-missing" : ""}`
            + previewRankMedalClass(source.id, rank, teamCount, team.excluded, state.preview.contestStage, powerMetrics, ends),
        }, [previewValueControl(
          team,
          value,
          rank,
          (member) => member.ratings[source.id],
          (rating, isMember) => previewRatingNode(source.id, rating, isMember),
        )]));
      }
      if (!onlineOnly) row.append(node("td", { className: "preview-metric-cell preview-medals" }, [
        previewValueControl(
          team,
          team.medals,
          state.previewRanks.get(team.id).medals,
          (member) => member.medals,
          previewMedalNode,
        ),
      ]));
      return row;
    },
  });
  elements.previewBody.closest("table").setAttribute("aria-rowcount", String(state.filtered.length + 1));
}

function schedulePreviewRows() {
  cancelAnimationFrame(state.previewRenderFrame);
  state.previewRenderFrame = requestAnimationFrame(renderPreviewRows);
}

function setPreviewSort(sort) {
  const defaultOrder = ["school", "name", "members"].includes(sort) ? "asc" : "desc";
  state.previewOrder = state.previewSort === sort
    ? state.previewOrder === "asc" ? "desc" : "asc"
    : defaultOrder;
  state.previewSort = sort;
  renderPreviewHeader();
  applySearch();
}

function previewSortHeader(label, sort, mobileLabel = label) {
  const active = state.previewSort === sort;
  const indicator = active ? state.previewOrder === "asc" ? "↑" : "↓" : "";
  const heading = node("th", { scope: "col" }, [
    node("button", { className: "table-sort-button", type: "button", onclick: () => setPreviewSort(sort) }, [
      node("span", { className: "desktop-column-label", text: label }),
      node("span", { className: "mobile-column-label", text: mobileLabel }),
      node("span", { text: indicator, "aria-hidden": "true" }),
    ]),
  ]);
  if (active) heading.setAttribute("aria-sort", state.previewOrder === "asc" ? "ascending" : "descending");
  return heading;
}

function renderPreviewHeader() {
  const row = node("tr");
  row.append(
    previewSortHeader("学校", "school"),
    previewSortHeader("中文队名", "name", "队伍"),
    previewSortHeader("成员", "members"),
    ...(state.preview.onlineRanksOnly ? [] : [previewSortHeader("综合战力", "power")]),
  );
  if (state.preview.onlineContests) {
    const heading = previewSortHeader("网络赛排名", "onlineRanks");
    heading.append(node("small", { className: "preview-online-order", text: "ICPC1 / ICPC2 / CCPC" }));
    heading.title = "按当前队员各场最好正式排名汇总；比较最好、次好、第三好排名";
    row.append(heading);
  }
  for (const source of previewColumnSources(state.preview.metricSources)) row.append(previewSortHeader(source.title, source.id));
  if (!state.preview.onlineRanksOnly) row.append(previewSortHeader("奖牌（三人总和）", "medals"));
  elements.previewHead.replaceChildren(row);
  const table = elements.previewHead.closest("table");
  const widths = state.preview.onlineRanksOnly ? [200, 170, 190, 174]
    : [200, 170, 190, 96, ...(state.preview.onlineContests ? [174] : []), ...state.preview.metricSources.map(() => 112), 150];
  table.style.setProperty("--preview-table-width", `${widths.reduce((sum, width) => sum + width, 0)}px`);
  table.style.setProperty("--preview-non-frozen-width", `${widths.slice(2).reduce((sum, width) => sum + width, 0)}px`);
  table.querySelector("colgroup")?.remove();
  const group = columnGroup(widths);
  for (let i = 3; i < widths.length; i++) group.children[i].style.width = `calc(${widths[i]}px + var(--preview-column-extra, 0px))`;
  table.prepend(group);
}

function renderSourceLinks(container, label, sources) {
  const children = [node("strong", { text: label })];
  sources.forEach((source, index) => {
    children.push(document.createTextNode(index ? " · " : " "));
    children.push(node("a", {
      text: source.title,
      href: source.url,
      target: source.url.startsWith("http") ? "_blank" : "",
      rel: source.url.startsWith("http") ? "noopener noreferrer" : "",
    }));
  });
  container.replaceChildren(...children);
}

function renderPreviewSources() {
  renderSourceLinks(elements.previewTeamSource, "名单来源：", [state.preview.teamSource]);
  renderSourceLinks(elements.previewMetricSources, "数据来源：", [
    ...state.preview.metricSources,
    ...(state.preview.onlineContests ? [{ title: "网络赛排名", url: "./?series=2026-2027" }] : []),
  ]);
  if (state.preview.teams.some(team => team.excluded)) {
    elements.previewMetricSources.append(node("span", {
      className: "preview-excluded-label", text: " · ★ 打星队伍按指标排序，不计队伍及学校排名",
    }));
  }
}

function showPreview(updateUrl = false) {
  if (!state.preview) return showSeries();
  if (state.preview.onlineRanksOnly && !["school", "name", "members", "onlineRanks"].includes(state.previewSort)) {
    state.previewSort = "onlineRanks";
    state.previewOrder = "desc";
  }
  state.view = "preview";
  state.contestId = "";
  state.competitorId = "";
  state.availableSchools = listPreviewSchools(state.preview.teams);
  state.schools = state.schools.filter((school) => state.availableSchools.includes(school));
  elements.searchLabelText.textContent = "搜索学校、队伍或成员";
  elements.searchInput.placeholder = "输入学校、中文队名或成员姓名";
  renderSchoolControls();
  elements.participantControls.hidden = false;
  elements.detailView.hidden = true;
  elements.seriesView.hidden = true;
  elements.problemRatingView.hidden = true;
  elements.previewView.hidden = false;
  elements.reviewView.hidden = true;
  updateSeriesMode();
  elements.previewTitle.textContent = state.preview.title;
  renderPreviewNavigation();
  document.querySelector("#preview-time").hidden = state.preview.hideContestTime === true;
  document.querySelector("#preview-time").textContent = formatPreviewTime(state.preview);
  renderPreviewSources();
  renderPreviewHeader();
  applySearch({ resetScroll: false, updateUrl: false });
  setUrl(updateUrl ? "push" : "replace");
}

function previewShortTitle(preview) {
  if (preview.id === "icpc-2026-preliminary-1") return "ICPC 第一场";
  if (preview.id === "icpc-2026-preliminary-2") return "ICPC 第二场";
  if (preview.id === "ccpc-2026-preliminary") return "CCPC";
  const organization = preview.title.match(/ICPC|CCPC/i)?.[0];
  const site = preview.title.match(/[（(]([^）)]+)[）)]/)?.[1];
  return organization && site ? `${organization} ${site}` : preview.title;
}

function renderPreviewNavigation() {
  const groups = previewNavigationGroups(state.previews, state.preview.id, state.regionalCutoffs);
  const button = preview => node("button", {
    type: "button", "data-preview-id": preview.id,
    "aria-pressed": String(preview.id === state.preview.id),
    text: previewShortTitle(preview), title: preview.title,
  });
  elements.previewOnlineNavigation.hidden = !groups.online.length;
  elements.previewOnlineNavigation.replaceChildren(
    node("span", { className: "preview-navigation-label", text: "网络赛前瞻" }),
    ...groups.online.map(button),
  );
  elements.previewRegionalNavigation.hidden = !groups.regional.length;
  const table = node("table", { className: "contest-navigation-table preview-cutoff-table" }, [
    node("caption", { text: "赛站前瞻 · 网络赛排名牌线" }),
    node("thead", {}, [node("tr", {}, ["赛站", "比赛日期", "承办学校", "正式队伍数", "捧杯线", "金牌线", "银牌线", "铜牌线"]
      .map(text => node("th", { scope: "col", text })))]),
    node("tbody", {}, groups.regional.map(preview => {
      const cutoffs = preview.summaryOnly ? preview.cutoffs : buildPreviewCutoffs(preview);
      const date = previewContestDate(preview);
      return node("tr", { ...(preview.summaryOnly ? {} : { "data-preview-id": preview.id }),
        className: preview.summaryOnly ? "preview-summary-only" : preview.id === state.preview.id ? "is-selected" : "" }, [
        node("th", { scope: "row" }, [preview.summaryOnly
          ? node("span", { text: previewShortTitle(preview) }) : button(preview)]),
        node("td", { className: "preview-contest-date" }, date ? [
          node("time", { dateTime: date }, [
            node("span", { text: date.slice(0, 4) }),
            node("span", { className: "preview-date-separator", text: "-" }),
            node("span", { className: "preview-date-month-day", text: date.slice(5) }),
          ]),
        ] : ["—"]),
        node("td", { text: preview.hostSchool ?? "—" }),
        node("td", { className: "preview-official-count", text: String(previewOfficialTeamCount(preview)) }),
        ...["cup", "gold", "silver", "bronze"].map(key =>
          node("td", { className: "preview-cutoff-value", text: cutoffs[key] === null ? "—" : String(cutoffs[key]) })),
      ]);
    })),
  ]);
  const fixedQuotaNotes = groups.regional.filter(p => p.medalQuotas).map(p => {
    const { gold, silver, bronze } = p.medalQuotas;
    return `${previewShortTitle(p)}按手册取 ${gold} 金、${silver} 银、${bronze} 铜。`;
  });
  elements.previewRegionalNavigation.replaceChildren(table,
    node("p", { className: "preview-cutoff-note",
      text: `取三场网络赛最好名次，捧杯线取校排第 3。金银铜默认按正式队数的 10% / 20% / 30% 逐档向上取整。${fixedQuotaNotes.join("")}仅供前瞻参考。` }));
}

function selectLatestContest(contests, requestedId, timeKey) {
  const day = contest => new Date(Date.parse(contest[timeKey]) + 8 * 3600000).toISOString().slice(0, 10);
  const priority = contest => /^icpc/i.test(contest.id) ? 0 : /^ccpc/i.test(contest.id) ? 1 : 2;
  return contests.find(contest => contest.id === requestedId)
    ?? contests.reduce((latest, contest) => {
      if (contest.unlisted) return latest;
      if (!latest) return contest;
      const dateDifference = day(contest).localeCompare(day(latest));
      if (dateDifference) return dateDifference > 0 ? contest : latest;
      if (priority(contest) !== priority(latest)) return priority(contest) < priority(latest) ? contest : latest;
      const difference = Date.parse(contest[timeKey]) - Date.parse(latest[timeKey]);
      return difference > 0 || (difference === 0 && contest.id < latest.id) ? contest : latest;
    }, null);
}

function previewPreference(id) {
  try {
    const key = `xcpc-sight:preview-contest:${state.seriesId}`;
    if (id !== undefined) localStorage.setItem(key, id);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function choosePreview(id, remember = true) {
  state.preview = selectPreviewContest(state.previews, id, previewPreference());
  if (remember && state.previewContestId !== state.preview.id) {
    state.previewSort = state.preview.onlineRanksOnly ? "onlineRanks" : "power";
    state.previewOrder = "desc";
  }
  if (remember) state.previewContestId = state.preview.id;
  const metrics = state.preview.metricSources.map(s => s.id);
  state.previewPower = buildPreviewPower(state.preview.teams, metrics, previewPowerMetricIds(state.preview));
  state.previewRanks = buildPreviewRanks(state.preview.teams, metrics);
}

function renderReviewHeader() {
  const metricTitle = reviewMetrics(state.preview).find(s => s.id === state.reviewMetric).title;
  const columns = [["学校", "school"], ["队伍", "name"], ["成员", "members"],
    [metricTitle, "metric"], ["前瞻排名", "previewRank"], ["实际排名", "actualRank"],
    ["名次变化", "change"], ["上涨程度", "growth"]];
  const row = node("tr");
  for (const [label, sort] of columns) {
    const active = state.reviewSort === sort;
    const isRank = sort === "previewRank" || sort === "actualRank";
    const heading = node("th", { scope: "col" });
    if (active) heading.setAttribute("aria-sort", state.reviewOrder === "asc" ? "ascending" : "descending");
    heading.append(node("button", {
      type: "button", className: `table-sort-button${isRank ? " review-rank-sort" : ""}`,
      onclick: () => {
        const order = active ? state.reviewOrder === "asc" ? "desc" : "asc"
          : ["change", "growth", "metric"].includes(sort) ? "desc" : "asc";
        state.reviewSort = sort;
        state.reviewOrder = order;
        renderReviewHeader();
        applySearch({ updateUrl: false });
        setUrl("push");
      },
    }, [
      node("span", { text: `${label}${active ? state.reviewOrder === "asc" ? " ↑" : " ↓" : ""}` }),
      ...(isRank ? [node("small", { className: "review-original-rank", text: "（过滤前）" })] : []),
    ]));
    row.append(heading);
  }
  elements.reviewHead.replaceChildren(row);
  const table = elements.reviewHead.closest("table");
  const widths = [200, 170, 190, 150, 128, 128, 110, 110];
  table.style.setProperty("--preview-table-width", `${widths.reduce((a, b) => a + b)}px`);
  table.style.setProperty("--preview-non-frozen-width", `${widths.slice(2).reduce((a, b) => a + b)}px`);
  table.querySelector("colgroup")?.remove();
  table.prepend(columnGroup(widths));
}

function renderReviewRows() {
  if (state.view !== "review" || !state.reviewAnalysis) return;
  // clientWidth excludes the vertical scrollbar; cqw can include its gutter.
  const table = elements.reviewBody.closest("table");
  const baseWidth = parseFloat(table.style.getPropertyValue("--preview-table-width"));
  table.style.setProperty(
    "--review-column-extra", `${Math.max(0, (elements.reviewScroll.clientWidth - baseWidth) / 5)}px`,
  );
  if (activePreviewTooltip) {
    activePreviewTooltip.remove();
    activePreviewTooltip = null;
  }
  renderVirtualRows({
    container: elements.reviewScroll, body: elements.reviewBody, items: state.filtered, columns: 8,
    createRow: (team, index) => {
      const row = node("tr", { "aria-rowindex": String(index + 2) });
      row.dataset.teamId = team.id;
      row.append(node("td", { className: "preview-school-cell", text: team.school, title: team.school }));
      const memberNames = team.members.map(m => m.name).join(" / ");
      const tooltip = node("span", { className: "preview-member-tooltip", role: "tooltip" }, [
        node("strong", { text: "成员" }), node("span", { text: memberNames }),
      ]);
      const identity = node("span", {
        className: "preview-team-identity", tabIndex: 0,
        "aria-label": `${team.name}，${team.school}，成员：${memberNames}`,
      }, [node("span", { className: "identity-primary", text: team.name }),
        node("small", { className: "identity-secondary", text: team.school }), tooltip]);
      attachPreviewTooltip(identity, tooltip);
      row.append(node("td", { className: "preview-team-cell", title: team.name }, [identity]));
      row.append(node("td", { className: "preview-members-cell", text: memberNames, title: memberNames }));
      const metricValue = state.reviewMetric === "power"
        ? previewPowerControl(team)
        : state.reviewMetric === "onlineRanks"
          ? previewValueControl(team, team.onlineRanks, null, m => m.onlineRanks, previewOnlineRankNode)
          : state.reviewMetric === "medals"
          ? previewValueControl(team, team.medals, null, m => m.medals, previewMedalNode)
          : previewValueControl(team, team.ratings[state.reviewMetric], null,
            m => m.ratings[state.reviewMetric],
            (value, isMember) => previewRatingNode(state.reviewMetric, value, isMember));
      row.append(node("td", { className: "preview-metric-cell" }, [metricValue]));
      for (const [rank, original] of [[team.previewRank, team.originalPreviewRank], [team.actualRank, team.originalActualRank]]) {
        row.append(node("td", {}, [node("span", {
          className: "review-rank-pair", "aria-label": `筛选后第 ${rank} 名，过滤前第 ${original} 名`,
        }, [
          node("span", { text: `#${rank}` }),
          node("small", { className: "review-original-rank", text: `(#${original})`, title: `过滤前第 ${original} 名` }),
        ])]));
      }
      row.append(node("td", {}, [node("span", {
        className: `review-rank-change ${deltaClass(team.change)}`,
        "aria-label": team.change ? `${team.change > 0 ? "上涨" : "下降"} ${Math.abs(team.change)} 名` : "名次不变",
      }, [
        node("span", { className: "review-change-arrow", text: team.change > 0 ? "↑" : team.change < 0 ? "↓" : "", "aria-hidden": "true" }),
        node("span", { className: "review-change-number", text: team.change ? String(Math.abs(team.change)) : "—", "aria-hidden": "true" }),
      ])]));
      const growth = team.growth.toFixed(3);
      row.append(node("td", {}, [node("span", {
        className: deltaClass(team.change), text: `${team.growth > 0 ? "+" : ""}${growth}`,
      })]));
      return row;
    },
  });
  elements.reviewBody.closest("table").setAttribute("aria-rowcount", String(state.filtered.length + 1));
}

function scheduleReviewRows() {
  cancelAnimationFrame(state.reviewRenderFrame);
  state.reviewRenderFrame = requestAnimationFrame(renderReviewRows);
}

function renderReviewNavigation(review) {
  const online = [];
  const rows = [];
  for (const contest of sortReviewContests(review.contests)) {
    const preview = state.previews.find(p => p.id === contest.previewId);
    const button = node("button", {
      type: "button", "data-review-id": contest.id, "aria-pressed": "false",
      text: previewShortTitle(preview), title: contest.title,
    });
    if (preview.contestStage !== "regional") {
      online.push(button);
      continue;
    }
    rows.push(node("tr", { "data-review-id": contest.id }, [
      node("th", { scope: "row" }, [button]),
      ...reviewComparisonValues(preview, contest).map(value =>
        node("td", { text: value === null ? "—" : value.toFixed(3) })),
    ]));
  }
  elements.reviewNavigation.replaceChildren();
  if (online.length) elements.reviewNavigation.append(node("div", { className: "preview-online-navigation" }, [
    node("span", { className: "preview-navigation-label", text: "网络赛复盘" }), ...online,
  ]));
  if (rows.length) elements.reviewNavigation.append(node("table", { className: "contest-navigation-table review-comparison-table" }, [
    node("caption", { text: "赛站复盘 · 排名符合度（Spearman ρ）" }),
    node("thead", {}, [node("tr", {}, ["赛站", ...reviewComparisonMetrics.map(metric => metric.title)]
      .map(text => node("th", { scope: "col", text })))]),
    node("tbody", {}, rows),
  ]));
}

function renderReviewMetrics(metrics) {
  elements.reviewMetrics.replaceChildren(...metrics.map(metric => {
    const analysis = buildReviewAnalysis(state.preview, state.reviewContest, metric.id);
    const value = analysis.agreement.value;
    const selected = state.reviewMetric === metric.id;
    const coefficient = value === null ? "无法计算" : value.toFixed(3);
    const coverage = analysis.coverage === null ? "—" : `${(analysis.coverage * 100).toFixed(1)}%`;
    const bar = node("span", { className: "review-metric-bar", "aria-hidden": "true" }, [
      node("span", { className: value < 0 ? "review-metric-fill negative-fill" : "review-metric-fill" }),
    ]);
    bar.style.setProperty("--agreement-start", `${value < 0 ? 50 + value * 50 : 50}%`);
    bar.style.setProperty("--agreement-width", `${Math.abs(value ?? 0) * 50}%`);
    const button = node("button", {
      type: "button", className: "review-metric-card", "aria-pressed": String(selected),
      "aria-controls": "review-scroll", title: value === null ? analysis.agreement.reason : `${metric.title}：点击查看队伍排名对比`,
      onclick: () => {
        if (state.reviewMetric === metric.id) return;
        showReview({ reviewMetric: metric.id }, true).then(() => {
          [...elements.reviewMetrics.children].find(el => el.dataset.metric === metric.id)?.focus({ preventScroll: true });
        }).catch(showError);
      },
    }, [
      node("span", { className: "review-metric-title", text: metric.title }),
      node("strong", { className: "review-metric-coefficient", text: coefficient }),
      bar,
      node("small", { text: `${analysis.rows.length} 队 · 覆盖 ${coverage}` }),
    ]);
    button.dataset.metric = metric.id;
    if (analysis.medalAccuracy) {
      const scores = node("span", { className: "review-medal-accuracy", "aria-label": "奖牌预测准确率" });
      for (const [key, label] of [["gold", "金"], ["silver", "银"], ["bronze", "铜"]]) {
        const score = analysis.medalAccuracy[key];
        scores.append(node("small", { text: `${label} ${score.value === null ? "—" : `${(score.value * 100).toFixed(1)}%`} (${score.hits}/${score.predicted})` }));
      }
      button.append(scores);
    }
    return button;
  }));
}

async function showReview(query = {}, updateUrl = false) {
  const entry = state.seriesEntry;
  if (!entry.reviewPath) return showSeries();
  const updatingVisibleReview = state.view === "review" && !elements.reviewView.hidden && state.review;
  // Set the view before loading so navigation away cannot be overwritten by a late response.
  state.view = "review";
  updateSeriesMode();
  if (!updatingVisibleReview) {
    elements.status.hidden = false;
    elements.status.textContent = "正在加载复盘数据…";
    for (const view of [elements.seriesView, elements.previewView, elements.problemRatingView, elements.detailView, elements.reviewView]) view.hidden = true;
    elements.participantControls.hidden = true;
  }
  const review = state.review ?? await reviewStore.getSeries(entry, state.previews);
  if (state.seriesEntry !== entry || state.view !== "review") return;
  if (state.review !== review) renderReviewNavigation(review);
  state.review = review;
  const previousContest = state.reviewContest;
  state.reviewContest = selectLatestContest(
    review.contests,
    query.reviewContest ?? state.reviewContest?.id,
    "startAt",
  );
  choosePreview(state.reviewContest.previewId, false);
  const metrics = reviewMetrics(state.preview);
  const requestedMetric = query.reviewMetric ?? state.reviewMetric;
  state.reviewMetric = metrics.some(m => m.id === requestedMetric) ? requestedMetric : "power";
  state.reviewSort = query.reviewSort ?? state.reviewSort;
  state.reviewOrder = query.reviewOrder ?? state.reviewOrder;
  state.reviewAnalysis = buildReviewAnalysis(state.preview, state.reviewContest, state.reviewMetric);
  state.contestId = "";
  state.competitorId = "";
  const activeTeamIds = new Set(state.reviewContest.teams.filter(t => t.hasActivity).map(t => t.previewTeamId));
  state.availableSchools = listPreviewSchools(state.preview.teams.filter(t => activeTeamIds.has(t.id)));
  state.schools = (query.schools ?? state.schools).filter(s => state.availableSchools.includes(s));
  state.query = query.query ?? state.query;
  elements.searchInput.value = state.query;
  elements.searchLabelText.textContent = "搜索学校、队伍或成员";
  elements.searchInput.placeholder = "输入学校、中文队名或成员姓名";
  renderSchoolControls();
  elements.reviewTitle.textContent = state.reviewContest.title;
  for (const button of elements.reviewNavigation.querySelectorAll("button[data-review-id]")) {
    const selected = button.dataset.reviewId === state.reviewContest.id;
    button.setAttribute("aria-pressed", String(selected));
    button.closest("tr")?.classList.toggle("is-selected", selected);
  }
  renderReviewMetrics(metrics);
  const analysis = state.reviewAnalysis;
  const coefficient = analysis.agreement.value === null
    ? `无法计算（${analysis.agreement.reason}）` : analysis.agreement.value.toFixed(3);
  const metricTitle = metrics.find(m => m.id === state.reviewMetric).title;
  elements.reviewAgreement.replaceChildren(node("strong", { text: `当前指标：${metricTitle} · 符合度 ${coefficient}` }));
  elements.reviewCoverage.textContent = `有效队伍：${analysis.rows.length} / ${analysis.activeCount} 支实际参赛前瞻队伍 · 覆盖率：${analysis.coverage === null ? "—" : `${(analysis.coverage * 100).toFixed(1)}%`}`;
  const removedCount = state.reviewContest.teams.filter(t => t.resultStatus === "removed").length;
  if (removedCount) elements.reviewCoverage.textContent += ` · 官方结果已移除 ${removedCount} 支队伍`;
  const unofficialCount = state.reviewContest.teams.filter(t => t.resultStatus === "unofficial").length;
  if (unofficialCount) elements.reviewCoverage.textContent += ` · 赛后转为打星 ${unofficialCount} 支队伍`;
  if (analysis.medalAccuracy) elements.reviewCoverage.textContent += "。奖牌预测准确率 = 同档命中数 / 预测该档队数；各指标按有效样本中的实际金银铜数量分档，并列同档。";
  renderSourceLinks(elements.reviewSources, "数据来源：", [state.reviewContest.source,
    ...(metrics.some(metric => metric.id === "onlineRanks") ? [{ title: "网络赛排名", url: "./?series=2026-2027" }] : []),
    ...state.preview.metricSources.filter(source => metrics.some(metric => metric.id === source.id))]);
  renderReviewHeader();
  elements.status.hidden = true;
  elements.participantControls.hidden = false;
  elements.reviewView.hidden = false;
  applySearch({ updateUrl: false, resetScroll: !updatingVisibleReview || previousContest !== state.reviewContest });
  setUrl(updateUrl ? "push" : "replace");
}

function backButton() {
  const button = node("button", { className: "back-button", type: "button", text: "返回系列" });
  button.addEventListener("click", openSeriesHome);
  return button;
}

function openSeriesHome() {
  if (state.view === "participants" && !state.contestId && !state.competitorId
      && !elements.seriesView.hidden) return;
  state.contestId = "";
  state.competitorId = "";
  if (state.seriesEntry?.path) {
    state.view = "participants";
    setUrl("push");
    showSeries();
  } else {
    state.view = "preview";
    setUrl("push");
    showPreview();
  }
}

function openContest(contestId, updateUrl = true) {
  const contestIndex = state.series.contests.findIndex((contest) => contest.id === contestId);
  if (contestIndex < 0) return showSeries();
  const contest = state.series.contests[contestIndex];
  const participants = state.index.participantsByContest[contestIndex];
  state.view = "participants";
  state.contestId = contest.id;
  state.competitorId = "";
  if (updateUrl) setUrl("push");
  elements.seriesView.hidden = true;
  elements.problemRatingView.hidden = true;
  elements.previewView.hidden = true;
  elements.reviewView.hidden = true;
  elements.participantControls.hidden = false;
  elements.detailView.hidden = false;
  updateSeriesMode();
  elements.detailView.replaceChildren();

  const heading = node("div", { className: "detail-header" }, [
    node("div", {}, [
      node("p", { className: "eyebrow", text: "CONTEST" }),
      node("h2", { id: "detail-title", text: contest.title, tabIndex: -1 }),
      node("p", { className: "detail-meta" }, [
        node("span", { text: new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(contest.startAt)) }),
        node("span", { text: `${participants.length.toLocaleString("zh-CN")} 位参赛者` }),
        ...(contest.rated === false ? [node("span", { className: "unrated-note", text: `Unrated：${contest.unratedReason}` })] : []),
      ]),
    ]),
    backButton(),
  ]);
  const shell = node("div", { className: "table-shell contest-table-shell", tabIndex: 0, "aria-label": "本场参赛者表" });
  const headRow = node("tr");
  ["比赛排名", "参赛者 / 学校", "赛前", "赛后", "变化"].forEach((label) => headRow.append(node("th", { scope: "col", text: label })));
  const body = node("tbody");
  const table = node("table", { className: "data-table fixed-table contest-table" }, [
    columnGroup([96, 250, 90, 90, 90]),
    node("thead", {}, [headRow]),
    body,
  ]);
  shell.append(table);
  const draw = () => renderVirtualRows({
    container: shell, body, items: participants, columns: 5,
    createRow({ competitor, participation }, index) {
      const row = node("tr");
      row.setAttribute("aria-rowindex", String(index + 2));
      row.append(node("td", { text: String(participation.contestRank) }));
      row.append(node("td", {}, [personButton(competitor, participation.contestRank)]));
      row.append(node("td", {}, [ratingNode(participation.before)]));
      row.append(node("td", {}, [ratingNode(participation.after)]));
      row.append(node("td", { className: deltaClass(participation.delta), text: formatDelta(participation.delta) }));
      return row;
    },
  });
  shell.addEventListener("scroll", () => requestAnimationFrame(draw), { passive: true });
  table.setAttribute("aria-rowcount", String(participants.length + 1));
  elements.detailView.append(heading, shell);
  draw();
  heading.querySelector("h2").focus?.();
}

function svgNode(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function shortContestTitle(contest, contestIndex) {
  if (contest.shortTitle) return contest.shortTitle;
  const chinese = contest.title.match(/第([^（）()]+)场/u)?.[0];
  if (chinese) return chinese;
  const numeric = contest.title.match(/[（(](\d+)[）)]/u)?.[1];
  return numeric ? `第${numeric}场` : `第${contestIndex + 1}场`;
}

function renderProblemTable(rows, showProblemNames) {
  elements.problemNameCol.hidden = !showProblemNames;
  elements.problemNameColumn.hidden = !showProblemNames;
  const fragment = document.createDocumentFragment();
  for (const { contest, problem } of rows) {
    const row = node("tr");
    row.append(node("td", { text: contest.title, title: contest.title }));
    row.append(node("td", {
      className: "problem-identity-cell",
      title: [problem.index, problem.name, contest.title].filter(Boolean).join(" · "),
      "aria-label": [problem.index, problem.name, contest.title].filter(Boolean).join("，"),
    }, [
      node("span", { className: "problem-identity-content" }, [
        node("span", { className: "problem-identity-index", text: problem.index }),
        ...(problem.name ? [node("span", { className: "problem-identity-name", text: problem.name })] : []),
        node("small", { className: "identity-secondary", text: contest.title }),
      ]),
    ]));
    if (showProblemNames) {
      row.append(node("td", {
        className: "problem-name-cell",
        text: problem.name,
        title: problem.name,
      }));
    }
    row.append(node("td", {}, [ratingNode(problem.rating)]));
    row.append(node("td", { className: "problem-team-counts" }, [
      node("span", { text: problem.solvedCount.toLocaleString("zh-CN") }),
      node("span", { className: "problem-team-count-separator", text: "/" }),
      node("span", { text: problem.participantCount.toLocaleString("zh-CN") }),
    ]));
    fragment.append(row);
  }
  if (!rows.length) {
    const emptyRow = node("tr", { className: "problem-table-empty" });
    emptyRow.append(node("td", { colSpan: showProblemNames ? 5 : 4, text: "未选择场次" }));
    fragment.append(emptyRow);
  }
  elements.problemTableBody.replaceChildren(fragment);
  elements.problemContestColumn.removeAttribute("aria-sort");
  elements.problemRatingColumn.removeAttribute("aria-sort");
  const sortedColumn = state.problemSort === "rating"
    ? elements.problemRatingColumn
    : elements.problemContestColumn;
  sortedColumn.setAttribute("aria-sort", state.problemOrder === "asc" ? "ascending" : "descending");
  const indicator = state.problemOrder === "asc" ? "↑" : "↓";
  elements.problemContestSortIndicator.textContent = state.problemSort === "contest" ? indicator : "";
  elements.problemRatingSortIndicator.textContent = state.problemSort === "rating" ? indicator : "";
}

function setProblemSort(sort) {
  state.problemOrder = state.problemSort === sort && state.problemOrder === "asc" ? "desc" : "asc";
  state.problemSort = sort;
  applyProblemRatingState();
}

function emphasizeProblemCurve(contestId = "") {
  for (const element of elements.problemChart.querySelectorAll("[data-curve-id]")) {
    const active = element.getAttribute("data-curve-id") === contestId;
    element.classList.toggle("is-muted", Boolean(contestId) && !active);
    element.classList.toggle("is-active", Boolean(contestId) && active);
  }
}

function renderProblemChart() {
  if (!state.problemSeries) return;
  const selectedIds = state.problemSeries.contests
    .filter(({ id }) => state.problemSelectedContestIds.has(id))
    .map(({ id }) => id);
  const curves = buildDifficultyCurves(state.problemSeries, selectedIds);
  const figure = node("figure", { className: "problem-chart-figure" });
  const legend = node("div", { className: "problem-chart-legend", "aria-label": "场次筛选和图例" });
  const allContestIds = state.problemSeries.contests.map(({ id }) => id);
  const quickSelections = [
    { text: "全选", contestIds: allContestIds },
    { text: "全不选", contestIds: [] },
  ];
  if (state.problemSeries.seriesId === "2025-2026") {
    quickSelections.push(
      {
        text: "仅 ICPC",
        contestIds: allContestIds.filter((contestId) => contestId.startsWith("icpc")),
      },
      {
        text: "仅 CCPC",
        contestIds: allContestIds.filter((contestId) => contestId.startsWith("ccpc")),
      },
    );
  }
  const legendActions = node("span", { className: "problem-legend-actions" },
    quickSelections.map(({ text, contestIds }) => node("button", {
      className: "problem-legend-action",
      type: "button",
      text,
      disabled: contestIds.length === selectedIds.length
        && contestIds.every((contestId) => state.problemSelectedContestIds.has(contestId)),
      onclick: () => {
        state.problemSelectedContestIds = new Set(contestIds);
        applyProblemRatingState();
      },
    })),
  );
  legend.append(legendActions);
  state.problemSeries.contests.forEach((contest, contestIndex) => {
    const selected = state.problemSelectedContestIds.has(contest.id);
    const color = problemCurveColor(contestIndex);
    const legendButton = node("button", {
      className: `problem-legend-item${selected ? "" : " is-unselected"}`,
      type: "button",
      title: contest.title,
      "aria-pressed": String(selected),
      "data-curve-id": contest.id,
    }, [
      node("span", { className: "problem-legend-swatch", "aria-hidden": "true" }),
      node("span", { text: shortContestTitle(contest, contestIndex) }),
    ]);
    legendButton.querySelector(".problem-legend-swatch").style.backgroundColor = color;
    legendButton.addEventListener("click", () => {
      if (selected) state.problemSelectedContestIds.delete(contest.id);
      else state.problemSelectedContestIds.add(contest.id);
      applyProblemRatingState();
    });
    if (selected) {
      const emphasize = () => emphasizeProblemCurve(contest.id);
      legendButton.addEventListener("mouseenter", emphasize);
      legendButton.addEventListener("focus", emphasize);
      legendButton.addEventListener("mouseleave", () => emphasizeProblemCurve());
      legendButton.addEventListener("blur", () => emphasizeProblemCurve());
    }
    legend.append(legendButton);
  });

  if (!curves.length) {
    figure.append(
      node("div", { className: "problem-chart-empty" }, [
        node("p", { className: "empty", text: "请选择至少一场比赛以显示难度曲线。" }),
      ]),
      legend,
    );
    elements.problemChart.replaceChildren(figure);
    return;
  }

  const allRatings = curves.flatMap(({ points }) => points.map(({ problem }) => problem.rating));
  const rawMin = Math.min(...allRatings);
  const rawMax = Math.max(...allRatings);
  const min = Math.floor((rawMin - 100) / 100) * 100;
  const max = Math.max(min + 100, Math.ceil((rawMax + 100) / 100) * 100);
  const maxSlots = Math.max(...curves.map(({ slotCount }) => slotCount));
  const left = 62, right = 28, top = 28, bottom = 54, height = 410;
  const width = Math.max(320, Math.floor(elements.problemChart.clientWidth || 900));
  const slotWidth = (width - left - right) / maxSlots;
  const x = (difficultyIndex) => left + (difficultyIndex + .5) * slotWidth;
  const y = (rating) => top + (max - rating) * (height - top - bottom) / (max - min);

  const stage = node("div", { className: "problem-chart-stage" });
  const svg = svgNode("svg", {
    class: "problem-rating-chart",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": `${state.problemSeries.title}题目难度曲线`,
    "aria-describedby": "problem-chart-description",
  });
  const description = svgNode("desc", { id: "problem-chart-description" });
  description.textContent = "每场比赛的题目按预测 Rating 从易到难排列，横向长度与题目数量成正比。";
  svg.append(description);

  for (let tick = 0; tick <= 5; tick += 1) {
    const value = Math.round((min + (max - min) * tick / 5) / 100) * 100;
    const gridY = y(value);
    svg.append(svgNode("line", {
      class: "chart-grid",
      x1: left,
      x2: width - right,
      y1: gridY,
      y2: gridY,
    }));
    const label = svgNode("text", {
      class: "chart-axis",
      x: left - 9,
      y: gridY + 4,
      "text-anchor": "end",
    });
    label.textContent = String(value);
    svg.append(label);
  }

  const tooltip = node("div", {
    className: "chart-tooltip problem-chart-tooltip",
    hidden: true,
    role: "status",
  });
  curves.forEach((curve) => {
    const color = problemCurveColor(curve.contestIndex);
    const screenPoints = curve.points.map(({ problem, ...point }) => ({
      ...point,
      problem,
      x: x(point.difficultyIndex),
      y: y(problem.rating),
    }));
    const path = svgNode("path", {
      class: "problem-curve-line",
      d: monotoneCubicPath(screenPoints),
      stroke: color,
      tabindex: 0,
      role: "img",
      "aria-label": `${curve.contest.title}，${curve.slotCount} 道题`,
      "data-curve-id": curve.contest.id,
    });
    const emphasize = () => emphasizeProblemCurve(curve.contest.id);
    const clearEmphasis = () => emphasizeProblemCurve();
    const positionCurveTooltip = (event) => {
      const middle = screenPoints[Math.floor(screenPoints.length / 2)];
      if (event.type === "mouseenter" || event.type === "mousemove") {
        const bounds = stage.getBoundingClientRect();
        tooltip.style.left = `${Math.min(width - 220, Math.max(4, event.clientX - bounds.left + 10))}px`;
        tooltip.style.top = `${Math.max(4, event.clientY - bounds.top - 46)}px`;
      } else {
        tooltip.style.left = `${Math.min(width - 220, middle.x + 10)}px`;
        tooltip.style.top = `${Math.max(4, middle.y - 48)}px`;
      }
    };
    const showCurve = (event) => {
      emphasize();
      tooltip.hidden = false;
      tooltip.replaceChildren(node("strong", { text: curve.contest.title }));
      positionCurveTooltip(event);
    };
    const hideCurve = () => {
      tooltip.hidden = true;
      clearEmphasis();
    };
    const hoverPath = svgNode("path", {
      class: "problem-curve-hover-target",
      d: monotoneCubicPath(screenPoints),
      "aria-hidden": "true",
      "data-curve-id": curve.contest.id,
    });
    path.addEventListener("focus", showCurve);
    path.addEventListener("blur", hideCurve);
    hoverPath.addEventListener("mouseenter", showCurve);
    hoverPath.addEventListener("mousemove", positionCurveTooltip);
    hoverPath.addEventListener("mouseleave", hideCurve);
    svg.append(path, hoverPath);

    screenPoints.forEach((point) => {
      const dot = svgNode("circle", {
        class: "problem-curve-point",
        cx: point.x,
        cy: point.y,
        r: 3.5,
        fill: color,
        "data-curve-id": curve.contest.id,
      });
      const hit = svgNode("circle", {
        class: "problem-curve-hit",
        cx: point.x,
        cy: point.y,
        r: 11,
        tabindex: 0,
        role: "img",
        "aria-label": `${curve.contest.title}，${point.problem.index}${point.problem.name ? ` ${point.problem.name}` : ""}，Rating ${point.problem.rating}`,
        "data-curve-id": curve.contest.id,
      });
      const show = () => {
        emphasize();
        tooltip.hidden = false;
        tooltip.replaceChildren(
          node("strong", { text: `${curve.contest.title} · ${point.problem.index}` }),
          ...(point.problem.name ? [node("span", { text: point.problem.name })] : []),
          node("span", {}, [document.createTextNode("Rating "), ratingNode(point.problem.rating)]),
        );
        tooltip.style.left = `${Math.min(width - 220, point.x + 10)}px`;
        tooltip.style.top = `${Math.max(4, point.y - 72)}px`;
      };
      const hide = () => {
        tooltip.hidden = true;
        clearEmphasis();
      };
      hit.addEventListener("mouseenter", show);
      hit.addEventListener("focus", show);
      hit.addEventListener("mouseleave", hide);
      hit.addEventListener("blur", hide);
      svg.append(dot, hit);
    });

  });

  stage.append(svg, tooltip);
  figure.append(
    stage,
    legend,
    node("figcaption", {
      className: "chart-note",
      text: "圆点为真实题目预测值；平滑线仅连接相邻题目，不表示题目之间存在额外预测。每场曲线的横向长度与题目数量成正比。",
    }),
  );
  elements.problemChart.replaceChildren(figure);
}

function scheduleProblemChart() {
  if (state.problemChartFrame) cancelAnimationFrame(state.problemChartFrame);
  state.problemChartFrame = requestAnimationFrame(() => {
    state.problemChartFrame = 0;
    if (state.view === "problem-rating" && !elements.problemRatingView.hidden) renderProblemChart();
  });
}

function applyProblemRatingState({ updateUrl = true } = {}) {
  if (!state.problemSeries) return;
  const selectedIds = state.problemSeries.contests
    .filter(({ id }) => state.problemSelectedContestIds.has(id))
    .map(({ id }) => id);
  const rows = sortProblemRows(
    flattenProblemRatings(state.problemSeries, selectedIds),
    state.problemSort,
    state.problemOrder,
  );
  elements.problemResultCount.textContent = `${rows.length.toLocaleString("zh-CN")} 道题 · ${selectedIds.length} / ${state.problemSeries.contests.length} 场`;
  elements.problemRatingSummary.textContent = `${state.problemSeries.contests.length} 场比赛 · ${state.problemSeries.contests.reduce((total, contest) => total + contest.problems.length, 0)} 道题`;
  renderProblemChart();
  renderProblemTable(rows, problemSeriesHasNames(state.problemSeries));
  if (updateUrl) setUrl();
}

async function showProblemRating(query = {}, updateUrl = true) {
  if (!state.problemAvailableSeries.has(state.seriesId)) return showSeries();
  state.view = "problem-rating";
  state.contestId = "";
  state.competitorId = "";
  updateSeriesMode();
  elements.participantControls.hidden = true;
  elements.seriesView.hidden = true;
  elements.detailView.hidden = true;
  elements.problemRatingView.hidden = true;
  elements.previewView.hidden = true;
  elements.reviewView.hidden = true;
  elements.status.hidden = false;
  elements.status.textContent = "正在加载题目 Rating…";
  const loaded = await problemRatingStore.getSeries(state.seriesId);
  const canonicalContestIds = state.series.contests.map(({ id }) => id);
  const problemContestIds = loaded.series.contests.map(({ id }) => id);
  if (canonicalContestIds.length !== problemContestIds.length
      || canonicalContestIds.some((id, index) => id !== problemContestIds[index])) {
    throw new TypeError(`problem rating series ${state.seriesId}: contest order does not match participant series`);
  }
  state.problemSeries = loaded.series;
  const available = new Set(problemContestIds);
  state.problemSelectedContestIds = query.selectedContestIds === null
    || query.selectedContestIds === undefined
    ? new Set(problemContestIds)
    : new Set(query.selectedContestIds.filter((id) => available.has(id)));
  state.problemSort = query.sort === "rating" ? "rating" : "contest";
  state.problemOrder = query.order === "desc" ? "desc" : "asc";
  elements.problemRatingTitle.textContent = state.problemSeries.title;
  elements.status.hidden = true;
  elements.problemRatingView.hidden = false;
  applyProblemRatingState({ updateUrl: false });
  if (updateUrl) setUrl("push");
  else setUrl();
}

function ratingChart(competitor) {
  const points = ratingTimeline(competitor, state.series.contests, state.series.initialRating);
  const width = 760, height = 330, left = 54, right = 22, top = 24, bottom = 56;
  const ratings = points.map((point) => point.rating);
  const rawMin = Math.min(...ratings), rawMax = Math.max(...ratings);
  const pad = Math.max(50, Math.ceil((rawMax - rawMin) * .12));
  const min = Math.floor((rawMin - pad) / 50) * 50;
  const max = Math.ceil((rawMax + pad) / 50) * 50 || min + 100;
  const x = (index) => left + (points.length === 1 ? (width - left - right) / 2 : index * (width - left - right) / (points.length - 1));
  const y = (rating) => top + (max - rating) * (height - top - bottom) / (max - min);
  const figure = node("figure");
  const wrap = node("div", { className: "chart-wrap" });
  const svg = svgNode("svg", { class: "rating-chart", viewBox: `0 0 ${width} ${height}`, role: "img", "aria-labelledby": "chart-title chart-desc" });
  const title = svgNode("title", { id: "chart-title" }); title.textContent = `${competitor.member} 的系列 Rating 曲线`;
  const desc = svgNode("desc", { id: "chart-desc" }); desc.textContent = `覆盖系列全部 ${points.length} 场比赛，实际参赛显示标记，未参赛时延续当时 Rating。`;
  svg.append(title, desc);
  for (let i = 0; i <= 4; i += 1) {
    const value = Math.round((min + (max - min) * i / 4) / 10) * 10;
    const gridY = y(value);
    svg.append(svgNode("line", { class: "chart-grid", x1: left, x2: width - right, y1: gridY, y2: gridY }));
    const label = svgNode("text", { class: "chart-axis", x: left - 9, y: gridY + 4, "text-anchor": "end" }); label.textContent = String(value); svg.append(label);
  }
  for (let index = 1; index < points.length; index += 1) {
    const tier = ratingTier(points[index].rating);
    svg.append(svgNode("line", {
      class: "chart-line",
      x1: x(index - 1), y1: y(points[index - 1].rating),
      x2: x(index), y2: y(points[index].rating),
      stroke: tier.color,
    }));
  }
  const focus = svgNode("line", { class: "chart-focus", x1: 0, x2: 0, y1: top, y2: height - bottom, visibility: "hidden" });
  svg.append(focus);
  const tooltip = node("div", { className: "chart-tooltip", hidden: true, role: "status" });
  points.forEach((point, index) => {
    const participation = point.participation;
    if (point.participated) {
      const tier = ratingTier(point.rating);
      svg.append(svgNode("circle", { class: "chart-dot", cx: x(index), cy: y(point.rating), r: 4, stroke: tier.color }));
    }
    const detail = participation
      ? `#${participation.contestRank}，${participation.before} → ${participation.after} (${formatDelta(participation.delta)})`
      : "未参赛";
    const hit = svgNode("rect", {
      class: "chart-hit",
      x: index === 0 ? left : (x(index - 1) + x(index)) / 2,
      y: top,
      width: index === points.length - 1 ? width - right - x(index) + (index ? (x(index) - x(index - 1)) / 2 : 24) : (x(index + 1) - x(index - 1 >= 0 ? index - 1 : index)) / 2,
      height: height - top - bottom,
      tabindex: 0,
      role: "img",
      "aria-label": `${point.contest.title}，${detail}`,
    });
    const show = () => {
      focus.setAttribute("x1", x(index)); focus.setAttribute("x2", x(index)); focus.setAttribute("visibility", "visible");
      tooltip.hidden = false;
      if (participation) {
        tooltip.replaceChildren(
          node("span", { text: `${point.contest.title} #${participation.contestRank}，` }),
          ratingNode(participation.before),
          document.createTextNode(" → "),
          ratingNode(participation.after),
          document.createTextNode(" "),
          deltaNode(participation.delta),
        );
      } else {
        tooltip.textContent = `${point.contest.title} · 未参赛`;
      }
      tooltip.style.left = `${Math.min(78, Math.max(4, x(index) / width * 100))}%`;
      tooltip.style.top = `${Math.max(4, y(point.rating) / height * 100 - 12)}%`;
    };
    const hide = () => { focus.setAttribute("visibility", "hidden"); tooltip.hidden = true; };
    hit.addEventListener("mouseenter", show); hit.addEventListener("focus", show);
    hit.addEventListener("mouseleave", hide); hit.addEventListener("blur", hide);
    svg.append(hit);
    if (index === 0 || index === points.length - 1 || index % 3 === 0) {
      const label = svgNode("text", { class: "chart-axis", x: x(index), y: height - bottom + 22, "text-anchor": "middle" });
      label.textContent = String(point.contestIndex + 1); svg.append(label);
    }
  });
  wrap.append(svg, tooltip);
  figure.append(wrap, node("figcaption", { className: "chart-note", text: "横轴为系列比赛序号；实际参赛显示圆点，未参赛区间延续当时 Rating。悬停或聚焦查看详情。" }));
  return figure;
}

function participationTable(competitor) {
  const head = node("tr");
  ["比赛", "比赛排名", "赛前", "赛后", "变化"].forEach((label) => head.append(node("th", { scope: "col", text: label })));
  const body = node("tbody");
  competitor.participations.forEach((participation) => {
    const contest = state.series.contests[participation.contestIndex];
    const contestButton = node("button", { className: "link-button", type: "button", text: contest.title });
    contestButton.addEventListener("click", () => openContest(contest.id));
    const row = node("tr");
    row.append(node("td", {}, [contestButton]));
    row.append(node("td", { text: String(participation.contestRank) }));
    row.append(node("td", {}, [ratingNode(participation.before)]));
    row.append(node("td", {}, [ratingNode(participation.after)]));
    row.append(node("td", { className: deltaClass(participation.delta), text: formatDelta(participation.delta) }));
    body.append(row);
  });
  return node("div", { className: "compact-table-wrap", tabIndex: 0 }, [node("table", { className: "data-table compact-table" }, [node("thead", {}, [head]), body])]);
}

function openCompetitor(competitorId, updateUrl = true) {
  const competitor = state.index.competitorById.get(competitorId);
  if (!competitor) return showSeries();
  state.view = "participants";
  state.competitorId = competitor.id;
  state.contestId = "";
  if (updateUrl) setUrl("push");
  elements.seriesView.hidden = true;
  elements.problemRatingView.hidden = true;
  elements.previewView.hidden = true;
  elements.reviewView.hidden = true;
  elements.participantControls.hidden = false;
  elements.detailView.hidden = false;
  updateSeriesMode();
  const heading = node("div", { className: "detail-header" }, [
    node("div", {}, [
      node("p", { className: "eyebrow", text: "PARTICIPANT" }),
      node("h2", { id: "detail-title", text: competitor.member, tabIndex: -1 }),
      node("p", { className: "detail-meta" }, [
        ...(competitor.school ? [node("span", { text: competitor.school })] : []),
        node("span", { text: `系列排名 #${competitor.rank}` }),
        node("span", {}, [document.createTextNode("最终 "), ratingNode(competitor.finalRating)]),
        node("span", { text: `${competitor.contestsParticipated} 次参赛` }),
      ]),
    ]), backButton(),
  ]);
  const chartPanel = node("section", { className: "panel", "aria-labelledby": "curve-heading" }, [node("h3", { id: "curve-heading", text: "Rating 曲线" }), ratingChart(competitor)]);
  const tablePanel = node("section", { className: "panel", "aria-labelledby": "participation-heading" }, [node("h3", { id: "participation-heading", text: "参赛记录" }), participationTable(competitor)]);
  elements.detailView.replaceChildren(heading, node("div", { className: "detail-grid" }, [chartPanel, tablePanel]));
  heading.querySelector("h2").focus();
}

function updateSeriesNavigation() {
  for (const button of elements.seriesList.querySelectorAll(".series-link")) {
    const active = button.dataset.seriesId === state.seriesId;
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
}

async function loadSeries(seriesId, queryState = {}) {
  const loadVersion = ++seriesLoadVersion;
  state.view = "loading";
  elements.similarityView.hidden = true;
  state.similarTo = queryState.similarTo ?? "";
  state.similarityPicker = null;
  elements.qualificationView.hidden = true;
  state.qualification = null;
  state.ccpcfQualification = null;
  elements.status.hidden = false;
  elements.status.textContent = "正在加载数据…";
  elements.seriesView.hidden = true;
  elements.problemRatingView.hidden = true;
  elements.previewView.hidden = true;
  elements.reviewView.hidden = true;
  elements.detailView.hidden = true;
  const entry = state.siteIndex.series.find((item) => item.id === seriesId);
  if (!entry) throw new Error(`Unknown series: ${seriesId}`);
  const [loaded, previews, regionalCutoffs] = await Promise.all([
    entry.path ? store.getSeries(seriesId) : null,
    entry.previewPath || entry.previews ? previewStore.getPreviews(entry) : [],
    previewStore.getRegionalCutoffs(entry),
  ]);
  if (loadVersion !== seriesLoadVersion) return;
  state.seriesId = entry.id;
  state.seriesEntry = entry;
  state.series = loaded?.series ?? null;
  state.index = loaded?.index ?? null;
  state.previews = previews;
  state.regionalCutoffs = regionalCutoffs;
  state.review = null;
  state.reviewContest = null;
  state.reviewAnalysis = null;
  state.reviewMetric = queryState.reviewMetric ?? "power";
  state.reviewSort = queryState.reviewSort ?? "actualRank";
  state.reviewOrder = queryState.reviewOrder ?? "asc";
  const preview = selectPreviewContest(previews, queryState.previewContest, previewPreference());
  state.preview = preview;
  state.previewContestId = preview?.id ?? null;
  state.previewPower = preview
    ? buildPreviewPower(preview.teams, preview.metricSources.map(({ id }) => id), previewPowerMetricIds(preview))
    : new Map();
  state.previewRanks = preview
    ? buildPreviewRanks(preview.teams, preview.metricSources.map(({ id }) => id))
    : new Map();
  state.problemSeries = null;
  state.problemSelectedContestIds = new Set();
  updateSeriesNavigation();
  state.query = queryState.query ?? state.query;
  const requestedSchools = queryState.schools ?? state.schools;
  const showRequestedPreview = queryState.view === "preview" && state.preview;
  state.availableSchools = showRequestedPreview || (queryState.view === "review" && state.preview) || !state.series
    ? listPreviewSchools(state.preview.teams)
    : listSchools(state.series.competitors);
  const available = new Set(state.availableSchools);
  state.schools = requestedSchools.filter((school) => available.has(school));
  const previewSorts = new Set([
    "school", "name", "members", "power", "medals",
    ...(state.preview?.onlineContests ? ["onlineRanks"] : []),
    ...(state.preview?.metricSources.map(({ id }) => id) ?? []),
  ]);
  state.previewSort = previewSorts.has(queryState.previewSort) ? queryState.previewSort : "power";
  state.previewTeamType = queryState.previewTeamType || "all";
  state.previewOrder = queryState.previewOrder === "asc" ? "asc" : "desc";
  elements.searchInput.value = state.query;
  renderSchoolControls();
  updateSeriesMode();
  if (queryState.view === "similarity" && supportsSimilarity(entry)) {
    await showSimilarity();
  } else if (["wf", "ecf", "ccpcf"].includes(queryState.view) && (queryState.view === "ccpcf" ? entry.ccpcfQualificationPath : entry.qualificationPath)) {
    await showQualification(queryState.view);
  } else if (queryState.view === "review" && entry.reviewPath) {
    await showReview(queryState);
  } else if (showRequestedPreview || !state.series) {
    elements.status.hidden = true;
    showPreview();
  } else if (queryState.view === "problem-rating" && state.problemAvailableSeries.has(state.seriesId)) {
    await showProblemRating(queryState, false);
  } else {
    elements.status.hidden = true;
    if (queryState.competitor && state.index.competitorById.has(queryState.competitor)) {
      openCompetitor(queryState.competitor, false);
    } else if (queryState.contest
        && state.series.contests.some((contest) => contest.id === queryState.contest)) {
      openContest(queryState.contest, false);
    } else {
      showSeries();
    }
  }
  setUrl();
}

async function initialize() {
  const index = await store.getIndex();
  state.siteIndex = index;
  try {
    const problemIndex = await problemRatingStore.getIndex();
    state.problemAvailableSeries = new Set(problemIndex.series.map(({ id }) => id));
  } catch (error) {
    console.error("Unable to load problem rating index", error);
    state.problemAvailableSeries = new Set();
  }
  const query = {
    ...readQueryState(location.href),
    ...readProblemRatingQuery(location.href),
    ...readPreviewQuery(location.href),
    ...readReviewQuery(location.href),
    ...readSimilarityQuery(location.href),
  };
  if (["preview", "review", "wf", "ecf", "ccpcf"].includes(new URL(location.href).searchParams.get("view"))) query.view = new URL(location.href).searchParams.get("view");
  for (const entry of index.series) {
    const button = node("button", {
      type: "button",
      className: "series-link",
      text: entry.title,
    });
    button.dataset.seriesId = entry.id;
    button.addEventListener("click", () => {
      if (entry.id === state.seriesId) openSeriesHome();
      else {
        let queryState = {};
        if (state.view === "problem-rating" && state.problemAvailableSeries.has(entry.id)) {
          queryState = { view: "problem-rating", selectedContestIds: null };
        } else if (!entry.path && (entry.previewPath || entry.previews)) {
          queryState = { view: "preview" };
        }
        loadSeries(entry.id, queryState).catch(showError);
      }
    });
    elements.seriesList.append(button);
  }
  const seriesId = index.series.some((entry) => entry.id === query.series) ? query.series : index.defaultSeriesId;
  await loadSeries(seriesId, query);
}

function filterSimilarity() {
  const picker = state.similarityPicker;
  const found = searchCompetitors(picker.people, state.query, state.schools);
  elements.resultCount.textContent = `${found.length.toLocaleString("zh-CN")} 位参赛者`;
  elements.clearSearchButton.disabled = !state.query && !state.schools.length;
  picker.showPicks(found);
}

async function showSimilarity(updateUrl = false) {
  const entry = state.seriesEntry;
  if (!supportsSimilarity(entry) || state.view === "similarity") return;
  const version = seriesLoadVersion;
  state.view = "similarity";
  state.contestId = "";
  state.competitorId = "";
  updateSeriesMode();
  for (const view of [elements.seriesView, elements.previewView, elements.reviewView,
    elements.problemRatingView, elements.detailView, elements.participantControls, elements.status]) view.hidden = true;
  if (!state.index.competitorById.has(state.similarTo)) state.similarTo = "";
  elements.similarityView.hidden = false;
  const results = elements.similarityView.querySelector("#sim-results");
  elements.similarityView.querySelector("#sim-picks").hidden = true;
  results.hidden = false;
  results.textContent = "正在加载赛果…";
  const isCurrent = () => version === seriesLoadVersion && state.view === "similarity";
  let review = state.review;
  try {
    review ??= await reviewStore.getSeries(entry, state.previews);
  } catch (error) {
    if (isCurrent()) throw error;
    return;
  }
  if (!isCurrent()) return;
  const data = buildSimilarityData(state.series, review, state.previews);
  data.contests = data.contests.map(c => ({ ...c, label: previewShortTitle(c.preview) }));
  state.similarityPicker = renderSimilarity(elements.similarityView, state.index, data, id => {
    state.similarTo = id;
    setUrl("push");
  });
  state.availableSchools = listSchools(state.similarityPicker.people);
  state.schools = state.schools.filter(school => state.availableSchools.includes(school));
  elements.searchLabelText.textContent = "搜索参赛者或学校";
  elements.searchInput.placeholder = "输入参赛者名称或学校";
  elements.searchInput.value = state.query;
  elements.participantControls.hidden = false;
  renderSchoolControls();
  filterSimilarity();
  if (state.similarTo) state.similarityPicker.showResult(state.index.competitorById.get(state.similarTo));
  if (updateUrl) setUrl("push");
}

elements.similarityTab.addEventListener("click", () => showSimilarity(true).catch(showError));

async function showQualification(mode, updateUrl = false) {
  const entry = state.seriesEntry;
  if (!(mode === "ccpcf" ? entry?.ccpcfQualificationPath : entry?.qualificationPath)) return showSeries();
  state.view = mode;
  state.contestId = "";
  state.competitorId = "";
  updateSeriesMode();
  for (const view of [elements.seriesView, elements.previewView, elements.reviewView,
    elements.problemRatingView, elements.detailView, elements.participantControls, elements.qualificationView]) view.hidden = true;
  elements.status.hidden = false;
  elements.status.textContent = "正在加载名额盘点…";
  if (updateUrl) setUrl("push");
  const cacheKey = mode === "ccpcf" ? "ccpcfQualification" : "qualification";
  const data = state[cacheKey] ?? await loadQualification(entry, INDEX_URL, mode);
  if (state.seriesEntry !== entry || state.view !== mode) return;
  state[cacheKey] = data;
  renderQualification(elements.qualificationView, data, mode, state.previews);
  elements.status.hidden = true;
  elements.qualificationView.hidden = false;
}

elements.wfTab.addEventListener("click", () => showQualification("wf", true).catch(showError));
elements.ecfTab.addEventListener("click", () => showQualification("ecf", true).catch(showError));
elements.ccpcfTab.addEventListener("click", () => showQualification("ccpcf", true).catch(showError));

elements.searchInput.addEventListener("input", () => applySearch());
elements.searchInput.addEventListener("keydown", event => {
  if (state.view !== "similarity" || event.isComposing || event.key !== "Enter") return;
  elements.similarityView.querySelector("#sim-picks:not([hidden]) .sim-pick")?.click();
});
document.querySelector('#preview-team-filter').addEventListener('click', event => {
  const button = event.target.closest('button[data-team-type]');
  if (!button || button.dataset.teamType === state.previewTeamType) return;
  state.previewTeamType = button.dataset.teamType;
  applySearch({ updateUrl: false });
  setUrl('push');
});
elements.clearSearchButton.addEventListener("click", () => {
  elements.searchInput.value = "";
  elements.schoolFilterSearch.value = "";
  state.query = "";
  state.schools = [];
  setSchoolMenu(false);
  renderSchoolControls();
  applySearch();
  elements.searchInput.focus();
});
elements.schoolFilterButton.addEventListener("click", () => {
  setSchoolMenu(elements.schoolFilterMenu.hidden);
});
elements.schoolFilterSearch.addEventListener("input", renderSchoolOptions);
elements.schoolFilter.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !elements.schoolFilterMenu.hidden) {
    setSchoolMenu(false);
    elements.schoolFilterButton.focus();
  }
});
document.addEventListener("click", (event) => {
  // Selecting a school replaces the clicked option before the event bubbles here.
  if (!event.composedPath().includes(elements.schoolFilter)) setSchoolMenu(false);
});
elements.participantRatingTab.addEventListener("click", openSeriesHome);
elements.problemRatingTab.addEventListener("click", () => {
  showProblemRating({ selectedContestIds: null }, true).catch(showError);
});
elements.previewTab.addEventListener("click", () => {
  if (state.view === "preview") return;
  choosePreview(state.previewContestId);
  showPreview(true);
});
elements.previewNavigation.addEventListener("click", event => {
  const target = event.target.closest("[data-preview-id]");
  if (!target || !elements.previewNavigation.contains(target)) return;
  if (target.dataset.previewId === state.preview.id) return;
  choosePreview(target.dataset.previewId);
  previewPreference(state.preview.id);
  elements.previewScroll.scrollTop = 0;
  showPreview(true);
});
elements.reviewTab.addEventListener("click", () => {
  if (state.view !== "review") showReview({}, true).catch(showError);
});
elements.reviewNavigation.addEventListener("click", event => {
  const id = event.target.closest("[data-review-id]")?.dataset.reviewId;
  if (id && id !== state.reviewContest.id) showReview({ reviewContest: id }, true).catch(showError);
});
elements.reviewScroll.addEventListener("scroll", scheduleReviewRows, { passive: true });
new ResizeObserver(scheduleReviewRows).observe(elements.reviewScroll);
elements.problemContestSort.addEventListener("click", () => setProblemSort("contest"));
elements.problemRatingSort.addEventListener("click", () => setProblemSort("rating"));
elements.seriesScroll.addEventListener("scroll", scheduleSeriesRows, { passive: true });
elements.previewScroll.addEventListener("scroll", schedulePreviewRows, { passive: true });
new ResizeObserver(schedulePreviewRows).observe(elements.previewScroll);
window.addEventListener("resize", () => {
  scheduleSeriesRows();
  scheduleProblemChart();
  schedulePreviewRows();
  scheduleReviewRows();
});
window.addEventListener("popstate", () => {
  const query = {
    ...readQueryState(location.href), ...readProblemRatingQuery(location.href),
    ...readPreviewQuery(location.href), ...readReviewQuery(location.href),
    ...readSimilarityQuery(location.href),
  };
  const view = new URL(location.href).searchParams.get("view");
  if (["preview", "review", "wf", "ecf", "ccpcf"].includes(view)) query.view = view;
  const seriesId = state.siteIndex.series.some(entry => entry.id === query.series)
    ? query.series : state.siteIndex.defaultSeriesId;
  loadSeries(seriesId, query).catch(showError);
});

initialize().catch(showError);
