export const SOURCE_URL: string;
export const MAX_RATIO: number;
export const MIN_RATIO: number;
export class PricingError extends Error {}
export interface PriceTableFile {
  version: string;
  retrievedAt: string;
  models: { id: string; inputPerMTok: number; outputPerMTok: number }[];
  unpriced: { model: string; reason: string; kind?: string }[];
  sources: { url: string; accessedAt: string; covers: string }[];
  multipliers: Record<string, number>;
  [key: string]: unknown;
}
export function planUpdate(
  previous: PriceTableFile,
  markdown: string,
  today: string,
): { changed: boolean; table: PriceTableFile };
export function writeSafely(path: string, table: unknown): void;
