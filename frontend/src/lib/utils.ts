import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined) return 'N/A';
  if (value === 0) return '$0.00';
  if (value < 0.0001) return '<$0.0001';
  return `$${value.toFixed(digits)}`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatContext(tokens: number | null | undefined): string {
  if (!tokens) return 'Variable';
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(tokens % 1_000_000 === 0 ? 0 : 1)}M`;
  return `${Math.round(tokens / 1000)}K`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  // SQLite stores UTC timestamps without a trailing Z or offset; normalize naive ISO strings as UTC
  const normalized =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(iso.trim())
      ? `${iso.trim()}Z`
      : iso;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const PROVIDER_COLORS: Record<string, string> = {
  openai: '#10b981',
  anthropic: '#f59e0b',
  gemini: '#38bdf8',
  deepseek: '#818cf8',
  mistral: '#fb923c',
  cohere: '#c084fc',
  groq: '#f43f5e',
  openrouter: '#22d3ee',
};

export function providerColor(id: string): string {
  return PROVIDER_COLORS[id.toLowerCase()] || '#22d3ee';
}
