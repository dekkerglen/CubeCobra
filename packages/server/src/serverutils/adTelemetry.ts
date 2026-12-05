// Per-node buffer for ad telemetry beacons (/api/adtelemetry), flushed to their own CloudWatch log
// group the way clientErrors.ts flushes browser errors. Each beacon becomes flat rows, one for the
// page view and one per placement and ad size, with counts already scaled up by the sampling rate,
// so the admin Ads tab's Logs Insights queries are plain sums.
import { CloudWatchLogsClient, CreateLogStreamCommand, InputLogEvent } from '@aws-sdk/client-cloudwatch-logs';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import { AdMetric, AdTelemetryBeacon } from '@utils/datatypes/AdTelemetry';
import { v4 as uuidv4 } from 'uuid';

import 'dotenv/config';

import { flushLogs } from './cwBatch';

export type AdRowKind = 'page' | 'placement' | 'size';

export interface AdRowDims {
  kind: AdRowKind;
  page: string;
  device: string;
  placement: string;
  adSize: string;
}

export type AdTelemetryRow = AdRowDims & {
  geo: string;
  // The dimensions above joined into one field, so the admin query groups by a single field.
  dims: string;
} & Partial<Record<AdMetric, number>>;

const DIM_ORDER = ['kind', 'page', 'device', 'placement', 'adSize'] as const;

export const joinDims = (dims: AdRowDims): string => DIM_ORDER.map((key) => dims[key]).join('|');

export const splitDims = (joined: string): AdRowDims => {
  const [kind, page, device, placement, adSize] = joined.split('|');
  return {
    kind: kind as AdRowKind,
    page: page ?? '-',
    device: device ?? '-',
    placement: placement ?? '-',
    adSize: adSize ?? '-',
  };
};

// Every row carries every dimension, '-' where it doesn't apply.
export const beaconRows = (beacon: AdTelemetryBeacon): AdTelemetryRow[] => {
  const weight = 1 / beacon.rate;
  const scale = (n: number): number => n * weight;
  const revenue = (cpmSum: number): number => (cpmSum / 1000) * weight;
  const row = (
    kind: AdRowKind,
    placement: string,
    adSize: string,
    metrics: Partial<Record<AdMetric, number>>,
  ): AdTelemetryRow => {
    const dims: AdRowDims = { kind, page: beacon.page, device: beacon.device, placement, adSize };
    return { ...dims, geo: beacon.geo ?? '-', dims: joinDims(dims), ...metrics };
  };
  const rows: AdTelemetryRow[] = [];

  if (beacon.seq === 0) {
    rows.push(
      row('page', '-', '-', {
        pageviews: weight,
        sdkLoaded: beacon.sdk === 'loaded' ? weight : 0,
        adBlock: beacon.sdk === 'blocked' ? weight : 0,
      }),
    );
  }

  for (const p of beacon.placements) {
    rows.push(
      row('placement', p.placement, '-', {
        requests: scale(p.requests),
        refreshRequests: scale(p.refreshRequests),
        filled: scale(p.filled),
        unfilled: scale(p.unfilled),
        blocked: scale(p.blocked),
        timedOut: scale(p.timedOut),
        errored: scale(p.errored),
        skipped: scale(p.skipped),
        cancelled: scale(p.cancelled),
        late: scale(p.late),
        unpricedFilled: scale(p.unpricedFilled),
        revenue: revenue(p.cpmSum),
        refreshFilled: scale(p.refreshFilled),
        refreshUnpriced: scale(p.refreshUnpriced),
        refreshRevenue: revenue(p.refreshCpmSum),
        hashedFilled: scale(p.hashedFilled),
        hashedUnpriced: scale(p.hashedUnpriced),
        hashedRevenue: revenue(p.hashedCpmSum),
      }),
    );
  }

  for (const s of beacon.sizes) {
    rows.push(
      row('size', s.placement, s.size, {
        filled: scale(s.filled),
        unpricedFilled: scale(s.unpricedFilled),
        revenue: revenue(s.cpmSum),
      }),
    );
  }

  return rows;
};

const client = new CloudWatchLogsClient({
  endpoint: process.env.AWS_ENDPOINT || undefined,
  region: process.env.AWS_REGION || 'us-east-2',
  credentials: fromNodeProviderChain(),
});

const id = uuidv4();
const logGroupName = process.env.AWS_AD_TELEMETRY_LOG_GROUP;
const enabled = process.env.CLOUDWATCH_ENABLED === 'true' && !!logGroupName;

// Beacons are small and steady, so flush on size or every minute, whichever comes first.
const FLUSH_AT_SIZE = 500;
const FLUSH_INTERVAL_MS = 60_000;
// Past this the oldest rows are dropped, so a CloudWatch outage can't grow the buffer unbounded.
const MAX_BUFFER = 20_000;

let buffer: InputLogEvent[] = [];
let flushing = false;

const flush = async (): Promise<void> => {
  if (flushing || buffer.length === 0) {
    return;
  }
  flushing = true;
  const events = buffer;
  buffer = [];
  try {
    await flushLogs(client, logGroupName as string, `${id}`, events);
  } catch (err) {
    console.error(err);
  } finally {
    flushing = false;
  }
};

if (enabled) {
  client
    .send(new CreateLogStreamCommand({ logGroupName: logGroupName as string, logStreamName: `${id}` }))
    .catch((err) => console.error(err));

  setInterval(() => {
    flush().catch((err) => console.error(err));
  }, FLUSH_INTERVAL_MS);
}

export const report = (beacon: AdTelemetryBeacon): void => {
  if (!enabled) {
    return;
  }

  const timestamp = Date.now();
  for (const row of beaconRows(beacon)) {
    buffer.push({ message: JSON.stringify(row), timestamp });
  }

  if (buffer.length > MAX_BUFFER) {
    buffer = buffer.slice(buffer.length - MAX_BUFFER);
  }

  if (buffer.length >= FLUSH_AT_SIZE) {
    flush().catch((err) => console.error(err));
  }
};

export default { report };
