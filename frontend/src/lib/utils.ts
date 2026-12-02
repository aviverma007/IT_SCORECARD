import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Deterministic pseudo-random so sample data looks the same on every load. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const uid = (p = "r") => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export function groupBy<T>(rows: T[], key: (r: T) => string) {
  const m: Record<string, T[]> = {};
  for (const r of rows) (m[key(r)] ??= []).push(r);
  return m;
}
