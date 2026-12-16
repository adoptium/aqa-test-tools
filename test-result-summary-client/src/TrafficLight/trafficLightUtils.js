// Shared logic of the Traffic Light page and the Metrics Details page, so both
// pages calculate and colour a score the same way.

export const STATS_SAVED_CHANNEL = 'trss-traffic-light-stats-saved';

// A score above these values is green / yellow. Anything else is red.
const GREEN_ABOVE = 98;
const YELLOW_ABOVE = 90;

const STAT_FIELDS = ['mean', 'max', 'min', 'median', 'std', 'CI'];

// 'liberty_startup-dt10' -> 'liberty_startup', the key used in BenchmarkMetric.
export const getBenchmarkKey = (benchmarkName) => benchmarkName.split('-')[0];

// Whether a higher value of the metric is better. Defaults to true when unknown.
// metricPropsJSON is the response of /api/getBenchmarkMetricProps.
export const getHigherBetter = (metricPropsJSON, benchmarkName, metricName) =>
    metricPropsJSON?.[getBenchmarkKey(benchmarkName)]?.metrics?.[metricName]
        ?.higherbetter ?? true;

// Test score as a percentage of the baseline score, as a string with 2 decimals
// (e.g. "99.50"). The scores are rounded to whole numbers first. Returns null
// when it cannot be calculated.
export const calculatePercentage = (testMean, baselineMean, higherbetter) => {
    const test = Number(Number(testMean).toFixed(0));
    const baseline = Number(Number(baselineMean).toFixed(0));
    const ratio = higherbetter
        ? (test * 100) / baseline
        : (baseline * 100) / test;
    return Number.isFinite(ratio) ? ratio.toFixed(2) : null;
};

// 'green' | 'yellow' | 'red', or 'grey' when there is no percentage.
export const getScoreLevel = (percentage) => {
    if (percentage === null || percentage === undefined) return 'grey';
    const score = Number(percentage);
    if (score > GREEN_ABOVE) return 'green';
    if (score > YELLOW_ABOVE) return 'yellow';
    return 'red';
};

// Statistics a metric is scored with. Saved (filtered) values take precedence.
// CI is returned as a percentage: statValues.CI is a fraction (0.004) while
// filteredStatValues.CI is already a percentage ("0.40").
export const getEffectiveStats = ({ filteredStatValues, statValues }) => {
    if (filteredStatValues) {
        return {
            mean: filteredStatValues.mean,
            CI: Number(filteredStatValues.CI),
        };
    }
    return { mean: statValues.mean, CI: Number(statValues.CI) * 100 };
};

export const formatCI = (ci) => Number(ci).toFixed(2) + '%';

const pickStats = (stats) =>
    STAT_FIELDS.reduce((picked, field) => {
        picked[field] = stats[field];
        return picked;
    }, {});

// Applies saved statistics to Traffic Light table rows, without refetching.
// rows: table rows, { benchmarkName, metricsName, 0: entry, 1: entry, ... }
//       where an entry is { _id, buildType: 'test' | 'baseline', metricsName, ... }
// message: { benchmarkName, updates: [{ id, role, statsByMetric, disabledIterations }] }
// Rows that are not affected are returned as they are.
export const patchSavedStats = (rows, { benchmarkName, updates }) =>
    rows.map((row) => {
        if (row.benchmarkName !== benchmarkName) return row;
        let changed = false;
        const patched = { ...row };
        Object.keys(row).forEach((key) => {
            const entry = row[key];
            if (!entry || typeof entry !== 'object' || !entry.buildType) {
                return;
            }
            const update = updates.find(
                ({ id, role }) => id === entry._id && role === entry.buildType
            );
            const stats = update?.statsByMetric?.[entry.metricsName];
            if (!stats) return;
            patched[key] = {
                ...entry,
                filteredStatValues: pickStats(stats),
                disabledIterations: update.disabledIterations,
            };
            changed = true;
        });
        return changed ? patched : row;
    });

// Tells other open tabs (e.g. the Traffic Light) that statistics were saved.
export const notifyStatsSaved = (message) => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(STATS_SAVED_CHANNEL);
    channel.postMessage(message);
    channel.close();
};

// Calls callback with the message of every notifyStatsSaved. Returns an unsubscribe function.
export const subscribeStatsSaved = (callback) => {
    if (typeof BroadcastChannel === 'undefined') return () => {};
    const channel = new BroadcastChannel(STATS_SAVED_CHANNEL);
    channel.onmessage = (event) => callback(event.data);
    return () => channel.close();
};
