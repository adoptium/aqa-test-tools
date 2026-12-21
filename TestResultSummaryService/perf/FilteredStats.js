/**
 * Apply user-curated statistics to the metrics of one aggregateInfo entry.
 *
 * Excluding a run applies to a whole iteration, so every metric is saved with the
 * same disabledIterations but with its own filteredStatValues, recalculated from
 * that metric's own enabled values.
 *
 * @param {Array} metrics - aggregateInfo[i].metrics
 * @param {Object} statsByMetric - { [metricName]: { mean, max, min, median, std, CI } }
 * @param {Array<number>} disabledIterations - indexes of the excluded iterations
 * @returns {{ metrics: Array, matched: number }} the updated metrics and how many
 *     metrics had stats. A metric without an entry in statsByMetric is left unchanged.
 */
function applyFilteredStats(metrics, statsByMetric, disabledIterations = []) {
    let matched = 0;
    const updatedMetrics = metrics.map((metric) => {
        const hasStats =
            statsByMetric &&
            Object.prototype.hasOwnProperty.call(statsByMetric, metric.name);
        if (!hasStats) {
            return metric;
        }
        matched++;
        const { mean, max, min, median, std, CI } = statsByMetric[metric.name];
        return {
            ...metric,
            filteredStatValues: { mean, max, min, median, std, CI },
            disabledIterations,
        };
    });
    return { metrics: updatedMetrics, matched };
}

module.exports = { applyFilteredStats };
