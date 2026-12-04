import { buildAdReport } from '../../src/router/routes/admin/adtelemetry';
import { InsightsRow } from '../../src/serverutils/cloudwatchInsights';

describe('buildAdReport', () => {
  const mainRows: InsightsRow[] = [
    { dims: 'page|CubeListPage|mobile|-|-', pageviews: '100', sdkLoaded: '80', adBlock: '20' },
    { dims: 'page|CardPage|desktop|-|-', pageviews: '50', sdkLoaded: '50', adBlock: '0' },
    {
      dims: 'placement|CubeListPage|mobile|mobile-banner|-',
      requests: '120',
      filled: '90',
      skipped: '10',
      revenue: '0.09',
    },
    { dims: 'placement|CardPage|desktop|banner|-', requests: '60', filled: '40', revenue: '0.2' },
    { dims: 'size|CardPage|desktop|banner|728x90', filled: '40', revenue: '0.2' },
  ];
  const geoRows: InsightsRow[] = [
    { kind: 'page', geo: 'US', pageviews: '120' },
    { kind: 'placement', geo: 'US', filled: '100', revenue: '0.25' },
    { kind: 'size', geo: 'US', filled: '40', revenue: '0.2' },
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
    expect(report.bySize).toEqual([{ placement: 'banner', size: '728x90', filled: 40, revenue: 0.2 }]);
  });

  it('builds the country breakdown from its own query, skipping size rows', () => {
    const [us] = buildAdReport(mainRows, geoRows).byGeo;
    expect(us).toEqual(expect.objectContaining({ key: 'US', pageviews: 120, filled: 100, revenue: 0.25 }));
  });
});
