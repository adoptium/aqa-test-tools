import React, { useEffect, useState } from 'react';
import { Table, Space, Select, Tooltip, Divider } from 'antd';
import { Link } from 'react-router-dom';
import {
    CheckCircleOutlined,
    CloseCircleOutlined,
    MinusCircleOutlined,
    WarningOutlined,
    ProfileTwoTone,
} from '@ant-design/icons';
import { fetchData, getInfoFromBuildName } from '../utils/Utils';
import { params } from '../utils/query';
import { Button } from '../Components/Button';
import _, { first, identity, uniq } from 'lodash';
import {
    calculatePercentage,
    formatCI,
    getEffectiveStats,
    getHigherBetter,
    getScoreLevel,
    patchSavedStats,
    subscribeStatsSaved,
} from './trafficLightUtils';
function TrafficLight() {
    const [topBuild, setTopBuild] = useState();
    const [topBuildOptions, setTopBuildOptions] = useState([]);
    const [testBuild, setTestBuild] = useState();
    const [baselineBuild, setBaselineBuild] = useState();
    const [buildOptions, setBuildOptions] = useState([]);
    const [tableData, settableData] = useState([]);
    const iconRed = (
        <CloseCircleOutlined
            style={{ color: 'rgb(255, 85, 0)', fontSize: 23 }}
        />
    );
    const iconGreen = (
        <CheckCircleOutlined
            style={{ color: 'rgb(44, 190, 78)', fontSize: 23 }}
        />
    );
    const iconYellow = (
        <WarningOutlined style={{ color: 'rgb(218, 165, 32)', fontSize: 23 }} />
    );
    const iconGrey = (
        <MinusCircleOutlined
            style={{ color: 'rgb(158, 158, 158)', fontSize: 23 }}
        />
    );
    useEffect(() => {
        fetchDataAndUpdate();
    }, []);
    // Statistics saved on the Metrics Details page (another tab) are applied to
    // the table without a new Compare.
    useEffect(
        () =>
            subscribeStatsSaved((message) =>
                settableData((rows) => patchSavedStats(rows, message))
            ),
        []
    );
    async function fetchDataAndUpdate() {
        const data = await fetchData(`/api/getTopLevelBuildNames?type=Perf`);
        if (data) {
            setTopBuildOptions(
                data.map((value) => {
                    return { value: value._id.buildName };
                })
            );
        }
    }

    const buildJavaVersionMap = async (data) => {
        let javaVersionMap = new Map();
        for (const childData of data) {
            const buildNameWithPlatform = childData.buildName.slice(
                0,
                childData.buildName.lastIndexOf('_')
            );
            if (
                !javaVersionMap.has(buildNameWithPlatform) &&
                childData.aggregateInfo
            ) {
                if (childData.aggregateInfo.buildName) {
                    const grandchildrenData = await fetchData(
                        `/api/getChildBuilds?parentId=${childData._id}&buildName=${childData.aggregateInfo.buildName}`
                    );
                    for (const grandchildData of grandchildrenData) {
                        if (grandchildData.javaVersion) {
                            javaVersionMap.set(
                                buildNameWithPlatform,
                                grandchildData.javaVersion.replace(
                                    /\n/g,
                                    '\n    '
                                )
                            );
                            break;
                        }
                    }
                }
            }
        }
        return javaVersionMap;
    };

    const handleCompare = async () => {
        let testData = await fetchData(
            `/api/getTrafficLightData?parentId=${testBuild}&buildType=test`
        );
        let baselineData = [];
        // Use aggregateInfo.BuildName Perf_openjdkxxx_test as test build.
        // If the testData and baselineData are from the same build,
        // use aggregateInfo.BuildName Perf_openjdkxxx_baseline as baseline build.
        // Otherwise, use aggregateInfo.BuildName Perf_openjdkxxx_test as baseline build.
        if (baselineBuild === testBuild) {
            baselineData = await fetchData(
                `/api/getTrafficLightData?parentId=${baselineBuild}&buildType=baseline`
            );
        } else {
            baselineData = await fetchData(
                `/api/getTrafficLightData?parentId=${baselineBuild}&buildType=test`
            );
        }
        testData.forEach((element) => {
            element.buildType = 'test';
        });
        baselineData.forEach((element) => {
            element.buildType = 'baseline';
        });

        const testJavaVersionMap = await buildJavaVersionMap(testData);
        const baselineJavaVersionMap = await buildJavaVersionMap(baselineData);

        const metricPropsJSON = await fetchData(`/api/getBenchmarkMetricProps`);
        const modifiedData = [...testData, ...baselineData]
            .map(
                ({
                    _id,
                    buildType,
                    buildName: parentBuildName,
                    aggregateInfo,
                }) => {
                    const { benchmarkName, benchmarkVariant, buildName } =
                        aggregateInfo;
                    const { platform } = getInfoFromBuildName(buildName);
                    const originBuildNameTitle = parentBuildName.slice(
                        0,
                        parentBuildName.lastIndexOf('_')
                    );
                    const buildNameTitle = originBuildNameTitle.replace(
                        'Perf_open',
                        ''
                    );
                    const javaVersion =
                        buildType === 'test'
                            ? testJavaVersionMap.get(originBuildNameTitle)
                            : baselineJavaVersionMap.get(originBuildNameTitle);
                    // Which aggregateInfo entry the values come from. It is 'test'
                    // for a baseline when the baseline is another build's test run.
                    const entryType = aggregateInfo.buildName.endsWith(
                        '_baseline'
                    )
                        ? 'baseline'
                        : 'test';
                    return aggregateInfo.metrics.map(
                        ({ name: metricsName, statValues, rawValues, filteredStatValues, disabledIterations }) => {
                            const higherbetter = getHigherBetter(
                                metricPropsJSON,
                                benchmarkName,
                                metricsName
                            );
                            return {
                                _id,
                                parentBuildName,
                                buildNameTitle,
                                buildType,
                                entryType,
                                metricsName,
                                statValues,
                                rawValues,
                                benchmarkName,
                                benchmarkVariant,
                                filteredStatValues,
                                disabledIterations,
                                buildName,
                                platform,
                                higherbetter,
                                javaVersion,
                            };
                        }
                    );
                }
            )
            .flat();
        const regroupedData = _.groupBy(
            modifiedData,
            ({ benchmarkName, benchmarkVariant, metricsName }) => {
                return JSON.stringify({
                    benchmarkName,
                    benchmarkVariant,
                    metricsName,
                });
            }
        );
        settableData(
            Object.entries(regroupedData).map(([k, v]) => {
                return { ...JSON.parse(k), ...v };
            })
        );
    };
    const renderCell = (title, _, obj) => {
        const testBuild = Object.values(obj).find(
            ({ buildNameTitle, buildType }) =>
                buildNameTitle === title && buildType === 'test'
        );
        const baselineBuild = Object.values(obj).find(
            ({ buildNameTitle, buildType }) =>
                buildNameTitle === title && buildType === 'baseline'
        );
        if (testBuild && baselineBuild) {
            const testValues = getEffectiveStats(testBuild);
            const baselineValues = getEffectiveStats(baselineBuild);
            const testScore = Number(testValues.mean).toFixed(0);
            const baselineScore = Number(baselineValues.mean).toFixed(0);
            const percentage = calculatePercentage(
                testValues.mean,
                baselineValues.mean,
                testBuild.higherbetter
            );
            const testCI = formatCI(testValues.CI);
            const baselineCI = formatCI(baselineValues.CI);
            const totalCI = formatCI(testValues.CI + baselineValues.CI);
            const testJavaVersion = testBuild.javaVersion;
            const baselineJaveVersion = baselineBuild.javaVersion;
            const icon = {
                green: iconGreen,
                yellow: iconYellow,
                red: iconRed,
                grey: iconGrey,
            }[getScoreLevel(percentage)];
            return (
                <Tooltip
                    title={
                        <pre>
                            Test Score: {testScore} <br />
                            Baseline Score: {baselineScore}
                            <br />
                            Test CI: {testCI} <br />
                            Baseline CI: {baselineCI} <br />
                            Total CI: {totalCI} <br />
                            Test JavaVersion: {testJavaVersion} <br />
                            Baseline JavaVersion: {baselineJaveVersion}
                        </pre>
                    }
                    overlayStyle={{ maxWidth: 850 }}
                >
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                        }}
                    >
                        <Link
                            to={{
                                pathname: '/buildDetail',
                                search: params({ parentId: testBuild._id }),
                            }}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    gap: 5,
                                }}
                            >
                                {icon} {percentage === null ? 'N/A' : `${percentage}%`}
                            </div>
                        </Link>
                        <Divider type="vertical" />
                        <Link
                            to={{
                                pathname: '/metricsDetails',
                                search: params({
                                    testId: testBuild._id,
                                    baselineId: baselineBuild._id,
                                    benchmarkName: testBuild.benchmarkName,
                                    metricName: testBuild.metricsName,
                                    baselineType: baselineBuild.entryType,
                                }),
                            }}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <ProfileTwoTone />
                        </Link>
                    </div>
                </Tooltip>
            );
        } else {
            return (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    {iconGrey} N/A
                </div>
            );
        }
    };

    const buildNameTitles = uniq(
        tableData
            .map((row = {}) =>
                Object.values(row)
                    .map(({ buildNameTitle }) => buildNameTitle)
                    .filter(identity)
            )
            .flat()
    );

    const columns = [
        {
            title: 'Benchmark Name',
            key: 'benchmarkName',
            sorter: {
                compare: (a, b) =>
                    a.benchmarkName.localeCompare(b.benchmarkName, undefined, {
                        numeric: true,
                        sensitivity: 'base',
                    }),
            },
            width: '350px',
            fixed: 'left',
            render: (_, { benchmarkName, metricsName }) => {
                return (
                    <div>
                        {benchmarkName}
                        <br />
                        <b>{metricsName}</b>
                    </div>
                );
            },
        },
        ...buildNameTitles
            .sort((a, b) =>
                a.localeCompare(b, undefined, {
                    numeric: true,
                    sensitivity: 'base',
                })
            )
            .map((title, i) => {
                return {
                    title,
                    key: i,
                    render: renderCell.bind(null, title),
                };
            }),
    ];
    const setBuildOptionsOnChange = async (buildName) => {
        setTopBuild(buildName);
        setTestBuild();
        setBaselineBuild();
        const results = await fetchData(
            `/api/getBuildHistory?buildName=${buildName}&status=Done&limit=120`
        );
        setBuildOptions(
            results.map((result) => {
                const buildUrl = result.buildUrl;
                const buildId = result._id;
                return { value: buildId, label: buildUrl };
            })
        );
    };

    const defaultBuildValue = 'Perf_Pipeline';
    useEffect(() => {
        setBuildOptionsOnChange(defaultBuildValue);
    }, []);
    return (
        <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
            <Select
                style={{
                    width: '100%',
                }}
                defaultValue={defaultBuildValue}
                onChange={setBuildOptionsOnChange}
                options={topBuildOptions}
                placeholder="please select the top level performance build"
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Select
                    style={{ width: '100%' }}
                    value={testBuild}
                    onChange={setTestBuild}
                    options={buildOptions}
                    placeholder="please select test build"
                />
                {testBuild && (
                    <a
                        href={
                            buildOptions.find(
                                (option) => option.value === testBuild
                            )?.label
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Test Jenkins Link
                    </a>
                )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Select
                    style={{ width: '100%' }}
                    value={baselineBuild}
                    onChange={setBaselineBuild}
                    options={buildOptions}
                    placeholder="please select baseline build"
                />
                {baselineBuild && (
                    <a
                        href={
                            buildOptions.find(
                                (option) => option.value === baselineBuild
                            )?.label
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Baseline Jenkins Link
                    </a>
                )}
            </div>

            <Space direction="horizontal">
                <Button type="primary" onClick={handleCompare}>
                    Compare
                </Button>
            </Space>
            <br />
            {tableData ? (
                <Table
                    pagination={{ defaultPageSize: 100 }}
                    dataSource={tableData}
                    columns={columns}
                    scroll={{ x: 'max-content' }}
                />
            ) : (
                ''
            )}
            <pre>
                Note: <br />{' '}
                <p style={{ display: 'flex' }}>
                    - Score {'>'} 98% - No Regression {iconGreen}
                </p>
                <p style={{ display: 'flex' }}>
                    - Score in 91% - 98% - Possible Regression {iconYellow}{' '}
                </p>
                <p style={{ display: 'flex' }}>
                    - Score {'<'} 90% - Regression {iconRed}
                </p>
                <p style={{ display: 'flex' }}>
                    - N/A - Missing data {iconGrey}
                </p>
            </pre>
        </Space>
    );
}

export default TrafficLight;
