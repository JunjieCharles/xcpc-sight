import fs from "node:fs";

// Recreate the November 19 forecast from frozen preview members and the matching
// normalized identities. The simulation uses no Xiamen ranks or scores.
export function xiamenForecastFixture() {
  const read = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
  const snapshot = read("../../static/data/qualification/ccpcf-2026-2027.json");
  const preview = read("../../static/data/previews/ccpc-2026-xiamen.json");
  const station = snapshot.stations.at(-1);
  const rosterKey = names => JSON.stringify([...names].sort());
  const identities = new Map(station.teams.map(team => [rosterKey(team.members),
    { schoolKey: team.schoolKey, memberKeys: team.memberKeys }]));
  const official = preview.teams.filter(team => !team.excluded);
  station.previewIdentities = Object.fromEntries(official.map(team => [
    team.id, identities.get(rosterKey(team.members.map(member => member.name))),
  ]));
  station.previewId = preview.id;
  station.status = "pending";
  station.teams = [];
  delete station.officialCount;
  delete station.effectiveCount;
  snapshot.asOf = "2026-11-19";
  return { snapshot, preview };
}
