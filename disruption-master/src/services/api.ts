import {
  AppConfig,
  Disruption,
  DisruptionUpdateHistory,
  IdAlignMode,
  IdMatchReport,
  OutletMaster,
  SheetSourceKey,
  SyncStatus,
  SyncStatuses,
} from '../types';

const API_BASE = '/api';

export async function fetchOutlets(searchQuery = ''): Promise<OutletMaster[]> {
  const res = await fetch(
    `${API_BASE}/outlets${searchQuery ? `?q=${encodeURIComponent(searchQuery)}` : ''}`
  );
  if (!res.ok) {
    throw new Error(`Could not load the store master (${res.status}).`);
  }
  const data = await res.json();
  return data.outlets || [];
}

export async function fetchOutletById(outletId: string): Promise<OutletMaster | null> {
  const res = await fetch(`${API_BASE}/outlets/${encodeURIComponent(outletId)}`);
  // 404 is a real answer: no such outlet in the master.
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Could not look that outlet up (${res.status}).`);
  }
  return res.json();
}

export async function fetchSyncStatus(): Promise<SyncStatus> {
  const res = await fetch(`${API_BASE}/sync/status`);
  if (!res.ok) {
    throw new Error(`Could not read the sync status (${res.status}).`);
  }
  return res.json();
}

export async function triggerSyncNow(): Promise<{ success: boolean; count: number; error?: string; status: SyncStatus }> {
  try {
    const res = await fetch(`${API_BASE}/sync/now`, { method: 'POST' });
    if (res.ok) {
      return await res.json();
    }
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `HTTP ${res.status}`);
  } catch (err: any) {
    return {
      success: false,
      count: 0,
      error: err.message || 'Failed to sync with Google Sheet',
      status: {
        lastSyncTime: null,
        lastAttemptedTime: new Date().toLocaleTimeString(),
        status: 'Failed',
        recordsCount: 0,
        errorDetails: err.message,
      },
    };
  }
}

/** An idle placeholder used when a feed has nothing to report yet. */
function idleStatus(): SyncStatus {
  return {
    lastSyncTime: null,
    lastAttemptedTime: null,
    status: 'Idle',
    recordsCount: 0,
    errorDetails: null,
    source: 'Not configured yet',
  };
}

/** All three feeds at once, for the side-by-side view in Settings. */
export async function fetchSyncStatuses(): Promise<SyncStatuses> {
  try {
    const res = await fetch(`${API_BASE}/sync/statuses`);
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('API fetchSyncStatuses failed:', err);
  }
  return { outletMaster: idleStatus(), disruptionTimings: idleStatus(), tickets: idleStatus() };
}

/** Manual sync of one feed. */
export async function triggerSourceSync(
  source: SheetSourceKey
): Promise<{ success: boolean; count: number; error?: string; status: SyncStatus }> {
  try {
    const res = await fetch(`${API_BASE}/sync/${source}/now`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    throw new Error(data.error || `HTTP ${res.status}`);
  } catch (err: any) {
    const message = err.message || 'Sync failed';
    return {
      success: false,
      count: 0,
      error: message,
      status: { ...idleStatus(), status: 'Failed', errorDetails: message },
    };
  }
}

/** Runs every enabled feed, returning all three statuses. */
export async function syncAllSources(): Promise<{ success: boolean; statuses: SyncStatuses }> {
  const res = await fetch(`${API_BASE}/sync/all`, { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Sync failed (${res.status})`);
  }
  return data;
}

/** Paste-in path for the timing and ticket feeds. */
export async function uploadSourceCsv(
  source: SheetSourceKey,
  csvText: string
): Promise<{ success: boolean; count: number; status: SyncStatus }> {
  const res = await fetch(`${API_BASE}/sync/${source}/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ csvText }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Upload failed (${res.status})`);
  }
  return data;
}

export async function fetchDisruptions(): Promise<Disruption[]> {
  const res = await fetch(`${API_BASE}/disruptions`);
  if (!res.ok) {
    throw new Error(`Could not load the disruption list (${res.status}).`);
  }
  const data = await res.json();
  return data.disruptions || [];
}

export async function createDisruption(disruptionData: Partial<Disruption>): Promise<{
  message: string;
  disruptionId: string;
  disruption: Disruption;
}> {
  const res = await fetch(`${API_BASE}/disruptions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(disruptionData),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `Failed with status ${res.status}` }));
    throw new Error(err.error || 'Failed to create disruption');
  }

  return await res.json();
}

export async function addLiveUpdate(
  disruptionId: string,
  payload: {
    updateText: string;
    updatedBy: string;
    newStatus?: string;
    issue?: string;
    subIssue?: string;
    subIssues?: string[];
    internalRemarks?: string;
  }
): Promise<{ message: string; disruption: Disruption; newUpdate: DisruptionUpdateHistory }> {
  const res = await fetch(`${API_BASE}/disruptions/${encodeURIComponent(disruptionId)}/updates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `Failed with status ${res.status}` }));
    throw new Error(err.error || 'Failed to add live update');
  }

  return await res.json();
}

export async function editLiveUpdate(
  disruptionId: string,
  updateId: string,
  payload: {
    editedText: string;
    editedBy: string;
  }
): Promise<{ message: string; disruption: Disruption; updatedHistory: DisruptionUpdateHistory }> {
  const res = await fetch(
    `${API_BASE}/disruptions/${encodeURIComponent(disruptionId)}/updates/${encodeURIComponent(updateId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `Failed with status ${res.status}` }));
    throw new Error(err.error || 'Failed to edit live update');
  }

  return await res.json();
}

export async function fetchConfig(): Promise<AppConfig> {
  const res = await fetch(`${API_BASE}/config`);
  if (!res.ok) {
    throw new Error(`Could not load the saved settings (${res.status}).`);
  }
  return res.json();
}

export async function updateConfig(config: Partial<AppConfig>): Promise<AppConfig> {
  const res = await fetch(`${API_BASE}/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });

  if (!res.ok) {
    throw new Error('Failed to update config');
  }

  const data = await res.json();
  return data.config;
}

export async function bulkUploadOutlets(outlets: OutletMaster[]): Promise<any> {
  const res = await fetch(`${API_BASE}/outlets/bulk-upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ outlets }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || errData.details || `Failed to upload master outlets (${res.status})`);
  }

  return await res.json();
}

/** Owner-only. Removes an entry outright — used for wrong entries by the team. */
export async function deleteDisruption(disruptionId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/disruptions/${encodeURIComponent(disruptionId)}`, {
    method: 'DELETE',
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Failed to delete disruption (${res.status})`);
  }
}

/**
 * Owner-only. Deletes every disruption record.
 *
 * The phrase is sent because the server demands it, and the server demands it
 * because this is the one call here with no undo. The outlet master, the sheet
 * sources and the settings are left alone.
 */
export async function deleteAllDisruptions(
  confirm: string
): Promise<{ message: string; removed: number }> {
  const res = await fetch(`${API_BASE}/disruptions`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to clear the log (${res.status})`);
  }
  return data as { message: string; removed: number };
}

/**
 * Owner-only. What the last run of each ID-keyed sheet feed could not place.
 *
 * Empty with a null `lastCheckedAt` is not the same as "nothing is wrong": it
 * means no feed has run since the server booted, and the page says so rather
 * than reporting a clean bill of health it has not earned.
 */
export async function fetchIdMatchReport(): Promise<IdMatchReport> {
  const res = await fetch(`${API_BASE}/id-match`);
  if (res.status === 403) {
    throw new Error('Only the owner account can open the Sheet ID Match page.');
  }
  if (!res.ok) {
    throw new Error(`Could not read the ID match report (${res.status}).`);
  }
  const data = await res.json();
  const emptyTally = { matched: 0, unmatched: 0, applied: 0 };
  return {
    rows: data.rows || [],
    matched: data.matched || [],
    tally: {
      disruptionTimings: data.tally?.disruptionTimings ?? { ...emptyTally },
      tickets: data.tally?.tickets ?? { ...emptyTally },
    },
    matchedListCappedAt: data.matchedListCappedAt ?? null,
    lastCheckedAt: data.lastCheckedAt ?? null,
    checkedFeeds: data.checkedFeeds || [],
  };
}

/**
 * Owner-only. Re-points one record at the Disruption ID a sheet uses.
 *
 * `align` also moves the record's start to the minute that ID encodes, which is
 * what makes the two IDs agree; `idOnly` changes the ID alone and is for sheet
 * IDs that carry no minute to adopt.
 */
export async function alignDisruptionId(
  disruptionId: string,
  targetDisruptionId: string,
  mode: IdAlignMode = 'align'
): Promise<{ message: string; previousDisruptionId: string; disruption: Disruption }> {
  const res = await fetch(
    `${API_BASE}/disruptions/${encodeURIComponent(disruptionId)}/align-id`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetDisruptionId, mode }),
    }
  );

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Could not change the Disruption ID (${res.status}).`);
  }

  return await res.json();
}

/**
 * Owner-only. Changes the shared console sign-in password.
 *
 * The value goes straight from the owner's browser to the file the server reads
 * it from. It is never put in a manifest, a commit or a log, which is the same
 * promise the in-cluster generated password was built on.
 */
export async function changeAppPassword(args: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ message: string; passwordRequired: boolean }> {
  const res = await fetch(`${API_BASE}/auth/password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Could not change the password (${res.status}).`);
  }

  return await res.json();
}
