import { buildAdReport } from '../../src/router/routes/admin/adtelemetry';
import { InsightsRow } from '../../src/serverutils/cloudwatchInsights';

describe('buildAdReport', () => {
  const mainRows: InsightsRow[] = [
    { dims: 'page|CubeListPage|mobile|-|-', pageviewsTotal: '100', sdkLoadedTotal: '80', adBlockTotal: '20' },
    { dims: 'page|CardPage|desktop|-|-', pageviewsTotal: '50', sdkLoadedTotal: '50', adBlockTotal: '0' },
    {
      dims: 'placement|CubeListPage|mobile|mobile-banner|-',
      requestsTotal: '120',
      filledTotal: '90',
      skippedTotal: '10',
      revenueTotal: '0.09',
    },
    { dims: 'placement|CardPage|desktop|banner|-', requestsTotal: '60', filledTotal: '40', revenueTotal: '0.2' },
    { dims: 'size|CardPage|desktop|banner|728x90', filledTotal: '40', unpricedFilledTotal: '10', revenueTotal: '0.2' },
  ];
  const geoRows: InsightsRow[] = [
    { kind: 'page', geo: 'US', pageviewsTotal: '120' },
    { kind: 'placement', geo: 'US', filledTotal: '100', revenueTotal: '0.25' },
    { kind: 'size', geo: 'US', filledTotal: '40', revenueTotal: '0.2' },
  ];

  it('totals page and placement rows without double counting size rows', () => {
    const { totals } = buildAdReport(mainRows, geoRows);
    expect(totals.pageviews).toBe(150);
    expect(totals.filled).toBe(130);
    expect(totals.revenue).toBeCloseTo(0.29);
    expect(totals.skipped).toBe(10);
  });

  it('merges page views and ad activity per page and device', () => {
    const report = buildAdReport(mainRows, geoRows);
    expect(report.byPage[0]).toEqual(
      expect.objectContaining({ key: 'CubeListPage', pageviews: 100, filled: 90, requests: 120 }),
    );
    expect(report.byDevice.map((row) => row.key)).toEqual(['mobile', 'desktop']);
  });

  it('ranks placements by revenue and keeps sizes separate', () => {
    const report = buildAdReport(mainRows, geoRows);
    expect(report.byPlacement.map((row) => row.key)).toEqual(['banner', 'mobile-banner']);
    expect(report.bySize).toEqual([
      { placement: 'banner', size: '728x90', filled: 40, unpricedFilled: 10, revenue: 0.2 },
    ]);
  });

  it('builds the country breakdown from its own query, skipping size rows', () => {
    const [us] = buildAdReport(mainRows, geoRows).byGeo;
    expect(us).toEqual(expect.objectContaining({ key: 'US', pageviews: 120, filled: 100, revenue: 0.25 }));
  });
});
