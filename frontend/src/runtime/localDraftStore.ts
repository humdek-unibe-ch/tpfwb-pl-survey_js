/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * `localStorage`-backed draft cache.
 *
 * The runtime persists per-page autosaves both to the server (cross
 * device) AND to `localStorage` (fast resume on the same device,
 * resilient against transient network failures). This module is the
 * client-only side of that pair.
 *
 * Keying is `<storageNamespace>:<responseId>`. We keep the most
 * recently saved entry per namespace plus an index pointer
 * (`<storageNamespace>:__latest`) for the "no `?responseId=`"
 * resume-on-refresh path.
 */

import type { ISurveyMeta } from './surveyMeta';

export interface ILocalDraftEntry {
    responseId: string;
    pageNo: number;
    data: Record<string, unknown>;
    meta?: ISurveyMeta | null;
    savedAt: string;
    /** Who wrote it (`state.viewer` of the published survey): only they get it back. */
    owner?: string;
    /** False until the server confirmed this revision. Missing (an older entry) counts as synced. */
    synced?: boolean;
    /** Random id of this write, so a late server reply cannot mark a newer write as synced. */
    revision?: string;
}

const LATEST_SUFFIX = ':__latest';

function newDraftRevision(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export class LocalDraftStore {
    /**
     * `owner` is who is answering now (`user:<public id>` or `guest`). The browser is
     * shared by whoever uses it: after a user logs out, the next person must not
     * get their unsent answers.
     */
    constructor(private readonly namespace: string, private readonly owner: string = 'guest') {}

    save(entry: Omit<ILocalDraftEntry, 'savedAt' | 'owner' | 'synced' | 'revision'>): string | null {
        if (!this.isAvailable()) return null;
        const revision = newDraftRevision();
        const stored: ILocalDraftEntry = {
            ...entry,
            savedAt: new Date().toISOString(),
            owner: this.owner,
            synced: false,
            revision,
        };
        try {
            window.localStorage.setItem(this.key(entry.responseId), JSON.stringify(stored));
            window.localStorage.setItem(this.namespace + LATEST_SUFFIX, entry.responseId);
            return revision;
        } catch {
            // Quota exceeded / private mode: silently fall back to
            // server autosave only.
            return null;
        }
    }

    /** Marks this write as confirmed by the server, only if no newer write replaced it. */
    markSynced(responseId: string, revision: string): void {
        const stored = this.load(responseId);
        if (stored === null || stored.revision !== revision) {
            return;
        }
        try {
            window.localStorage.setItem(this.key(responseId), JSON.stringify({ ...stored, synced: true }));
        } catch {
            // ignore
        }
    }

    /** The local answers of this response that the server has not confirmed, or null. */
    loadUnsynced(responseId: string): ILocalDraftEntry | null {
        const stored = this.load(responseId);
        if (stored === null || stored.synced !== false) {
            return null;
        }
        return stored;
    }

    loadLatest(): ILocalDraftEntry | null {
        if (!this.isAvailable()) return null;
        const latest = window.localStorage.getItem(this.namespace + LATEST_SUFFIX);
        if (!latest) return null;
        return this.load(latest);
    }

    load(responseId: string): ILocalDraftEntry | null {
        if (!this.isAvailable()) return null;
        const raw = window.localStorage.getItem(this.key(responseId));
        if (!raw) return null;
        try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && typeof parsed.responseId === 'string') {
                // Someone else's answers (or from before owners were kept): not for this person.
                return (parsed as ILocalDraftEntry).owner === this.owner ? (parsed as ILocalDraftEntry) : null;
            }
        } catch {
            // Drop the unparsable entry below.
        }
        try {
            window.localStorage.removeItem(this.key(responseId));
        } catch {
            // ignore
        }
        return null;
    }

    clear(responseId: string): void {
        if (!this.isAvailable()) return;
        try {
            window.localStorage.removeItem(this.key(responseId));
            const latest = window.localStorage.getItem(this.namespace + LATEST_SUFFIX);
            if (latest === responseId) {
                window.localStorage.removeItem(this.namespace + LATEST_SUFFIX);
            }
        } catch {
            // ignore
        }
    }

    clearAll(): void {
        if (!this.isAvailable()) return;
        try {
            const prefix = `${this.namespace}:`;
            const keysToRemove: string[] = [];
            for (let i = 0; i < window.localStorage.length; i++) {
                const key = window.localStorage.key(i);
                if (key && key.startsWith(prefix)) {
                    keysToRemove.push(key);
                }
            }
            keysToRemove.push(this.namespace + LATEST_SUFFIX);
            for (const key of keysToRemove) {
                window.localStorage.removeItem(key);
            }
        } catch {
            // ignore
        }
    }

    private key(responseId: string): string {
        return `${this.namespace}:${responseId}`;
    }

    private isAvailable(): boolean {
        return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
    }
}
