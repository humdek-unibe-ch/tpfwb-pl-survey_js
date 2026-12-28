/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Guest secrets in the app: an app without a secure random source takes its
 * guest key from the server, and the claim token of a link code's response is
 * kept in the plugin's device storage. A logout and a server switch forget both
 * (the host empties the storage); a guest who signs in keeps them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IMobileHostRequest, IMobileHostResponse, IMobileHostServices } from '@tpfwb/shared/plugin-sdk';

const ref = { pageId: 494, sectionId: 4141 };
const claim = { key: 'k'.repeat(32), token: 'a'.repeat(64) };

describe('guest secrets in the app', () => {
    const items: Record<string, string> = {};
    const requests: IMobileHostRequest[] = [];
    const replies: unknown[] = [];
    let token: string | null = null;
    let server = 'https://cms.example.com';
    const host: IMobileHostServices = {
        apiBaseUrl: () => server,
        getAccessToken: () => token,
        request: async <TData>(req: IMobileHostRequest): Promise<IMobileHostResponse<TData>> => {
            requests.push(req);
            return { ok: true, status: 200, data: { data: replies.shift() } as TData };
        },
        getPluginStorage: () => ({
            getItem: async (key) => items[key] ?? null,
            setItem: async (key, value) => {
                items[key] = value;
            },
            removeItem: async (key) => {
                delete items[key];
            },
            clear: async () => undefined,
        }),
    };

    /** What the app does at logout and server switch; the storage of another user is empty too. */
    const emptyStorage = () => {
        for (const key of Object.keys(items)) delete items[key];
    };
    const sent = (header: string) => requests.at(-1)?.headers?.[header];

    beforeEach(() => {
        vi.resetModules();
        emptyStorage();
        requests.length = 0;
        replies.length = 0;
        token = null;
        server = 'https://cms.example.com';
    });
    afterEach(() => vi.unstubAllGlobals());

    it('takes the guest key the server made when the app has no secure random source', async () => {
        vi.stubGlobal('crypto', undefined);
        const api = await import('../../src/api/surveys');
        const guestKey = 'AB'.repeat(16);
        replies.push({ state: { guestKey } }, null);

        await api.restoreGuestKey(host);
        await api.loadPublishedSurvey(host, 'SV_1', ref);
        await api.fetchDraft(host, 'SV_1', ref);

        expect(requests[0]?.headers?.['X-SurveyJs-Guest-Key']).toBeUndefined();
        expect(requests[1]?.headers?.['X-SurveyJs-Guest-Key']).toBe(guestKey);
        expect(items.guest_key).toBe(guestKey);
    });

    it('keeps the claim token on the device and sends it after a restart', async () => {
        let api = await import('../../src/api/surveys');
        replies.push({ responseId: 'R_1', claim });
        await api.saveProgress(host, 'SV_1', ref, { pageNo: 0, payload: {} });

        vi.resetModules();
        api = await import('../../src/api/surveys');
        replies.push({ state: { claimKey: claim.key } }, null);
        await api.loadPublishedSurvey(host, 'SV_1', ref);
        await api.fetchDraft(host, 'SV_1', ref);

        expect(requests[2]?.headers?.['X-SurveyJs-Claim-Token']).toBe(claim.token);
        expect(requests[2]?.query).not.toHaveProperty('claim_token');
    });

    it('sends the guest key and the claim token as headers, never in the URL', async () => {
        const api = await import('../../src/api/surveys');
        replies.push({ responseId: 'R_1', claim }, { state: { claimKey: claim.key } }, null);
        await api.saveProgress(host, 'SV_1', ref, { pageNo: 0, payload: {} });
        await api.loadPublishedSurvey(host, 'SV_1', ref);
        await api.fetchDraft(host, 'SV_1', ref, 'R_1');

        for (const req of requests) {
            expect(req.query).toMatchObject({ page_id: 494, section_id: 4141 });
            expect(req.query).not.toHaveProperty('guest_key');
            expect(req.query).not.toHaveProperty('claim_token');
            expect(req.headers?.['X-SurveyJs-Guest-Key']).toMatch(/^[0-9a-f]{32}$/);
        }
        expect(requests[0]?.headers).not.toHaveProperty('X-SurveyJs-Claim-Token');
        expect(requests[2]?.headers?.['X-SurveyJs-Claim-Token']).toBe(claim.token);
        expect(requests[2]?.query?.responseId).toBe('R_1');
    });

    it('forgets the guest and the claim after a logout', async () => {
        const api = await import('../../src/api/surveys');
        token = 'jwt';
        await api.restoreGuestKey(host);
        replies.push({ responseId: 'R_1', claim }, { state: {} });
        await api.saveProgress(host, 'SV_1', ref, { pageNo: 0, payload: {} });
        const before = sent('X-SurveyJs-Guest-Key');
        expect(before).toMatch(/^[0-9a-f]{32}$/);

        emptyStorage();
        token = null;
        await api.restoreGuestKey(host);
        await api.loadPublishedSurvey(host, 'SV_1', ref);

        expect(sent('X-SurveyJs-Guest-Key')).toMatch(/^[0-9a-f]{32}$/);
        expect(sent('X-SurveyJs-Guest-Key')).not.toBe(before);
        expect(sent('X-SurveyJs-Guest-Key')).toBe(items.guest_key);
        expect(requests.at(-1)?.headers).not.toHaveProperty('X-SurveyJs-Claim-Token');
    });

    it('forgets a guest whose storage was emptied', async () => {
        const api = await import('../../src/api/surveys');
        await api.restoreGuestKey(host);
        const before = items.guest_key;

        emptyStorage();
        await api.restoreGuestKey(host);

        expect(items.guest_key).toMatch(/^[0-9a-f]{32}$/);
        expect(items.guest_key).not.toBe(before);
    });

    it('forgets the guest on another server', async () => {
        const api = await import('../../src/api/surveys');
        await api.restoreGuestKey(host);
        replies.push({ responseId: 'R_1', claim }, { state: {} });
        await api.saveProgress(host, 'SV_1', ref, { pageNo: 0, payload: {} });
        const before = sent('X-SurveyJs-Guest-Key');

        emptyStorage();
        server = 'https://other.example.com';
        await api.restoreGuestKey(host);
        await api.loadPublishedSurvey(host, 'SV_1', ref);

        expect(sent('X-SurveyJs-Guest-Key')).toMatch(/^[0-9a-f]{32}$/);
        expect(sent('X-SurveyJs-Guest-Key')).not.toBe(before);
        expect(sent('X-SurveyJs-Guest-Key')).toBe(items.guest_key);
        expect(requests.at(-1)?.headers).not.toHaveProperty('X-SurveyJs-Claim-Token');
    });

    it('a guest who signs in keeps the key and the claim', async () => {
        const api = await import('../../src/api/surveys');
        await api.restoreGuestKey(host);
        replies.push({ responseId: 'R_1', claim }, { state: { claimKey: claim.key } });
        await api.saveProgress(host, 'SV_1', ref, { pageNo: 0, payload: {} });
        const before = sent('X-SurveyJs-Guest-Key');

        emptyStorage();
        token = 'jwt';
        await api.restoreGuestKey(host);
        await api.loadPublishedSurvey(host, 'SV_1', ref);

        expect(before).toMatch(/^[0-9a-f]{32}$/);
        expect(sent('X-SurveyJs-Guest-Key')).toBe(before);
        expect(sent('X-SurveyJs-Claim-Token')).toBe(claim.token);
        expect(items.guest_key).toBe(before);
    });

    it('two surveys opened together share one key', async () => {
        const api = await import('../../src/api/surveys');
        await Promise.all([api.restoreGuestKey(host), api.restoreGuestKey(host)]);
        replies.push({ state: {} }, { state: {} });
        await api.loadPublishedSurvey(host, 'SV_1', ref);
        await api.loadPublishedSurvey(host, 'SV_2', { ...ref, sectionId: 4142 });

        expect(items.guest_key).toMatch(/^[0-9a-f]{32}$/);
        expect(requests.map((req) => req.headers?.['X-SurveyJs-Guest-Key'])).toEqual([items.guest_key, items.guest_key]);
    });
});
