import React, { useCallback, useContext, useEffect, useState } from 'react';

import { AdBreakdownRow, AdMetrics, AdTelemetryReport } from '@utils/datatypes/AdTelemetry';

import { colorForIndex, formatBucketLabel, LineChart } from 'components/admin/AdminCharts';
import { Card, CardBody, CardHeader } from 'components/base/Card';
import { Flexbox } from 'components/base/Layout';
import Select from 'components/base/Select';
import Spinner from 'components/base/Spinner';
import Table from 'components/base/Table';
import Text from 'components/base/Text';
import { CSRFContext } from 'contexts/CSRFContext';

const DEFAULT_WINDOW = '10080';

const WINDOW_OPTIONS = [
  { value: '1440', label: 'Last 24 hours' },
  { value: '4320', label: 'Last 3 days' },
  { value: '10080', label: 'Last 7 days' },
  { value: '20160', label: 'Last 14 days' },
  { value: '43200', label: 'Last 30 days' },
];

const DASH = '—';

const ratio = (n: number, d: number): number | null => (d > 0 ? n / d : null);
const count = (n: number): string => Math.round(n).toLocaleString();
const percent = (value: number | null): string => (value === null ? DASH : `${(value * 100).toFixed(1)}%`);
const decimal = (value: number | null): string => (value === null ? DASH : value.toFixed(2));
const dollars = (value: number | null): string => (value === null ? DASH : `$${value.toFixed(2)}`);

// Requests the ad network actually ran: skipped and cancelled ones never reached an auction.
const auctions = (m: AdMetrics): number => m.requests - m.skipped - m.cancelled;
// Refresh fills have no request event, so they're left out of the fill rate.
const fillRate = (m: AdMetrics): number | null => ratio(m.filled - m.refreshFilled, auctions(m));
// Fills with no price add nothing to revenue, so CPMs average over priced fills only.
const avgCpm = (revenue: number, filled: number, unpriced: number): number | null =>
  ratio(revenue * 1000, filled - unpriced);
const rpm = (m: AdMetrics): number | null => ratio(m.revenue * 1000, m.pageviews);

const Stat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="min-w-[140px] flex-1 rounded-md border border-border p-3">
    <Text xs className="text-text-secondary">
      {label}
    </Text>
    <Text lg semibold className="block">
      {value}
    </Text>
  </div>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <Flexbox direction="col" gap="1">
    <Text sm semibold>
      {title}
    </Text>
    {children}
  </Flexbox>
);

const audienceHeaders = (label: string) => [
  label,
  'Pageviews',
  'Imp / PV',
  'Fill rate',
  'Unpriced',
  'Avg CPM',
  'Priced RPM',
  'Priced revenue',
];

const audienceRows = (label: string, rows: AdBreakdownRow[]) =>
  rows.map((row) => ({
    [label]: row.key,
    Pageviews: count(row.pageviews),
    'Imp / PV': decimal(ratio(row.filled, row.pageviews)),
    'Fill rate': percent(fillRate(row)),
    Unpriced: percent(ratio(row.unpricedFilled, row.filled)),
    'Avg CPM': dollars(avgCpm(row.revenue, row.filled, row.unpricedFilled)),
    'Priced RPM': dollars(rpm(row)),
    'Priced revenue': dollars(row.revenue),
  }));

const AdsTab: React.FC = () => {
  const { callApi } = useContext(CSRFContext);
  const [windowMinutes, setWindowMinutes] = useState(DEFAULT_WINDOW);
  const [report, setReport] = useState<AdTelemetryReport | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [notReady, setNotReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runQuery = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await callApi('/admin/adtelemetry/query', { windowMinutes: Number(windowMinutes) });
      const json = await res.json();
      if (json.success === 'true') {
        setReport(json.report);
        setTruncated(!!json.truncated);
        setNotReady(!!json.notReady);
      } else {
        setError(json.error || 'Query failed');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [callApi, windowMinutes]);

  useEffect(() => {
    runQuery();
  }, [runQuery]);

  const renderReport = (r: AdTelemetryReport) => {
    const t = r.totals;
    const win = Number(windowMinutes);
    const labels = r.points.map((p) => formatBucketLabel(p.t, win));
    const splitRows = (label: string, parts: { name: string; filled: number; unpriced: number; revenue: number }[]) =>
      parts.map(({ name, filled, unpriced, revenue }) => ({
        [label]: name,
        Impressions: count(filled),
        Unpriced: percent(ratio(unpriced, filled)),
        'Avg CPM': dollars(avgCpm(revenue, filled, unpriced)),
        'Priced revenue': dollars(revenue),
      }));

    return (
      <Flexbox direction="col" gap="4">
        <Flexbox direction="row" gap="2" wrap="wrap">
          <Stat label="Pageviews" value={count(t.pageviews)} />
          <Stat label="Ad script loaded" value={percent(ratio(t.sdkLoaded, t.pageviews))} />
          <Stat label="Ad blocked" value={percent(ratio(t.adBlock, t.pageviews))} />
          <Stat label="Impressions / pageview" value={decimal(ratio(t.filled, t.pageviews))} />
          <Stat label="Fill rate" value={percent(fillRate(t))} />
          <Stat label="Unpriced impressions" value={percent(ratio(t.unpricedFilled, t.filled))} />
          <Stat label="Avg CPM" value={dollars(avgCpm(t.revenue, t.filled, t.unpricedFilled))} />
          <Stat label="Priced RPM" value={dollars(rpm(t))} />
          <Stat label="Priced revenue" value={dollars(t.revenue)} />
        </Flexbox>
        {truncated && (
          <Text sm className="text-text-red">
            Results truncated
          </Text>
        )}
        <Flexbox direction="row" gap="2" wrap="wrap">
          <div className="min-w-[280px] flex-1">
            <Text sm semibold>
              Pageviews and impressions
            </Text>
            <LineChart
              labels={labels}
              datasets={[
                { label: 'Pageviews', data: r.points.map((p) => p.pageviews), color: colorForIndex(0) },
                { label: 'Impressions', data: r.points.map((p) => p.impressions), color: colorForIndex(1) },
              ]}
            />
          </div>
          <div className="min-w-[280px] flex-1">
            <Text sm semibold>
              Priced revenue
            </Text>
            <LineChart
              labels={labels}
              datasets={[{ label: 'Priced revenue', data: r.points.map((p) => p.revenue), color: colorForIndex(2) }]}
            />
          </div>
        </Flexbox>
        <Section title="By page">
          <Table headers={audienceHeaders('Page')} rows={audienceRows('Page', r.byPage)} />
        </Section>
        <Section title="By device">
          <Table headers={audienceHeaders('Device')} rows={audienceRows('Device', r.byDevice)} />
        </Section>
        <Section title="By placement">
          <Table
            headers={[
              'Placement',
              'Requests',
              'Fill rate',
              'Timed out',
              'Blocked',
              'From refresh',
              'Unpriced',
              'Avg CPM',
              'Priced revenue',
            ]}
            rows={r.byPlacement.map((row) => ({
              Placement: row.key,
              Requests: count(row.requests),
              'Fill rate': percent(fillRate(row)),
              'Timed out': percent(ratio(row.timedOut, auctions(row))),
              Blocked: percent(ratio(row.blocked, auctions(row))),
              'From refresh': percent(ratio(row.refreshFilled, row.filled)),
              Unpriced: percent(ratio(row.unpricedFilled, row.filled)),
              'Avg CPM': dollars(avgCpm(row.revenue, row.filled, row.unpricedFilled)),
              'Priced revenue': dollars(row.revenue),
            }))}
          />
        </Section>
        <Section title="By size">
          <Table
            headers={['Placement', 'Size', 'Impressions', 'Unpriced', 'Avg CPM', 'Priced revenue']}
            rows={r.bySize.map((row) => ({
              Placement: row.placement,
              Size: row.size,
              Impressions: count(row.filled),
              Unpriced: percent(ratio(row.unpricedFilled, row.filled)),
              'Avg CPM': dollars(avgCpm(row.revenue, row.filled, row.unpricedFilled)),
              'Priced revenue': dollars(row.revenue),
            }))}
          />
        </Section>
        <Section title="By country">
          <Table headers={audienceHeaders('Country')} rows={audienceRows('Country', r.byGeo.slice(0, 25))} />
        </Section>
        <Section title="Hashed email">
          <Table
            headers={['Hashed email', 'Impressions', 'Unpriced', 'Avg CPM', 'Priced revenue']}
            rows={splitRows('Hashed email', [
              { name: 'With', filled: t.hashedFilled, unpriced: t.hashedUnpriced, revenue: t.hashedRevenue },
              {
                name: 'Without',
                filled: t.filled - t.hashedFilled,
                unpriced: t.unpricedFilled - t.hashedUnpriced,
                revenue: t.revenue - t.hashedRevenue,
              },
            ])}
          />
        </Section>
        <Section title="Refreshes">
          <Table
            headers={['Load', 'Impressions', 'Unpriced', 'Avg CPM', 'Priced revenue']}
            rows={splitRows('Load', [
              {
                name: 'First',
                filled: t.filled - t.refreshFilled,
                unpriced: t.unpricedFilled - t.refreshUnpriced,
                revenue: t.revenue - t.refreshRevenue,
              },
              { name: 'Refresh', filled: t.refreshFilled, unpriced: t.refreshUnpriced, revenue: t.refreshRevenue },
            ])}
          />
        </Section>
      </Flexbox>
    );
  };

  return (
    <Card>
      <CardHeader>
        <Flexbox direction="row" justify="between" alignItems="center" className="w-full">
          <Text semibold xl>
            Ads
          </Text>
          <Select label="Time frame" dense options={WINDOW_OPTIONS} value={windowMinutes} setValue={setWindowMinutes} />
        </Flexbox>
      </CardHeader>
      <CardBody>
        {loading ? (
          <Flexbox direction="row" justify="center" className="w-full py-4">
            <Spinner />
          </Flexbox>
        ) : error ? (
          <Text className="text-text-red">{error}</Text>
        ) : notReady || !report ? (
          <Text className="text-text-secondary">No ad telemetry yet</Text>
        ) : (
          renderReport(report)
        )}
      </CardBody>
    </Card>
  );
};

export default AdsTab;
