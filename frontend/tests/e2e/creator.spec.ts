/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Golden workflow (web): the SurveyJS Creator admin page loads and is
 * editable for an admin who holds `surveyjs.survey.update`
 * (plan Slice 8D; golden workflow §19.5 "Survey lifecycle").
 *
 * Exercises the real host frontend with this plugin mounted:
 *   1. A QA admin logs in (perf budget: login).
 *   2. They open the plugin's survey list (perf budget: list).
 *   3. The public effect — the Surveys admin surface — is asserted
 *      (canonical Testing Rule 17: assert the domain-visible effect,
 *      not a status code).
 *   4. They open the Design tab of a survey (a supplied QA id, or a
 *      survey created in this run) and the SurveyJS Creator root
 *      (`.svc-creator`) mounts (perf budget: creator load).
 *
 * Requires a prepared QA stack + QA admin env (see tests/e2e/utils/env.ts).
 * Skips cleanly when that env is absent so it never fails on a machine
 * without a running stack.
 */
import { test, expect } from '@playwright/test';
import { creatorEnv, isCreatorE2eConfigured } from './utils/env';
import { loginAs } from './utils/loginAs';
import { measure, PERF_BUDGETS } from './utils/perf';

test.describe('golden: the SurveyJS Creator admin page loads for a manage-capable admin', () => {
    test.skip(
        !isCreatorE2eConfigured(),
        'Set QA_ADMIN_EMAIL + QA_ADMIN_PASSWORD (and run a QA stack with the plugin mounted) to execute the Creator E2E.',
    );

    test('admin opens the SurveyJS admin page and reaches the Designer', async ({ page }) => {
        const env = creatorEnv();

        await measure('login', PERF_BUDGETS.loginMs, () =>
            loginAs(page, env.email, env.password, env.loginKeyword),
        );

        await measure('surveyjsAdminList', PERF_BUDGETS.adminPagesListMs, async () => {
            await page.goto(env.adminPath);
            await expect(page.getByRole('heading', { name: 'Surveys' })).toBeVisible();
            await expect(page.getByRole('button', { name: /new survey/i })).toBeVisible();
        });

        await measure('creatorLoad', PERF_BUDGETS.creatorLoadMs, async () => {
            if (env.surveyId) {
                await page.goto(`${env.adminPath}?view=design&id=${encodeURIComponent(env.surveyId)}`);
            } else {
                await page.getByRole('button', { name: /new survey/i }).click();
                await page.getByLabel('Name').fill(`QA Creator ${Date.now()}`);
                await page.getByRole('button', { name: /create and edit/i }).click();
            }
            await expect(page.getByRole('tab', { name: /^design$/i })).toBeVisible();
            await expect(page.locator('.svc-creator, .svc-creator__content-wrapper').first()).toBeVisible();
        });

        await expect(page.getByText(/failed to load|something went wrong/i)).toHaveCount(0);
    });
});
