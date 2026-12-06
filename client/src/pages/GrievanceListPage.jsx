import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import {
  CATEGORY_LABELS,
  CATEGORY_OPTIONS,
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
  formatINR,
  formatISTDateTime,
} from '../utils/formatters';

export default function GrievanceListPage() {
  const { user } = useAuth();

  const [packages, setPackages] = useState([]);
  const [grievances, setGrievances] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [packageId, setPackageId] = useState('');
  const [deadlineBefore, setDeadlineBefore] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    api.getPackages().then((res) => setPackages(res.data.packages || [])).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    api
      .getGrievances({
        page,
        limit: 10,
        search: search.trim() || undefined,
        status: status || undefined,
        category: category || undefined,
        packageId: packageId || undefined,
        deadlineBefore: deadlineBefore ? new Date(`${deadlineBefore}T23:59:59+05:30`).toISOString() : undefined,
      })
      .then((res) => {
        if (!active) return;
        setGrievances(res.data.grievances || []);
        setPagination(res.meta?.pagination || { page: 1, totalPages: 1, total: 0 });
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Failed to load grievances');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, search, status, category, packageId, deadlineBefore]);

  function resetFilters() {
    setSearch('');
    setStatus('');
    setCategory('');
    setPackageId('');
    setDeadlineBefore('');
    setPage(1);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Grievances</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {pagination.total} total record(s) in your permitted scope
            </p>
          </div>
          {user.role === 'CONTRACTOR' && (
            <Link
              to="/grievances/new"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
            >
              + Submit Grievance
            </Link>
          )}
        </div>

        <section className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search # / subject / ref..."
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />

            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Statuses</option>
              {Object.entries(STATUS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Categories</option>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={packageId}
              onChange={(e) => {
                setPackageId(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Packages</option>
              {packages.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {pkg.code}
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <input
                type="date"
                value={deadlineBefore}
                onChange={(e) => {
                  setDeadlineBefore(e.target.value);
                  setPage(1);
                }}
                title="Deadline on or before"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700"
              >
                Reset
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading grievances...</div>
          ) : grievances.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No grievances match your current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3">Number</th>
                    <th className="px-5 py-3">Subject</th>
                    <th className="px-5 py-3">Category</th>
                    <th className="px-5 py-3">Package</th>
                    <th className="px-5 py-3">Officer</th>
                    <th className="px-5 py-3">Amount</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Submitted (IST)</th>
                    <th className="px-5 py-3">Deadline (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {grievances.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-indigo-700">
                        <Link to={`/grievances/${g.id}`} className="hover:underline">
                          {g.grievanceNumber}
                        </Link>
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-900 max-w-xs truncate">
                        <Link to={`/grievances/${g.id}`} className="hover:text-indigo-700">
                          {g.subject}
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {CATEGORY_LABELS[g.category] || g.category}
                      </td>
                      <td className="px-5 py-3 text-slate-600">{g.package?.code}</td>
                      <td className="px-5 py-3 text-slate-600">
                        {g.assignedOfficer?.fullName || 'Unassigned'}
                      </td>
                      <td className="px-5 py-3 text-slate-700">{formatINR(g.amount)}</td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded-full border ${
                            STATUS_BADGE_CLASSES[g.status] || 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {STATUS_LABELS[g.status] || g.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {formatISTDateTime(g.submittedAt)}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {formatISTDateTime(g.currentDeadline)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pagination.totalPages > 1 && (
            <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-sm">
              <span className="text-slate-500">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded border border-slate-300 disabled:opacity-50 text-xs font-medium"
                >
                  Previous
                </button>
                <button
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1 rounded border border-slate-300 disabled:opacity-50 text-xs font-medium"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
