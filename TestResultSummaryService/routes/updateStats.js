const { TestResultsDB } = require('../Database');
const ObjectID = require('mongodb').ObjectID;
const { applyFilteredStats } = require('../perf/FilteredStats');

/**
 * PUT /updateStats
 *
 * Saves user-curated statistics (after excluding runs) for one benchmark of a
 * test build and a baseline build.
 *
 * Body:
 *  - testId, baselineId: _id of the test / baseline build documents
 *  - benchmarkName
 *  - testStats, baselineStats: { [metricName]: { mean, max, min, median, std, CI } }
 *      One entry per metric. Each metric is saved with its own statistics.
 *  - testDisabledIterations, baselineDisabledIterations: excluded iteration indexes
 *  - testEntryType, baselineEntryType (optional): which aggregateInfo entry of the
 *      document to update, 'test' or 'baseline'. Defaults to 'test' and 'baseline'.
 *      When a test build is compared with a different baseline build, the baseline
 *      values come from that build's 'test' entry, so baselineEntryType is 'test'.
 */
const ENTRY_TYPES = ['test', 'baseline'];
module.exports = async (req, res) => {
    const db = new TestResultsDB();

    const {
        testId,
        baselineId,
        benchmarkName,
        testStats,
        baselineStats,
        testDisabledIterations,
        baselineDisabledIterations,
        testEntryType = 'test',
        baselineEntryType = 'baseline',
    } = req.body;

    if (
        !ENTRY_TYPES.includes(testEntryType) ||
        !ENTRY_TYPES.includes(baselineEntryType)
    ) {
        return res.status(400).json({
            success: false,
            error: `testEntryType and baselineEntryType must be one of: ${ENTRY_TYPES.join(', ')}`,
        });
    }

    console.log('Received update request:', {
        testId,
        baselineId,
        benchmarkName,
        testDisabledIterations,
        baselineDisabledIterations,
    });

    try {
        // Helper function to update a document
        const updateDocument = async (
            docId,
            statsByMetric,
            disabledIterations,
            buildType
        ) => {
            // Find the document
            const doc = await db.findOne({ _id: new ObjectID(docId) });

            if (!doc) {
                console.error(`Document not found: ${docId}`);
                return { success: false, error: `Document ${docId} not found` };
            }

            if (!doc.aggregateInfo) {
                console.error(`No aggregateInfo in document: ${docId}`);
                return { success: false, error: `No aggregateInfo in document` };
            }

            // Find and update the matching aggregateInfo entry
            let updated = false;
            for (const key in doc.aggregateInfo) {
                const item = doc.aggregateInfo[key];
                if (
                    item.benchmarkName === benchmarkName &&
                    item.buildName &&
                    item.buildName.includes(buildType) &&
                    item.metrics
                ) {
                    // Each metric is saved with its own statistics, so that the
                    // other metrics of the benchmark are not overwritten.
                    const { metrics, matched } = applyFilteredStats(
                        item.metrics,
                        statsByMetric,
                        disabledIterations || []
                    );
                    if (matched > 0) {
                        item.metrics = metrics;
                        updated = true;
                    }
                }
            }

            if (!updated) {
                console.error(
                    `Benchmark ${benchmarkName} with type ${buildType} not found, or no statistics were provided for its metrics`
                );
                return { success: false, error: `Benchmark not found` };
            }

            // Update the document in database
            await db.update(
                { _id: new ObjectID(docId) },
                { $set: { aggregateInfo: doc.aggregateInfo } }
            );

            console.log(`Successfully updated document: ${docId}`);
            return { success: true };
        };

        // Update test document
        const testResult = await updateDocument(
            testId,
            testStats,
            testDisabledIterations,
            testEntryType
        );

        if (!testResult.success) {
            return res.status(400).json(testResult);
        }

        // Update baseline document
        const baselineResult = await updateDocument(
            baselineId,
            baselineStats,
            baselineDisabledIterations,
            baselineEntryType
        );

        if (!baselineResult.success) {
            return res.status(400).json(baselineResult);
        }

        res.json({
            success: true,
            message: 'Statistics updated successfully',
        });
    } catch (error) {
        console.error('Error updating stats:', error);
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
};
