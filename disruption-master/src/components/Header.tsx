import React, { useState } from 'react';
import {
  CalendarRange,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Settings,
  User,
  Radio,
  Clock,
  Layers,
  FileSpreadsheet,
  BarChart3,
  LineChart,
  LogOut,
  Pencil,
  ShieldCheck,
  Eye,
  Check,
  X,
  PowerOff,
  Store,
  Moon,
  Sun,
  Unlink,
} from 'lucide-react';
import { SessionUser, SyncStatus } from '../types';
import { BrandMark } from './BrandMark';
import { ThemeMode } from '../utils/theme';

export type AppTab =
  | 'liveTracker'
  | 'activeDisruptions'
  | 'autoDisabled'
  | 'weekly'
  | 'cityTrends'
  | 'summary'
  | 'instances'
  | 'idMatch'
  | 'config';

interface HeaderProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  syncStatus: SyncStatus;
  isSyncing: boolean;
  onSyncNow: () => void;
  onOpenConfig: () => void;
  sessionUser: SessionUser | null;
  onSaveProfile: (name: string, contact: string) => Promise<void> | void;
  onSignOut: () => void;
  activeCount: number;
  totalCount: number;
  /** Records parked on Auto Disable, shown on their own page. */
  autoDisabledCount: number;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  /** The Sheet ID Match tab rewrites the key both sheets join on. */
  isOwner: boolean;
  /**
   * False on a view-only account. Sync writes records, so the control is not
   * offered - the server refuses it regardless.
   */
  canEdit?: boolean;
}

/**
 * Signed-in identity chip. The name here is what gets stamped on new entries as
 * the CC POC, so it is correctable in place.
 */
const OperatorChip: React.FC<{
  sessionUser: SessionUser;
  onSaveProfile: (name: string, contact: string) => Promise<void> | void;
  onSignOut: () => void;
}> = ({ sessionUser, onSaveProfile, onSignOut }) => {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(sessionUser.name);
  const [contact, setContact] = useState(sessionUser.contact);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await onSaveProfile(trimmed, contact.trim());
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    setName(sessionUser.name);
    setContact(sessionUser.contact);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-2 bg-slate-800 px-3 py-1.5 rounded-lg border border-indigo-500/60 text-xs">
        <input
          id="operator-name-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Display name"
          className="bg-slate-900 text-white rounded border border-slate-700 px-2 py-1 w-36 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          autoFocus
        />
        <input
          id="operator-contact-input"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="Contact (optional)"
          className="bg-slate-900 text-white rounded border border-slate-700 px-2 py-1 w-32 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        <button
          type="button"
          onClick={save}
          disabled={busy}
          title="Save name"
          className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={cancel}
          title="Cancel"
          className="p-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-200"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700 text-xs">
      <User className="w-4 h-4 text-indigo-400 shrink-0" />
      <div className="flex flex-col leading-tight min-w-0">
        <span className="font-semibold text-white truncate max-w-[12rem]">{sessionUser.name}</span>
        <span className="text-[11px] text-slate-400 font-mono truncate max-w-[12rem]">{sessionUser.email}</span>
      </div>

      {sessionUser.role === 'owner' && (
        <span
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold"
          title="Owner: can edit masters and delete entries"
        >
          <ShieldCheck className="w-3 h-3" />
          OWNER
        </span>
      )}

      {/* Said up front, so nobody hunts for a button that was never there. */}
      {sessionUser.role === 'viewer' && (
        <span
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-semibold"
          title="View only: read and download everything, change nothing"
        >
          <Eye className="w-3 h-3" />
          VIEW ONLY
        </span>
      )}

      <button
        id="operator-edit-button"
        type="button"
        onClick={() => setEditing(true)}
        title="Edit how your name appears on entries"
        className="p-1 rounded hover:bg-slate-700 text-slate-300"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>

      <button
        id="sign-out-button"
        type="button"
        onClick={onSignOut}
        title="Sign out"
        className="p-1 rounded hover:bg-slate-700 text-slate-300"
      >
        <LogOut className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  syncStatus,
  isSyncing,
  onSyncNow,
  onOpenConfig,
  sessionUser,
  onSaveProfile,
  onSignOut,
  activeCount,
  totalCount,
  autoDisabledCount,
  themeMode,
  onToggleTheme,
  isOwner,
  canEdit = true,
}) => {
  return (
    <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-40 shadow-md">
      {/* Top Bar: Title, Sync Banner, User Attribution */}
      <div className="w-full px-4 sm:px-6 xl:px-8 py-3">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          {/* Logo & System Title */}
          <div className="flex items-center gap-3">
            <BrandMark size="md" onDark showWordmark={false} />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white">
                  <span className="text-emerald-400">Blinkit</span> Disruption Management System
                </h1>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-red-500/20 text-red-300 border border-red-500/30">
                  LIVE OPS
                </span>
              </div>
              <p className="text-xs text-slate-400">Real-time incident response, master lookup &amp; sync console</p>
            </div>
          </div>

          {/* Sync Status Banner */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-4 bg-slate-800/80 px-3 py-2 rounded-lg border border-slate-700/80 text-xs">
            {/* Sync Indicator */}
            <div className="flex items-center gap-2">
              {isSyncing || syncStatus.status === 'Syncing' ? (
                <RefreshCw className="w-4 h-4 text-amber-400 animate-spin" />
              ) : syncStatus.status === 'Success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400" />
              )}
              <div className="flex flex-col">
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-slate-400" />
                  Last Sync:
                </span>
                <span className="font-mono font-medium text-slate-200">
                  {syncStatus.lastSyncTime || 'Pending initial sync'}
                </span>
              </div>
            </div>

            <div className="hidden sm:block h-6 w-px bg-slate-700" />

            {/* Records cached */}
            <div className="flex flex-col">
              <span className="text-[11px] text-slate-400">Master Records:</span>
              <span className="font-semibold text-emerald-300">{syncStatus.recordsCount} Outlets Cached</span>
            </div>

            <div className="hidden sm:block h-6 w-px bg-slate-700" />

            {/* SYNC NOW Button. A sync pulls the sheets into the records, so
                it is a write and a view-only account does not get it. */}
            {canEdit && (
            <button
              id="sync-now-button"
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs shadow transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              title="Immediately fetch latest Google Sheet master data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'SYNCING...' : 'SYNC NOW'}</span>
            </button>
            )}

            {/* Light / dark. Sits with the other console controls rather than
                buried in Settings: somebody dimming a floor display at night
                should not have to go two screens deep for it. */}
            <button
              id="theme-toggle-button"
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs transition"
              title={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={themeMode === 'dark'}
            >
              {themeMode === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-300" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-indigo-300" />
              )}
              <span className="hidden md:inline">{themeMode === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            {/* Config Button */}
            <button
              id="config-settings-button"
              type="button"
              onClick={onOpenConfig}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs transition"
              title="Configure Google Sheet URL, Mappings & Masters"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Settings</span>
            </button>
          </div>

          {/* Signed-in operator */}
          {sessionUser && (
            <OperatorChip sessionUser={sessionUser} onSaveProfile={onSaveProfile} onSignOut={onSignOut} />
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-800 overflow-x-auto no-scrollbar">
          <button
            id="nav-live-tracker"
            type="button"
            onClick={() => setActiveTab('liveTracker')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
              activeTab === 'liveTracker'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Radio className="w-4 h-4" />
            <span>Live Tracker</span>
            <span
              className={`ml-1 px-2 py-0.2 rounded-full text-xs font-semibold ${
                activeTab === 'liveTracker' ? 'bg-red-800/80 text-white' : 'bg-slate-700 text-slate-300'
              }`}
            >
              {totalCount}
            </span>
          </button>

          <button
            id="nav-active-disruptions"
            type="button"
            onClick={() => setActiveTab('activeDisruptions')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
              activeTab === 'activeDisruptions'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Live Active Disruption</span>
            <span
              className={`ml-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                activeTab === 'activeDisruptions' ? 'bg-amber-800 text-white' : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {activeCount} Active
            </span>
          </button>

          <button
            id="nav-auto-disabled"
            type="button"
            onClick={() => setActiveTab('autoDisabled')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
              activeTab === 'autoDisabled'
                ? 'bg-slate-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <PowerOff className="w-4 h-4" />
            <span>Auto Disabled</span>
            <span
              className={`ml-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                activeTab === 'autoDisabled' ? 'bg-slate-800 text-white' : 'bg-slate-700 text-slate-300'
              }`}
            >
              {autoDisabledCount}
            </span>
          </button>

          <button
            id="nav-weekly-report"
            type="button"
            onClick={() => setActiveTab('weekly')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
              activeTab === 'weekly'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <CalendarRange className="w-4 h-4" />
            <span>Weekly Count</span>
          </button>

          <button
            id="nav-city-trends"
            type="button"
            onClick={() => setActiveTab('cityTrends')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
              activeTab === 'cityTrends'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <LineChart className="w-4 h-4" />
            <span>City Trend</span>
          </button>

          <button
            id="nav-summary"
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
              activeTab === 'summary'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Performance Summary</span>
          </button>

          <button
            id="nav-store-instances"
            type="button"
            onClick={() => setActiveTab('instances')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
              activeTab === 'instances'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>Store Instances</span>
          </button>

          {/* Owner only, and hidden rather than disabled for everyone else: a
              tab that rewrites the Disruption ID has nothing to offer an
              account that cannot use it. The server refuses it too. */}
          {isOwner && (
            <button
              id="nav-id-match"
              type="button"
              onClick={() => setActiveTab('idMatch')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
                activeTab === 'idMatch'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Unlink className="w-4 h-4" />
              <span>Sheet ID Match</span>
            </button>
          )}

          <button
            id="nav-sheet-config"
            type="button"
            onClick={() => setActiveTab('config')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
              activeTab === 'config'
                ? 'bg-slate-700 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <span>Google Sheet &amp; Masters</span>
          </button>
        </div>
      </div>
    </header>
  );
};
