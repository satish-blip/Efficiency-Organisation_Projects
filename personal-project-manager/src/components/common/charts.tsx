/**
 * Chart.js registration and shared theming. Colours read the CSS design tokens so charts match
 * light and dark mode.
 */
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartOptions,
} from 'chart.js';
import { useEffect, useState } from 'react';

ChartJS.register(ArcElement, BarController, BarElement, CategoryScale, DoughnutController, Filler, Legend, LinearScale, LineController, LineElement, PointElement, Tooltip);

/** Categorical palette (muted, colour-blind aware ordering). */
export const SERIES = ['#5b5bd6', '#12a594', '#f76b15', '#d6409f', '#0d74ce', '#ad7f58', '#8e4ec6', '#2b9a66', '#e5484d', '#8b8d98'];

export function useChartTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  const text = dark ? '#9898a3' : '#71717a';
  const grid = dark ? 'rgba(255,255,255,0.06)' : 'rgba(24,24,27,0.06)';
  ChartJS.defaults.font.family = "'Inter Variable', ui-sans-serif, system-ui, sans-serif";
  ChartJS.defaults.font.size = 11;
  ChartJS.defaults.color = text;
  return { dark, text, grid, primary: dark ? '#7c7cf0' : '#5b5bd6' };
}

export function baseOptions<T extends 'bar' | 'line'>(theme: ReturnType<typeof useChartTheme>, extra: ChartOptions<T> = {} as ChartOptions<T>): ChartOptions<T> {
  const opts = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 500 },
    interaction: { mode: 'index' as const, intersect: false },
    plugins: {
      legend: { display: false, labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true, padding: 14 } },
      tooltip: {
        backgroundColor: theme.dark ? '#ededef' : '#18181b',
        titleColor: theme.dark ? '#18181b' : '#fff',
        bodyColor: theme.dark ? '#18181b' : '#fff',
        padding: 10,
        cornerRadius: 8,
        boxPadding: 4,
        usePointStyle: true,
      },
    },
    scales: {
      x: { grid: { display: false }, border: { display: false }, ticks: { color: theme.text, maxRotation: 0, autoSkipPadding: 12 } },
      y: { grid: { color: theme.grid }, border: { display: false }, ticks: { color: theme.text, precision: 0 }, beginAtZero: true },
    },
  };
  return deepMerge(opts, extra as Record<string, unknown>) as ChartOptions<T>;
}

function deepMerge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? deepMerge(a[k] as Record<string, unknown>, v as Record<string, unknown>) : v;
  }
  return out;
}

export function ChartLegend({ items }: { items: { label: string; color: string; value?: string | number }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5 text-[0.72rem] text-muted-foreground">
          <span className="size-2 rounded-[3px]" style={{ background: i.color }} />
          {i.label}
          {i.value !== undefined && <b className="font-semibold text-foreground tabular-nums">{i.value}</b>}
        </span>
      ))}
    </div>
  );
}
