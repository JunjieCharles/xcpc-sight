import { buildPreviewPower, buildPreviewRanks, previewPowerDimensions, previewPowerMetricIds, sortPreviewTeams } from "./preview.mjs?v=20261207-123";

export const forecastOutlooks = {
  displaced: { legend: "按前瞻本队将被挤出", badge: "待定出线" },
  safe: { legend: "任意顺序本队均出线", badge: "确定出线" },
  uncertain: { legend: "按前瞻本队出线，仍有风险", badge: "待定出线" },
};

function forecastTeams(station, preview, metric) {
  const metricIds = preview.metricSources.map(s => s.id);
  const power = metric === "power" ? buildPreviewPower(preview.teams, metricIds, previewPowerMetricIds(preview)) : null;
  const ranks = power ? null : buildPreviewRanks(preview.teams, metricIds);
  const official = sortPreviewTeams(preview.teams.filter(t => !t.excluded), metric, "desc", power);
  const identities = station.previewIdentities;
  if (!identities || Object.keys(identities).length !== official.length) throw new Error(`${station.id}: 前瞻身份名单不匹配`);
  return official.map(team => {
    const identity = identities[team.id];
    const members = team.members.map(m => m.name);
    if (!identity?.schoolKey || !Array.isArray(identity.memberKeys) || identity.memberKeys.length !== members.length
      || !identity.memberKeys.every(k => typeof k === "string" && k.length) || new Set(identity.memberKeys).size !== members.length) {
      throw new Error(`${station.id}/${team.id}: 缺少有效的前瞻选手身份`);
    }
    const row = ranks?.get(team.id);
    const rank = power ? power.get(team.id).rank : row.ratings[metric] ?? row[metric] ?? null;
    return { key: team.id, school: team.school, name: team.name, members, ...identity,
      identityComplete: members.length === 3, rank, forecast: true };
  });
}

// Fill the display entries of pending station copies; official results stay in teams.
export function applyStationForecasts(stations, previews, metric) {
  const forecasts = new Map();
  if (previews) for (const station of stations.filter(s => s.status === "pending" && s.previewId)) {
    const preview = previews.find(p => p.id === station.previewId);
    if (!preview) throw new Error(`${station.id}: 找不到前瞻 ${station.previewId}`);
    forecasts.set(station, preview);
  }
  const dimensions = [...forecasts.values()].map(previewPowerDimensions);
  const forecastMetrics = dimensions.length ? [{ id: "power", title: "综合战力" },
    ...dimensions[0].filter(({ id }) => dimensions.every(options => options.some(option => option.id === id)))] : [];
  const forecastMetric = forecastMetrics.find(option => option.id === metric);
  for (const [station, preview] of forecasts) {
    if (!forecastMetric) throw new RangeError(`未知的前瞻排名指标：${metric}`);
    station.entries = forecastTeams(station, preview, metric);
    station.previewDate = preview.snapshotDate;
  }
  return { forecasts, forecastMetrics, forecastMetric };
}
