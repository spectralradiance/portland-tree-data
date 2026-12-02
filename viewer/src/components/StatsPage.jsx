import { useMemo, useState } from 'react';
import { BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { CATEGORICAL, INK, NEIGHBORHOOD_METRICS, STATUS } from '../constants';
import { capitalize, formatInteger, formatValue } from '../utils';

Chart.register(BarElement, CategoryScale, LinearScale, Tooltip);
Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", sans-serif';
Chart.defaults.color = INK.secondary;

const CONDITION_COLORS = {
  Excellent: STATUS.good, Good: STATUS.good, Fair: STATUS.warning, Poor: STATUS.serious, Dead: STATUS.critical,
};

// One series per chart, so no legend box: the card title names it.
function barOptions({ horizontal = false, percent = false } = {}) {
  const valueAxis = {
    beginAtZero: true,
    grid: { color: INK.grid },
    border: { display: false },
    ticks: {
      // One number style per axis: compact only when the axis reaches 10K.
      callback(value) {
        if (percent) return `${Math.round(value * 100)}%`;
        return formatValue(value, this.max >= 10000 ? 'compact' : 'integer');
      },
    },
  };
  const categoryAxis = { grid: { display: false }, border: { color: INK.baseline } };
  return {
    indexAxis: horizontal ? 'y' : 'x',
    maintainAspectRatio: false,
    animation: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: context => {
            const value = horizontal ? context.parsed.x : context.parsed.y;
            return percent ? formatValue(value, 'percent') : `${formatInteger(value)} trees`;
          },
        },
      },
    },
    scales: horizontal ? { x: valueAxis, y: categoryAxis } : { x: categoryAxis, y: valueAxis },
  };
}

function barDataset(values, colors) {
  return {
    data: values,
    backgroundColor: colors,
    borderRadius: 4,
    borderSkipped: 'start',
    maxBarThickness: 18,
  };
}

function ChartCard({ title, subtitle, height = 320, children }) {
  return (
    <section className="card card-border bg-base-100">
      <div className="card-body gap-2 p-4">
        <h2 className="text-sm font-bold">{title}</h2>
        {subtitle && <p className="text-xs text-base-content/60">{subtitle}</p>}
        <div style={{ height }}>{children}</div>
      </div>
    </section>
  );
}

function StatTile({ label, value, detail }) {
  return (
    <div className="rounded-box border border-base-300 bg-base-100 px-4 py-3">
      <div className="text-xs text-base-content/60">{label}</div>
      <div className="text-2xl font-semibold">{value}</div>
      {detail && <div className="text-xs text-base-content/50">{detail}</div>}
    </div>
  );
}

// 10-20-30: one meter per level, filled to the citywide top share against
// its limit.  Over the limit takes the critical status color + icon + label.
function DiversityMeters({ diversity, statistics }) {
  const tops = { species: statistics.top_species[0], genus: statistics.top_genera[0], family: statistics.top_families[0] };
  return (
    <section className="card card-border bg-base-100">
      <div className="card-body gap-3 p-4">
        <h2 className="text-sm font-bold">10-20-30 diversity guideline</h2>
        <p className="text-xs text-base-content/60">
          No single species above 10% of trees, genus above 20%, or family above 30%. {diversity.neighborhoods_meeting} of{' '}
          {diversity.neighborhoods_with_trees} neighborhoods meet all three.
        </p>
        {Object.entries(diversity.limits).map(([level, limit]) => {
          const share = diversity.citywide_top_share[level];
          const over = share > limit;
          return (
            <div key={level} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span><span className="font-semibold capitalize">{level}</span> · {capitalize(tops[level]?.label)}</span>
                <span className="tabular whitespace-nowrap">
                  {formatValue(share, 'percent')} of {Math.round(limit * 100)}% limit{' '}
                  {over
                    ? <span className="badge badge-sm" style={{ background: STATUS.critical, color: '#fff' }}>&#9888; Over</span>
                    : <span className="badge badge-sm badge-ghost">&#10003; Within</span>}
                </span>
              </div>
              <div className="h-2 w-full rounded-full" style={{ background: '#cce3fd' }}>
                <div className="h-2 rounded-full" style={{
                  width: `${Math.min(100, (share / limit) * 100)}%`,
                  background: over ? STATUS.critical : CATEGORICAL[0],
                }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const TABLE_COLUMNS = [
  { key: 'name', label: 'Neighborhood', format: 'text' },
  ...NEIGHBORHOOD_METRICS.map(({ key, label, format }) => ({ key, label, format })),
  { key: 'heritage_tree_count', label: 'Heritage trees', format: 'integer' },
];

// The table view: every neighborhood metric, sortable.
function NeighborhoodTable({ rows, onSelectNeighborhood }) {
  const [sort, setSort] = useState({ key: 'street_trees_per_km2', descending: true });
  const sorted = useMemo(() => {
    const copy = rows.filter(row => row.tree_count > 0);
    copy.sort((a, b) => {
      const left = a[sort.key];
      const right = b[sort.key];
      if (left === right) return 0;
      if (left === null) return 1;
      if (right === null) return -1;
      const order = typeof left === 'string' ? left.localeCompare(right) : left - right;
      return sort.descending ? -order : order;
    });
    return copy;
  }, [rows, sort]);

  return (
    <section className="card card-border bg-base-100">
      <div className="card-body gap-2 p-4">
        <h2 className="text-sm font-bold">Neighborhoods</h2>
        <p className="text-xs text-base-content/60">Select a column to sort; select a row to open it on the map.</p>
        <div className="max-h-[32rem] overflow-auto">
          <table className="table table-pin-rows table-xs">
            <thead>
              <tr>
                {TABLE_COLUMNS.map(column => (
                  <th key={column.key} className={column.format === 'text' ? '' : 'text-right'}>
                    <button type="button" className="font-semibold"
                      onClick={() => setSort(previous => ({ key: column.key, descending: previous.key === column.key ? !previous.descending : column.format !== 'text' }))}>
                      {column.label}{sort.key === column.key ? (sort.descending ? ' ↓' : ' ↑') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map(row => (
                <tr key={row.neighborhood_id} className="hover cursor-pointer" onClick={() => onSelectNeighborhood(row.neighborhood_id)}>
                  {TABLE_COLUMNS.map(column => (
                    <td key={column.key} className={column.format === 'text' ? 'font-medium' : 'tabular text-right'}>
                      {column.format === 'text' ? row[column.key] : formatValue(row[column.key], column.format)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function StatsPage({ data, onSelectNeighborhood }) {
  const { statistics, neighborhoods } = data;
  if (!statistics || !neighborhoods) return null;
  const { totals } = statistics;
  const topSpecies = statistics.top_species;
  const benefits = statistics.park_benefits;

  return (
    <div className="h-full overflow-y-auto bg-base-200">
      <div className="mx-auto max-w-6xl space-y-4 p-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <StatTile label="Inventoried trees" value={formatValue(totals.tree_count, 'compact')}
            detail={`${formatInteger(totals.street_tree_count)} street · ${formatInteger(totals.park_tree_count)} park`} />
          <StatTile label="Species" value={formatInteger(totals.species_count)}
            detail={`${totals.genus_count} genera · ${totals.family_count} families`} />
          <StatTile label="Native species share" value={formatValue(statistics.native_share, 'percent')}
            detail={`of ${formatValue(statistics.native_known_count, 'compact')} classified trees`} />
          <StatTile label="Heritage and Merit trees" value={formatInteger(totals.heritage_tree_count)} />
          <StatTile label="Park tree benefits per year" value={formatValue(benefits.annual_benefits_usd, 'usd')}
            detail={`${formatValue(benefits.carbon_storage_lb / 2000, 'compact')} tons of carbon stored`} />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard title="Most common species" subtitle="Street and park trees, top 15" height={420}>
            <Bar options={barOptions({ horizontal: true })} data={{
              labels: topSpecies.map(row => capitalize(row.label.replace(/ \(.*\)$/, ''))),
              datasets: [barDataset(topSpecies.map(row => row.count), CATEGORICAL[0])],
            }} />
          </ChartCard>
          <div className="space-y-4">
            <DiversityMeters diversity={statistics.diversity_10_20_30} statistics={statistics} />
            <ChartCard title="Most common genera" subtitle="Share of trees with a known species" height={220}>
              <Bar options={barOptions({ horizontal: true, percent: true })} data={{
                labels: statistics.top_genera.slice(0, 8).map(row => row.label),
                datasets: [barDataset(statistics.top_genera.slice(0, 8).map(row => row.share), CATEGORICAL[0])],
              }} />
            </ChartCard>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <ChartCard title="Condition" subtitle="As rated at inventory" height={240}>
            <Bar options={barOptions()} data={{
              labels: statistics.condition.map(row => row.value),
              datasets: [barDataset(statistics.condition.map(row => row.count), statistics.condition.map(row => CONDITION_COLORS[row.value]))],
            }} />
          </ChartCard>
          <ChartCard title="Trunk diameter" subtitle="Diameter at breast height" height={240}>
            <Bar options={barOptions()} data={{
              labels: statistics.dbh_bins.map(row => row.value),
              datasets: [barDataset(statistics.dbh_bins.map(row => row.count), CATEGORICAL[0])],
            }} />
          </ChartCard>
          <ChartCard title="Leaf type" subtitle="From each tree's species" height={240}>
            <Bar options={barOptions({ horizontal: true })} data={{
              labels: statistics.functional_type.map(row => row.value),
              datasets: [barDataset(statistics.functional_type.map(row => row.count), CATEGORICAL[0])],
            }} />
          </ChartCard>
        </div>

        <NeighborhoodTable rows={neighborhoods} onSelectNeighborhood={onSelectNeighborhood} />

        <p className="text-xs text-base-content/50">
          Inventory dates {totals.inventory_first_date} to {totals.inventory_last_date}. {formatInteger(totals.trees_outside_neighborhoods)} trees
          fall outside every neighborhood polygon and count only in citywide totals. Park benefits are the City's i-Tree estimates.
        </p>
      </div>
    </div>
  );
}
