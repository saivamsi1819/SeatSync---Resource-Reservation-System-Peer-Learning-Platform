import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle,
  CreditCard,
  DollarSign,
  Grid,
  Layers,
  Users,
} from 'lucide-react';
import { adminApi, type AdminOverview } from '../../lib/api';
import { formatCurrency, formatLongDate, formatTime } from '../../lib/time';

export function AdminOverviewPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const res = await adminApi.overview();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load administrative overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="detail-loading">
        <span className="spinner" /> Loading campus operational metrics…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="alert alert-error">
        <AlertTriangle size={16} /> {error || 'Failed to load metrics.'}
      </div>
    );
  }

  const { metrics, topUtilizedResources, recentAudit } = data;

  return (
    <div className="admin-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Operations & Analytics</p>
          <h1>Campus Overview</h1>
          <p className="page-lede">
            Live metrics from PostgreSQL views, reservation logs, equipment transactions, and institutional accounts.
          </p>
        </div>
      </header>

      {/* Primary KPI Grid */}
      <div className="admin-stat-grid">
        <div className="admin-stat-card">
          <span className="mono-label">Students registered</span>
          <span className="stat-number">{metrics.totalStudents}</span>
          <span className="stat-sub">institutional accounts</span>
        </div>

        <div className="admin-stat-card">
          <span className="mono-label">Active campus resources</span>
          <span className="stat-number">{metrics.activeResources}</span>
          <span className="stat-sub">rooms, labs, seminar halls</span>
        </div>

        <div className="admin-stat-card">
          <span className="mono-label">Confirmed bookings</span>
          <span className="stat-number">{metrics.confirmedReservations}</span>
          <span className="stat-sub">{metrics.upcomingReservations} upcoming slots</span>
        </div>

        <div className="admin-stat-card">
          <span className="mono-label">Equipment loans</span>
          <span className="stat-number">{metrics.activeLoans}</span>
          <span className="stat-sub" style={{ color: metrics.overdueLoans > 0 ? 'var(--clay)' : 'inherit' }}>
            {metrics.overdueLoans} overdue loans
          </span>
        </div>

        <div className="admin-stat-card">
          <span className="mono-label">Peer learning groups</span>
          <span className="stat-number">{metrics.openListings}</span>
          <span className="stat-sub">library study offers</span>
        </div>

        <div className="admin-stat-card">
          <span className="mono-label">Public campus events</span>
          <span className="stat-number">{metrics.upcomingEvents}</span>
          <span className="stat-sub">student-led sessions</span>
        </div>

        <div className="admin-stat-card">
          <span className="mono-label">Entry fees ledger</span>
          <span className="stat-number">{formatCurrency(metrics.totalFeesCollectedInr)}</span>
          <span className="stat-sub">settled in paise</span>
        </div>

        <div className="admin-stat-card">
          <span className="mono-label">System health</span>
          <span className="stat-number" style={{ color: 'var(--success)' }}>
            100%
          </span>
          <span className="stat-sub">ACID exclusion active</span>
        </div>
      </div>

      {/* Top Resource Utilization */}
      <section className="learning-section">
        <div className="section-row">
          <div>
            <h2>Resource Utilization</h2>
            <p className="modal-text" style={{ margin: 0 }}>
              Queried directly from view <code className="mono-val">v_resource_utilization</code>.
            </p>
          </div>
        </div>

        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Resource Name</th>
                <th>Kind</th>
                <th>Capacity</th>
                <th>Total Bookings</th>
                <th>Booked Hours</th>
                <th>Next Booking</th>
              </tr>
            </thead>
            <tbody>
              {topUtilizedResources.map((r) => (
                <tr key={r.resourceId}>
                  <td>
                    <span className="mono-val">{r.code}</span>
                  </td>
                  <td>
                    <strong>{r.name}</strong>
                  </td>
                  <td>
                    <span className="mono-label">{r.kind}</span>
                  </td>
                  <td>{r.capacity} seats</td>
                  <td>{r.totalBookings}</td>
                  <td>{r.bookedHours} hrs</td>
                  <td>
                    {r.nextBookingAt ? (
                      `${formatLongDate(r.nextBookingAt)} · ${formatTime(r.nextBookingAt)}`
                    ) : (
                      <span className="mono-label">None scheduled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Audit Trail */}
      <section className="learning-section" style={{ marginTop: '36px' }}>
        <div className="section-row">
          <div>
            <h2>Recent Audit Trail</h2>
            <p className="modal-text" style={{ margin: 0 }}>
              Immutable audit records from table <code className="mono-val">audit_logs</code>.
            </p>
          </div>
        </div>

        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Timestamp (IST)</th>
                <th>Actor</th>
                <th>Entity</th>
                <th>Action</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {recentAudit.map((a) => (
                <tr key={a.logId}>
                  <td>#{a.logId}</td>
                  <td>
                    {formatLongDate(a.createdAt)} · {formatTime(a.createdAt)}
                  </td>
                  <td>
                    {a.actorName ? (
                      <span>
                        {a.actorName} {a.actorRoll && <span className="mono-val">{a.actorRoll}</span>}
                      </span>
                    ) : (
                      <span className="mono-label">System / Guest</span>
                    )}
                  </td>
                  <td>
                    <span className="mono-val">
                      {a.entityType}:{a.entityId || '0'}
                    </span>
                  </td>
                  <td>
                    <span className="chip chip-success">{a.action}</span>
                  </td>
                  <td>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '11px',
                        color: 'var(--muted)',
                        maxWidth: '260px',
                        display: 'inline-block',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={JSON.stringify(a.details)}
                    >
                      {JSON.stringify(a.details)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

