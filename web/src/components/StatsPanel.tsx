import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FarmStatistics, LiveTurnSnapshot } from '../statistics/computeStatistics';

interface StatsPanelProps {
  stats: FarmStatistics;
  snapshot: LiveTurnSnapshot;
}

export const StatsPanel: React.FC<StatsPanelProps> = ({ stats, snapshot }) => {
  const chartData = useMemo(() => {
    const raw = stats.deliverySeries;
    if (raw.length <= 160) return raw;
    // Downsample cleanly for 400+ turn benchmarks while keeping endpoints and current turn crisp
    const step = Math.ceil(raw.length / 150);
    return raw.filter((_, idx) => idx === 0 || idx === raw.length - 1 || idx % step === 0);
  }, [stats.deliverySeries]);

  const metrics = [
    { label: 'Total Ants', value: stats.totalAnts.toLocaleString(), tone: 'text-slate-100' },
    { label: 'Ants Delivered', value: snapshot.antsDelivered.toLocaleString(), tone: 'text-emerald-400' },
    { label: 'Ants Remaining', value: snapshot.antsRemaining.toLocaleString(), tone: 'text-amber-300' },
    { label: 'Current Turn', value: `${snapshot.currentTurn} / ${stats.totalTurns}`, tone: 'text-sky-400' },
    { label: 'Total Rooms', value: stats.totalRooms.toLocaleString(), tone: 'text-slate-200' },
    { label: 'Total Tunnels', value: stats.totalTunnels.toLocaleString(), tone: 'text-slate-200' },
    { label: 'Total Turns', value: stats.totalTurns.toLocaleString(), tone: 'text-slate-200' },
    {
      label: 'Avg Moves / Turn',
      value: stats.averageMovementsPerTurn.toFixed(2),
      tone: 'text-cyan-300',
    },
    {
      label: 'Paths Used',
      value: stats.pathsUsedCount.toLocaleString(),
      tone: 'text-indigo-300',
    },
  ];

  return (
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-3 gap-2">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="rounded-xl border border-slate-800/90 bg-slate-900/70 px-2.5 py-2"
          >
            <div className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">
              {m.label}
            </div>
            <div className={`mt-0.5 font-mono text-sm font-bold ${m.tone}`}>{m.value}</div>
          </div>
        ))}
      </div>

      {/* Ants Reached Destination Over Time */}
      <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            Ants Delivered Over Time
          </h3>
          <span className="font-mono text-[10px] text-slate-400">
            {snapshot.movesThisTurn} moves on turn {snapshot.currentTurn}
          </span>
        </div>

        <div className="h-44 w-full">
          {chartData.length > 1 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="deliveredGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="turn"
                  stroke="#64748b"
                  fontSize={10}
                  tickLine={false}
                />
                <YAxis
                  stroke="#64748b"
                  fontSize={10}
                  tickLine={false}
                  domain={[0, Math.max(1, stats.totalAnts)]}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#020617',
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    fontSize: '11px',
                    color: '#e2e8f0',
                  }}
                  formatter={(value: number, name: string) => [
                    value,
                    name === 'delivered' ? 'Delivered' : 'Moves',
                  ]}
                  labelFormatter={(label) => `Turn ${label}`}
                />
                <Area
                  type="monotone"
                  dataKey="delivered"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#deliveredGrad)"
                  isAnimationActive={false}
                />
                <ReferenceLine
                  x={snapshot.currentTurn}
                  stroke="#38bdf8"
                  strokeDasharray="3 3"
                  strokeWidth={1.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-slate-500">
              Load a solution with movement turns to render delivery progression.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
