/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

export interface IRestoredDraft {
    responseId: string;
    pageNo: number;
    data: Record<string, unknown>;
}

/** Unsynced local answers of the same response win; otherwise the server draft. No clock is compared. */
export function chooseDraft(server: IRestoredDraft | null, unsynced: IRestoredDraft | null): IRestoredDraft | null {
    if (server !== null && unsynced !== null && server.responseId === unsynced.responseId) {
        return unsynced;
    }

    return server;
}
