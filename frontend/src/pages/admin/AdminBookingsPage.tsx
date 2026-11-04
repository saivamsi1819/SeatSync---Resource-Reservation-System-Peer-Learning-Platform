import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle,
  Clock,
  Filter,
  MapPin,
  Search,
  Users,
  X,
} from 'lucide-react';
import { adminApi, type Booking } from '../../lib/api';
import { formatCurrency, formatLongDate, formatTime } from '../../lib/time';

export function AdminBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Cancellation Modal
  const [cancellingTarget, setCancellingTarget] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const res = await adminApi.bookings();
      setBookings(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load institute reservations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingTarget) return;

    if (cancelReason.trim().length < 5) {
      setError('Please provide a substantive cancellation reason (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.cancelBooking(cancellingTarget.reservationId, cancelReason.trim());
      setCancellingTarget(null);
      setCancelReason('');
      setNotice(`Reservation #${cancellingTarget.reservationId} has been cancelled with reason logged.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = bookings.filter((b) => {
    const matchesSearch =
      b.title.toLowerCase().includes(search.toLowerCase()) ||
      b.resource.name.toLowerCase().includes(search.toLowerCase()) ||
      b.resource.code.toLowerCase().includes(search.toLowerCase()) ||
      (b.owner && b.owner.fullName.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = filterStatus === 'all' || b.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="admin-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Institute Reservations</p>
          <h1>Campus Bookings &amp; Events</h1>
          <p className="page-lede">
            All room reservations governed by PostgreSQL GiST exclusion ranges, 15-minute changeovers, and 4-hour caps.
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
            placeholder="Search by title, room, or student name…"
          />
        </label>
        <label className="filter-search" style={{ maxWidth: '240px' }}>
          <Filter size={16} />
          <select
            className="input"
            style={{ border: 'none', background: 'transparent', padding: '0 8px' }}
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="pending">Pending</option>
            <option value="cancelled">Cancelled</option>
            <option value="completed">Completed</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="detail-loading">
          <span className="spinner" /> Loading reservations…
        </div>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Facility</th>
                <th>Event Title</th>
                <th>Organizer</th>
                <th>Time (IST)</th>
                <th>Attendees</th>
                <th>Entry Fee</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((b) => {
                const canCancel = (b.status === 'confirmed' || b.status === 'pending') && new Date(b.startTime) > new Date();

                return (
                  <tr key={b.reservationId}>
                    <td>#{b.reservationId}</td>
                    <td>
                      <span className="mono-val">{b.resource.code}</span>
                      <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{b.resource.name}</div>
                    </td>
                    <td>
                      <strong>{b.title}</strong>
                      <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{b.purpose}</div>
                    </td>
                    <td>
                      {b.owner ? (
                        <span>
                          {b.owner.fullName}
                          {b.owner.rollNumber && (
                            <span className="mono-label" style={{ display: 'block' }}>
                              {b.owner.rollNumber}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="mono-label">Student</span>
                      )}
                    </td>
                    <td>
                      <div>{formatLongDate(b.startTime)}</div>
                      <div style={{ fontSize: '11px', color: 'var(--muted)' }}>
                        {formatTime(b.startTime)} – {formatTime(b.endTime)}
                      </div>
                    </td>
                    <td>{b.expectedAttendees}</td>
                    <td>
                      {b.hasEntryFee ? (
                        <span className="chip chip-success">{formatCurrency(b.entryFeeAmount)}</span>
                      ) : (
                        <span className="mono-label">Free</span>
                      )}
                    </td>
                    <td>
                      <span
                        className={`status status-${
                          b.status === 'confirmed'
                            ? 'confirmed'
                            : b.status === 'cancelled'
                              ? 'cancelled'
                              : b.status === 'completed'
                                ? 'completed'
                                : 'pending'
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td>
                      {canCancel ? (
                        <button
                          type="button"
                          className="btn btn-outline btn-small"
                          onClick={() => {
                            setCancellingTarget(b);
                            setCancelReason('');
                          }}
                        >
                          Cancel
                        </button>
                      ) : (
                        <span className="mono-label" style={{ fontSize: '10px' }}>
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Admin Cancel Modal */}
      {cancellingTarget && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleCancel}>
            <div className="modal-head">
              <div>
                <p className="eyebrow" style={{ color: 'var(--danger)' }}>
                  Administrative Cancellation
                </p>
                <h2>Cancel Reservation #{cancellingTarget.reservationId}</h2>
              </div>
            </div>

            <p className="modal-text">
              Cancelling “{cancellingTarget.title}” for {cancellingTarget.resource.name} on{' '}
              {formatLongDate(cancellingTarget.startTime)}. A cancellation reason is mandatory and recorded in the audit
              log.
            </p>

            <label className="field">
              <span>Recorded cancellation reason (required)</span>
              <textarea
                className="input textarea"
                rows={3}
                required
                placeholder="e.g. Facility required for urgent institute seminar or maintenance window overlap..."
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </label>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setCancellingTarget(null)}
                disabled={submitting}
              >
                Close
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ background: 'var(--danger)', borderColor: 'var(--danger)' }}
                disabled={submitting}
              >
                {submitting ? 'Cancelling…' : 'Confirm cancellation'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
