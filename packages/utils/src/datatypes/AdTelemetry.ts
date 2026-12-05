// Ad telemetry: the beacons a sampled page view sends to /api/adtelemetry, the rows the server logs
// for them, and the report the admin Ads tab reads back.

export const AD_DEVICES = ['mobile', 'tablet', 'desktop', 'wide'] as const;
export type AdDevice = (typeof AD_DEVICES)[number];

// Whether the ad script loaded, was blocked, or hadn't done either by the page's first beacon.
export const AD_SDK_STATES = ['loaded', 'blocked', 'pending'] as const;
export type AdSdkState = (typeof AD_SDK_STATES)[number];

// NitroPay's terminal outcomes for an ad request (its AdResultStatus), and the counter each one
// increments. 'error' and 'timeout' are renamed so the log field names read as counts.
export const AD_RESULT_COUNTERS = {
  filled: 'filled',
  unfilled: 'unfilled',
  blocked: 'blocked',
  timeout: 'timedOut',
  error: 'errored',
  skipped: 'skipped',
  cancelled: 'cancelled',
} as const;
export type AdResultCounter = (typeof AD_RESULT_COUNTERS)[keyof typeof AD_RESULT_COUNTERS];

// One placement's activity since the page's previous beacon. CPMs are summed so the server can
// turn them into revenue (a CPM is the price of a thousand impressions). Some fills arrive with no
// price (mostly late ones); they count in filled and again in the matching unpriced counter, so
// average CPMs can leave them out.
export type AdPlacementCounts = {
  placement: string;
  requests: number;
  // Always 0 in practice: NitroPay sends no adRequested for refreshes. Refresh fills are counted
  // from their render instead, in refreshFilled.
  refreshRequests: number;
  // Filled after NitroPay had already reported the request unfilled; also counted in filled.
  late: number;
  unpricedFilled: number;
  cpmSum: number;
  refreshFilled: number;
  refreshUnpriced: number;
  refreshCpmSum: number;
  hashedFilled: number;
  hashedUnpriced: number;
  hashedCpmSum: number;
} & Record<AdResultCounter, number>;

export interface AdSizeCounts {
  placement: string;
  size: string;
  filled: number;
  unpricedFilled: number;
  cpmSum: number;
}

export interface AdTelemetryBeacon {
  // The share of page views that report; the server scales counts up by its inverse.
  rate: number;
  // 0 for a page view's first beacon, the only one that counts the page view itself.
  seq: number;
  page: string;
  device: AdDevice;
  sdk: AdSdkState;
  geo?: string;
  placements: AdPlacementCounts[];
  sizes: AdSizeCounts[];
}

// The metrics every logged row may carry, already scaled by the sampling rate. Revenue is the
// bidders' gross price, before the ad network's fee, and only covers fills that came with a price.
export const AD_METRICS = [
  'pageviews',
  'sdkLoaded',
  'adBlock',
  'requests',
  'refreshRequests',
  'filled',
  'unfilled',
  'blocked',
  'timedOut',
  'errored',
  'skipped',
  'cancelled',
  'late',
  'unpricedFilled',
  'revenue',
  'refreshFilled',
  'refreshUnpriced',
  'refreshRevenue',
  'hashedFilled',
  'hashedUnpriced',
  'hashedRevenue',
] as const;
export type AdMetric = (typeof AD_METRICS)[number];
export type AdMetrics = Record<AdMetric, number>;

export const emptyAdMetrics = (): AdMetrics => Object.fromEntries(AD_METRICS.map((metric) => [metric, 0])) as AdMetrics;

export interface AdBreakdownRow extends AdMetrics {
  key: string;
}

export interface AdSizeRow {
  placement: string;
  size: string;
  filled: number;
  unpricedFilled: number;
  revenue: number;
}

export interface AdTimePoint {
  t: number;
  pageviews: number;
  impressions: number;
  revenue: number;
}

export interface AdTelemetryReport {
  totals: AdMetrics;
  byPage: AdBreakdownRow[];
  byDevice: AdBreakdownRow[];
  byPlacement: AdBreakdownRow[];
  byGeo: AdBreakdownRow[];
  bySize: AdSizeRow[];
  points: AdTimePoint[];
}
