import {
    calculatePercentage,
    formatCI,
    getEffectiveStats,
    getHigherBetter,
    getScoreLevel,
    patchSavedStats,
} from './trafficLightUtils';

describe('calculatePercentage', () => {
    it('is test / baseline when higher is better', () => {
        expect(calculatePercentage('110', '100', true)).toBe('110.00');
    });

    it('is baseline / test when lower is better', () => {
        expect(calculatePercentage('124787', '120900', false)).toBe('96.89');
    });

    it('is the reciprocal of the higher-is-better score for the same data', () => {
        const higher = Number(calculatePercentage('124787', '120900', true));
        const lower = Number(calculatePercentage('124787', '120900', false));
        expect(higher).toBeCloseTo(103.22, 2);
        expect(lower).toBeCloseTo(96.89, 2);
    });

    it('rounds the scores to whole numbers first, like the saved means', () => {
        expect(calculatePercentage(119582.903, 100000, true)).toBe(
            calculatePercentage('119583', '100000', true)
        );
    });

    it('returns null when it cannot be calculated', () => {
        expect(calculatePercentage('5', '0', true)).toBeNull();
        expect(calculatePercentage('0', '0', true)).toBeNull();
        expect(calculatePercentage(undefined, '5', true)).toBeNull();
    });
});

describe('getScoreLevel', () => {
    it.each([
        ['98.01', 'green'],
        ['98.00', 'yellow'],
        ['90.01', 'yellow'],
        ['90.00', 'red'],
        ['50', 'red'],
        [null, 'grey'],
        [undefined, 'grey'],
    ])('%s is %s', (percentage, level) => {
        expect(getScoreLevel(percentage)).toBe(level);
    });
});

describe('getHigherBetter', () => {
    const props = {
        liberty_startup: {
            metrics: {
                Footprint: { higherbetter: false },
                Throughput: { higherbetter: true },
            },
        },
    };

    it('reads the value of the metric, using the benchmark key', () => {
        expect(getHigherBetter(props, 'liberty_startup-dt10', 'Footprint')).toBe(
            false
        );
        expect(getHigherBetter(props, 'liberty_startup', 'Throughput')).toBe(
            true
        );
    });

    it('defaults to true for an unknown benchmark, metric or missing props', () => {
        expect(getHigherBetter(props, 'unknown', 'Footprint')).toBe(true);
        expect(getHigherBetter(props, 'liberty_startup', 'Unknown')).toBe(true);
        expect(getHigherBetter(undefined, 'liberty_startup', 'Footprint')).toBe(
            true
        );
    });
});

describe('getEffectiveStats', () => {
    it('uses saved values, whose CI is already a percentage', () => {
        const stats = getEffectiveStats({
            filteredStatValues: { mean: '100', CI: '0.40' },
            statValues: { mean: 90, CI: 0.004 },
        });
        expect(stats).toEqual({ mean: '100', CI: 0.4 });
    });

    it('falls back to the original values and converts the CI fraction to a percentage', () => {
        const stats = getEffectiveStats({
            statValues: { mean: 90, CI: 0.004 },
        });
        expect(stats.mean).toBe(90);
        expect(stats.CI).toBeCloseTo(0.4, 6);
        expect(formatCI(stats.CI)).toBe('0.40%');
    });
});

describe('patchSavedStats', () => {
    const entry = (_id, buildType, metricsName) => ({
        _id,
        buildType,
        metricsName,
        statValues: { mean: 1 },
    });
    const row = (benchmarkName, metricsName, entries) => ({
        benchmarkName,
        benchmarkVariant: '0',
        metricsName,
        ...entries,
    });
    const stats = (mean) => ({
        mean,
        max: 9,
        min: 1,
        median: mean,
        std: '1.00',
        CI: '2.00',
        extra: 'ignored',
    });

    const rows = () => [
        row('liberty_startup', 'Footprint', {
            0: entry('t1', 'test', 'Footprint'),
            1: entry('b1', 'baseline', 'Footprint'),
        }),
        row('liberty_startup', 'Startup time', {
            0: entry('t1', 'test', 'Startup time'),
            1: entry('b1', 'baseline', 'Startup time'),
        }),
        row('SPECjbb2015', 'max_jOPS', {
            0: entry('t1', 'test', 'max_jOPS'),
        }),
    ];

    const message = {
        benchmarkName: 'liberty_startup',
        updates: [
            {
                id: 't1',
                role: 'test',
                statsByMetric: { Footprint: stats('100'), 'Startup time': stats('7') },
                disabledIterations: [0],
            },
        ],
    };

    it('saves each metric with its own statistics', () => {
        const result = patchSavedStats(rows(), message);
        expect(result[0][0].filteredStatValues.mean).toBe('100');
        expect(result[1][0].filteredStatValues.mean).toBe('7');
        expect(result[0][0].disabledIterations).toEqual([0]);
    });

    it('only keeps the known stat fields', () => {
        const { filteredStatValues } = patchSavedStats(rows(), message)[0][0];
        expect(Object.keys(filteredStatValues)).toEqual([
            'mean',
            'max',
            'min',
            'median',
            'std',
            'CI',
        ]);
    });

    it('does not touch the other role, other benchmarks or the input', () => {
        const input = rows();
        const result = patchSavedStats(input, message);
        expect(result[0][1]).toBe(input[0][1]);
        expect(result[2]).toBe(input[2]);
        expect(input[0][0].filteredStatValues).toBeUndefined();
    });

    it('matches the same build in both roles by role', () => {
        const sameBuild = [
            row('liberty_startup', 'Footprint', {
                0: entry('x', 'test', 'Footprint'),
                1: entry('x', 'baseline', 'Footprint'),
            }),
        ];
        const result = patchSavedStats(sameBuild, {
            benchmarkName: 'liberty_startup',
            updates: [
                {
                    id: 'x',
                    role: 'baseline',
                    statsByMetric: { Footprint: stats('55') },
                    disabledIterations: [],
                },
            ],
        });
        expect(result[0][0].filteredStatValues).toBeUndefined();
        expect(result[0][1].filteredStatValues.mean).toBe('55');
    });
});
