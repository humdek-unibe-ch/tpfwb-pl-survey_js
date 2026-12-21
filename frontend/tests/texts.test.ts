/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

import { afterEach, describe, expect, it } from 'vitest';
import { customText, setCustomQuestionTexts } from '../src/custom-questions/texts';

describe('custom question texts', () => {
    afterEach(() => setCustomQuestionTexts({}));

    it('host text wins over the English default', () => {
        setCustomQuestionTexts({ uploading: 'Hochladen…' });

        expect(customText({}, 'uploading')).toBe('Hochladen…');
    });

    it('authored text wins over the host text', () => {
        setCustomQuestionTexts({ uploading: 'Hochladen…' });

        expect(
            customText({ getLocalizableStringText: () => 'Wird hochgeladen…' }, 'uploading'),
        ).toBe('Wird hochgeladen…');
    });
});
