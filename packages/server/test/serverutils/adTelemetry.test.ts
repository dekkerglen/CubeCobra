import { AdTelemetryBeacon } from '@utils/datatypes/AdTelemetry';

import { beaconRows, joinDims, splitDims } from '../../src/serverutils/adTelemetry';

const placement = {
  placement: 'banner',
  requests: 3,
  refreshRequests: 2,
  filled: 2,
  unfilled: 1,
  blocked: 0,
  timedOut: 0,
  errored: 0,
  skipped: 0,
  cancelled: 0,
  late: 0,
  unpricedFilled: 1,
  cpmSum: 3,
  refreshFilled: 1,
  refreshUnpriced: 0,
  refreshCpmSum: 1,
  hashedFilled: 0,
  hashedUnpriced: 0,
  hashedCpmSum: 0,
};

const beacon = (overrides: Partial<AdTelemetryBeacon> = {}): AdTelemetryBeacon => ({
  rate: 0.25,
  seq: 0,
  page: 'CubeListPage',
  device: 'desktop',
  sdk: 'loaded',
  geo: 'US',
  placements: [placement],
  sizes: [{ placement: 'banner', size: '728x90', filled: 2, unpricedFilled: 1, cpmSum: 3 }],
  ...overrides,
});

describe('beaconRows', () => {
  it('scales counts and revenue up by the sampling rate', () => {
    const [page, banner, size] = beaconRows(beacon());

    expect(page).toEqual(
      expect.objectContaining({ kind: 'page', pageviews: 4, sdkLoaded: 4, adBlock: 0, placement: '-', geo: 'US' }),
    );
    expect(banner).toEqual(
      expect.objectContaining({
        kind: 'placement',
        placement: 'banner',
        requests: 12,
        filled: 8,
        unpricedFilled: 4,
        revenue: 0.012,
        refreshRevenue: 0.004,
      }),
    );
    expect(size).toEqual(
      expect.objectContaining({ kind: 'size', adSize: '728x90', filled: 8, unpricedFilled: 4, revenue: 0.012 }),
    );
  });

  it('counts the page view only in a page view’s first beacon', () => {
    const rows = beaconRows(beacon({ seq: 1 }));
    expect(rows.some((row) => row.kind === 'page')).toBe(false);
  });

  it('records a blocked ad script', () => {
    const [page] = beaconRows(beacon({ sdk: 'blocked', placements: [], sizes: [] }));
    expect(page).toEqual(expect.objectContaining({ sdkLoaded: 0, adBlock: 4 }));
  });

  it('joins the dimensions into one grouping key that splits back apart', () => {
    const banner = beaconRows(beacon())[1]!;
    expect(banner.dims).toBe('placement|CubeListPage|desktop|banner|-');
    expect(splitDims(banner.dims)).toEqual({
      kind: 'placement',
      page: 'CubeListPage',
      device: 'desktop',
      placement: 'banner',
      adSize: '-',
    });
    expect(joinDims(splitDims(banner.dims))).toBe(banner.dims);
  });
});
