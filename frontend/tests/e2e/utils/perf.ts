/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Performance budgets for the Creator E2E (canonical Testing Rule 29).
 * Mirrors the host frontend's `e2e/utils/perf.ts`: a run slower than 2×
 * the budget BLOCKS; 1.5×–2× warns. The Creator is a heavy editor, so its
 * budget is generous relative to plain admin lists.
 *
 * Hard-limit scaling: `TPFWB_E2E_PERF_HARD_MULTIPLIER` (default 1) scales
 * ONLY the blocking limit — never the warn threshold. The kept-alive QA
 * stack sets it to 3 on Windows, where `php -S` is single-threaded.
 */
import { expect } from '@playwright/test';

export const PERF_BUDGETS = {
    loginMs: 500,
    adminPagesListMs: 1000,
    creatorLoadMs: 4000,
} as const;

function hardLimitMultiplier(): number {
    const raw = Number(process.env.TPFWB_E2E_PERF_HARD_MULTIPLIER ?? '1');
    return Number.isFinite(raw) && raw >= 1 ? raw : 1;
}

export async function measure<T>(label: string, budgetMs: number, action: () => Promise<T>): Promise<T> {
    const start = Date.now();
    const result = await action();
    const elapsed = Date.now() - start;

    const multiplier = hardLimitMultiplier();
    const hardLimit = budgetMs * 2 * multiplier;
    const warnLimit = budgetMs * 1.5;
    const scaled = multiplier > 1 ? ` ×${multiplier} single-threaded` : '';

    // eslint-disable-next-line no-console
    console.log(`[perf] ${label}: ${elapsed}ms (budget ${budgetMs}ms, block > ${hardLimit}ms${scaled})`);
    if (elapsed > warnLimit) {
        // eslint-disable-next-line no-console
        console.warn(`[perf][WARN] ${label} ${elapsed}ms exceeds 1.5× budget (${warnLimit}ms)`);
    }

    expect(elapsed, `${label} exceeded perf budget (block > ${hardLimit}ms)`).toBeLessThanOrEqual(hardLimit);
    return result;
}
