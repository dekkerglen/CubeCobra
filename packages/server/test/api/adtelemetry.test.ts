import adTelemetry from 'serverutils/adTelemetry';

import { adTelemetryHandler } from '../../src/router/routes/api/adtelemetry';

jest.mock('serverutils/adTelemetry', () => ({
  __esModule: true,
  default: { report: jest.fn() },
}));

const makeRes = () => {
  const res: any = {};
  res.status = jest.fn(() => res);
  res.end = jest.fn(() => res);
  return res;
};

const validBeacon = () => ({
  rate: 0.25,
  seq: 0,
  page: 'CubeListPage',
  device: 'mobile',
  sdk: 'loaded',
  geo: 'US',
  placements: [
    {
      placement: 'mobile-banner',
      requests: 1,
      refreshRequests: 0,
      filled: 1,
      unfilled: 0,
      blocked: 0,
      timedOut: 0,
      errored: 0,
      skipped: 0,
      cancelled: 0,
      late: 0,
      unpricedFilled: 0,
      cpmSum: 0.4,
      refreshFilled: 0,
      refreshUnpriced: 0,
      refreshCpmSum: 0,
      hashedFilled: 0,
      hashedUnpriced: 0,
      hashedCpmSum: 0,
    },
  ],
  sizes: [{ placement: 'mobile-banner', size: '320x50', filled: 1, unpricedFilled: 0, cpmSum: 0.4 }],
});

describe('adTelemetryHandler', () => {
  beforeEach(() => {
    (adTelemetry.report as jest.Mock).mockClear();
  });

  it('reports a valid beacon and clears the body from the request log', () => {
    const req: any = { body: validBeacon() };
    const res = makeRes();

    adTelemetryHandler(req, res);

    expect(adTelemetry.report).toHaveBeenCalledWith(validBeacon());
    expect(req.body).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(204);
  });

  it('fills in the unpriced counts a beacon from an older bundle leaves out', () => {
    const beacon = validBeacon();
    const { unpricedFilled, refreshUnpriced, hashedUnpriced, ...oldPlacement } = beacon.placements[0]!;
    const { unpricedFilled: sizeUnpriced, ...oldSize } = beacon.sizes[0]!;

    adTelemetryHandler({ body: { ...beacon, placements: [oldPlacement], sizes: [oldSize] } } as any, makeRes());

    expect([unpricedFilled, refreshUnpriced, hashedUnpriced, sizeUnpriced]).toEqual([0, 0, 0, 0]);
    expect(adTelemetry.report).toHaveBeenCalledWith(validBeacon());
  });

  it('drops a malformed beacon but still answers 204', () => {
    const req: any = { body: { ...validBeacon(), device: 'fridge' } };
    const res = makeRes();

    adTelemetryHandler(req, res);

    expect(adTelemetry.report).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(204);
  });

  it('rejects a placement name that could break the grouping key', () => {
    const beacon = validBeacon();
    beacon.placements = [{ ...beacon.placements[0]!, placement: 'banner|x' }];
    const res = makeRes();

    adTelemetryHandler({ body: beacon } as any, res);

    expect(adTelemetry.report).not.toHaveBeenCalled();
  });
});
