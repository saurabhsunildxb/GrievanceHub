import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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

export default function DashboardPage() {
  const { user } = useAuth();
  const [health, setHealth] = useState(null);
  const [grievances, setGrievances] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);

    Promise.all([
      api.getHealth(),
      api.getGrievances({ page: 1, limit: 20 }),
      api.getAnalytics(),
    ])
      .then(([healthRes, listRes, analyticsRes]) => {
        if (!active) return;
        setHealth(healthRes.data);
        setGrievances(listRes.data.grievances || []);
        setTotalCount(listRes.meta?.pagination?.total || 0);
        setAnalytics(analyticsRes.data.analytics || null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Failed to load dashboard data');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const isContractor = user.role === 'CONTRACTOR';

  const submittedCount = grievances.filter((g) => g.status === 'SUBMITTED').length;
  const underReviewCount = grievances.filter(
    (g) => g.status === 'UNDER_REVIEW' || g.status === 'ACKNOWLEDGED' || g.status === 'REOPENED'
  ).length;
  const awaitingContractorCount = grievances.filter((g) => g.status === 'AWAITING_CONTRACTOR').length;
  const resolvedCount = grievances.filter((g) => g.status === 'RESOLVED').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {isContractor ? 'Contractor Grievance Dashboard' : 'Officer Grievance Dashboard'}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {isContractor
                ? `Showing grievances for ${user.company?.name || 'your company'}`
                : `Scoped to ${user.role} (${user.fullName})`}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/grievances"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
            >
              View All Grievances
            </Link>
            {isContractor && (
              <Link
                to="/grievances/new"
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-sm font-semibold text-white"
              >
                + Submit Grievance
              </Link>
            )}
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 uppercase">Total Open</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {loading ? '—' : analytics?.summary?.totalOpen ?? totalCount}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 uppercase">
              {isContractor ? 'Awaiting Your Reply' : 'Breached (L3 Overdue)'}
            </p>
            <p className="text-2xl font-bold text-rose-600 mt-1">
              {loading
                ? '—'
                : isContractor
                ? awaitingContractorCount
                : analytics?.summary?.totalBreached ?? 0}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 uppercase">Avg Resolution (Working Days)</p>
            <p className="text-2xl font-bold text-indigo-600 mt-1">
              {loading ? '—' : analytics?.summary?.averageResolutionWorkingDays ?? 0}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 uppercase">
              {isContractor ? 'Resolved (Action Needed)' : 'Resolved / Closed'}
            </p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">
              {loading
                ? '—'
                : isContractor
                ? resolvedCount
                : analytics?.summary?.totalResolvedOrClosed ?? 0}
            </p>
          </div>
        </div>

        {!loading && analytics && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <h2 className="text-xs font-semibold text-slate-500 uppercase mb-3">
                Open Grievances by Level
              </h2>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Level 1</dt>
                  <dd className="font-semibold">{analytics.openByLevel?.LEVEL_1 || 0}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Level 2</dt>
                  <dd className="font-semibold">{analytics.openByLevel?.LEVEL_2 || 0}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Level 3</dt>
                  <dd className="font-semibold">{analytics.openByLevel?.LEVEL_3 || 0}</dd>
                </div>
              </dl>
            </section>

            <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <h2 className="text-xs font-semibold text-slate-500 uppercase mb-3">
                Ageing Buckets (Working Days)
              </h2>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">0–7 working days</dt>
                  <dd className="font-semibold">{analytics.ageingBuckets?.['0_7'] || 0}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">8–15 working days</dt>
                  <dd className="font-semibold">{analytics.ageingBuckets?.['8_15'] || 0}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">16–30 working days</dt>
                  <dd className="font-semibold">{analytics.ageingBuckets?.['16_30'] || 0}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">&gt; 30 working days</dt>
                  <dd className="font-semibold text-rose-600">
                    {analytics.ageingBuckets?.OVER_30 || 0}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <h2 className="text-xs font-semibold text-slate-500 uppercase mb-3">
                Open by Category
              </h2>
              {Object.keys(analytics.openByCategory || {}).length === 0 ? (
                <p className="text-xs text-slate-500">No open grievances.</p>
              ) : (
                <dl className="space-y-1.5 text-xs">
                  {Object.entries(analytics.openByCategory).map(([cat, count]) => (
                    <div key={cat} className="flex justify-between">
                      <dt className="text-slate-600">{CATEGORY_LABELS[cat] || cat}</dt>
                      <dd className="font-semibold text-slate-900">{count}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          </div>
        )}

        {!loading && !isContractor && analytics?.breachRateByOfficer?.length > 0 && (
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h2 className="text-xs font-semibold text-slate-500 uppercase mb-3">
              Officer Breach Rate
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              {analytics.breachRateByOfficer.map((o) => (
                <div key={o.officerId} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="font-medium text-slate-800">{o.fullName}</p>
                  <p className="text-xs text-slate-500">{o.role}</p>
                  <p className="text-xs mt-1">
                    Breached: <strong>{o.breachedCount}</strong> / {o.totalAssigned} (
                    <strong>{o.breachRatePercent}%</strong>)
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Recent Grievances</h2>
            {health && (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                DB Connected • {health.timezone}
              </span>
            )}
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading grievances...</div>
          ) : grievances.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-500">No grievances found in your scope.</p>
              {isContractor && (
                <Link
                  to="/grievances/new"
                  className="inline-block mt-3 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium"
                >
                  Submit your first grievance
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3">Grievance #</th>
                    <th className="px-6 py-3">Subject</th>
                    <th className="px-6 py-3">Category</th>
                    <th className="px-6 py-3">Package</th>
                    <th className="px-6 py-3">Amount</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Current Deadline (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {grievances.slice(0, 8).map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50">
                      <td className="px-6 py-3 font-mono text-xs font-semibold text-indigo-700">
                        <Link to={`/grievances/${g.id}`} className="hover:underline">
                          {g.grievanceNumber}
                        </Link>
                      </td>
                      <td className="px-6 py-3 font-medium text-slate-900 max-w-xs truncate">
                        <Link to={`/grievances/${g.id}`} className="hover:text-indigo-700">
                          {g.subject}
                        </Link>
                      </td>
                      <td className="px-6 py-3 text-slate-600">
                        {CATEGORY_LABELS[g.category] || g.category}
                      </td>
                      <td className="px-6 py-3 text-slate-600">{g.package?.code}</td>
                      <td className="px-6 py-3 text-slate-700">{formatINR(g.amount)}</td>
                      <td className="px-6 py-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded-full border ${
                            STATUS_BADGE_CLASSES[g.status] || 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {STATUS_LABELS[g.status] || g.status}
                        </span>
                      </td>
                      <td className="px-6 py-3 text-xs text-slate-600">
                        {formatISTDateTime(g.currentDeadline)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
