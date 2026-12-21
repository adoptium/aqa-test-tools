const assert = require('node:assert/strict');
const { test } = require('node:test');
const { applyFilteredStats } = require('../perf/FilteredStats');

const stats = (mean) => ({
    mean,
    max: 9,
    min: 1,
    median: mean,
    std: '0.50',
    CI: '1.00',
    extra: 'ignored',
});

const metrics = () => [
    { name: 'Footprint', rawValues: [1, 2], statValues: { mean: 1.5 } },
    { name: 'Startup time', rawValues: [3, 4], statValues: { mean: 3.5 } },
];

test('each metric gets its own filteredStatValues', () => {
    const { metrics: result, matched } = applyFilteredStats(
        metrics(),
        { Footprint: stats('100'), 'Startup time': stats('7') },
        [0]
    );
    assert.equal(matched, 2);
    assert.equal(result[0].filteredStatValues.mean, '100');
    assert.equal(result[1].filteredStatValues.mean, '7');
});

test('all metrics share the same disabledIterations', () => {
    const { metrics: result } = applyFilteredStats(
        metrics(),
        { Footprint: stats('100'), 'Startup time': stats('7') },
        [0, 2]
    );
    assert.deepEqual(result[0].disabledIterations, [0, 2]);
    assert.deepEqual(result[1].disabledIterations, [0, 2]);
});

test('only the known stat fields are saved', () => {
    const { metrics: result } = applyFilteredStats(
        metrics(),
        { Footprint: stats('100') },
        []
    );
    assert.deepEqual(Object.keys(result[0].filteredStatValues), [
        'mean',
        'max',
        'min',
        'median',
        'std',
        'CI',
    ]);
});

test('raw and original stat values are preserved', () => {
    const { metrics: result } = applyFilteredStats(
        metrics(),
        { Footprint: stats('100') },
        []
    );
    assert.deepEqual(result[0].rawValues, [1, 2]);
    assert.deepEqual(result[0].statValues, { mean: 1.5 });
});

test('a metric without stats is left unchanged', () => {
    const { metrics: result, matched } = applyFilteredStats(
        metrics(),
        { Footprint: stats('100') },
        [1]
    );
    assert.equal(matched, 1);
    assert.equal(result[1].filteredStatValues, undefined);
    assert.equal(result[1].disabledIterations, undefined);
});

test('stats in the old single-object shape match nothing', () => {
    const { matched } = applyFilteredStats(metrics(), stats('100'), [0]);
    assert.equal(matched, 0);
});

test('metric names that exist on Object.prototype are not treated as stats', () => {
    const { matched } = applyFilteredStats(
        [{ name: 'constructor', rawValues: [] }],
        {},
        []
    );
    assert.equal(matched, 0);
});

test('the input metrics are not mutated', () => {
    const input = metrics();
    applyFilteredStats(input, { Footprint: stats('100') }, [0]);
    assert.equal(input[0].filteredStatValues, undefined);
});
