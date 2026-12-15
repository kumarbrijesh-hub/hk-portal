import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  Calendar,
  Clock,
  KeyRound,
  UserCheck,
  Tag,
  Ticket,
  Activity,
  AlertCircle,
  CheckCircle,
  CheckCircle2,
  Database,
  Search,
  MessageSquare,
  PlusCircle,
  RotateCcw,
  AlertTriangle,
  History,
} from 'lucide-react';
import {
  BUCKET_OPTIONS,
  BucketType,
  CurrentStatus,
  OutletMaster,
  OemCoverage,
  OEM_COVERAGE_OPTIONS,
  requiresOemCoverage,
  RESOLVED_STATUSES_REQUIRING_ISSUE,
  STATUS_REQUIRING_OEM_COVERAGE,
  Disruption,
} from '../types';
import { generateDisruptionId } from '../utils/idGenerator';
import {
  formatDateTimeIST,
  formatStartDateTimeInput,
  formatToIST,
  getCurrentISTDate,
  hoursBetween,
  parseISTTimestamp,
  parseStartDateTimeInput,
} from '../utils/dateUtils';
import { SubIssuePicker } from './SubIssuePicker';

interface LiveTrackerFormProps {
  outlets: OutletMaster[];
  issueMaster: Record<string, string[]>;
  /** The Current Status dropdown, as configured by an admin. */
  statusOptions: string[];
  /** Display name of the signed-in operator; stamped as the CC POC. */
  currentUser: string;
  currentUserEmail: string;
  existingDisruptions: Disruption[];
  onSubmitSuccess: (disruption: Disruption) => void;
  onOpenSyncModal?: () => void;
}

export const LiveTrackerForm: React.FC<LiveTrackerFormProps> = ({
  outlets,
  issueMaster,
  statusOptions,
  currentUser,
  currentUserEmail,
  existingDisruptions,
  onSubmitSuccess,
  onOpenSyncModal,
}) => {
  // Form State - Manual Entry of Outlet ID & Store Details Supported
  const [outletIdInput, setOutletIdInput] = useState('');
  const [storeNameInput, setStoreNameInput] = useState('');
  const [cityInput, setCityInput] = useState('');
  const [modeInput, setModeInput] = useState('Dark Store');
  const [vendorInput, setVendorInput] = useState('RAC');
  const [pocNameInput, setPocNameInput] = useState('');
  const [pocContactInput, setPocContactInput] = useState('');

  // AMC & Escalation LOD fields. Taken from the matched sheet row and sent
  // with the record; the card that let these be typed over has been removed.
  const [amcCoverageInput, setAmcCoverageInput] = useState('');
  const [currentVendorInput, setCurrentVendorInput] = useState('');
  const [lodL1NameInput, setLodL1NameInput] = useState('');
  const [lodL1EmailInput, setLodL1EmailInput] = useState('');
  const [lodL1ContactInput, setLodL1ContactInput] = useState('');
  const [lodL2NameInput, setLodL2NameInput] = useState('');
  const [lodL2EmailInput, setLodL2EmailInput] = useState('');
  const [lodL2ContactInput, setLodL2ContactInput] = useState('');
  const [lodL3NameInput, setLodL3NameInput] = useState('');
  const [lodL3EmailInput, setLodL3EmailInput] = useState('');
  const [lodL3ContactInput, setLodL3ContactInput] = useState('');
  const [regionInput, setRegionInput] = useState('');
  const [mstRacNameInput, setMstRacNameInput] = useState('');
  const [mstRacContactInput, setMstRacContactInput] = useState('');

  const [selectedOutlet, setSelectedOutlet] = useState<OutletMaster | null>(null);
  const [outletSearchOpen, setOutletSearchOpen] = useState(false);

  // Date & Time state
  const initialIST = useMemo(() => getCurrentISTDate(), []);
  const [startDate, setStartDate] = useState(initialIST.dateStr); // YYYY-MM-DD
  const [startTime, setStartTime] = useState(initialIST.timeStr); // HH:MM:SS
  /**
   * The start as one line, the way it arrives when it is copied out of a sheet
   * or a chat. startDate and startTime stay the values everything downstream
   * reads; this is the box, and it writes into them whenever it parses.
   *
   * Keeping the raw text in its own state matters while someone is still
   * typing: "26-11-1" is a half-finished 26-11-10, and reformatting the box
   * under the cursor on every keystroke would fight them for it.
   */
  const [startInput, setStartInput] = useState(() =>
    formatStartDateTimeInput(initialIST.dateStr, initialIST.timeStr)
  );
  const startInputParsed = useMemo(() => parseStartDateTimeInput(startInput), [startInput]);

  /**
   * Whether anybody has actually looked at the start before saving.
   *
   * The box opens pre-filled with the current IST minute so a disruption being
   * logged as it happens needs no typing. The cost of that is that a start
   * nobody checked looks exactly like a start somebody confirmed, and
   * disruptions reported an hour late were being filed at the minute the form
   * was opened - the Disruption ID carries the start, so it was wrong too, and
   * nothing downstream could tell.
   *
   * So Create now waits for one deliberate act on this field. Opening it is
   * enough: a click, a tab into it, typing, or pressing either "use current
   * time" control. The bar is intentionally that low - the point is that the
   * start was seen, not that it was retyped.
   */
  const [startConfirmed, setStartConfirmed] = useState(false);
  /**
   * Set when Create was pressed on an unconfirmed start, so the field itself
   * says what is wrong. An error message at the top of a long form is easy to
   * miss; the ring is on the thing that needs the click.
   */
  const [startNudge, setStartNudge] = useState(false);

  /** Takes the typed or pasted start and, if it reads as one, adopts it. */
  const handleStartInputChange = (next: string) => {
    setStartConfirmed(true);
    setStartInput(next);
    const parsed = parseStartDateTimeInput(next);
    if (parsed) {
      setStartDate(parsed.date);
      setStartTime(parsed.time);
    }
  };


  // Other fields. The CC POC is the signed-in operator, so there is nothing to pick.
  const ccPoc = currentUser;
  // Starts blank on purpose: pre-selecting 'Non Breakdown' meant a bucket
  // nobody had actually chosen got filed as if they had.
  const [bucket, setBucket] = useState<BucketType | ''>('');
  const [ticketId, setTicketId] = useState('');
  const [currentStatus, setCurrentStatus] = useState<CurrentStatus>('No Update');
  // Only asked when the record is being logged already closed by OEM, which is
  // rare but possible - a disruption raised and resolved inside one shift.
  const [oemCoverage, setOemCoverage] = useState<OemCoverage | ''>('');
  const [selectedSubIssues, setSelectedSubIssues] = useState<string[]>([]);
  const [liveUpdateText, setLiveUpdateText] = useState('');
  const [internalRemarksText, setInternalRemarksText] = useState('');
  /**
   * What CC FRT will come out as: the gap between the start the operator typed
   * and now. Shown live so a mistyped start date is obvious before saving. The
   * server recomputes it on submit; this is only a preview.
   */
  const ccFrtPreview = useMemo(() => {
    if (!startDate || !startTime) return null;
    const hrs = hoursBetween(formatDateTimeIST(startDate, startTime), formatToIST(new Date()));
    return hrs === null ? null : Math.max(0, Math.round(hrs * 60));
  }, [startDate, startTime]);

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<{ id: string; msg: string } | null>(null);

  // Fast Outlet Lookup when typing or selecting Outlet ID
  useEffect(() => {
    const clean = outletIdInput.trim().toUpperCase();
    if (!clean) {
      setSelectedOutlet(null);
      return;
    }
    const cleanNum = clean.replace(/[^0-9]/g, '');

    const match = outlets.find((o) => {
      const oid = (o.outletId || '').trim().toUpperCase();
      if (oid === clean) return true;
      const oidNum = oid.replace(/[^0-9]/g, '');
      if (cleanNum && oidNum && cleanNum === oidNum && cleanNum.length >= 3) return true;
      return false;
    });

    if (match) {
      setSelectedOutlet(match);
      setStoreNameInput(match.storeName || '');
      setCityInput(match.city || '');
      setModeInput(match.mode || 'Dark Store');
      setVendorInput(match.vendor || match.currentVendor || 'RAC');
      setPocNameInput(match.pocName || match.coldPocName2 || '');
      setPocContactInput(match.pocContact || match.coldPocContact2 || '');
      setAmcCoverageInput(match.amcCoverage || '');
      setCurrentVendorInput(match.currentVendor || match.vendor || '');
      setLodL1NameInput(match.lodL1Name || '');
      setLodL1EmailInput(match.lodL1Email || '');
      setLodL1ContactInput(match.lodL1Contact || '');
      setLodL2NameInput(match.lodL2Name || '');
      setLodL2EmailInput(match.lodL2Email || '');
      setLodL2ContactInput(match.lodL2Contact || '');
      setLodL3NameInput(match.lodL3Name || '');
      setLodL3EmailInput(match.lodL3Email || '');
      setLodL3ContactInput(match.lodL3Contact || '');
      setRegionInput(match.region || '');
      setMstRacNameInput(match.mstRacName || '');
      setMstRacContactInput(match.mstRacContact || '');
    } else {
      setSelectedOutlet(null);
    }
  }, [outletIdInput, outlets]);

  // Dynamically extract all unique Vendors from Google Sheet Master Data
  const availableVendors = useMemo(() => {
    const set = new Set<string>();
    // Default baseline vendors
    ['RAC', 'OEM', 'Dealer', 'MST', 'Carrier', 'BlueStar', 'Voltas', 'CC', 'In-House'].forEach((v) => set.add(v));
    // Dynamic vendors from Google Sheet
    outlets.forEach((o) => {
      if (o.vendor && o.vendor.trim()) set.add(o.vendor.trim());
      if (o.currentVendor && o.currentVendor.trim()) set.add(o.currentVendor.trim());
    });
    if (vendorInput && vendorInput.trim()) {
      set.add(vendorInput.trim());
    }
    return Array.from(set);
  }, [outlets, vendorInput]);

  // Filter outlet suggestions for searchable input
  const filteredOutlets = useMemo(() => {
    if (!outletIdInput) return outlets.slice(0, 8);
    const q = outletIdInput.trim().toLowerCase();
    return outlets
      .filter(
        (o) =>
          o.outletId.toLowerCase().includes(q) ||
          o.storeName.toLowerCase().includes(q) ||
          o.city.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [outlets, outletIdInput]);

  /**
   * The last disruption logged for the outlet being typed.
   *
   * Entering an outlet is the moment someone can still ask "wasn't this store
   * down yesterday?", and the answer decides whether they are opening a new
   * incident or re-raising an old one. Nobody was going to leave the form,
   * search the Master Log and come back, so the answer is put here instead.
   *
   * Ranked on the start timestamp, not on the order records arrive in: the log
   * is not sorted, and "last" has to mean last by clock.
   */
  const lastDisruption = useMemo(() => {
    const outlet = outletIdInput.trim().toUpperCase();
    if (!outlet) return null;

    let best: Disruption | null = null;
    let bestAt = -Infinity;
    let undatedFallback: Disruption | null = null;

    for (const d of existingDisruptions) {
      if ((d.outletId || '').trim().toUpperCase() !== outlet) continue;
      const at = parseISTTimestamp(d.disruptionStartDateTime);
      if (at === null) {
        // Keep it, but only as a last resort: a record whose start will not
        // parse is still a record, and dropping it silently would tell somebody
        // this store is clean when it is not.
        if (!undatedFallback) undatedFallback = d;
        continue;
      }
      if (at > bestAt) {
        bestAt = at;
        best = d;
      }
    }

    const record = best ?? undatedFallback;
    if (!record) return null;

    const startedMs = parseISTTimestamp(record.disruptionStartDateTime);
    const daysAgo =
      startedMs === null ? null : Math.floor((Date.now() - startedMs) / 86400000);

    return {
      record,
      /** Blank when the record carries no ticket - the user asked for blank, not 'N/A'. */
      ticketId: (record.ticketId || '').trim(),
      startedLabel: record.disruptionStartDateTime || '',
      daysAgo,
      /** Still open, so this is not history - it is a duplicate about to happen. */
      stillOpen: !((record.endTime || '').trim()),
      total: existingDisruptions.filter(
        (d) => (d.outletId || '').trim().toUpperCase() === outlet
      ).length,
    };
  }, [existingDisruptions, outletIdInput]);

  // Generate Disruption ID dynamically. Outlet + start minute identify the
  // incident, so this never invents a variant ID to dodge a collision -- a
  // collision means the incident is already logged.
  const generatedDisruptionId = useMemo(() => {
    if (!outletIdInput || !startDate || !startTime) return '';
    return generateDisruptionId(outletIdInput, startDate, startTime);
  }, [outletIdInput, startDate, startTime]);

  const duplicateOf = useMemo(
    () =>
      generatedDisruptionId
        ? existingDisruptions.find((d) => d.disruptionId === generatedDisruptionId)
        : undefined,
    [generatedDisruptionId, existingDisruptions]
  );

  // Conditional flags
  const isTicketIdMandatory = bucket === 'Breakdown';
  const isIssueMandatory = RESOLVED_STATUSES_REQUIRING_ISSUE.includes(currentStatus);
  const needsOemCoverage = requiresOemCoverage(currentStatus);

  // Clear the tagging when the status moves away from a resolved one; nothing
  // is pre-selected, because guessing a sub-issue would be worse than blank.
  useEffect(() => {
    if (!isIssueMandatory) {
      setSelectedSubIssues([]);
    }
  }, [isIssueMandatory]);

  /**
   * Drops the current IST minute into the start, for a disruption being logged
   * as it happens. Also the reset after a successful save, so the visible box
   * has to move with it or the next entry would open showing the last one's
   * start.
   */
  const handleSetCurrentTime = () => {
    const { dateStr, timeStr } = getCurrentISTDate();
    setStartDate(dateStr);
    setStartTime(timeStr);
    setStartInput(formatStartDateTimeInput(dateStr, timeStr));
  };

  /**
   * The same thing, but as a deliberate choice rather than a reset.
   *
   * Pressing "use current time" is somebody saying the disruption started now,
   * which is exactly the confirmation the Create gate is waiting for. The reset
   * after a save calls handleSetCurrentTime directly and must NOT count, or the
   * next record would open already confirmed and the gate would never fire
   * again in the session.
   */
  const handleUseCurrentTime = () => {
    setStartConfirmed(true);
    handleSetCurrentTime();
  };

  const handleSelectOutlet = (outlet: OutletMaster) => {
    setOutletIdInput(outlet.outletId);
    setSelectedOutlet(outlet);
    setStoreNameInput(outlet.storeName || '');
    setCityInput(outlet.city || '');
    setModeInput(outlet.mode || 'Dark Store');
    setVendorInput(outlet.vendor || 'RAC');
    setPocNameInput(outlet.pocName || '');
    setPocContactInput(outlet.pocContact || '');
    setOutletSearchOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    // 1. Mandatory Validations
    if (!outletIdInput.trim()) {
      setErrorMessage('Outlet ID is mandatory. Please enter an Outlet ID.');
      return;
    }
    if (!startInput.trim()) {
      setErrorMessage('Disruption Start is mandatory. Enter it as YYYY-MM-DD HH:MM:SS.');
      return;
    }
    // The box is pre-filled, so "untouched" and "checked and correct" look the
    // same. One deliberate act on the field tells them apart, and the Disruption
    // ID is built from this value, so it is worth the one click.
    if (!startConfirmed) {
      setStartNudge(true);
      setErrorMessage(
        'Check the Disruption Start before creating the record. Click into the Start box (or press "Use current time") to confirm it — the Disruption ID is built from this time.'
      );
      document.getElementById('disruption-start')?.focus();
      return;
    }
    // The box holds text the parser rejected, so startDate / startTime are
    // still the last value that did read - submitting now would file the
    // disruption under a start nobody typed.
    if (!startInputParsed) {
      setErrorMessage(
        `Could not read "${startInput.trim()}" as a date and time. Enter the start as YYYY-MM-DD HH:MM:SS, for example 2026-11-10 14:35:00.`
      );
      return;
    }
    if (!startDate || !startTime) {
      setErrorMessage('Disruption Start Date and Time are mandatory.');
      return;
    }
    if (!ccPoc) {
      setErrorMessage('CC POC is mandatory. Please select from the dropdown.');
      return;
    }
    // Bucket is no longer a gate. Leaving it blank is allowed and flagged in
    // red here and in the tracker, so it can be set from the Edit dialog once
    // somebody knows which it is.
    // 2. Ticket ID validation
    if (isTicketIdMandatory && !ticketId.trim()) {
      setErrorMessage('Disruption Ticket ID is mandatory for Breakdown.');
      return;
    }
    if (!currentStatus) {
      setErrorMessage('Current Status is mandatory.');
      return;
    }
    // 3. Sub-issue validation. The issue category is derived, never entered.
    if (isIssueMandatory && selectedSubIssues.length === 0) {
      setErrorMessage(`Select at least one Sub Issue when Current Status is "${currentStatus}".`);
      return;
    }

    // The one hard stop added on purpose. Closing a job as Resolved by OEM
    // shuts the ticket, and nobody can say afterwards whether it went on the
    // AMC, through PI-PO or on the warranty.
    if (needsOemCoverage && !oemCoverage) {
      setErrorMessage(
        `Pick how the OEM job was covered - AMC, PI-PO or Warranty - when Current Status is "${STATUS_REQUIRING_OEM_COVERAGE}".`
      );
      return;
    }
    // 4. Live Update validation
    if (!liveUpdateText.trim()) {
      setErrorMessage('Live Update is mandatory. Please describe the initial operational situation.');
      return;
    }
    // 5. This outlet already has a disruption logged for this minute.
    if (duplicateOf) {
      setErrorMessage(
        `${duplicateOf.disruptionId} is already logged for this outlet and start minute (${duplicateOf.currentStatus}). Add a Live Update to that record instead of creating a second one.`
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const startDateTime = formatDateTimeIST(startDate, startTime);

      const payload: Partial<Disruption> = {
        disruptionId: generatedDisruptionId,
        outletId: outletIdInput.trim().toUpperCase(),
        storeName: storeNameInput.trim() || selectedOutlet?.storeName || `Store ${outletIdInput.trim().toUpperCase()}`,
        city: cityInput.trim() || selectedOutlet?.city || 'Unspecified City',
        mode: modeInput.trim() || selectedOutlet?.mode || 'Dark Store',
        vendor: vendorInput.trim() || selectedOutlet?.vendor || 'RAC',
        pocName: pocNameInput.trim() || selectedOutlet?.pocName || selectedOutlet?.coldPocName2 || 'Store In-Charge',
        pocContact: pocContactInput.trim() || selectedOutlet?.pocContact || selectedOutlet?.coldPocContact2 || '+91 00000 00000',
        coldPocName2: pocNameInput.trim() || selectedOutlet?.pocName || selectedOutlet?.coldPocName2 || 'Store In-Charge',
        coldPocContact2: pocContactInput.trim() || selectedOutlet?.pocContact || selectedOutlet?.coldPocContact2 || '+91 00000 00000',
        internalRemarks: internalRemarksText.trim() || undefined,
        amcCoverage: amcCoverageInput.trim() || selectedOutlet?.amcCoverage || '',
        currentVendor: currentVendorInput.trim() || selectedOutlet?.currentVendor || vendorInput.trim(),
        lodL1Name: lodL1NameInput.trim() || selectedOutlet?.lodL1Name || '',
        lodL1Email: lodL1EmailInput.trim() || selectedOutlet?.lodL1Email || '',
        lodL1Contact: lodL1ContactInput.trim() || selectedOutlet?.lodL1Contact || '',
        lodL2Name: lodL2NameInput.trim() || selectedOutlet?.lodL2Name || '',
        lodL2Email: lodL2EmailInput.trim() || selectedOutlet?.lodL2Email || '',
        lodL2Contact: lodL2ContactInput.trim() || selectedOutlet?.lodL2Contact || '',
        lodL3Name: lodL3NameInput.trim() || selectedOutlet?.lodL3Name || '',
        lodL3Email: lodL3EmailInput.trim() || selectedOutlet?.lodL3Email || '',
        lodL3Contact: lodL3ContactInput.trim() || selectedOutlet?.lodL3Contact || '',
        region: regionInput.trim() || selectedOutlet?.region || '',
        mstRacName: mstRacNameInput.trim() || selectedOutlet?.mstRacName || '',
        mstRacContact: mstRacContactInput.trim() || selectedOutlet?.mstRacContact || '',
        disruptionStartDateTime: startDateTime,
        disruptionStartDate: startDate,
        disruptionStartTime: startTime,
        ccPoc,
        bucket,
        ticketId: ticketId.trim() || undefined,
        currentStatus,
        oemCoverage: oemCoverage || '',
        subIssues: selectedSubIssues,
        latestLiveUpdate: liveUpdateText.trim(),
        createdBy: currentUser || ccPoc,
      };

      const res = await fetch('/api/disruptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Server error: ${res.status}`);
      }

      const result = await res.json();
      setSuccessMessage({
        id: result.disruptionId,
        msg: 'Disruption created successfully.',
      });

      // Call parent callback to update tables and active count
      if (result.disruption) {
        onSubmitSuccess(result.disruption);
      }

      // Reset form fields
      setOutletIdInput('');
      setStoreNameInput('');
      setCityInput('');
      setModeInput('Dark Store');
      setVendorInput('RAC');
      setPocNameInput('');
      setPocContactInput('');
      setAmcCoverageInput('');
      setCurrentVendorInput('');
      setLodL1NameInput('');
      setLodL1EmailInput('');
      setLodL1ContactInput('');
      setLodL2NameInput('');
      setLodL2EmailInput('');
      setLodL2ContactInput('');
      setLodL3NameInput('');
      setLodL3EmailInput('');
      setLodL3ContactInput('');
      setRegionInput('');
      setMstRacNameInput('');
      setMstRacContactInput('');
      setSelectedOutlet(null);
      setTicketId('');
      setBucket('');
      setOemCoverage('');
      setCurrentStatus('No Update');
      setLiveUpdateText('');
      setSelectedSubIssues([]);
      handleSetCurrentTime();
      // Deliberately NOT handleUseCurrentTime: the next record opens with an
      // unconfirmed start, so the gate fires once per disruption rather than
      // once per session.
      setStartConfirmed(false);
      setStartNudge(false);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to create disruption. Please try again.';
      setErrorMessage(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div id="live-tracker-creation-card" className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      {/* Card Header */}
      <div className="bg-slate-900 px-6 py-4 border-b border-slate-800 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-red-500" />
            Create Disruption Incident
          </h2>
          <p className="text-xs text-slate-400">
            Enter Outlet ID and disruption details. Master data will auto-populate instantly.
          </p>
        </div>
        <button
          type="button"
          onClick={handleUseCurrentTime}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-md text-xs font-medium border border-slate-700 transition"
          title="Reset Start Time to Now"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Time to Now</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-6">
        {/* Success Alert Banner */}
        {successMessage && (
          <div
            id="creation-success-alert"
            className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-3"
          >
            <CheckCircle className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
            <div className="flex-1">
              <h4 className="text-sm font-semibold text-emerald-900">{successMessage.msg}</h4>
              <p className="text-xs text-emerald-700 mt-0.5">
                Disruption ID: <span className="font-mono font-bold text-emerald-900">{successMessage.id}</span>
              </p>
            </div>
          </div>
        )}

        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            id="creation-error-alert"
            className="p-4 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-3"
          >
            <AlertCircle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
            <div className="flex-1">
              <h4 className="text-sm font-semibold text-rose-900">Validation Error</h4>
              <p className="text-xs text-rose-700 mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Step 1: Outlet ID & Store Details (Manual Entry Supported) */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-2 gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                1. Outlet ID (<span className="font-mono text-red-600">outlet_id</span>) & Store Details
              </span>
              <span className="text-[10px] bg-amber-100 text-amber-900 font-bold px-2 py-0.5 rounded border border-amber-200">
                Direct Entry
              </span>
              {selectedOutlet ? (
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded border border-emerald-300">
                  ✓ Google Sheet Matched
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              {onOpenSyncModal && (
                <button
                  id="form-sync-full-sheet-button"
                  type="button"
                  onClick={onOpenSyncModal}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                  title="Sync or paste full Google Sheet outlet master"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Sync Full Sheet</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Searchable / Manual Outlet ID */}
            <div className="relative">
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="outlet-id-input" className="block text-xs font-bold text-slate-800">
                  Outlet ID (<span className="font-mono text-red-600">outlet_id</span>) <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setOutletSearchOpen(!outletSearchOpen)}
                  className="text-[11px] text-blue-600 hover:text-blue-800 font-medium hover:underline cursor-pointer"
                >
                  {outletSearchOpen ? 'Close Suggestions' : 'Browse Outlets'}
                </button>
              </div>

              <div className="relative">
                <input
                  id="outlet-id-input"
                  type="text"
                  value={outletIdInput}
                  onChange={(e) => {
                    setOutletIdInput(e.target.value);
                  }}
                  placeholder="Enter outlet_id (e.g. ES100, ES2)..."
                  className="w-full pl-9 pr-3 py-2 text-sm uppercase rounded-lg border border-slate-300 focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-white font-mono font-bold text-slate-900"
                  autoComplete="off"
                  required
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              </div>

              {/* Status helper text below input */}
              <div className="mt-1 text-[11px]">
                {selectedOutlet ? (
                  <span className="text-emerald-700 font-bold flex items-center gap-1">
                    ✓ Google Sheet: {selectedOutlet.storeName} ({selectedOutlet.city})
                  </span>
                ) : outletIdInput.trim() ? (
                  <span className="text-slate-600">
                    ℹ Custom ID entered. Fields auto-fill if present in Google Sheet.
                  </span>
                ) : (
                  <span className="text-slate-400">
                    Type outlet_id to auto-show City, Store Name, Cold POC Name-2, Cold POC Contact-2.
                  </span>
                )}
              </div>

              {/* Outlet Autocomplete Dropdown (Optional Helper) */}
              {outletSearchOpen && filteredOutlets.length > 0 && (
                <div
                  id="outlet-search-dropdown"
                  className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-lg shadow-xl border border-slate-200 max-h-56 overflow-y-auto"
                >
                  <div className="p-1.5 text-[11px] font-semibold text-slate-500 px-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                    <span>Master Outlets ({outlets.length} available)</span>
                    <button
                      type="button"
                      onClick={() => setOutletSearchOpen(false)}
                      className="text-slate-400 hover:text-slate-700 text-xs px-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  {filteredOutlets.map((o) => (
                    <button
                      key={o.outletId}
                      type="button"
                      onClick={() => handleSelectOutlet(o)}
                      className="w-full text-left px-3 py-2 hover:bg-red-50 flex items-center justify-between text-xs border-b border-slate-50 transition cursor-pointer"
                    >
                      <div>
                        <span className="font-mono font-bold text-slate-900">{o.outletId}</span>
                        <span className="text-slate-600 ml-2">{o.storeName}</span>
                      </div>
                      <span className="text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                        {o.city}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Store Name (Editable & Auto-filled) */}
            <div>
              <label htmlFor="master-store-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Store Name {selectedOutlet && <span className="text-emerald-600 font-bold">(Auto-filled from Sheet)</span>}
              </label>
              <input
                id="master-store-name"
                type="text"
                value={storeNameInput}
                onChange={(e) => setStoreNameInput(e.target.value)}
                placeholder="Store Name..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-white text-slate-800 font-medium"
              />
            </div>

            {/* City (Editable & Auto-filled) */}
            <div>
              <label htmlFor="master-city" className="block text-xs font-semibold text-slate-700 mb-1">
                City {selectedOutlet && <span className="text-emerald-600 font-bold">(Auto-filled from Sheet)</span>}
              </label>
              <input
                id="master-city"
                type="text"
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                placeholder="City (e.g. Gurugram, Delhi)..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-white text-slate-800 font-medium"
              />
            </div>
          </div>

          {/* Prominent Google Sheet Matched Callout Card */}
          {selectedOutlet && (
            <div
              id="google-sheet-matched-banner"
              className="bg-emerald-50 border border-emerald-300 rounded-lg p-3 text-xs text-emerald-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <span className="font-bold text-emerald-900 text-[13px]">
                    ✓ Google Sheet Auto-filled for {selectedOutlet.outletId}:
                  </span>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-800 mt-1">
                    <span><strong>City:</strong> {selectedOutlet.city}</span>
                    <span>•</span>
                    <span><strong>Store Name:</strong> {selectedOutlet.storeName}</span>
                    <span>•</span>
                    <span><strong>Vendor:</strong> {selectedOutlet.currentVendor || selectedOutlet.vendor}</span>
                    <span>•</span>
                    <span><strong>AMC:</strong> {selectedOutlet.amcCoverage || 'N/A'}</span>
                    <span>•</span>
                    <span><strong>Cold POC:</strong> {selectedOutlet.pocName || selectedOutlet.coldPocName2} ({selectedOutlet.pocContact || selectedOutlet.coldPocContact2})</span>
                  </div>
                </div>
              </div>
              <span className="text-[10px] bg-emerald-200 text-emerald-900 font-bold px-2 py-0.5 rounded tracking-wide shrink-0">
                GOOGLE SHEET SYNCED
              </span>
            </div>
          )}

          {/* The outlet's disruption history, at the moment it still changes a
              decision. Red because it is a warning, not a detail: a store that
              went down hours ago and is being logged again is usually the same
              fault, and the ticket shown here is the one to re-use rather than
              raise a second time. Nothing is shown for an outlet with no
              history, and the ticket line stays blank when the last record
              carried no ticket - that blank is the answer, not a gap. */}
          {lastDisruption && (
            <div
              id="last-disruption-callout"
              className="bg-rose-50 border-2 border-rose-300 rounded-lg p-3 text-xs shadow-xs"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-rose-900 text-[13px]">
                      Last disruption for {outletIdInput.trim().toUpperCase()}:{' '}
                      <span className="font-mono">
                        {lastDisruption.startedLabel || 'start time not readable'}
                      </span>
                      {lastDisruption.daysAgo !== null && (
                        <span className="font-semibold text-rose-700">
                          {lastDisruption.daysAgo === 0
                            ? ' (today)'
                            : lastDisruption.daysAgo === 1
                              ? ' (yesterday)'
                              : ` (${lastDisruption.daysAgo} days ago)`}
                        </span>
                      )}
                    </span>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-rose-800 mt-1">
                      <span>
                        <strong>Ticket ID:</strong>{' '}
                        {lastDisruption.ticketId ? (
                          <span className="font-mono font-bold text-rose-900">
                            {lastDisruption.ticketId}
                          </span>
                        ) : (
                          <span className="text-rose-500 italic">no ticket was logged</span>
                        )}
                      </span>
                      <span>•</span>
                      <span>
                        <strong>Disruption ID:</strong>{' '}
                        <span className="font-mono">{lastDisruption.record.disruptionId}</span>
                      </span>
                      <span>•</span>
                      <span>
                        <strong>Status:</strong> {lastDisruption.record.currentStatus || '-'}
                      </span>
                      <span>•</span>
                      <span>
                        <strong>Logged here:</strong> {lastDisruption.total}{' '}
                        {lastDisruption.total === 1 ? 'time' : 'times'}
                      </span>
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded tracking-wide shrink-0 inline-flex items-center gap-1 ${
                    lastDisruption.stillOpen
                      ? 'bg-rose-600 text-white'
                      : 'bg-rose-200 text-rose-900'
                  }`}
                  title={
                    lastDisruption.stillOpen
                      ? 'That record has no end time yet, so the store is still shown as down. Check whether this is the same fault before creating a second ID.'
                      : 'That record has an end time, so it is closed history.'
                  }
                >
                  <History className="w-3 h-3" />
                  {lastDisruption.stillOpen ? 'STILL OPEN' : 'CLOSED'}
                </span>
              </div>
            </div>
          )}

          {/* Secondary Store & Operational Fields (Editable) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div>
              <label htmlFor="master-mode-input" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Mode {selectedOutlet && <span className="text-emerald-600">(Auto)</span>}
              </label>
              <select
                id="master-mode-input"
                value={modeInput}
                onChange={(e) => setModeInput(e.target.value)}
                className="w-full p-1.5 text-xs rounded border border-slate-300 bg-white text-slate-800"
              >
                <option value="Dark Store">Dark Store</option>
                <option value="Hybrid Store">Hybrid Store</option>
                <option value="Retail Store">Retail Store</option>
                <option value="Warehouse">Warehouse</option>
                <option value="Distribution Center">Distribution Center</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="master-vendor-input" className="block text-[11px] font-semibold text-slate-600">
                  Vendor {selectedOutlet && <span className="text-emerald-600 font-bold">(Auto)</span>}
                </label>
                {selectedOutlet && (selectedOutlet.vendor || selectedOutlet.currentVendor) && (
                  <span className="text-[9px] bg-emerald-100 text-emerald-800 font-bold px-1 rounded">
                    Sheet
                  </span>
                )}
              </div>
              <select
                id="master-vendor-input"
                value={vendorInput}
                onChange={(e) => setVendorInput(e.target.value)}
                className="w-full p-1.5 text-xs rounded border border-slate-300 bg-white text-slate-800 font-medium focus:ring-2 focus:ring-emerald-500"
              >
                {availableVendors.map((v) => (
                  <option key={v} value={v}>
                    {v} {selectedOutlet && (selectedOutlet.vendor === v || selectedOutlet.currentVendor === v) ? '★ (from Sheet)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="master-poc-name-input" className="block text-[11px] font-bold text-slate-800 mb-1">
                Cold POC Name-2 {selectedOutlet && <span className="text-emerald-600 font-bold">(Auto-filled)</span>}
              </label>
              <input
                id="master-poc-name-input"
                type="text"
                value={pocNameInput}
                onChange={(e) => setPocNameInput(e.target.value)}
                placeholder="Cold POC Name-2"
                className="w-full p-1.5 text-xs rounded border border-slate-300 bg-white text-slate-800 font-medium"
              />
            </div>

            <div>
              <label htmlFor="master-poc-contact-input" className="block text-[11px] font-bold text-slate-800 mb-1">
                Cold POC Contact-2 {selectedOutlet && <span className="text-emerald-600 font-bold">(Auto-filled)</span>}
              </label>
              <input
                id="master-poc-contact-input"
                type="text"
                value={pocContactInput}
                onChange={(e) => setPocContactInput(e.target.value)}
                placeholder="Cold POC Contact-2 (+91 ...)"
                className="w-full p-1.5 text-xs rounded border border-slate-300 bg-white text-slate-800 font-mono font-medium"
              />
            </div>
          </div>
        </div>

        {/* Step 2: Disruption Start Date & Time & Generated Disruption ID */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              2. Disruption Time & ID Generation
            </span>
            <span className="text-xs text-slate-400">Timezone: Asia/Kolkata (IST)</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Start date and time as one field, so a start copied out of a
                sheet or a chat can be pasted whole instead of being split
                across a date picker and a time box by hand. */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="disruption-start" className="block text-xs font-semibold text-slate-700">
                  Disruption Start (YYYY-MM-DD HH:MM:SS) <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={handleUseCurrentTime}
                  className="text-[10px] font-semibold text-red-600 hover:text-red-700 hover:underline"
                >
                  Use current time
                </button>
              </div>
              <div className="relative">
                <input
                  id="disruption-start"
                  type="text"
                  value={startInput}
                  onChange={(e) => handleStartInputChange(e.target.value)}
                  // Opening the field is the confirmation. Focus covers the
                  // click, the tab and the keyboard; onClick is kept for the
                  // case where the field already had focus and the nudge needs
                  // clearing on a second look.
                  onFocus={() => {
                    setStartConfirmed(true);
                    setStartNudge(false);
                  }}
                  onClick={() => {
                    setStartConfirmed(true);
                    setStartNudge(false);
                  }}
                  onBlur={() => {
                    // Once they are done typing, settle the box on the value
                    // that was actually taken, so what is on screen and what
                    // the ID was built from can never disagree.
                    if (startInputParsed) {
                      setStartInput(formatStartDateTimeInput(startInputParsed.date, startInputParsed.time));
                    }
                  }}
                  placeholder="2026-11-10 14:35:00"
                  autoComplete="off"
                  spellCheck={false}
                  className={`w-full pl-9 pr-3 py-2 text-xs font-mono rounded-lg border focus:ring-2 bg-white ${
                    startInput && !startInputParsed
                      ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                      : startNudge
                        ? 'border-amber-400 ring-2 ring-amber-300 focus:ring-amber-500 focus:border-amber-500'
                        : 'border-slate-300 focus:ring-red-500 focus:border-red-500'
                  }`}
                  required
                />
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              </div>
              {startInput && !startInputParsed ? (
                <p className="text-[10px] text-rose-600 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  Could not read that as a date. Use 2026-11-10 14:35:00 — 26-11-10 14:35 and 10-11-2026 14:35
                  are accepted too.
                </p>
              ) : startInputParsed ? (
                <p
                  className={`text-[10px] mt-1 flex items-center gap-1 ${
                    startConfirmed ? 'text-slate-500' : 'text-amber-700 font-medium'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  Reading as{' '}
                  <span
                    className={`font-mono font-semibold ${
                      startConfirmed ? 'text-slate-700' : 'text-amber-800'
                    }`}
                  >
                    {formatDateTimeIST(startInputParsed.date, startInputParsed.time)}
                  </span>{' '}
                  IST
                  {/* Pre-filled with now. Said out loud, because a start nobody
                      checked looks identical to one somebody confirmed. */}
                  {!startConfirmed ? <span>— click to confirm this is the start</span> : null}
                </p>
              ) : null}
            </div>

            {/* Auto-Generated Disruption ID */}
            <div>
              <label htmlFor="generated-disruption-id" className="block text-xs font-semibold text-slate-700 mb-1">
                Disruption ID <span className="text-slate-400 font-normal">(Auto: OutletID-YYMMDDHHMM)</span>
              </label>
              <div className="relative">
                <input
                  id="generated-disruption-id"
                  type="text"
                  readOnly
                  value={generatedDisruptionId || 'Enter Outlet & Time above'}
                  className={`w-full pl-9 pr-3 py-2 text-xs font-mono font-bold rounded-lg border cursor-not-allowed ${
                    generatedDisruptionId
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-slate-100 border-slate-200 text-slate-400'
                  }`}
                />
                <KeyRound className="w-4 h-4 text-amber-600 absolute left-3 top-2.5" />
              </div>
              {duplicateOf && (
                <p id="duplicate-id-warning" className="mt-1.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1.5">
                  Already logged ({duplicateOf.currentStatus}) — add a Live Update to that record instead.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Step 3: CC POC, Bucket, Ticket ID, Status */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              3. Operational Categorization
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* CC POC — taken from the signed-in account, not entered by hand. */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">CC POC</label>
              <div
                id="cc-poc-display"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 relative"
                title={`Signed in as ${currentUserEmail}`}
              >
                <UserCheck className="w-4 h-4 text-emerald-500 absolute left-3 top-2.5" />
                <div className="font-semibold text-slate-800 truncate">{ccPoc || 'Unknown operator'}</div>
              </div>
              <p className="mt-1 text-[10px] text-slate-500 font-mono truncate">{currentUserEmail}</p>
            </div>

            {/* Bucket Dropdown */}
            <div>
              <label htmlFor="bucket-select" className="block text-xs font-semibold text-slate-700 mb-1">
                Bucket <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <div className="relative">
                <select
                  id="bucket-select"
                  value={bucket}
                  onChange={(e) => setBucket(e.target.value as BucketType | '')}
                  className={`w-full pl-9 pr-3 py-2 text-xs rounded-lg border bg-white focus:ring-2 font-medium ${
                    bucket
                      ? 'border-slate-300 focus:ring-red-500'
                      : 'border-rose-400 bg-rose-50/60 text-rose-700 focus:ring-rose-500'
                  }`}
                >
                  <option value="">Not selected</option>
                  {BUCKET_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                <Tag
                  className={`w-4 h-4 absolute left-3 top-2.5 ${
                    bucket ? 'text-slate-400' : 'text-rose-500'
                  }`}
                />
              </div>
              {!bucket && (
                <span className="text-[11px] text-rose-600 font-medium mt-0.5 block">
                  No bucket chosen - you can still save, and set it later from Edit.
                </span>
              )}
            </div>

            {/* Disruption Ticket ID / Nugget Ticket ID (Mandatory only when Bucket = Breakdown) */}
            <div>
              <label htmlFor="ticket-id-input" className="block text-xs font-semibold text-slate-700 mb-1">
                Disruption Ticket ID / Nugget Ticket ID
                {isTicketIdMandatory ? (
                  <span className="text-rose-500 font-bold ml-1">* (Mandatory)</span>
                ) : (
                  <span className="text-slate-400 font-normal ml-1">(Optional)</span>
                )}
              </label>
              <div className="relative">
                <input
                  id="ticket-id-input"
                  type="text"
                  value={ticketId}
                  onChange={(e) => setTicketId(e.target.value)}
                  placeholder={isTicketIdMandatory ? 'e.g. NUG-89421 (Required)' : 'e.g. NUG-89421'}
                  className={`w-full pl-9 pr-3 py-2 text-xs font-mono rounded-lg border focus:ring-2 ${
                    isTicketIdMandatory && !ticketId
                      ? 'border-rose-400 bg-rose-50/60 focus:ring-rose-500'
                      : 'border-slate-300 bg-white focus:ring-red-500'
                  }`}
                  required={isTicketIdMandatory}
                />
                <Ticket className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              </div>
              {isTicketIdMandatory && !ticketId && (
                <span className="text-[11px] text-rose-600 font-medium mt-0.5 block">
                  Bucket is Breakdown - Disruption Ticket ID is mandatory.
                </span>
              )}
            </div>

            {/* Current Status */}
            <div>
              <label htmlFor="current-status-select" className="block text-xs font-semibold text-slate-700 mb-1">
                Current Status <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <select
                  id="current-status-select"
                  value={currentStatus}
                  onChange={(e) => setCurrentStatus(e.target.value as CurrentStatus)}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:ring-2 focus:ring-red-500 font-medium"
                  required
                >
                  {statusOptions.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
                <Activity className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              </div>
            </div>
          </div>

          {/* The commercial question. Only shows when the record is being
              logged as already resolved by OEM. */}
          {needsOemCoverage && (
            <div
              id="conditional-oem-coverage-section"
              className={`p-4 rounded-lg border-2 ${
                oemCoverage ? 'bg-emerald-50/80 border-emerald-300' : 'bg-rose-50 border-rose-400'
              }`}
            >
              <label
                htmlFor="oem-coverage-select"
                className={`block text-xs font-bold mb-1 ${
                  oemCoverage ? 'text-emerald-900' : 'text-rose-800'
                }`}
              >
                How was this OEM job covered? <span className="font-extrabold">(Mandatory)</span>
              </label>
              <select
                id="oem-coverage-select"
                value={oemCoverage}
                onChange={(e) => setOemCoverage(e.target.value as OemCoverage | '')}
                // Not the native `required`, for the same reason as the update
                // modal: the form's own message names the three options, the
                // browser's bubble does not.
                aria-required={true}
                className={`w-full px-3 py-2 text-xs rounded-lg border bg-white font-medium ${
                  oemCoverage
                    ? 'border-emerald-300 focus:ring-2 focus:ring-emerald-500'
                    : 'border-rose-400 text-rose-800 focus:ring-2 focus:ring-rose-500'
                }`}
              >
                <option value="">Select coverage...</option>
                {OEM_COVERAGE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <p className={`mt-2 text-[11px] ${oemCoverage ? 'text-emerald-900' : 'text-rose-700'}`}>
                Required for &ldquo;{STATUS_REQUIRING_OEM_COVERAGE}&rdquo;. Once the ticket is closed there is
                no way to tell which it was.
              </p>
            </div>
          )}

          {/* Sub-issue tagging, only for resolved statuses. Several may apply. */}
          {isIssueMandatory && (
            <div
              id="conditional-issue-section"
              className="p-4 rounded-lg bg-emerald-50/80 border border-emerald-200"
            >
              <SubIssuePicker
                issueMaster={issueMaster}
                selected={selectedSubIssues}
                onChange={setSelectedSubIssues}
                required
                idPrefix="form-sub-issue"
              />
              <p className="mt-2 text-[11px] text-emerald-900">
                Mandatory for &ldquo;{currentStatus}&rdquo;. Tick every sub-issue that was rectified — the issue
                category is picked up from the master on its own.
              </p>
            </div>
          )}
        </div>

        {/* Step 4: Live Update */}
        <div className="space-y-2">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <label htmlFor="live-update-textarea" className="text-xs font-bold uppercase tracking-wider text-slate-500">
              4. Operational Live Update <span className="text-rose-500">*</span>
            </label>
            <span className="text-xs text-slate-400">Timestamped running history log</span>
          </div>

          <div className="relative">
            <textarea
              id="live-update-textarea"
              rows={3}
              value={liveUpdateText}
              onChange={(e) => setLiveUpdateText(e.target.value)}
              placeholder="Enter real-time incident update (e.g. RAC aligned, technician Rajesh assigned, ETA 45 mins...)"
              className="w-full p-3 text-xs rounded-lg border border-slate-300 focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-white"
              required
            />
            <MessageSquare className="w-4 h-4 text-slate-400 absolute right-3 bottom-3" />
          </div>

          {/* Internal only. Never leaves the app, so a shift handover can name
              the technician and the number to call without that reaching a
              report that goes outside the team. */}
          <div className="pt-1">
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="internal-remarks-textarea" className="text-xs font-semibold text-slate-700">
                Internal Remarks <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <span className="text-[11px] text-slate-400">Team only - never appears in any report or export</span>
            </div>
            <textarea
              id="internal-remarks-textarea"
              rows={2}
              value={internalRemarksText}
              onChange={(e) => setInternalRemarksText(e.target.value)}
              placeholder="Handover note for the next shift (e.g. MST Rajesh 98XXXXXX21, call before 9pm, spare part already dispatched...)"
              className="w-full p-3 text-xs rounded-lg border border-dashed border-slate-300 focus:ring-2 focus:ring-slate-400 focus:border-slate-400 bg-slate-50/60"
            />
          </div>
        </div>

        {/* Step 5: First response time.
            CC FRT is derived from the start time and the moment this form is
            submitted, so there is nothing to type. The RAC figure is not asked
            for here at all - it is asked once, on the update that sets RAC
            Visited, because only the person closing that step knows it. */}
        <div className="space-y-2">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              5. First Response Time
            </span>
            <span className="text-xs text-slate-400">Calculated, not entered</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-xs font-semibold text-slate-700 mb-0.5">CC FRT</p>
              <p className="text-sm font-bold text-slate-900 font-mono">
                {ccFrtPreview === null ? '—' : `${ccFrtPreview} min`}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                From the disruption start to this entry being saved
              </p>
            </div>
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2">
              <p className="text-xs font-semibold text-slate-700 mb-0.5">RAC / MST FRT</p>
              <p className="text-sm font-bold text-slate-400 font-mono">Asked on RAC Visited</p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Entered once, when the technician's arrival is marked
              </p>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div className="pt-2 flex items-center justify-between">
          <p className="text-xs text-slate-500">
            Recorded By: <span className="font-semibold text-slate-700">{currentUser || ccPoc}</span>
          </p>

          <button
            id="create-disruption-submit-button"
            type="submit"
            disabled={isSubmitting}
            className="px-6 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold text-sm shadow-md transition active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{isSubmitting ? 'CREATING DISRUPTION...' : 'CREATE DISRUPTION'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
