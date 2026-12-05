import {
  AD_METRICS,
  AdBreakdownRow,
  AdMetrics,
  AdSizeRow,
  AdTelemetryReport,
  emptyAdMetrics,
} from '@utils/datatypes/AdTelemetry';
import { UserRoles } from '@utils/datatypes/User';
import { csrfProtection, ensureRole } from 'router/middleware';
import { redirectToAdminTab } from 'serverutils/adminDashboard';
import { isMissingLogGroup } from 'serverutils/adminInsights';
import { splitDims } from 'serverutils/adTelemetry';
import { InsightsRow, logGroupFor, runInsightsQuery, runTimeSeries } from 'serverutils/cloudwatchInsights';
import { Request, Response } from 'types/express';

// Ad questions span days, so the windows run longer than the other insights tabs'.
const WINDOWS = new Set([1440, 4320, 10080, 20160, 43200]);
const DEFAULT_WINDOW = 10080;

const binFor = (windowMinutes: number): string => {
  if (windowMinutes <= 1440) return '1h';
  if (windowMinutes <= 4320) return '3h';
  if (windowMinutes <= 10080) return '6h';
  return '1d';
};

// Logs Insights returns nothing for a sum aliased to its own field's name (sum(filled) as filled),
// so every alias gets a suffix.
const total = (metric: string): string => `${metric}Total`;
const SUMS = AD_METRICS.map((metric) => `sum(${metric}) as ${total(metric)}`).join(', ');
const MAX_ROWS = 10000;

const metricsOf = (row: InsightsRow): AdMetrics => {
  const metrics = emptyAdMetrics();
  for (const metric of AD_METRICS) {
    metrics[metric] = Number(row[total(metric)]) || 0;
  }
  return metrics;
};

const addInto = (target: AdMetrics, source: AdMetrics): void => {
  for (const metric of AD_METRICS) {
    target[metric] += source[metric];
  }
};

const byRevenue = (a: { revenue: number }, b: { revenue: number }) => b.revenue - a.revenue;

class Breakdown {
  private rows = new Map<string, AdBreakdownRow>();

  add(key: string, metrics: AdMetrics): void {
    const row = this.rows.get(key) ?? { key, ...emptyAdMetrics() };
    addInto(row, metrics);
    this.rows.set(key, row);
  }

  sorted(): AdBreakdownRow[] {
    return Array.from(this.rows.values()).sort((a, b) => b.pageviews - a.pageviews || byRevenue(a, b));
  }
}

/**
 * Folds the grouped Insights rows (see serverutils/adTelemetry beaconRows) into the tab's
 * breakdowns. Page rows carry page views and ad script state; placement rows carry requests,
 * outcomes and revenue; size rows repeat the fills split by creative size, so they only feed the
 * size table.
 */
export const buildAdReport = (mainRows: InsightsRow[], geoRows: InsightsRow[]): Omit<AdTelemetryReport, 'points'> => {
  const totals = emptyAdMetrics();
  const byPage = new Breakdown();
  const byDevice = new Breakdown();
  const byPlacement = new Breakdown();
  const byGeo = new Breakdown();
  const sizes = new Map<string, AdSizeRow>();

  for (const row of mainRows) {
    const metrics = metricsOf(row);
    const { kind, page, device, placement, adSize } = splitDims(row.dims ?? '');
    if (kind === 'size') {
      const key = `${placement}|${adSize}`;
      const entry = sizes.get(key) ?? { placement, size: adSize, filled: 0, unpricedFilled: 0, revenue: 0 };
      entry.filled += metrics.filled;
      entry.unpricedFilled += metrics.unpricedFilled;
      entry.revenue += metrics.revenue;
      sizes.set(key, entry);
      continue;
    }
    addInto(totals, metrics);
    byPage.add(page, metrics);
    byDevice.add(device, metrics);
    if (kind === 'placement') {
      byPlacement.add(placement, metrics);
    }
  }

  for (const row of geoRows) {
    if (row.kind !== 'size') {
      byGeo.add(row.geo ?? '-', metricsOf(row));
    }
  }

  return {
    totals,
    byPage: byPage.sorted(),
    byDevice: byDevice.sorted(),
    byPlacement: byPlacement.sorted().sort(byRevenue),
    byGeo: byGeo.sorted(),
    bySize: Array.from(sizes.values()).sort(byRevenue),
  };
};

export const adTelemetryQueryHandler = async (req: Request, res: Response) => {
  const requested = Number(req.body?.windowMinutes);
  const windowMinutes = WINDOWS.has(requested) ? requested : DEFAULT_WINDOW;
  const endTimeMs = Date.now();
  const startTimeMs = endTimeMs - windowMinutes * 60 * 1000;

  try {
    const logGroupName = logGroupFor('adTelemetry');
    const query = { logGroupName, startTimeMs, endTimeMs, limit: MAX_ROWS, timeoutMs: 60000 };
    const [mainRows, geoRows, points] = await Promise.all([
      runInsightsQuery({ ...query, queryString: `stats ${SUMS} by dims` }),
      runInsightsQuery({ ...query, queryString: `stats ${SUMS} by kind, geo` }),
      runTimeSeries({
        logGroupName,
        statsAndFilter:
          "filter kind != 'size' | stats sum(pageviews) as views, sum(filled) as impressions, sum(revenue) as earned",
        binInterval: binFor(windowMinutes),
        startTimeMs,
        endTimeMs,
      }),
    ]);

    const report: AdTelemetryReport = {
      ...buildAdReport(mainRows, geoRows),
      points: points.map((p) => ({
        t: p.t,
        pageviews: p.views ?? 0,
        impressions: p.impressions ?? 0,
        revenue: p.earned ?? 0,
      })),
    };
    return res.status(200).send({
      success: 'true',
      report,
      windowMinutes,
      truncated: mainRows.length >= MAX_ROWS,
    });
  } catch (err) {
    if (isMissingLogGroup(err)) {
      return res.status(200).send({ success: 'true', report: null, windowMinutes, notReady: true });
    }
    req.logger.error(err);
    return res.status(500).send({ success: 'false', error: (err as Error).message });
  }
};

export const routes = [
  {
    method: 'get',
    path: '/',
    handler: [csrfProtection, ensureRole(UserRoles.ADMIN), redirectToAdminTab('adtelemetry')],
  },
  {
    method: 'post',
    path: '/query',
    handler: [csrfProtection, ensureRole(UserRoles.ADMIN), adTelemetryQueryHandler],
  },
];
