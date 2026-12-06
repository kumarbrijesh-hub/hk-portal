import React, { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Save,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  AlertTriangle,
  Clock,
  Layers,
  Database,
  Plus,
  Trash2,
  Upload,
  Info,
  ExternalLink,
  Pencil,
  Check,
  X,
  Lock,
  Eye,
} from 'lucide-react';
import {
  AppConfig,
  OutletMaster,
  SheetSourceKey,
  SheetSources,
  SyncStatus,
  SyncStatuses,
  isProtectedStatus,
  PROTECTED_STATUS_REASONS,
  statusOptionsFrom,
} from '../types';
import { PasswordCard } from './PasswordCard';
import { formatSpecFor, templateCsvFor } from '../data/sheetFormats';
import { countDataRows, readSpreadsheetAsCsv } from '../utils/spreadsheetFile';
import { SheetFormatHelp } from './SheetFormatHelp';
import { SheetSourcesPanel } from './SheetSourcesPanel';

interface ConfigViewProps {
  config: AppConfig;
  syncStatus: SyncStatus;
  /** One status per feed — store master, disruption timings, tickets. */
  syncStatuses: SyncStatuses;
  outlets: OutletMaster[];
  isSyncing: boolean;
  /** Which feed is mid-sync, so only that card shows a spinner. */
  syncingSource: SheetSourceKey | null;
  /** Masters are read-only for everyone but the owner account. */
  isOwner: boolean;
  /**
   * False while the saved settings have not been read back from the server.
   * What is rendered then is the built-in defaults, so saving is blocked: it
   * would overwrite the real issue taxonomy and status list with placeholders.
   */
  configLoaded: boolean;
  onSaveConfig: (updated: AppConfig) => Promise<void>;
  onSyncNow: () => void;
  onSyncSource: (key: SheetSourceKey) => Promise<void>;
  onUploadSourceCsv: (key: SheetSourceKey, csvText: string) => Promise<void>;
}

/** Store master template, identical to the one offered for the sheet sync. */
function downloadOutletCsvTemplate() {
  const spec = formatSpecFor('outletMaster');
  const blob = new Blob([templateCsvFor(spec)], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'Store_Master_Template.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
}

export const ConfigView: React.FC<ConfigViewProps> = ({
  config,
  syncStatus,
  syncStatuses,
  outlets,
  isSyncing,
  syncingSource,
  isOwner,
  configLoaded,
  onSaveConfig,
  onSyncNow,
  onSyncSource,
  onUploadSourceCsv,
}) => {
  // Local config form state
  const [sources, setSources] = useState<SheetSources>({ ...config.sources });
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState(config.syncIntervalMinutes || 5);
  const [columnMapping, setColumnMapping] = useState({ ...config.columnMapping });
  const [issueMaster, setIssueMaster] = useState<Record<string, string[]>>({ ...config.issueMaster });
  const [statusOptions, setStatusOptions] = useState<string[]>(statusOptionsFrom(config));
  const [newStatus, setNewStatus] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  /**
   * View-only addresses, one per line while they are being edited.
   *
   * A textarea rather than a chip list on purpose: granting access to a handful
   * of people at once is a paste from a message, and the normalising - trim,
   * lower-case, de-duplicate - happens on the server so the stored list and the
   * check can never drift apart.
   */
  const [viewerEmailsText, setViewerEmailsText] = useState<string>(
    (config.viewerEmails ?? []).join('\n')
  );
  const [newIssueCategory, setNewIssueCategory] = useState('');
  const [newSubIssueInput, setNewSubIssueInput] = useState('');
  const [selectedIssueCategory, setSelectedIssueCategory] = useState<string>(
    Object.keys(config.issueMaster)[0] || ''
  );
  // Inline rename targets: which category / sub-issue is currently being retitled.
  const [renamingCategory, setRenamingCategory] = useState<string | null>(null);
  const [renamingSubIssue, setRenamingSubIssue] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [csvUploadError, setCsvUploadError] = useState<string | null>(null);
  const [csvUploadSuccess, setCsvUploadSuccess] = useState<string | null>(null);

  const addStatus = () => {
    const clean = newStatus.trim();
    if (!clean) return;
    if (statusOptions.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      setStatusError(`"${clean}" is already in the list.`);
      return;
    }
    setStatusOptions([...statusOptions, clean]);
    setNewStatus('');
    setStatusError(null);
  };

  const renameStatus = (index: number, value: string) => {
    const next = [...statusOptions];
    next[index] = value;
    setStatusOptions(next);
    setStatusError(null);
  };

  /** Protected statuses carry behaviour, so only the rest can be removed. */
  const removeStatus = (index: number) => {
    if (isProtectedStatus(statusOptions[index])) return;
    setStatusOptions(statusOptions.filter((_, i) => i !== index));
    setStatusError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccess(false);

    try {
      const updatedConfig: AppConfig = {
        ...config,
        sources,
        // The legacy pair still mirrors the store-master feed for older clients.
        googleSheetUrl: sources.outletMaster.url.trim(),
        sheetTabName: sources.outletMaster.tabName.trim(),
        syncIntervalMinutes: Number(syncIntervalMinutes) || 5,
        columnMapping,
        issueMaster,
        statusOptions,
        // Split on newlines and commas, so a list pasted either way works. The
        // server trims, lower-cases and de-duplicates it.
        viewerEmails: viewerEmailsText
          .split(/[\n,;]+/)
          .map((v) => v.trim())
          .filter(Boolean),
      };

      await onSaveConfig(updatedConfig);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddIssueCategory = () => {
    if (!newIssueCategory.trim()) return;
    const clean = newIssueCategory.trim();
    if (!issueMaster[clean]) {
      setIssueMaster({ ...issueMaster, [clean]: [] });
      setSelectedIssueCategory(clean);
    }
    setNewIssueCategory('');
  };

  const handleAddSubIssue = () => {
    if (!newSubIssueInput.trim() || !selectedIssueCategory) return;
    const clean = newSubIssueInput.trim();
    const existing = issueMaster[selectedIssueCategory] || [];
    if (!existing.includes(clean)) {
      setIssueMaster({
        ...issueMaster,
        [selectedIssueCategory]: [...existing, clean],
      });
    }
    setNewSubIssueInput('');
  };

  const handleRemoveSubIssue = (sub: string) => {
    if (!selectedIssueCategory) return;
    setIssueMaster({
      ...issueMaster,
      [selectedIssueCategory]: (issueMaster[selectedIssueCategory] || []).filter((s) => s !== sub),
    });
  };

  const handleRemoveIssueCategory = (category: string) => {
    const next = { ...issueMaster };
    delete next[category];
    setIssueMaster(next);
    if (selectedIssueCategory === category) {
      setSelectedIssueCategory(Object.keys(next)[0] || '');
    }
  };

  const startRenameCategory = (category: string) => {
    setRenamingSubIssue(null);
    setRenamingCategory(category);
    setRenameDraft(category);
  };

  const startRenameSubIssue = (sub: string) => {
    setRenamingCategory(null);
    setRenamingSubIssue(sub);
    setRenameDraft(sub);
  };

  const cancelRename = () => {
    setRenamingCategory(null);
    setRenamingSubIssue(null);
    setRenameDraft('');
  };

  /** Retitles a category, keeping its position so the list does not jump. */
  const commitRenameCategory = () => {
    const from = renamingCategory;
    const to = renameDraft.trim();
    if (!from || !to || to === from) return cancelRename();
    if (issueMaster[to]) return cancelRename(); // name already taken

    const next: Record<string, string[]> = {};
    for (const [key, subs] of Object.entries(issueMaster)) {
      next[key === from ? to : key] = subs;
    }
    setIssueMaster(next);
    if (selectedIssueCategory === from) setSelectedIssueCategory(to);
    cancelRename();
  };

  const commitRenameSubIssue = () => {
    const from = renamingSubIssue;
    const to = renameDraft.trim();
    if (!from || !to || !selectedIssueCategory || to === from) return cancelRename();
    const subs = issueMaster[selectedIssueCategory] || [];
    if (subs.includes(to)) return cancelRename();

    setIssueMaster({
      ...issueMaster,
      [selectedIssueCategory]: subs.map((s) => (s === from ? to : s)),
    });
    cancelRename();
  };

  /**
   * Hands the file to the same server-side parser the Store Master sheet sync
   * uses, so a file built from the template above lands identically whichever
   * route it comes in by. It reads the header row, so column order does not
   * matter and every documented column is picked up - not just the first few.
   */
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Lets the same file be picked again after a failed read.
    e.target.value = '';
    if (!file) return;

    setCsvUploadError(null);
    setCsvUploadSuccess(null);

    try {
      const csvText = await readSpreadsheetAsCsv(file, sources.outletMaster.tabName);
      if (!csvText.trim()) {
        throw new Error('That file came back empty.');
      }
      await onUploadSourceCsv('outletMaster', csvText);
      setCsvUploadSuccess(`Applied ${countDataRows(csvText)} rows from ${file.name}.`);
    } catch (err) {
      setCsvUploadError(err instanceof Error ? err.message : 'Failed to read the file.');
    }
  };

  return (
    <div id="config-view-container" className="space-y-6 max-w-7xl mx-auto">
      {/* Title Card */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            Sheet Feeds, Master Data & Configuration
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Three independent sheet feeds, column header mappings and the issue taxonomy.
          </p>
          {!isOwner && (
            <p className="mt-2 inline-flex items-center gap-1.5 px-2 py-1 rounded bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
              <Lock className="w-3 h-3" />
              Read-only — only the owner account can change these masters.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSyncNow}
            disabled={isSyncing}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow transition flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'SYNCING...' : 'SYNC ALL FEEDS'}</span>
          </button>
        </div>
      </div>

      {/* Sign-in password. Above the feeds on purpose: it is the one control
          here that locks people out if it goes wrong, so it should not be found
          by scrolling past a dozen sheet settings. Renders for the owner only. */}
      <PasswordCard isOwner={isOwner} />

      {/* Who may only look. Next to the password on purpose: the two together
          are the whole of "who can get in and what can they do". */}
      {isOwner && (
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Eye className="w-4 h-4 text-sky-600" />
                View-only access
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                These addresses can read every board and download every report and export, and
                cannot create, edit or post updates. Everyone else who signs in keeps full edit
                access.
              </p>
            </div>
          </div>

          <textarea
            id="viewer-emails"
            rows={4}
            value={viewerEmailsText}
            onChange={(e) => setViewerEmailsText(e.target.value)}
            placeholder={'one address per line\nname@company.com'}
            spellCheck={false}
            className="w-full p-2.5 text-xs font-mono rounded-lg border border-slate-300 focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
          />

          <p className="text-[11px] text-slate-500">
            One address per line (commas work too). Saved with the rest of this page by{' '}
            <strong className="text-slate-700">Save Configuration</strong> at the bottom. The owner
            account cannot be made view-only — that is deliberate, so a typo here can never lock the
            console's owner out of it.
          </p>
        </div>
      )}

      {/* Sync Diagnostics & Status Card */}
      <div className="bg-slate-900 text-white rounded-xl shadow-xs border border-slate-800 p-5 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        <div>
          <span className="text-slate-400 block text-[11px]">Store Master Sync</span>
          <div className="flex items-center gap-2 mt-1">
            {syncStatus.status === 'Success' ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                <CheckCircle className="w-4 h-4" /> Operational / Synced
              </span>
            ) : syncStatus.status === 'Syncing' ? (
              <span className="inline-flex items-center gap-1 text-amber-400 font-bold">
                <RefreshCw className="w-4 h-4 animate-spin" /> Syncing in Progress
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-rose-400 font-bold">
                <AlertCircle className="w-4 h-4" /> Sync Warning / Fallback
              </span>
            )}
          </div>
        </div>

        <div>
          <span className="text-slate-400 block text-[11px]">Last Successful Sync</span>
          <span className="font-mono text-slate-200 mt-1 block">
            {syncStatus.lastSyncTime || '—'}
          </span>
        </div>

        <div>
          <span className="text-slate-400 block text-[11px]">Master Records in Cache</span>
          <span className="font-bold text-emerald-400 text-sm mt-1 block">
            {outlets.length} Outlets
          </span>
        </div>

        <div>
          <span className="text-slate-400 block text-[11px]">Sync Interval</span>
          <span className="text-slate-200 mt-1 block font-medium">
            Every {config.syncIntervalMinutes} minutes (Background Auto-Sync)
          </span>
        </div>

        {syncStatus.errorDetails && (
          <div className="col-span-full pt-2 border-t border-slate-800 text-amber-300 text-[11px]">
            <strong>Note:</strong> {syncStatus.errorDetails}
          </div>
        )}
      </div>

      {/* Settings Form */}
      <form onSubmit={handleSave} className="space-y-6">
        {/* Section 1: the three sheet feeds */}
        <SheetSourcesPanel
          sources={sources}
          statuses={syncStatuses}
          isOwner={isOwner}
          onChange={setSources}
          onSyncSource={onSyncSource}
          onUploadCsv={onUploadSourceCsv}
          syncingSource={syncingSource}
        />

        {/* Auto-sync cadence, shared by all three feeds */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs items-end">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Auto-Sync Interval</label>
              <select
                value={syncIntervalMinutes}
                onChange={(e) => setSyncIntervalMinutes(Number(e.target.value))}
                className="w-full p-2.5 rounded-lg border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
              >
                <option value={5}>Every 5 minutes (Recommended)</option>
                <option value={10}>Every 10 minutes</option>
                <option value={15}>Every 15 minutes</option>
                <option value={30}>Every 30 minutes</option>
              </select>
            </div>
            <p className="md:col-span-2 text-[11px] text-slate-500 flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
              Every enabled feed is pulled on this cadence. Each sheet must be shared as
              "Anyone with the link can view", and a ticket is frozen once its sheet reports
              it closed — later syncs leave closed tickets untouched.
            </p>
          </div>
        </div>

        {/* Section 2: Column Mappings */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-slate-600" />
              2. Google Sheet Column Mappings
            </h3>
            <span className="text-xs text-slate-500">
              Matches your sheet's column header names
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Outlet ID Column</label>
              <input
                type="text"
                value={columnMapping.outletId}
                onChange={(e) => setColumnMapping({ ...columnMapping, outletId: e.target.value })}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Store Name Column</label>
              <input
                type="text"
                value={columnMapping.storeName}
                onChange={(e) => setColumnMapping({ ...columnMapping, storeName: e.target.value })}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">City Column</label>
              <input
                type="text"
                value={columnMapping.city}
                onChange={(e) => setColumnMapping({ ...columnMapping, city: e.target.value })}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mode Column</label>
              <input
                type="text"
                value={columnMapping.mode}
                onChange={(e) => setColumnMapping({ ...columnMapping, mode: e.target.value })}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Vendor Column</label>
              <input
                type="text"
                value={columnMapping.vendor}
                onChange={(e) => setColumnMapping({ ...columnMapping, vendor: e.target.value })}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">POC Name Column</label>
              <input
                type="text"
                value={columnMapping.pocName}
                onChange={(e) => setColumnMapping({ ...columnMapping, pocName: e.target.value })}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">POC Contact Number Column</label>
              <input
                type="text"
                value={columnMapping.pocContact}
                onChange={(e) => setColumnMapping({ ...columnMapping, pocContact: e.target.value })}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>
          </div>
        </div>

        {/* Section 3: CC POC Masters */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">3. CC POC</h3>
            <span className="text-xs text-slate-500">Taken from the signed-in account</span>
          </div>

          <div className="flex items-start gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              There is no CC POC list to maintain any more. Whoever is signed in is stamped as the CC POC on the
              entries they create, and each person can correct how their own name appears from the header.
            </p>
          </div>
        </div>

        {/* Section 4: Issue & Sub-Issue Master */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">4. Current Status Options</h3>
            <span className="text-xs text-slate-500">
              The dropdown on the create form and on every live update
            </span>
          </div>

          {!isOwner && (
            <p className="text-[11px] text-slate-500">Only the admin account can change this list.</p>
          )}

          <div className="space-y-1.5">
            {statusOptions.map((status, index) => {
              const locked = isProtectedStatus(status);
              return (
                <div key={`${status}-${index}`} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={status}
                    onChange={(e) => renameStatus(index, e.target.value)}
                    disabled={!isOwner || locked}
                    aria-label={`Status ${index + 1}`}
                    className={`flex-1 px-2.5 py-1.5 text-xs rounded-lg border ${
                      locked
                        ? 'border-slate-200 bg-slate-50 text-slate-600'
                        : 'border-slate-300 bg-white text-slate-800'
                    } disabled:cursor-not-allowed`}
                  />
                  {locked ? (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 whitespace-nowrap"
                      title={PROTECTED_STATUS_REASONS[status]}
                    >
                      <Lock className="w-3 h-3" />
                      {PROTECTED_STATUS_REASONS[status]}
                    </span>
                  ) : (
                    isOwner && (
                      <button
                        type="button"
                        onClick={() => removeStatus(index)}
                        className="p-1.5 rounded-md border border-slate-300 text-slate-500 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300"
                        title="Remove this status"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>

          {isOwner && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addStatus();
                  }
                }}
                placeholder="Add a status, e.g. Awaiting Spare Part"
                className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
              />
              <button
                type="button"
                onClick={addStatus}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
              >
                Add
              </button>
            </div>
          )}

          {statusError && <p className="text-[11px] text-rose-700">{statusError}</p>}

          <p className="text-[11px] text-slate-500">
            The locked rows drive app behaviour - the audit reminder, the sub-issue requirement and whether
            a disruption counts as closed - so they can neither be renamed nor removed. Anything you add
            behaves as an ordinary open status. Changing the list does not touch records already saved
            against an old status.
          </p>
        </div>

        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">5. Issue &amp; Sub-Issue Taxonomy Master</h3>
            <span className="text-xs text-slate-500">
              {isOwner
                ? 'Add, rename or remove entries, then press Save'
                : 'Read-only — only the owner account can change this list'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {/* Category selection */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Issue Categories</label>
              <div className="space-y-1 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-2 bg-slate-50">
                {Object.keys(issueMaster).map((category) =>
                  renamingCategory === category ? (
                    <div key={category} className="flex items-center gap-1">
                      <input
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitRenameCategory();
                          }
                          if (e.key === 'Escape') cancelRename();
                        }}
                        className="flex-1 min-w-0 p-1.5 text-xs rounded border border-indigo-400"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={commitRenameCategory}
                        title="Save name"
                        className="p-1 rounded bg-emerald-600 text-white"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={cancelRename}
                        title="Cancel"
                        className="p-1 rounded bg-slate-300 text-slate-700"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div
                      key={category}
                      className={`group flex items-center gap-1 rounded transition ${
                        selectedIssueCategory === category ? 'bg-red-600' : 'hover:bg-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedIssueCategory(category)}
                        className={`flex-1 min-w-0 text-left px-2.5 py-1.5 rounded text-xs font-medium flex items-center justify-between ${
                          selectedIssueCategory === category ? 'text-white font-semibold' : 'text-slate-700'
                        }`}
                      >
                        <span className="truncate">{category}</span>
                        <span className="text-[10px] opacity-75 shrink-0 ml-1">
                          ({issueMaster[category]?.length || 0})
                        </span>
                      </button>
                      {isOwner && (
                        <>
                          <button
                            type="button"
                            onClick={() => startRenameCategory(category)}
                            title="Rename category"
                            className={`p-1 shrink-0 ${
                              selectedIssueCategory === category
                                ? 'text-white/80 hover:text-white'
                                : 'text-slate-400 hover:text-indigo-600'
                            }`}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveIssueCategory(category)}
                            title="Remove category"
                            className={`p-1 mr-1 shrink-0 ${
                              selectedIssueCategory === category
                                ? 'text-white/80 hover:text-white'
                                : 'text-slate-400 hover:text-rose-600'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  )
                )}
              </div>

              {isOwner && (
                <div className="flex items-center gap-1.5 mt-2">
                  <input
                    type="text"
                    value={newIssueCategory}
                    onChange={(e) => setNewIssueCategory(e.target.value)}
                    placeholder="New Category..."
                    className="flex-1 min-w-0 p-1.5 text-xs rounded border border-slate-300"
                  />
                  <button
                    type="button"
                    onClick={handleAddIssueCategory}
                    className="px-2.5 py-1.5 bg-slate-800 text-white rounded text-xs font-semibold shrink-0"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>

            {/* Sub Issues for selected category */}
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Sub-Issues under <span className="text-red-600">{selectedIssueCategory || '—'}</span>
              </label>
              <div className="space-y-1.5 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-3 bg-white">
                {(issueMaster[selectedIssueCategory] || []).length === 0 ? (
                  <div className="text-slate-400 py-4 text-center">No sub-issues added yet.</div>
                ) : (
                  (issueMaster[selectedIssueCategory] || []).map((sub) =>
                    renamingSubIssue === sub ? (
                      <div key={sub} className="flex items-center gap-1.5">
                        <input
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitRenameSubIssue();
                            }
                            if (e.key === 'Escape') cancelRename();
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded border border-indigo-400"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={commitRenameSubIssue}
                          title="Save name"
                          className="p-1.5 rounded bg-emerald-600 text-white"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelRename}
                          title="Cancel"
                          className="p-1.5 rounded bg-slate-300 text-slate-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div
                        key={sub}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200 text-slate-800"
                      >
                        <span className="truncate">{sub}</span>
                        {isOwner && (
                          <span className="flex items-center gap-1 shrink-0 ml-2">
                            <button
                              type="button"
                              onClick={() => startRenameSubIssue(sub)}
                              title="Rename sub-issue"
                              className="text-slate-400 hover:text-indigo-600"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSubIssue(sub)}
                              title="Remove sub-issue"
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        )}
                      </div>
                    )
                  )
                )}
              </div>

              {isOwner && (
                <div className="flex items-center gap-2 mt-2">
                  <input
                    type="text"
                    value={newSubIssueInput}
                    onChange={(e) => setNewSubIssueInput(e.target.value)}
                    placeholder={`Add sub-issue for ${selectedIssueCategory || 'selected category'}...`}
                    className="flex-1 min-w-0 p-2 rounded-lg border border-slate-300 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddSubIssue}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Sub-Issue</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Section 5: Direct CSV Master Outlets Upload */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Upload className="w-4 h-4 text-slate-600" />
              6. Direct Master Data CSV Import / Backup
            </h3>
            <span className="text-xs text-slate-500">
              Upload outlet records directly when the sheet cannot be link-shared
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 shadow-2xs transition">
              <Upload className="w-4 h-4 text-slate-500" />
              <span>Select CSV or Excel file</span>
              <input
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xls"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={downloadOutletCsvTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3 h-3" />
                Download template CSV
              </button>
              <span className="text-[11px] text-slate-500">
                Only Outlet ID is required. The template shows every column and an example row.
              </span>
            </div>
          </div>

          {/* Same spec the Store Master sheet sync is documented against, so a
              CSV built from it and a sheet built from it behave identically. */}
          <SheetFormatHelp spec={formatSpecFor('outletMaster')} />

          {csvUploadSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{csvUploadSuccess}</span>
            </div>
          )}

          {csvUploadError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{csvUploadError}</span>
            </div>
          )}
        </div>



        {/* Save Bar */}
        <div className="sticky bottom-4 z-20 bg-slate-900/90 backdrop-blur-md p-4 rounded-xl shadow-xl flex items-center justify-between text-white border border-slate-700">
          <div className="flex items-center gap-2">
            {saveSuccess ? (
              <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                <CheckCircle className="w-4 h-4" />
                Configuration updated and background sync scheduled!
              </span>
            ) : !configLoaded ? (
              <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Showing built-in defaults - the saved settings did not load. Refresh before changing anything.
              </span>
            ) : (
              <span className="text-xs text-slate-300">
                All settings are stored in application state and cloud database.
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={isSaving || !isOwner || !configLoaded}
            title={
              !configLoaded
                ? 'The saved settings did not load, so saving would overwrite them with defaults'
                : isOwner
                  ? 'Save master configuration'
                  : 'Only the owner account can save these settings'
            }
            className="px-6 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold shadow-md transition flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isOwner && configLoaded ? <Save className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>
              {isSaving
                ? 'SAVING...'
                : !configLoaded
                  ? 'SETTINGS NOT LOADED'
                  : isOwner
                    ? 'SAVE CONFIGURATION'
                    : 'OWNER ONLY'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
