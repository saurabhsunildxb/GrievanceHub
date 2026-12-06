import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { api } from '../services/api';
import { CATEGORY_OPTIONS } from '../utils/formatters';

export default function CreateGrievancePage() {
  const navigate = useNavigate();

  const [packages, setPackages] = useState([]);
  const [loadingPackages, setLoadingPackages] = useState(true);

  const [packageId, setPackageId] = useState('');
  const [category, setCategory] = useState('PAYMENT_DELAY');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [relatedReference, setRelatedReference] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [attName, setAttName] = useState('');
  const [attUrl, setAttUrl] = useState('');

  const [duplicates, setDuplicates] = useState([]);
  const [linkedGrievanceId, setLinkedGrievanceId] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState([]);

  useEffect(() => {
    api
      .getPackages()
      .then((res) => {
        const list = res.data.packages || [];
        setPackages(list);
        if (list.length > 0) {
          setPackageId(list[0].id);
        }
      })
      .catch((err) => setError(err.message || 'Failed to load packages'))
      .finally(() => setLoadingPackages(false));
  }, []);

  function handleAddAttachment() {
    if (!attName.trim() || !attUrl.trim()) return;
    setAttachments((prev) => [
      ...prev,
      { name: attName.trim(), url: attUrl.trim() },
    ]);
    setAttName('');
    setAttUrl('');
  }

  function handleRemoveAttachment(index) {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  }

  async function runDuplicateCheck() {
    if (!packageId || subject.trim().length < 3) {
      setDuplicates([]);
      return;
    }
    try {
      const res = await api.checkDuplicates({
        packageId,
        category,
        subject: subject.trim(),
      });
      setDuplicates(res.data.duplicates || []);
    } catch {
      // Non-blocking duplicate check
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFieldErrors([]);
    setSubmitting(true);

    try {
      const payload = {
        packageId,
        category,
        subject,
        description,
        ...(amount !== '' ? { amount: Number(amount) } : {}),
        ...(relatedReference.trim() ? { relatedReference: relatedReference.trim() } : {}),
        ...(attachments.length > 0 ? { attachments } : {}),
        ...(linkedGrievanceId ? { linkedGrievanceId } : {}),
      };

      const res = await api.createGrievance(payload);
      navigate(`/grievances/${res.data.grievance.id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'Failed to submit grievance');
      setFieldErrors(err.errors || []);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Submit New Grievance</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Automatically routed to Level 1 Officer with Indian working-day SLA
            </p>
          </div>
          <Link
            to="/grievances"
            className="text-sm font-medium text-indigo-600 hover:underline"
          >
            Back to list
          </Link>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8">
          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              <p className="font-semibold">{error}</p>
              {fieldErrors.length > 0 && (
                <ul className="mt-1 list-disc list-inside text-xs space-y-0.5">
                  {fieldErrors.map((fe, idx) => (
                    <li key={idx}>
                      {fe.field}: {fe.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Project Package *
                </label>
                <select
                  required
                  disabled={loadingPackages}
                  value={packageId}
                  onChange={(e) => setPackageId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.code} — {pkg.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Grievance Category *
                </label>
                <select
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Subject *
              </label>
              <input
                type="text"
                required
                minLength={5}
                maxLength={200}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                onBlur={runDuplicateCheck}
                placeholder="e.g., Delay in RA Bill #14 clearance for NH-44 Km 42–48"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {duplicates.length > 0 && (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-300 text-sm space-y-2">
                <p className="font-semibold text-amber-900">
                  Possible duplicate grievance(s) found in the last 30 days:
                </p>
                <ul className="space-y-1.5 text-xs text-amber-900">
                  {duplicates.map((dup) => (
                    <li key={dup.id} className="flex items-center justify-between gap-2">
                      <span>
                        <strong className="font-mono">{dup.grievanceNumber}</strong> — {dup.subject} ({dup.status})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setLinkedGrievanceId((prev) => (prev === dup.id ? '' : dup.id))
                        }
                        className={`px-2.5 py-1 rounded border text-xs font-medium ${
                          linkedGrievanceId === dup.id
                            ? 'bg-amber-700 text-white border-amber-700'
                            : 'bg-white text-amber-900 border-amber-400 hover:bg-amber-100'
                        }`}
                      >
                        {linkedGrievanceId === dup.id ? 'Linked ✓' : 'Link to this'}
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-amber-800">
                  You may link this submission to an earlier grievance or continue submitting normally.
                </p>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Detailed Description *
              </label>
              <textarea
                required
                minLength={10}
                maxLength={5000}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Provide chainage, milestone reference, dates, and impact details..."
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Amount Involved (₹ INR, Optional)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g., 1250000"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Related Reference (Optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={relatedReference}
                  onChange={(e) => setRelatedReference(e.target.value)}
                  placeholder="e.g., RA-BILL-14 / RFI-892"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200">
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Supporting Attachments (Optional Document Links)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={attName}
                  onChange={(e) => setAttName(e.target.value)}
                  placeholder="Document name (e.g. RA_Bill_14.pdf)"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <input
                  type="text"
                  value={attUrl}
                  onChange={(e) => setAttUrl(e.target.value)}
                  placeholder="Document URL or ref"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <button
                  type="button"
                  onClick={handleAddAttachment}
                  className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-sm font-medium text-slate-700"
                >
                  Add
                </button>
              </div>
              {attachments.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {attachments.map((att, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between text-xs bg-slate-50 px-3 py-1.5 rounded border border-slate-200"
                    >
                      <span>
                        <strong>{att.name}</strong> — {att.url}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(idx)}
                        className="text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-3 flex items-center justify-end gap-3">
              <Link
                to="/grievances"
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting || loadingPackages}
                className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {submitting ? 'Submitting...' : 'Submit Grievance'}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
