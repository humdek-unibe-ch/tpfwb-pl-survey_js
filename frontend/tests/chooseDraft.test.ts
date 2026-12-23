/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

import { describe, expect, it } from 'vitest';
import { chooseDraft } from '../src/runtime/chooseDraft';

describe('chooseDraft', () => {
    it('prefers unsynced answers of the same response', () => {
        const server = { responseId: 'r1', pageNo: 1, data: { q: 'server' } };
        const local = { responseId: 'r1', pageNo: 2, data: { q: 'local' } };
        expect(chooseDraft(server, local)).toBe(local);
    });

    it('ignores another response', () => {
        const server = { responseId: 'r1', pageNo: 1, data: { q: 'server' } };
        const local = { responseId: 'r2', pageNo: 2, data: { q: 'local' } };
        expect(chooseDraft(server, local)).toBe(server);
    });
});
