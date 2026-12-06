import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import {
  CATEGORY_LABELS,
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
  formatINR,
  formatISTDateTime,
} from '../utils/formatters';

export default function GrievanceDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const isContractor = user.role === 'CONTRACTOR';

  const [grievance, setGrievance] = useState(null);
  const [internalNotes, setInternalNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  const [publicMessage, setPublicMessage] = useState('');
  const [infoRequestMessage, setInfoRequestMessage] = useState('');
  const [contractorReply, setContractorReply] = useState('');
  const [resolutionSummary, setResolutionSummary] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [noteAttName, setNoteAttName] = useState('');
  const [noteAttUrl, setNoteAttUrl] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getGrievance(id);
      setGrievance(res.data.grievance);

      if (!isContractor) {
        const notesRes = await api.getInternalNotes(id);
        setInternalNotes(notesRes.data.internalNotes || []);
      }
    } catch (err) {
      setError(err.message || 'Unable to load grievance');
    } finally {
      setLoading(false);
    }
  }, [id, isContractor]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function runAction(fn, successMsg) {
    setActionError('');
    setActionSuccess('');
    setBusy(true);
    try {
      await fn();
      setActionSuccess(successMsg);
      await loadData();
    } catch (err) {
      setActionError(err.message || 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar />
        <div className="max-w-5xl mx-auto px-4 py-12 text-center text-sm text-slate-500">
          Loading grievance details...
        </div>
      </div>
    );
  }

  if (error || !grievance) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar />
        <div className="max-w-3xl mx-auto px-4 py-12">
          <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error || 'Grievance not found'}
          </div>
          <Link to="/grievances" className="inline-block mt-4 text-sm text-indigo-600 hover:underline">
            ← Back to Grievances
          </Link>
        </div>
      </div>
    );
  }

  const attachments = Array.isArray(grievance.attachments) ? grievance.attachments : [];

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm font-bold text-indigo-700">
                {grievance.grievanceNumber}
              </span>
              <span
                className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded-full border ${
                  STATUS_BADGE_CLASSES[grievance.status] || 'bg-slate-100 text-slate-700'
                }`}
              >
                {STATUS_LABELS[grievance.status] || grievance.status}
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">{grievance.subject}</h1>
          </div>

          <Link
            to="/grievances"
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
          >
            ← Back to List
          </Link>
        </div>

        {actionError && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">
            {actionSuccess}
          </div>
        )}
        {grievance.status === 'BREACHED' && (
          <div className="p-3.5 rounded-lg bg-red-100 border border-red-300 text-sm text-red-900 font-medium">
            SLA BREACHED: Level 3 SLA deadline expired without resolution.
          </div>
        )}
        {grievance.linkedGrievance && (
          <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-800">
            Linked to earlier grievance:{' '}
            <Link
              to={`/grievances/${grievance.linkedGrievance.id}`}
              className="font-mono font-semibold underline"
            >
              {grievance.linkedGrievance.grievanceNumber}
            </Link>{' '}
            ({grievance.linkedGrievance.subject})
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 columns: Details + Timeline */}
          <div className="lg:col-span-2 space-y-6">
            <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Category</p>
                  <p className="font-medium text-slate-800">
                    {CATEGORY_LABELS[grievance.category] || grievance.category}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Package</p>
                  <p className="font-medium text-slate-800">
                    {grievance.package?.code} — {grievance.package?.name}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Contractor Company</p>
                  <p className="font-medium text-slate-800">{grievance.company?.name}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Assigned Officer</p>
                  <p className="font-medium text-slate-800">
                    {grievance.assignedOfficer?.fullName || 'Unassigned'} ({grievance.currentLevel})
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Submitted (IST)</p>
                  <p className="font-medium text-slate-800">
                    {formatISTDateTime(grievance.submittedAt)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Current Deadline (IST)</p>
                  <p className="font-semibold text-indigo-700">
                    {formatISTDateTime(grievance.currentDeadline)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Amount Involved</p>
                  <p className="font-medium text-slate-800">{formatINR(grievance.amount)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Related Reference</p>
                  <p className="font-medium text-slate-800">{grievance.relatedReference || '—'}</p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200">
                <h2 className="text-xs font-semibold text-slate-500 uppercase mb-1.5">
                  Description
                </h2>
                <p className="text-sm text-slate-800 whitespace-pre-line">
                  {grievance.description}
                </p>
              </div>

              {attachments.length > 0 && (
                <div className="pt-4 border-t border-slate-200">
                  <h2 className="text-xs font-semibold text-slate-500 uppercase mb-2">
                    Attachments
                  </h2>
                  <ul className="space-y-1 text-xs">
                    {attachments.map((att, idx) => (
                      <li key={idx} className="text-indigo-700">
                        • {att.name} ({att.url})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {grievance.resolutionSummary && (
                <div className="pt-4 border-t border-slate-200 bg-emerald-50/60 -mx-6 -mb-6 p-6 rounded-b-xl">
                  <h2 className="text-xs font-semibold text-emerald-800 uppercase mb-1">
                    Resolution Summary
                  </h2>
                  <p className="text-sm text-slate-800 whitespace-pre-line">
                    {grievance.resolutionSummary}
                  </p>
                  <p className="text-xs text-emerald-700 mt-2">
                    Resolved on: {formatISTDateTime(grievance.resolvedAt)}
                    {grievance.resolutionDeadline &&
                      ` • Contractor response due by: ${formatISTDateTime(grievance.resolutionDeadline)}`}
                  </p>
                </div>
              )}
            </section>

            {/* Public Activity Timeline */}
            <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900 mb-4">
                Public Activity Timeline
              </h2>
              <ol className="space-y-4">
                {(grievance.history || []).map((entry) => (
                  <li
                    key={entry.id}
                    className="border-l-2 border-indigo-200 pl-4 py-0.5 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800">
                        {entry.action}
                        {entry.toStatus ? ` → ${STATUS_LABELS[entry.toStatus] || entry.toStatus}` : ''}
                      </span>
                      <span className="text-slate-500">
                        {formatISTDateTime(entry.createdAt)}
                      </span>
                    </div>
                    {entry.comment && (
                      <p className="text-sm text-slate-700">{entry.comment}</p>
                    )}
                    <p className="text-xs text-slate-400">
                      By: {entry.actor ? `${entry.actor.fullName} (${entry.actor.role})` : 'System'}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          {/* Right column: Role-specific Action Panel */}
          <div className="space-y-6">
            {isContractor ? (
              <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
                <h2 className="text-base font-semibold text-slate-900">Contractor Actions</h2>

                {grievance.status === 'AWAITING_CONTRACTOR' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAction(
                        () => api.respondToInfo(id, { message: contractorReply }).then(() => setContractorReply('')),
                        'Response sent to officer'
                      );
                    }}
                    className="space-y-3"
                  >
                    <label className="block text-xs font-medium text-slate-700">
                      Reply to Officer Information Request
                    </label>
                    <textarea
                      required
                      minLength={3}
                      rows={3}
                      value={contractorReply}
                      onChange={(e) => setContractorReply(e.target.value)}
                      placeholder="Provide the requested clarification or document details..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                    >
                      Submit Reply
                    </button>
                  </form>
                )}

                {grievance.status === 'RESOLVED' && (
                  <div className="space-y-4">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => api.acceptResolution(id, {}),
                          'Resolution accepted and grievance closed'
                        )
                      }
                      className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                    >
                      Accept Resolution & Close
                    </button>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        runAction(
                          () =>
                            api
                              .disputeResolution(id, { reason: disputeReason })
                              .then(() => setDisputeReason('')),
                          'Resolution disputed and grievance reopened'
                        );
                      }}
                      className="pt-4 border-t border-slate-200 space-y-3"
                    >
                      <label className="block text-xs font-medium text-slate-700">
                        Or Dispute Resolution (within 10 working days)
                      </label>
                      <textarea
                        required
                        minLength={5}
                        rows={3}
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        placeholder="State reason for disputing the resolution..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
                      >
                        Dispute & Reopen
                      </button>
                    </form>
                  </div>
                )}

                {grievance.status !== 'AWAITING_CONTRACTOR' &&
                  grievance.status !== 'RESOLVED' && (
                    <p className="text-sm text-slate-500">
                      No contractor action is currently pending for status{' '}
                      <strong>{STATUS_LABELS[grievance.status] || grievance.status}</strong>.
                    </p>
                  )}
              </section>
            ) : (
              <>
                <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
                  <h2 className="text-base font-semibold text-slate-900">Officer Action Panel</h2>

                  {grievance.status === 'SUBMITTED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(() => api.acknowledgeGrievance(id, {}), 'Grievance acknowledged')
                      }
                      className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                    >
                      Acknowledge Grievance
                    </button>
                  )}

                  {(grievance.status === 'ACKNOWLEDGED' || grievance.status === 'REOPENED') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(() => api.startReview(id, {}), 'Moved to Under Review')
                      }
                      className="w-full py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold"
                    >
                      Start Investigation (Under Review)
                    </button>
                  )}

                  {grievance.status === 'UNDER_REVIEW' && (
                    <div className="space-y-5">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          runAction(
                            () =>
                              api
                                .requestInfo(id, { message: infoRequestMessage })
                                .then(() => setInfoRequestMessage('')),
                            'Information requested from contractor'
                          );
                        }}
                        className="space-y-2"
                      >
                        <label className="block text-xs font-medium text-slate-700">
                          Request Additional Info
                        </label>
                        <textarea
                          required
                          minLength={3}
                          rows={2}
                          value={infoRequestMessage}
                          onChange={(e) => setInfoRequestMessage(e.target.value)}
                          placeholder="Specify documents or details needed..."
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold"
                        >
                          Request Info
                        </button>
                      </form>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          runAction(
                            () =>
                              api
                                .resolveGrievance(id, { resolutionSummary })
                                .then(() => setResolutionSummary('')),
                            'Grievance marked as Resolved'
                          );
                        }}
                        className="pt-4 border-t border-slate-200 space-y-2"
                      >
                        <label className="block text-xs font-medium text-slate-700">
                          Resolve Grievance (Contractor gets 10 working days)
                        </label>
                        <textarea
                          required
                          minLength={10}
                          rows={3}
                          value={resolutionSummary}
                          onChange={(e) => setResolutionSummary(e.target.value)}
                          placeholder="Write official resolution summary..."
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                        >
                          Resolve Grievance
                        </button>
                      </form>
                    </div>
                  )}

                  {grievance.status !== 'CLOSED' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        runAction(
                          () =>
                            api
                              .addPublicResponse(id, { message: publicMessage })
                              .then(() => setPublicMessage('')),
                          'Public response posted'
                        );
                      }}
                      className="pt-4 border-t border-slate-200 space-y-2"
                    >
                      <label className="block text-xs font-medium text-slate-700">
                        Add Public Response (Visible to Contractor)
                      </label>
                      <textarea
                        required
                        minLength={3}
                        rows={2}
                        value={publicMessage}
                        onChange={(e) => setPublicMessage(e.target.value)}
                        placeholder="Write a public update..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full py-2 rounded-lg border border-indigo-600 text-indigo-700 hover:bg-indigo-50 text-sm font-semibold"
                      >
                        Post Public Response
                      </button>
                    </form>
                  )}
                </section>

                {/* Officer/Admin-Only Internal Notes */}
                <section className="bg-amber-50/70 rounded-xl border border-amber-200 p-6 shadow-sm space-y-4">
                  <div>
                    <h2 className="text-base font-semibold text-amber-950">
                      Internal Officer Notes
                    </h2>
                    <p className="text-xs text-amber-700">
                      Private to officers & admins. Never visible to contractors.
                    </p>
                  </div>

                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {internalNotes.length === 0 ? (
                      <p className="text-xs text-amber-800/80">No internal notes yet.</p>
                    ) : (
                      internalNotes.map((n) => (
                        <div
                          key={n.id}
                          className="bg-white rounded-lg border border-amber-200 p-3 text-xs space-y-1"
                        >
                          <p className="text-slate-800">{n.note}</p>
                          {Array.isArray(n.attachments) && n.attachments.length > 0 && (
                            <ul className="text-[11px] text-amber-800 space-y-0.5 pt-1">
                              {n.attachments.map((att, idx) => (
                                <li key={idx}>
                                  📎 {att.name} ({att.url})
                                </li>
                              ))}
                            </ul>
                          )}
                          <p className="text-slate-400">
                            {n.author?.fullName} • {formatISTDateTime(n.createdAt)}
                          </p>
                        </div>
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const attachments =
                        noteAttName.trim() && noteAttUrl.trim()
                          ? [{ name: noteAttName.trim(), url: noteAttUrl.trim() }]
                          : [];
                      runAction(
                        () =>
                          api
                            .addInternalNote(id, { note: noteInput, attachments })
                            .then(() => {
                              setNoteInput('');
                              setNoteAttName('');
                              setNoteAttUrl('');
                            }),
                        'Internal note saved'
                      );
                    }}
                    className="space-y-2"
                  >
                    <textarea
                      required
                      minLength={2}
                      rows={2}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Add private internal note..."
                      className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={noteAttName}
                        onChange={(e) => setNoteAttName(e.target.value)}
                        placeholder="Internal file name (opt)"
                        className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
                      />
                      <input
                        type="text"
                        value={noteAttUrl}
                        onChange={(e) => setNoteAttUrl(e.target.value)}
                        placeholder="Internal file URL (opt)"
                        className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
                    >
                      Save Internal Note
                    </button>
                  </form>
                </section>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
