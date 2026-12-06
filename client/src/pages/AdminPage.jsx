import { useCallback, useEffect, useState } from 'react';
import Navbar from '../components/Navbar';
import { api } from '../services/api';
import { CATEGORY_OPTIONS, formatISTDateTime } from '../utils/formatters';

const ROLES = ['CONTRACTOR', 'LEVEL_1_OFFICER', 'LEVEL_2_OFFICER', 'LEVEL_3_OFFICER', 'ADMIN'];
const LEVELS = ['LEVEL_1', 'LEVEL_2', 'LEVEL_3'];

export default function AdminPage() {
  const [tab, setTab] = useState('users');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [companies, setCompanies] = useState([]);
  const [users, setUsers] = useState([]);
  const [packages, setPackages] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [rules, setRules] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [testClock, setTestClock] = useState(null);
  const [clockInput, setClockInput] = useState('');

  // User form
  const [userForm, setUserForm] = useState({
    email: '',
    password: '',
    fullName: '',
    role: 'CONTRACTOR',
    companyId: '',
  });

  // Package form
  const [pkgForm, setPkgForm] = useState({
    code: '',
    name: '',
    description: '',
    companyIds: [],
  });

  // Holiday form
  const [holidayForm, setHolidayForm] = useState({
    date: '',
    name: '',
    description: '',
  });

  // Routing rule form
  const [ruleForm, setRuleForm] = useState({
    name: '',
    packageId: '',
    category: '',
    level: 'LEVEL_1',
    targetOfficerId: '',
    slaWorkingDays: 3,
    priority: 100,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, uRes, pRes, hRes, rRes, sRes, tcRes] = await Promise.all([
        api.adminGetCompanies(),
        api.adminGetUsers(),
        api.adminGetPackages(),
        api.adminGetHolidays(),
        api.adminGetRoutingRules(),
        api.adminGetSchedulerStatus(),
        api.adminGetTestClock(),
      ]);
      setCompanies(cRes.data.companies || []);
      setUsers(uRes.data.users || []);
      setPackages(pRes.data.packages || []);
      setHolidays(hRes.data.holidays || []);
      setRules(rRes.data.routingRules || []);
      setJobs(sRes.data.jobs || []);
      setTestClock(tcRes.data);
    } catch (err) {
      setError(err.message || 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function runAction(fn, msg) {
    setError('');
    setSuccess('');
    try {
      await fn();
      setSuccess(msg);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Operation failed');
    }
  }

  const tabClass = (key) =>
    `px-4 py-2 rounded-lg text-sm font-medium ${
      tab === key
        ? 'bg-indigo-600 text-white'
        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
    }`;

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Management Console</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage users, packages, Indian holidays, routing rules, and persistent scheduler
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setTab('users')} className={tabClass('users')}>
            Users ({users.length})
          </button>
          <button onClick={() => setTab('packages')} className={tabClass('packages')}>
            Packages ({packages.length})
          </button>
          <button onClick={() => setTab('holidays')} className={tabClass('holidays')}>
            Holidays ({holidays.length})
          </button>
          <button onClick={() => setTab('routing')} className={tabClass('routing')}>
            Routing Rules ({rules.length})
          </button>
          <button onClick={() => setTab('scheduler')} className={tabClass('scheduler')}>
            Scheduler ({jobs.length})
          </button>
          <button onClick={() => setTab('test-clock')} className={tabClass('test-clock')}>
            Test Clock {testClock?.isSimulated ? '(Simulated)' : ''}
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">
            {success}
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Loading admin data...
          </div>
        ) : (
          <>
            {tab === 'users' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(
                      () =>
                        api
                          .adminCreateUser({
                            ...userForm,
                            companyId:
                              userForm.role === 'CONTRACTOR' ? userForm.companyId || null : null,
                          })
                          .then(() =>
                            setUserForm({
                              email: '',
                              password: '',
                              fullName: '',
                              role: 'CONTRACTOR',
                              companyId: '',
                            })
                          ),
                      'User created'
                    );
                  }}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
                    <input
                      required
                      value={userForm.fullName}
                      onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={userForm.email}
                      onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={userForm.password}
                      onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
                    <select
                      value={userForm.role}
                      onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    {userForm.role === 'CONTRACTOR' && (
                      <select
                        required
                        value={userForm.companyId}
                        onChange={(e) => setUserForm({ ...userForm, companyId: e.target.value })}
                        className="flex-1 px-2 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                      >
                        <option value="">Company...</option>
                        {companies.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold"
                    >
                      Add
                    </button>
                  </div>
                </form>

                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b">
                      <tr>
                        <th className="px-5 py-3">Name</th>
                        <th className="px-5 py-3">Email</th>
                        <th className="px-5 py-3">Role</th>
                        <th className="px-5 py-3">Company</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-5 py-3 font-medium">{u.fullName}</td>
                          <td className="px-5 py-3 text-slate-600">{u.email}</td>
                          <td className="px-5 py-3 font-mono text-xs">{u.role}</td>
                          <td className="px-5 py-3 text-slate-600">{u.company?.code || 'Internal'}</td>
                          <td className="px-5 py-3">
                            <span
                              className={`text-xs font-semibold ${
                                u.isActive ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                            >
                              {u.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              onClick={() =>
                                runAction(
                                  () => api.adminUpdateUser(u.id, { isActive: !u.isActive }),
                                  `User ${u.isActive ? 'deactivated' : 'activated'}`
                                )
                              }
                              className="text-xs text-indigo-600 hover:underline font-medium"
                            >
                              {u.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'packages' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(
                      () =>
                        api
                          .adminCreatePackage(pkgForm)
                          .then(() =>
                            setPkgForm({ code: '', name: '', description: '', companyIds: [] })
                          ),
                      'Package created'
                    );
                  }}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Code</label>
                    <input
                      required
                      placeholder="PKG-NH48-03"
                      value={pkgForm.code}
                      onChange={(e) => setPkgForm({ ...pkgForm, code: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
                    <input
                      required
                      placeholder="Package name"
                      value={pkgForm.name}
                      onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Description
                    </label>
                    <input
                      value={pkgForm.description}
                      onChange={(e) => setPkgForm({ ...pkgForm, description: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold"
                  >
                    Create Package
                  </button>
                </form>

                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b">
                      <tr>
                        <th className="px-5 py-3">Code</th>
                        <th className="px-5 py-3">Name</th>
                        <th className="px-5 py-3">Companies</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {packages.map((p) => (
                        <tr key={p.id}>
                          <td className="px-5 py-3 font-mono text-xs font-semibold">{p.code}</td>
                          <td className="px-5 py-3 font-medium">{p.name}</td>
                          <td className="px-5 py-3 text-xs text-slate-600">
                            {p.companyPackages?.length > 0
                              ? p.companyPackages.map((cp) => cp.company.code).join(', ')
                              : 'All companies'}
                          </td>
                          <td className="px-5 py-3">
                            <span
                              className={`text-xs font-semibold ${
                                p.isActive ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                            >
                              {p.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              onClick={() =>
                                runAction(
                                  () => api.adminUpdatePackage(p.id, { isActive: !p.isActive }),
                                  `Package ${p.isActive ? 'deactivated' : 'activated'}`
                                )
                              }
                              className="text-xs text-indigo-600 hover:underline font-medium"
                            >
                              {p.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'holidays' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(
                      () =>
                        api
                          .adminCreateHoliday(holidayForm)
                          .then(() => setHolidayForm({ date: '', name: '', description: '' })),
                      'Holiday added'
                    );
                  }}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
                    <input
                      type="date"
                      required
                      value={holidayForm.date}
                      onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
                    <input
                      required
                      placeholder="e.g. Diwali"
                      value={holidayForm.name}
                      onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Description
                    </label>
                    <input
                      value={holidayForm.description}
                      onChange={(e) =>
                        setHolidayForm({ ...holidayForm, description: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold"
                  >
                    Add Holiday
                  </button>
                </form>

                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b">
                      <tr>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3">Holiday Name</th>
                        <th className="px-5 py-3">Description</th>
                        <th className="px-5 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {holidays.map((h) => (
                        <tr key={h.id}>
                          <td className="px-5 py-3 font-mono text-xs">{h.date.slice(0, 10)}</td>
                          <td className="px-5 py-3 font-medium">{h.name}</td>
                          <td className="px-5 py-3 text-slate-600">{h.description || '—'}</td>
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              onClick={() =>
                                runAction(() => api.adminDeleteHoliday(h.id), 'Holiday deleted')
                              }
                              className="text-xs text-rose-600 hover:underline font-medium"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'routing' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(
                      () =>
                        api
                          .adminCreateRoutingRule({
                            ...ruleForm,
                            packageId: ruleForm.packageId || null,
                            category: ruleForm.category || null,
                            slaWorkingDays: Number(ruleForm.slaWorkingDays),
                            priority: Number(ruleForm.priority),
                          })
                          .then(() =>
                            setRuleForm({
                              name: '',
                              packageId: '',
                              category: '',
                              level: 'LEVEL_1',
                              targetOfficerId: '',
                              slaWorkingDays: 3,
                              priority: 100,
                            })
                          ),
                      'Routing rule created'
                    );
                  }}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Rule Name</label>
                    <input
                      required
                      value={ruleForm.name}
                      onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Level</label>
                    <select
                      value={ruleForm.level}
                      onChange={(e) => setRuleForm({ ...ruleForm, level: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      {LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Officer</label>
                    <select
                      required
                      value={ruleForm.targetOfficerId}
                      onChange={(e) =>
                        setRuleForm({ ...ruleForm, targetOfficerId: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      <option value="">Select officer...</option>
                      {users
                        .filter((u) => u.role.endsWith('_OFFICER') && u.isActive)
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.fullName} ({o.role})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                    <select
                      value={ruleForm.category}
                      onChange={(e) => setRuleForm({ ...ruleForm, category: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      <option value="">All Categories</option>
                      {CATEGORY_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      SLA Days / Priority
                    </label>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={ruleForm.slaWorkingDays}
                        onChange={(e) =>
                          setRuleForm({ ...ruleForm, slaWorkingDays: e.target.value })
                        }
                        className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={ruleForm.priority}
                        onChange={(e) => setRuleForm({ ...ruleForm, priority: e.target.value })}
                        className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold"
                  >
                    Add Rule
                  </button>
                </form>

                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b">
                      <tr>
                        <th className="px-5 py-3">Rule</th>
                        <th className="px-5 py-3">Level</th>
                        <th className="px-5 py-3">Package</th>
                        <th className="px-5 py-3">Category</th>
                        <th className="px-5 py-3">Officer</th>
                        <th className="px-5 py-3">SLA / Priority</th>
                        <th className="px-5 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {rules.map((r) => (
                        <tr key={r.id}>
                          <td className="px-5 py-3 font-medium">{r.name}</td>
                          <td className="px-5 py-3 font-mono text-xs">{r.level}</td>
                          <td className="px-5 py-3 text-xs">{r.package?.code || 'All'}</td>
                          <td className="px-5 py-3 text-xs">{r.category || 'All'}</td>
                          <td className="px-5 py-3 text-xs">{r.targetOfficer?.fullName}</td>
                          <td className="px-5 py-3 text-xs">
                            {r.slaWorkingDays}d / P{r.priority}
                          </td>
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              onClick={() =>
                                runAction(
                                  () =>
                                    api.adminUpdateRoutingRule(r.id, { isActive: !r.isActive }),
                                  `Rule ${r.isActive ? 'deactivated' : 'activated'}`
                                )
                              }
                              className="text-xs text-indigo-600 hover:underline font-medium"
                            >
                              {r.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'scheduler' && (
              <div className="space-y-4">
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Persistent DB-Backed Scheduler
                    </h2>
                    <p className="text-xs text-slate-500">
                      Handles SLA escalation, 10-working-day auto-close, and notification outbox.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(() => api.adminRunScheduler(), 'Scheduler cycle executed')
                    }
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                  >
                    Run Cycle Now
                  </button>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b">
                      <tr>
                        <th className="px-5 py-3">Job Name</th>
                        <th className="px-5 py-3">Run Count</th>
                        <th className="px-5 py-3">Last Run (IST)</th>
                        <th className="px-5 py-3">Last Success (IST)</th>
                        <th className="px-5 py-3">Last Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {jobs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-6 text-center text-slate-500">
                            No scheduler runs recorded yet.
                          </td>
                        </tr>
                      ) : (
                        jobs.map((j) => (
                          <tr key={j.id}>
                            <td className="px-5 py-3 font-mono text-xs font-semibold">
                              {j.jobName}
                            </td>
                            <td className="px-5 py-3">{j.runCount}</td>
                            <td className="px-5 py-3 text-xs">{formatISTDateTime(j.lastRunAt)}</td>
                            <td className="px-5 py-3 text-xs">
                              {formatISTDateTime(j.lastSuccessAt)}
                            </td>
                            <td className="px-5 py-3 text-xs text-rose-600">
                              {j.lastError || '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {tab === 'test-clock' && testClock && (
              <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Development Test Clock (Persistent)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Simulates effective application time for SLA deadlines, escalations, and auto-close without changing the OS clock. Disabled in production.
                  </p>
                </div>

                {testClock.disabledInProduction ? (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800">
                    Test clock is disabled in production mode.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                      <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                        <p className="text-xs text-slate-500 uppercase font-semibold">
                          Actual Server Time (IST)
                        </p>
                        <p className="font-mono text-sm font-semibold text-slate-900 mt-1">
                          {formatISTDateTime(testClock.actualNow)}
                        </p>
                      </div>
                      <div
                        className={`p-4 rounded-lg border ${
                          testClock.isSimulated
                            ? 'bg-amber-50 border-amber-300'
                            : 'bg-emerald-50 border-emerald-200'
                        }`}
                      >
                        <p className="text-xs text-slate-600 uppercase font-semibold">
                          Effective Application Time (IST){' '}
                          {testClock.isSimulated ? '• SIMULATED' : '• LIVE'}
                        </p>
                        <p className="font-mono text-sm font-semibold text-slate-900 mt-1">
                          {formatISTDateTime(testClock.effectiveNow)}
                        </p>
                      </div>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!clockInput) return;
                        runAction(
                          () => api.adminSetTestClock(new Date(`${clockInput}:00+05:30`).toISOString()),
                          'Test clock updated'
                        );
                      }}
                      className="flex flex-wrap items-end gap-3 pt-2"
                    >
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Set Effective IST Date & Time
                        </label>
                        <input
                          type="datetime-local"
                          required
                          value={clockInput}
                          onChange={(e) => setClockInput(e.target.value)}
                          className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                      >
                        Set Test Clock
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(() => api.adminResetTestClock(), 'Test clock reset to real time')
                        }
                        className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-sm font-medium"
                      >
                        Reset to Real Time
                      </button>
                    </form>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
