import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle,
  Filter,
  Search,
  Shield,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { adminApi, type AdminUser } from '../../lib/api';
import { formatLongDate } from '../../lib/time';

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Status Toggle Modal
  const [targetUser, setTargetUser] = useState<AdminUser | null>(null);
  const [toggleReason, setToggleReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const res = await adminApi.users();
      setUsers(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load users list.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUser) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const newStatus = !targetUser.isActive;
    try {
      await adminApi.toggleUserStatus(targetUser.userId, {
        isActive: newStatus,
        reason: toggleReason.trim() || undefined,
      });
      setTargetUser(null);
      setToggleReason('');
      setNotice(
        `User ${targetUser.fullName} (${targetUser.rollNumber || targetUser.email}) is now ${
          newStatus ? 'active' : 'suspended'
        }.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user status.');
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = users.filter((u) => {
    const matchesSearch =
      u.fullName.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      (u.rollNumber && u.rollNumber.toLowerCase().includes(search.toLowerCase()));
    const matchesDept = filterDept === 'all' || u.department === filterDept;
    return matchesSearch && matchesDept;
  });

  return (
    <div className="admin-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Identity &amp; Accounts</p>
          <h1>Student Accounts &amp; Access</h1>
          <p className="page-lede">
            Verified institutional accounts derived from IIITDM Kurnool roll numbers (<code className="mono-val">roll@iiitk.ac.in</code>).
            Governed by partial unique index <code className="mono-val">users_single_admin</code>.
          </p>
        </div>
      </header>

      {notice && (
        <div className="alert alert-success">
          <CheckCircle size={16} /> {notice}
        </div>
      )}
      {error && (
        <div className="alert alert-error">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* Filter bar */}
      <div className="filter-bar">
        <label className="filter-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by roll number, name, or email…"
          />
        </label>
        <label className="filter-search" style={{ maxWidth: '240px' }}>
          <Filter size={16} />
          <select
            className="input"
            style={{ border: 'none', background: 'transparent', padding: '0 8px' }}
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
          >
            <option value="all">All departments</option>
            <option value="cs">Computer Science (CS)</option>
            <option value="ec">Electronics (EC)</option>
            <option value="me">Mechanical (ME)</option>
            <option value="ad">Artificial Intelligence (AD)</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="detail-loading">
          <span className="spinner" /> Loading institutional user accounts…
        </div>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Roll Number</th>
                <th>Full Name</th>
                <th>Email</th>
                <th>Dept / Program</th>
                <th>Year</th>
                <th>Bookings</th>
                <th>Loans</th>
                <th>Role</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => {
                const isAdmin = u.role === 'admin';

                return (
                  <tr key={u.userId}>
                    <td>
                      {u.rollNumber ? (
                        <span className="mono-val">{u.rollNumber}</span>
                      ) : (
                        <span className="mono-label">—</span>
                      )}
                    </td>
                    <td>
                      <strong>{u.fullName}</strong>
                    </td>
                    <td>{u.email}</td>
                    <td>
                      <span className="mono-label">{u.department ? u.department.toUpperCase() : 'ADMIN'}</span>
                      {u.programCode && ` · P${u.programCode}`}
                    </td>
                    <td>{u.admissionYear || '—'}</td>
                    <td>{u.totalBookings}</td>
                    <td>{u.totalLoans}</td>
                    <td>
                      <span className={`chip ${isAdmin ? 'chip-amber' : 'chip-muted'}`}>
                        {isAdmin ? 'Admin' : 'Student'}
                      </span>
                    </td>
                    <td>
                      <span className={`chip ${u.isActive ? 'chip-success' : 'chip-muted'}`}>
                        {u.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td>
                      {isAdmin ? (
                        <span className="mono-label" title="Administrator account is protected">
                          Protected
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-outline btn-small"
                          onClick={() => {
                            setTargetUser(u);
                            setToggleReason('');
                          }}
                        >
                          {u.isActive ? <UserX size={13} /> : <UserCheck size={13} />}
                          {u.isActive ? ' Suspend' : ' Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Toggle Status Modal */}
      {targetUser && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleToggleSubmit}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">{targetUser.isActive ? 'Account Suspension' : 'Account Reinstatement'}</p>
                <h2>{targetUser.fullName}</h2>
              </div>
            </div>

            <p className="modal-text">
              {targetUser.isActive
                ? `Suspending ${targetUser.fullName} (${targetUser.rollNumber}) will immediately revoke all active refresh and access tokens and prevent new sign-ins.`
                : `Reactivating ${targetUser.fullName} (${targetUser.rollNumber}) will allow the student to sign in and register for campus resources.`}
            </p>

            <label className="field">
              <span>Reason for {targetUser.isActive ? 'suspension' : 'reinstatement'}</span>
              <textarea
                className="input textarea"
                rows={3}
                placeholder="Audit explanation for this administrative status change..."
                value={toggleReason}
                onChange={(e) => setToggleReason(e.target.value)}
              />
            </label>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setTargetUser(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{
                  background: targetUser.isActive ? 'var(--danger)' : 'var(--forest)',
                  borderColor: targetUser.isActive ? 'var(--danger)' : 'var(--forest)',
                }}
                disabled={submitting}
              >
                {submitting
                  ? 'Updating…'
                  : targetUser.isActive
                    ? 'Confirm Suspension'
                    : 'Reinstate Account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

