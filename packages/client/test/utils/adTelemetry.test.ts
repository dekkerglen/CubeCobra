import { AdTelemetryBeacon } from '@utils/datatypes/AdTelemetry';

import { AdSignal, createAdCollector, deviceFor, placementKey, sdkStateFor } from '../../src/utils/adTelemetry';

const collector = (signals: AdSignal[] = [], adBlock?: boolean) => {
  const sent: AdTelemetryBeacon[] = [];
  const c = createAdCollector({
    page: 'CubeListPage',
    device: 'mobile',
    rate: 0.25,
    readSignals: () => signals,
    readAdBlock: () => adBlock,
    send: (beacon) => sent.push(beacon),
  });
  return { ...c, sent };
};

describe('deviceFor', () => {
  it('splits at the widths where the ad layout changes', () => {
    expect(deviceFor(375)).toBe('mobile');
    expect(deviceFor(768)).toBe('tablet');
    expect(deviceFor(1024)).toBe('desktop');
    expect(deviceFor(1536)).toBe('wide');
  });
});

describe('placementKey', () => {
  it('folds numbered feed slots and NitroPay sub-slots into one placement', () => {
    expect(placementKey('feed-banner-3')).toBe('feed-banner-n');
    expect(placementKey('left-rail__0')).toBe('left-rail');
    expect(placementKey('cube-mobile-rect')).toBe('cube-mobile-rect');
  });
});

describe('sdkStateFor', () => {
  it('is pending until the script reports in', () => {
    expect(sdkStateFor([], undefined)).toBe('pending');
  });

  it('is loaded once the script fires nitroAds.loaded', () => {
    expect(sdkStateFor([{ type: 'nitroAds.loaded', detail: { geo: 'US' } }], false)).toBe('loaded');
  });

  it('is blocked on any blocking signal, even after loading', () => {
    expect(sdkStateFor([{ type: 'nitroAds.loaded' }, { type: 'nitroAds.adBlock' }], undefined)).toBe('blocked');
    expect(sdkStateFor([{ type: 'np.detect', detail: { blocking: true } }], undefined)).toBe('blocked');
    expect(sdkStateFor([{ type: 'nitroAds.loaded' }], true)).toBe('blocked');
  });
});

describe('createAdCollector', () => {
  it('counts the page view in the first beacon even with no ad activity', () => {
    const c = collector([{ type: 'nitroAds.loaded', detail: { geo: 'US' } }]);
    c.flush();
    expect(c.sent).toEqual([
      {
        rate: 0.25,
        seq: 0,
        page: 'CubeListPage',
        device: 'mobile',
        sdk: 'loaded',
        geo: 'US',
        placements: [],
        sizes: [],
      },
    ]);
  });

  it('records requests, outcomes, CPMs and sizes per placement', () => {
    const c = collector();
    c.onRequested({ id: 'mobile-banner' });
    c.onResult({
      id: 'mobile-banner',
      status: 'filled',
      adInfo: { cpm: 1.5, width: 320, height: 50, hashedEmail: true },
    });
    c.onRequested({ id: 'mobile-banner' });
    c.onResult({ id: 'mobile-banner', requestId: 'r2', status: 'timeout' });
    c.onRendered({ id: 'mobile-banner', requestId: 'r2', late: true, adInfo: { cpm: 0.5, width: 300, height: 50 } });
    c.onRequested({ id: 'mobile-banner' });
    c.onResult({ id: 'mobile-banner', requestId: 'r3', status: 'error' });
    c.flush();

    const [beacon] = c.sent;
    expect(beacon.placements).toEqual([
      expect.objectContaining({
        placement: 'mobile-banner',
        requests: 3,
        filled: 2,
        timedOut: 1,
        errored: 1,
        late: 1,
        cpmSum: 2,
        refreshFilled: 0,
        hashedFilled: 1,
        hashedCpmSum: 1.5,
      }),
    ]);
    expect(beacon.sizes).toEqual([
      { placement: 'mobile-banner', size: '320x50', filled: 1, unpricedFilled: 0, cpmSum: 1.5 },
      { placement: 'mobile-banner', size: '300x50', filled: 1, unpricedFilled: 0, cpmSum: 0.5 },
    ]);
  });

  it('counts a late render with no unfilled request behind it as a refresh', () => {
    const c = collector();
    c.onRequested({ id: 'banner' });
    c.onResult({ id: 'banner', requestId: 'r1', status: 'filled', adInfo: { cpm: 1 } });
    c.onRendered({ id: 'banner', requestId: 'r1', late: true, adInfo: { cpm: 0.8 } });
    c.onRendered({ id: 'banner', requestId: 'r1', late: true, adInfo: { cpm: 0.6 } });
    c.flush();

    expect(c.sent[0].placements[0]).toEqual(
      expect.objectContaining({ requests: 1, filled: 3, late: 0, refreshFilled: 2, refreshCpmSum: 1.4 }),
    );
  });

  it('ignores on-time renders, since adResult already counted them', () => {
    const c = collector();
    c.onRendered({ id: 'banner', adInfo: { cpm: 2, width: 728, height: 90 } });
    c.flush();
    expect(c.sent[0].placements).toEqual([]);
  });

  it('counts a fill without a price as an unpriced impression', () => {
    const c = collector();
    c.onResult({ id: 'banner', requestId: 'r1', status: 'timeout' });
    c.onRendered({ id: 'banner', requestId: 'r1', late: true, adInfo: { width: 970, height: 90 } });
    c.onResult({ id: 'banner', status: 'filled', adInfo: { cpm: 0, width: 728, height: 90 } });
    c.onResult({ id: 'banner', status: 'filled', adInfo: { cpm: 1.2, width: 728, height: 90 } });
    c.flush();

    expect(c.sent[0].placements[0]).toEqual(
      expect.objectContaining({ filled: 3, unpricedFilled: 2, late: 1, cpmSum: 1.2 }),
    );
    expect(c.sent[0].sizes).toEqual([
      { placement: 'banner', size: '970x90', filled: 1, unpricedFilled: 1, cpmSum: 0 },
      { placement: 'banner', size: '728x90', filled: 2, unpricedFilled: 1, cpmSum: 1.2 },
    ]);
  });

  it('caps implausible CPMs', () => {
    const c = collector();
    c.onResult({ id: 'banner', status: 'filled', adInfo: { cpm: 5000 } });
    c.flush();
    expect(c.sent[0].placements[0].cpmSum).toBe(200);
  });

  it('sends later beacons only with new activity, carrying just the delta', () => {
    const c = collector();
    c.onRequested({ id: 'banner' });
    c.flush();
    c.flush();
    c.onRequested({ id: 'banner', refresh: true });
    c.flush();

    expect(c.sent.map((b) => b.seq)).toEqual([0, 1]);
    expect(c.sent[1].placements[0]).toEqual(expect.objectContaining({ requests: 1, refreshRequests: 1 }));
  });
});
