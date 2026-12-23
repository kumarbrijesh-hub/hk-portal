/**
 * Disruption Management System
 * Production-ready operational incident tracking, master data sync, and active reporting.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { setSessionToken } from './services/session';
import { AppTab, Header } from './components/Header';
import { LiveTrackerForm } from './components/LiveTrackerForm';
import { LiveTrackerTable } from './components/LiveTrackerTable';
import { ActiveDisruptionsView } from './components/ActiveDisruptionsView';
import { AutoDisabledView } from './components/AutoDisabledView';
import { StoreInstancesView } from './components/StoreInstancesView';
import { IdMatchView } from './components/IdMatchView';
import { ConfigView } from './components/ConfigView';
import { PerformanceSummaryView } from './components/PerformanceSummaryView';
import { WeeklyDisruptionReport } from './components/WeeklyDisruptionReport';
import { CityTrendsView } from './components/CityTrendsView';
import { supersededParkedIds } from './utils/ticketPropagation';
import { LiveUpdateModal } from './components/LiveUpdateModal';
import { UpdateHistoryModal } from './components/UpdateHistoryModal';
import { EditDetailsModal } from './components/EditDetailsModal';
import { SyncSheetModal } from './components/SyncSheetModal';
import {
  AppConfig,
  AuthState,
  Disruption,
  isAutoDisabled,
  isOnActiveBoard,
  OutletMaster,
  SessionUser,
  SheetSourceKey,
  SHEET_SOURCE_KEYS,
  SHEET_SOURCE_LABELS,
  SyncStatus,
  SyncStatuses,
  statusOptionsFrom,
} from './types';
import {
  fetchConfig,
  fetchDisruptions,
  fetchOutlets,
  fetchSyncStatus,
  fetchSyncStatuses,
  syncAllSources,
  triggerSourceSync,
  uploadSourceCsv,
  updateConfig,
  bulkUploadOutlets,
  deleteDisruption,
} from './services/api';
import { Eye } from 'lucide-react';
import { DEFAULT_CONFIG } from './data/defaultConfig';
import { applyTheme, initialTheme, storeTheme, ThemeMode } from './utils/theme';
import { BrandMark } from './components/BrandMark';

/** Sign-in gate. Only work addresses on the allowed domains get through. */
function LoginScreen({ auth, onSignedIn }: { auth: AuthState; onSignedIn: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const domainHint = auth.allowedDomains.map((d) => `@${d}`).join(' or ');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        throw new Error(data.error || `Sign in failed (HTTP ${res.status}).`);
      }
      setPassword('');

      // Hold the token so later calls can carry it in a header; the cookie the
      // server also set does not survive the hop back in.
      if (data.token) setSessionToken(data.token);

      // Confirm the session actually took before leaving the form, so a
      // rejected token shows as a message instead of a blank sign-in screen.
      const check = await fetch('/api/auth/me').then((r) => r.json()).catch(() => null);
      if (!check?.authenticated) {
        throw new Error(
          'Signed in, but the session could not be stored. Allow site data for this page, then reload and try again.'
        );
      }
      onSignedIn();
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
      <form
        onSubmit={submit}
        className="w-full max-w-sm bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden"
      >
        <div className="bg-slate-900 px-6 py-5 flex items-center gap-3">
          <BrandMark size="md" onDark showWordmark={false} />
          <div>
            <h1 className="text-sm font-bold text-white">
              <span className="text-emerald-400">Blinkit</span> Disruption Management System
            </h1>
            <p className="text-xs text-slate-400">Sign in with your work email</p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">{error}</div>
          )}

          <div>
            <label htmlFor="app-email" className="block text-xs font-semibold text-slate-700 mb-1">
              Work Email
            </label>
            <input
              id="app-email"
              type="email"
              autoComplete="username"
              placeholder={`name${auth.allowedDomains[0] ? '@' + auth.allowedDomains[0] : ''}`}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-red-500 focus:border-red-500"
              required
            />
            <p className="mt-1 text-[11px] text-slate-500">Only {domainHint} addresses are allowed.</p>
          </div>

          {auth.passwordRequired && (
            <div>
              <label htmlFor="app-password" className="block text-xs font-semibold text-slate-700 mb-1">
                Team Password
              </label>
              <input
                id="app-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-red-500 focus:border-red-500"
                required
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold text-sm transition disabled:opacity-50"
          >
            {busy ? 'Signing in...' : 'Sign In'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** A feed that has not reported yet. Never claims a sync that did not happen. */
/**
 * What stands in for the create form on a view-only account.
 *
 * An empty space where the form was reads as something broken. Saying what the
 * account can and cannot do, and who to ask, is shorter than the support
 * message it saves.
 */
function ViewOnlyNotice() {
  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-5 py-4 flex items-start gap-3">
      <Eye className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
      <div className="text-sm">
        <p className="font-semibold text-sky-900">View-only access</p>
        <p className="text-sky-800/90 mt-0.5 text-xs leading-relaxed">
          You can read every board and download every report and export. Creating disruptions,
          posting live updates and editing records are turned off for this account — ask the owner
          if you need edit access.
        </p>
      </div>
    </div>
  );
}

function idleStatus(): SyncStatus {
  return {
    lastSyncTime: null,
    lastAttemptedTime: null,
    status: 'Idle',
    recordsCount: 0,
    errorDetails: null,
  };
}

export default function App() {
  // Access control: null until /api/auth/me answers, so nothing flashes first.
  const [auth, setAuth] = useState<AuthState | null>(null);

  /**
   * Light / dark. The class is already on <html> by the time React mounts - a
   * blocking script in index.html puts it there - so this state starts from the
   * same answer rather than fighting it and flashing white.
   */
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => initialTheme());

  useEffect(() => {
    applyTheme(themeMode);
  }, [themeMode]);

  const handleToggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      storeTheme(next);
      return next;
    });
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me');
      setAuth(await res.json());
    } catch {
      setAuth({ authenticated: false, passwordRequired: false, allowedDomains: [], user: null });
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setSessionToken(null);
      refreshAuth();
    }
  }, [refreshAuth]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  // Navigation
  const [activeTab, setActiveTab] = useState<AppTab>('liveTracker');
  // Set when Sheet ID Match sends someone to check one outlet's records.
  const [trackerOutlet, setTrackerOutlet] = useState<string | null>(null);

  // Core Data. These start empty on purpose: the server is the only source of
  // records, so anything shown before its answer arrives would be fiction.
  const [disruptions, setDisruptions] = useState<Disruption[]>([]);
  const [outlets, setOutlets] = useState<OutletMaster[]>([]);
  // DEFAULT_CONFIG keeps the status and issue dropdowns populated so an
  // incident can still be logged while the server is unreachable, but it is not
  // the saved settings. Until the real ones arrive, saving is refused: writing
  // these defaults back would wipe the issue taxonomy and status list.
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [configLoaded, setConfigLoaded] = useState(false);
  // Idle until the server says otherwise, so the header never reports a sync
  // time or a record count that nothing actually produced.
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(idleStatus());
  // The three feeds report independently; the header keeps showing the master.
  const [syncStatuses, setSyncStatuses] = useState<SyncStatuses>({
    outletMaster: idleStatus(),
    disruptionTimings: {
      lastSyncTime: null,
      lastAttemptedTime: null,
      status: 'Idle',
      recordsCount: 0,
      errorDetails: null,
    },
    tickets: {
      lastSyncTime: null,
      lastAttemptedTime: null,
      status: 'Idle',
      recordsCount: 0,
      errorDetails: null,
    },
  });
  const [syncingSource, setSyncingSource] = useState<SheetSourceKey | null>(null);

  // The CC POC is whoever is signed in — never typed in by hand.
  const sessionUser: SessionUser | null = auth?.user ?? null;
  const currentUser = sessionUser?.name ?? '';
  const isOwner = sessionUser?.role === 'owner';
  /**
   * View-only accounts read and export; they do not write.
   *
   * The server refuses every write for them regardless of what is on screen -
   * that is where access control lives. This flag is only so the console stops
   * offering buttons that would come back 403, which is a worse experience than
   * not showing them.
   */
  const isViewer = sessionUser?.role === 'viewer';
  const canEdit = !isViewer;
  // One place decides the list, so the form and the modal cannot disagree.
  const configuredStatusOptions = useMemo(() => statusOptionsFrom(config), [config]);

  /** Saves a corrected display name; it is what shows up in the CC POC column. */
  const handleSaveProfile = async (name: string, contact: string) => {
    const res = await fetch('/api/users/me', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, contact }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast('Could Not Save Name', data.error || 'Please try again.', 'error');
      return;
    }
    setAuth((prev) => (prev ? { ...prev, user: data.user } : prev));
    showToast('Name Updated', `You will appear as "${data.user.name}" on new entries.`, 'success');
  };

  // UI state
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSyncSheetModalOpen, setIsSyncSheetModalOpen] = useState(false);
  const [selectedDisruptionForUpdate, setSelectedDisruptionForUpdate] = useState<Disruption | null>(null);
  const [selectedDisruptionForHistory, setSelectedDisruptionForHistory] = useState<Disruption | null>(null);
  const [selectedDisruptionForEdit, setSelectedDisruptionForEdit] = useState<Disruption | null>(null);
  const [toastMessage, setToastMessage] = useState<{ title: string; desc?: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showToast = (title: string, desc?: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToastMessage({ title, desc, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  /**
   * Loads everything the console needs, each piece on its own.
   *
   * allSettled rather than all: one endpoint failing must not blank the
   * screen. A 500 on the settings route should not also cost the disruption
   * list, which is the thing people are here to read.
   *
   * Nothing falls back to sample data. Where a piece does not arrive, its
   * section is left as it was and the failure is named, because a record that
   * is not in the database must never be drawn as though it were.
   */
  const loadInitialData = useCallback(async () => {
    const [disruptionsRes, outletsRes, configRes, statusRes, statusesRes] = await Promise.allSettled([
      fetchDisruptions(),
      fetchOutlets(),
      fetchConfig(),
      fetchSyncStatus(),
      fetchSyncStatuses(),
    ]);

    // No length check: an empty list means every record was deleted, and the
    // screen has to follow. Guarding on length here is what kept deleted
    // records on screen until the next poll overwrote them.
    if (disruptionsRes.status === 'fulfilled') setDisruptions(disruptionsRes.value);
    if (outletsRes.status === 'fulfilled') setOutlets(outletsRes.value);
    if (configRes.status === 'fulfilled') {
      setConfig(configRes.value);
      setConfigLoaded(true);
    }
    if (statusRes.status === 'fulfilled') setSyncStatus(statusRes.value);
    if (statusesRes.status === 'fulfilled') setSyncStatuses(statusesRes.value);

    const failures = [
      ['Disruption list', disruptionsRes],
      ['Store master', outletsRes],
      ['Settings', configRes],
      ['Sync status', statusRes],
      ['Feed statuses', statusesRes],
    ].filter(([, r]) => (r as PromiseSettledResult<unknown>).status === 'rejected');

    if (failures.length > 0) {
      for (const [, r] of failures) {
        console.warn('Error loading initial data:', (r as PromiseRejectedResult).reason);
      }
      showToast(
        'Could not load everything from the server',
        `${failures.map(([label]) => label).join(', ')} did not load. Refresh to try again.`,
        'error'
      );
    }
  }, []);

  useEffect(() => {
    // Wait for the auth answer so a gated app does not fire 401s on load.
    if (!auth?.authenticated) return;
    loadInitialData();
  }, [loadInitialData, auth]);

  // Periodic polling for multi-user operational sync
  useEffect(() => {
    if (!auth?.authenticated) return;
    const pollInterval = setInterval(async () => {
      // Each piece applies on its own, so a failing status route does not also
      // freeze the disruption list. A poll that fails stays quiet: the next one
      // is eight seconds away, and the load path already reports a real outage.
      const [dList, sStatus, sStatuses] = await Promise.allSettled([
        fetchDisruptions(),
        fetchSyncStatus(),
        fetchSyncStatuses(),
      ]);
      if (dList.status === 'fulfilled') setDisruptions(dList.value);
      if (sStatus.status === 'fulfilled') setSyncStatus(sStatus.value);
      if (sStatuses.status === 'fulfilled') setSyncStatuses(sStatuses.value);
    }, 8000);

    return () => clearInterval(pollInterval);
  }, [auth]);

  /**
   * The top-level Sync Now runs every enabled feed. Individual feeds also have
   * their own button in Settings for when only one sheet has moved.
   */
  const handleSyncNow = async () => {
    setIsSyncing(true);
    showToast('Sync in Progress', 'Pulling every enabled sheet feed...', 'info');
    try {
      const res = await syncAllSources();
      if (res.statuses) {
        setSyncStatuses(res.statuses);
        setSyncStatus(res.statuses.outletMaster);
      }
      const [updatedOutlets, updatedDisruptions] = await Promise.all([fetchOutlets(), fetchDisruptions()]);
      setOutlets(updatedOutlets);
      if (updatedDisruptions) setDisruptions(updatedDisruptions);

      const failed = SHEET_SOURCE_KEYS.filter((k) => res.statuses?.[k]?.status === 'Failed');
      if (failed.length > 0) {
        showToast(
          'Some Feeds Failed',
          `${failed.map((k) => SHEET_SOURCE_LABELS[k]).join(', ')} — check the sheet link and sharing.`,
          'error'
        );
      } else {
        showToast('Sync Complete', `${updatedOutlets.length} outlets cached.`, 'success');
      }
    } catch (err: any) {
      showToast('Sync Error', err.message || 'Network error while syncing.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  /** Manual sync of one feed. Each reports on its own, success or failure. */
  const handleSyncSource = async (key: SheetSourceKey) => {
    setSyncingSource(key);
    try {
      const res = await triggerSourceSync(key);
      if (res.status) {
        setSyncStatuses((prev) => ({ ...prev, [key]: res.status }));
        if (key === 'outletMaster') setSyncStatus(res.status);
      }
      if (res.success) {
        if (key === 'outletMaster') setOutlets(await fetchOutlets());
        else setDisruptions(await fetchDisruptions());
        showToast(`${SHEET_SOURCE_LABELS[key]} Synced`, `${res.count} rows applied.`, 'success');
      } else {
        showToast(`${SHEET_SOURCE_LABELS[key]} Sync Failed`, res.error || 'Check the sheet link and sharing.', 'error');
      }
    } finally {
      setSyncingSource(null);
    }
  };

  /** Paste path for the timing and ticket feeds. */
  const handleUploadSourceCsv = async (key: SheetSourceKey, csvText: string) => {
    const res = await uploadSourceCsv(key, csvText);
    if (res.status) {
      setSyncStatuses((prev) => ({ ...prev, [key]: res.status }));
    }
    setDisruptions(await fetchDisruptions());
    showToast(`${SHEET_SOURCE_LABELS[key]} Updated`, `${res.count} rows applied.`, 'success');
  };

  // Config save handler
  const handleSaveConfig = async (updatedConfig: AppConfig) => {
    // What is on screen would be the built-in defaults, not the saved settings,
    // so saving here would replace the real issue taxonomy and status list with
    // placeholders.
    if (!configLoaded) {
      const message = 'The saved settings never loaded, so there is nothing safe to save over. Refresh and try again.';
      showToast('Cannot save settings', message, 'error');
      throw new Error(message);
    }
    const saved = await updateConfig(updatedConfig);
    setConfig(saved);
    showToast('Configuration Saved', 'Master settings and sync rules updated.', 'success');
  };

  // Direct CSV bulk upload handler
  const handleBulkUploadOutlets = async (newOutlets: OutletMaster[]) => {
    try {
      const res = await bulkUploadOutlets(newOutlets);
      if (res.success) {
        setOutlets(newOutlets);
        if (res.status) {
          setSyncStatus(res.status);
          setSyncStatuses((prev) => ({ ...prev, outletMaster: res.status }));
        }
        showToast('Master Outlets Updated', `${newOutlets.length} outlets loaded to cache.`, 'success');
      }
    } catch (err: any) {
      showToast('Upload Error', err.message || 'Failed to save outlets', 'error');
      throw err;
    }
  };

  // Callback when a new disruption is created in the form
  const handleDisruptionCreated = (newDisruption: Disruption) => {
    setDisruptions((prev) => [newDisruption, ...prev]);
    showToast('Disruption Created', `Incident ${newDisruption.disruptionId} is now live.`, 'success');
  };

  // Callback when a disruption is updated via Live Update modal or History edit
  const handleDisruptionUpdated = (updatedDisruption: Disruption) => {
    setDisruptions((prev) =>
      prev.map((d) => (d.disruptionId === updatedDisruption.disruptionId ? updatedDisruption : d))
    );
    showToast('Update Logged', `Audit trail refreshed for ${updatedDisruption.disruptionId}`, 'success');
  };

  /** Owner-only removal of a wrong entry. */
  const handleDeleteDisruption = async (target: Disruption) => {
    try {
      await deleteDisruption(target.disruptionId);
      setDisruptions((prev) => prev.filter((d) => d.disruptionId !== target.disruptionId));
      showToast('Entry Deleted', `${target.disruptionId} has been removed.`, 'success');
    } catch (err: any) {
      showToast('Delete Failed', err.message || 'Could not delete this entry.', 'error');
    }
  };

  // The header counts have to match the pages they point at: Auto Disable is
  // still an open disruption, but it lives on its own page and is counted there.
  const activeCount = disruptions.filter((d) => isOnActiveBoard(d.currentStatus)).length;
  /**
   * Counted the same way the parking bay lists, superseded rows excluded. The
   * badge and the page have to agree: a badge saying 10 over a page showing 6
   * is read as a bug, not as a distinction.
   */
  const autoDisabledCount = useMemo(() => {
    const superseded = supersededParkedIds(disruptions);
    return disruptions.filter(
      (d) => isAutoDisabled(d.currentStatus) && !superseded.has(d.disruptionId)
    ).length;
  }, [disruptions]);

  if (auth === null) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center text-xs text-slate-500 font-sans">
        Loading console...
      </div>
    );
  }

  if (!auth.authenticated) {
    return <LoginScreen auth={auth} onSignedIn={refreshAuth} />;
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col font-sans">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          id="system-toast-notification"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg shadow-xl border flex items-start gap-3 transition-all animate-in slide-in-from-bottom-3 ${
            toastMessage.type === 'success'
              ? 'bg-slate-900 text-white border-emerald-500/50'
              : toastMessage.type === 'error'
              ? 'bg-slate-900 text-white border-rose-500/50'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          <div className="text-xs">
            <span
              className={`font-bold block ${
                toastMessage.type === 'success'
                  ? 'text-emerald-400'
                  : toastMessage.type === 'error'
                  ? 'text-rose-400'
                  : 'text-amber-400'
              }`}
            >
              {toastMessage.title}
            </span>
            {toastMessage.desc && <span className="text-slate-300 text-[11px]">{toastMessage.desc}</span>}
          </div>
        </div>
      )}

      {/* Main Operational Header */}
      <Header
        activeTab={activeTab}
        setActiveTab={(tab) => {
          // Arriving from the header means the whole tracker, not one outlet.
          setTrackerOutlet(null);
          setActiveTab(tab);
        }}
        syncStatus={syncStatus}
        isSyncing={isSyncing}
        onSyncNow={handleSyncNow}
        onOpenConfig={() => setActiveTab('config')}
        sessionUser={sessionUser}
        onSaveProfile={handleSaveProfile}
        onSignOut={handleSignOut}
        activeCount={activeCount}
        totalCount={disruptions.length}
        autoDisabledCount={autoDisabledCount}
        themeMode={themeMode}
        onToggleTheme={handleToggleTheme}
        isOwner={isOwner}
        canEdit={canEdit}
      />

      {/* Main App Body — full desktop width, no 1280px cap. */}
      <main className="flex-1 w-full px-4 sm:px-6 xl:px-8 py-6">
        {/* TAB 1: LIVE TRACKER */}
        {activeTab === 'liveTracker' && (
          <div className="space-y-8">
            {/* Form — nothing to show an account that cannot create. */}
            {canEdit ? (
              <LiveTrackerForm
                outlets={outlets}
                issueMaster={config.issueMaster}
                statusOptions={configuredStatusOptions}
                currentUser={currentUser}
                currentUserEmail={sessionUser?.email ?? ''}
                existingDisruptions={disruptions}
                onSubmitSuccess={handleDisruptionCreated}
                onOpenSyncModal={() => setIsSyncSheetModalOpen(true)}
              />
            ) : (
              <ViewOnlyNotice />
            )}

            {/* Live Table */}
            <LiveTrackerTable
              disruptions={disruptions}
              onOpenLiveUpdate={setSelectedDisruptionForUpdate}
              onOpenHistory={setSelectedDisruptionForHistory}
              onOpenEditDetails={setSelectedDisruptionForEdit}
              isOwner={isOwner}
              canEdit={canEdit}
              onDeleteDisruption={handleDeleteDisruption}
              outletFilter={trackerOutlet}
              onClearOutletFilter={() => setTrackerOutlet(null)}
            />
          </div>
        )}

        {/* TAB 2: LIVE ACTIVE DISRUPTIONS */}
        {activeTab === 'activeDisruptions' && (
          <ActiveDisruptionsView
            allDisruptions={disruptions}
            onOpenLiveUpdate={setSelectedDisruptionForUpdate}
            onOpenHistory={setSelectedDisruptionForHistory}
            onOpenEditDetails={setSelectedDisruptionForEdit}
            canEdit={canEdit}
            onRefreshData={loadInitialData}
          />
        )}

        {/* TAB 3: AUTO DISABLED - open, but parked and off the active board */}
        {activeTab === 'autoDisabled' && (
          <AutoDisabledView
            allDisruptions={disruptions}
            onOpenLiveUpdate={setSelectedDisruptionForUpdate}
            onOpenHistory={setSelectedDisruptionForHistory}
            onOpenEditDetails={setSelectedDisruptionForEdit}
            canEdit={canEdit}
            onRefreshData={loadInitialData}
          />
        )}

        {/* TAB 4: STORE INSTANCES - breakdowns per store, counted by ticket */}
        {activeTab === 'instances' && <StoreInstancesView disruptions={disruptions} />}

        {/* TAB 5: SHEET ID MATCH - owner only, reconciles the key both
            sheets join on. Gated here as well as in the header, so a stale
            activeTab from a previous session cannot leave it rendered after a
            member signs in. */}
        {activeTab === 'idMatch' && (
          <IdMatchView
            disruptions={disruptions}
            isOwner={isOwner}
            currentUser={currentUser}
            onRefresh={async () => setDisruptions(await fetchDisruptions())}
            onOpenOutlet={(outletId) => {
              setTrackerOutlet(outletId);
              setActiveTab('liveTracker');
            }}
          />
        )}

        {/* TAB 6: DATE-WISE PERFORMANCE SUMMARY */}
        {activeTab === 'weekly' && <WeeklyDisruptionReport disruptions={disruptions} />}

        {activeTab === 'cityTrends' && <CityTrendsView disruptions={disruptions} />}

        {activeTab === 'summary' && <PerformanceSummaryView disruptions={disruptions} />}

        {/* TAB 4: GOOGLE SHEET & CONFIG */}
        {activeTab === 'config' && (
          <ConfigView
            config={config}
            syncStatus={syncStatus}
            syncStatuses={syncStatuses}
            outlets={outlets}
            isSyncing={isSyncing}
            syncingSource={syncingSource}
            isOwner={isOwner}
            configLoaded={configLoaded}
            onSaveConfig={handleSaveConfig}
            onSyncNow={handleSyncNow}
            onSyncSource={handleSyncSource}
            onUploadSourceCsv={handleUploadSourceCsv}
          />
        )}
      </main>

      {/* Operational Modal: Add Live Update */}
      {/* canEdit as well as the selection: belt and braces, so a view-only
          account cannot reach a write dialog even if a control is added
          later and somebody forgets to gate it. */}
      {canEdit && selectedDisruptionForUpdate && (
        <LiveUpdateModal
          disruption={selectedDisruptionForUpdate}
          currentUser={currentUser}
          issueMaster={config.issueMaster}
          statusOptions={configuredStatusOptions}
          onClose={() => setSelectedDisruptionForUpdate(null)}
          onSuccess={(updated) => {
            handleDisruptionUpdated(updated);
            setSelectedDisruptionForUpdate(null);
          }}
        />
      )}

      {/* Operational Modal: Full Update History & Audit Trail */}
      {selectedDisruptionForHistory && (
        <UpdateHistoryModal
          disruption={selectedDisruptionForHistory}
          currentUser={currentUser}
          onClose={() => setSelectedDisruptionForHistory(null)}
          onDisruptionUpdated={(updated) => {
            handleDisruptionUpdated(updated);
          }}
        />
      )}

      {/* Correct the Bucket / Ticket ID on a record already on the board. Open
          to the whole team: both fields are reversible and attributed. */}
      {canEdit && selectedDisruptionForEdit && (
        <EditDetailsModal
          disruption={selectedDisruptionForEdit}
          currentUser={currentUser}
          isOwner={isOwner}
          onClose={() => setSelectedDisruptionForEdit(null)}
          onSuccess={(updated) => {
            handleDisruptionUpdated(updated);
            setSelectedDisruptionForEdit(null);
          }}
        />
      )}

      {/* Full Google Sheet Sync / Paste Modal */}
      <SyncSheetModal
        isOpen={isSyncSheetModalOpen}
        onClose={() => setIsSyncSheetModalOpen(false)}
        syncStatus={syncStatus}
        isSyncing={isSyncing}
        onSyncNow={handleSyncNow}
        onBulkUploadOutlets={handleBulkUploadOutlets}
        sheetUrl={config.googleSheetUrl}
        tabName={config.sheetTabName}
      />

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500">
        <div className="w-full px-4 sm:px-6 xl:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Disruption Management System • Operations Console</span>
          <span className="font-mono text-[11px] text-slate-400">
            Signed in as {sessionUser?.email ?? 'unknown'} | Timezone: Asia/Kolkata (IST)
          </span>
        </div>
      </footer>
    </div>
  );
}
