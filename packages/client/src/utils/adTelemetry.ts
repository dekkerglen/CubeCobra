// Ad telemetry. A sampled share of ad-eligible page views records what the ad network does with
// each placement (requests, outcomes, the CPM of each filled ad) and reports it to
// /api/adtelemetry, so the admin Ads tab can split fill, CPM and revenue by page, device and
// placement. NitroPay's own dashboard has none of those splits.
import {
  AD_RESULT_COUNTERS,
  AdDevice,
  AdPlacementCounts,
  AdSdkState,
  AdSizeCounts,
  AdTelemetryBeacon,
} from '@utils/datatypes/AdTelemetry';

import { BOT_UA_RE } from './errorReporting';

const ENDPOINT = '/api/adtelemetry';

// Share of ad-eligible page views that report.
export const SAMPLE_RATE = 0.25;
// The first beacon goes out this long after load, or when the page is hidden if that's sooner,
// so the page view counts even when the browser never fires pagehide.
const FIRST_FLUSH_MS = 10_000;
// Later beacons carry what happened since the previous one; long visits report at least this often.
const FLUSH_INTERVAL_MS = 5 * 60_000;
// A page left open for days stops reporting here.
const MAX_BEACONS = 100;
// A CPM above this is bad data, not revenue.
const MAX_CPM = 200;

// The subset of NitroPay's event details that's recorded (nitroAds.adRequested, .adResult, .rendered).
export interface NitroEventDetail {
  id?: string;
  requestId?: string;
  status?: string;
  refresh?: boolean;
  late?: boolean;
  adInfo?: {
    requestId?: string;
    cpm?: number;
    width?: number;
    height?: number;
    hashedEmail?: boolean;
  };
}

// The page-level signals main.pug buffers in window.adSignals from before the bundle loads.
export interface AdSignal {
  type: string;
  detail?: { geo?: string; blocking?: boolean };
}

// Tailwind's md, lg and 2xl: the widths where the ad layout changes.
export const deviceFor = (width: number): AdDevice => {
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  if (width < 1536) return 'desktop';
  return 'wide';
};

// Feed slots are numbered (feed-banner-0, feed-banner-1, ...), so they report as one placement.
export const placementKey = (id: string): string => id.replace(/__\d+$/, '').replace(/-\d+$/, '-n');

export const sdkStateFor = (signals: AdSignal[], adBlock: boolean | undefined): AdSdkState => {
  const blocked =
    adBlock === true ||
    signals.some(
      ({ type, detail }) => type === 'nitroAds.adBlock' || (type === 'np.detect' && detail?.blocking === true),
    );
  if (blocked) return 'blocked';
  return signals.some(({ type }) => type === 'nitroAds.loaded') ? 'loaded' : 'pending';
};

const geoFor = (signals: AdSignal[]): string | undefined => {
  const geo = signals.find(({ type }) => type === 'nitroAds.loaded')?.detail?.geo;
  return typeof geo === 'string' && /^[A-Z]{2}$/.test(geo) ? geo : undefined;
};

const emptyCounts = (placement: string): AdPlacementCounts => ({
  placement,
  requests: 0,
  refreshRequests: 0,
  filled: 0,
  unfilled: 0,
  blocked: 0,
  timedOut: 0,
  errored: 0,
  skipped: 0,
  cancelled: 0,
  late: 0,
  unpricedFilled: 0,
  cpmSum: 0,
  refreshFilled: 0,
  refreshUnpriced: 0,
  refreshCpmSum: 0,
  hashedFilled: 0,
  hashedUnpriced: 0,
  hashedCpmSum: 0,
});

interface CollectorOptions {
  page: string;
  device: AdDevice;
  rate: number;
  readSignals: () => AdSignal[];
  readAdBlock: () => boolean | undefined;
  send: (beacon: AdTelemetryBeacon) => void;
}

// The counting, kept apart from the DOM wiring so it can be tested.
export const createAdCollector = ({ page, device, rate, readSignals, readAdBlock, send }: CollectorOptions) => {
  let placements = new Map<string, AdPlacementCounts>();
  let sizes = new Map<string, AdSizeCounts>();
  let seq = 0;
  // Requests that ended without a fill; a render for one of these is a late fill.
  const unfilledRequests = new Set<string>();

  const countsFor = (id: string | undefined): AdPlacementCounts | null => {
    if (!id) return null;
    const key = placementKey(id);
    let counts = placements.get(key);
    if (!counts) {
      counts = emptyCounts(key);
      placements.set(key, counts);
    }
    return counts;
  };

  const recordFill = (counts: AdPlacementCounts, detail: NitroEventDetail, refresh: boolean) => {
    const rawCpm = Number(detail.adInfo?.cpm);
    const cpm = Number.isFinite(rawCpm) ? Math.min(Math.max(rawCpm, 0), MAX_CPM) : 0;
    // Some fills come with no price (mostly late ones); they still count as impressions.
    const unpriced = cpm > 0 ? 0 : 1;
    counts.filled += 1;
    counts.unpricedFilled += unpriced;
    counts.cpmSum += cpm;
    if (refresh) {
      counts.refreshFilled += 1;
      counts.refreshUnpriced += unpriced;
      counts.refreshCpmSum += cpm;
    }
    if (detail.adInfo?.hashedEmail) {
      counts.hashedFilled += 1;
      counts.hashedUnpriced += unpriced;
      counts.hashedCpmSum += cpm;
    }
    const { width, height } = detail.adInfo ?? {};
    if (width && height) {
      const size = `${Math.round(width)}x${Math.round(height)}`;
      const key = `${counts.placement}|${size}`;
      const entry = sizes.get(key) ?? { placement: counts.placement, size, filled: 0, unpricedFilled: 0, cpmSum: 0 };
      entry.filled += 1;
      entry.unpricedFilled += unpriced;
      entry.cpmSum += cpm;
      sizes.set(key, entry);
    }
  };

  const onRequested = (detail: NitroEventDetail) => {
    const counts = countsFor(detail.id);
    if (!counts) return;
    counts.requests += 1;
    if (detail.refresh) counts.refreshRequests += 1;
  };

  const onResult = (detail: NitroEventDetail) => {
    const counts = countsFor(detail.id);
    if (!counts) return;
    if (detail.status === 'filled') {
      recordFill(counts, detail, !!detail.refresh);
      return;
    }
    const counter = AD_RESULT_COUNTERS[detail.status as keyof typeof AD_RESULT_COUNTERS];
    if (counter) counts[counter] += 1;
    if (detail.requestId) unfilledRequests.add(detail.requestId);
  };

  // An on-time render was already counted by its filled adResult; a late one wasn't. Late renders
  // are either a fill for a request already reported unfilled (usually timed out) or a refresh:
  // NitroPay sends no adRequested or adResult for refreshes, only this event.
  const onRendered = (detail: NitroEventDetail) => {
    if (!detail.late) return;
    const counts = countsFor(detail.id);
    if (!counts) return;
    const requestId = detail.requestId ?? detail.adInfo?.requestId;
    if (requestId && unfilledRequests.delete(requestId)) {
      counts.late += 1;
      recordFill(counts, detail, false);
    } else {
      recordFill(counts, detail, true);
    }
  };

  const flush = () => {
    if (seq >= MAX_BEACONS) return;
    if (seq > 0 && placements.size === 0 && sizes.size === 0) return;
    const signals = readSignals();
    const geo = geoFor(signals);
    send({
      rate,
      seq,
      page,
      device,
      sdk: sdkStateFor(signals, readAdBlock()),
      ...(geo ? { geo } : {}),
      placements: Array.from(placements.values()),
      sizes: Array.from(sizes.values()),
    });
    placements = new Map();
    sizes = new Map();
    seq += 1;
  };

  return { onRequested, onResult, onRendered, flush };
};

const sendBeacon = (beacon: AdTelemetryBeacon): void => {
  const body = JSON.stringify(beacon);
  try {
    if (typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }));
      return;
    }
    fetch(ENDPOINT, {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body,
    }).catch(() => {});
  } catch {
    // Telemetry must never break the page.
  }
};

let initialized = false;

export const initAdTelemetry = (page: string | undefined): void => {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;
  if (BOT_UA_RE.test(navigator.userAgent) || Math.random() >= SAMPLE_RATE) return;

  const collector = createAdCollector({
    page: page && /^\w{1,64}$/.test(page) ? page : 'unknown',
    device: deviceFor(window.innerWidth),
    rate: SAMPLE_RATE,
    readSignals: () => window.adSignals ?? [],
    readAdBlock: () => window.nitroAds?.adBlock,
    send: sendBeacon,
  });

  const listen = (type: string, handler: (detail: NitroEventDetail) => void) =>
    document.addEventListener(type, (event) => handler((event as CustomEvent<NitroEventDetail>).detail ?? {}));
  listen('nitroAds.adRequested', collector.onRequested);
  listen('nitroAds.adResult', collector.onResult);
  listen('nitroAds.rendered', collector.onRendered);

  setTimeout(collector.flush, FIRST_FLUSH_MS);
  setInterval(() => {
    if (document.visibilityState === 'visible') collector.flush();
  }, FLUSH_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') collector.flush();
  });
  window.addEventListener('pagehide', collector.flush);
};
