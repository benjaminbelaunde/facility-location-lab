// Use the solver's unrounded weights and assignments for all summaries.
const planning = (() => {
  function firstMeeting(rows, target) {
    return rows.findIndex(row => row.coverage + 1e-12 >= target / 100);
  }

  function byFacility(row, profile, config) {
    const stats = new Map(row.chosen.map(i => [i, {mass:0, covered:0, travel:0}]));
    for (const {i, assigned, d} of row.records) {
      if (assigned < 0 || !Number.isFinite(d)) continue;
      const site = stats.get(assigned);
      const weight = profile.mass[i];
      site.mass += weight;
      site.travel += weight * d;
      if (d <= config.threshold) site.covered += weight;
    }
    const total = profile.totals[config.measure];
    return Array.from(stats, ([index, site]) => {
      const share = site.mass / profile.total;
      return {
        index, share,
        assigned: ["study","mix"].includes(config.measure) ? null : total * share,
        mean: site.mass ? site.travel / site.mass : null,
        coverage: site.mass ? site.covered / site.mass : null,
      };
    });
  }
  return {firstMeeting, byFacility};
})();
if (typeof module !== "undefined") module.exports = planning;
