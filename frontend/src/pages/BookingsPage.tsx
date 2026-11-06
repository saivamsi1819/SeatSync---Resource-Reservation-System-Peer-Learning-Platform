import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  Clock,
  MapPin,
  Users,
  X,
  CreditCard,
} from 'lucide-react';
import { ApiError, bookingApi, type Booking } from '../lib/api';
import { formatCurrency, formatLongDate, formatTime } from '../lib/time';
import { PaymentModal } from '../components/PaymentModal';

const STATUS_LABELS: Record<string, string> = {
  confirmed: 'Confirmed',
  pending: 'Pending',
  payment_hold: 'Payment Hold',
  cancelled: 'Cancelled',
  completed: 'Completed',
};

function BookingCard({
  booking,
  onCancel,
  onPay,
}: {
  booking: Booking;
  onCancel: (booking: Booking) => void;
  onPay: (booking: Booking) => void;
}) {
  const isHold = booking.status === 'payment_hold';
  const active = booking.status === 'confirmed' || booking.status === 'pending' || isHold;
  const future = new Date(booking.startTime) > new Date();
  const canCancel = active && future;
  const isHoldExpired = isHold && booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= new Date();

  return (
    <article className={`booking-card booking-${booking.status}`}>
      <div className="booking-date">
        <span className="booking-day">
          {new Intl.DateTimeFormat('en-IN', {
            day: '2-digit',
            timeZone: 'Asia/Kolkata',
          }).format(new Date(booking.startTime))}
        </span>
        <span>
          {new Intl.DateTimeFormat('en-IN', {
            month: 'short',
            timeZone: 'Asia/Kolkata',
          }).format(new Date(booking.startTime))}
        </span>
      </div>

      <div className="booking-body">
        <div className="booking-top">
          <span className={`status status-${booking.status}`}>{STATUS_LABELS[booking.status] || booking.status}</span>
          <span className="mono-label">{booking.resource.code}</span>
        </div>
        <h2>{booking.title}</h2>
        <p className="booking-resource">
          <MapPin size={14} /> {booking.resource.name}
          {booking.resource.blockName ? ` · ${booking.resource.blockName}` : ''}
        </p>
        <p className="booking-time">
          <Clock size={14} /> {formatLongDate(booking.startTime)} ·{' '}
          {formatTime(booking.startTime)} – {formatTime(booking.endTime)}
        </p>
        <p className="booking-time">
          <Users size={14} /> {booking.expectedAttendees} expected
          {booking.hasEntryFee && ` · ${formatCurrency(booking.entryFeeAmount)} entry fee`}
        </p>
        {isHold && (
          <p style={{ color: isHoldExpired ? 'var(--danger)' : 'var(--clay)', fontWeight: 600, fontSize: '13px' }}>
            {isHoldExpired ? 'Hold expired. Release in progress.' : 'Temporary hold active. Pay to confirm reservation.'}
          </p>
        )}
        {booking.cancellationReason && (
          <p className="booking-reason">Cancelled: {booking.cancellationReason}</p>
        )}
      </div>

      <div className="booking-actions">
        {isHold && !isHoldExpired && (
          <button
            type="button"
            className="btn btn-primary btn-small"
            style={{ marginRight: '6px' }}
            onClick={() => onPay(booking)}
          >
            <CreditCard size={14} style={{ marginRight: '4px' }} />
            Pay fee
          </button>
        )}
        {canCancel ? (
          <button type="button" className="btn btn-outline btn-small" onClick={() => onCancel(booking)}>
            Cancel booking
          </button>
        ) : (
          <span className="booking-note">
            {booking.status === 'cancelled'
              ? 'Released'
              : booking.status === 'completed'
                ? 'Completed'
                : future
                  ? 'No action needed'
                  : 'Past'}
          </span>
        )}
      </div>
    </article>
  );
}

export function BookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [target, setTarget] = useState<Booking | null>(null);
  const [payTarget, setPayTarget] = useState<Booking | null>(null);
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setBookings(await bookingApi.mine());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your bookings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const now = new Date();
  const upcoming = bookings.filter(
    (booking) =>
      new Date(booking.startTime) >= now &&
      (booking.status === 'confirmed' || booking.status === 'pending' || booking.status === 'payment_hold')
  );
  const history = bookings.filter(
    (booking) =>
      new Date(booking.startTime) < now ||
      booking.status === 'cancelled' ||
      booking.status === 'completed'
  );

  const submitCancel = async () => {
    if (!target) return;
    setCancelError(null);
    if (reason.trim().length < 3) {
      setCancelError('Give a short reason for cancelling.');
      return;
    }
    setCancelling(true);
    try {
      await bookingApi.cancel(target.reservationId, reason.trim());
      setTarget(null);
      setReason('');
      await load();
    } catch (err) {
      setCancelError(
        err instanceof ApiError ? err.message : 'Could not cancel the booking. Try again.'
      );
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="bookings-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Your reservations</p>
          <h1>My bookings.</h1>
          <p className="page-lede">
            Upcoming slots, past sessions, and cancellations — all tied to your account.
          </p>
        </div>
        <Link to="/app/rooms" className="btn btn-primary">
          Book a room
        </Link>
      </header>

      {notice && <div className="alert alert-success">{notice}</div>}

      {loading && (
        <div className="detail-loading">
          <span className="spinner" aria-hidden="true" /> Loading bookings…
        </div>
      )}

      {!loading && error && (
        <div className="empty-state">
          <h2>Could not load bookings</h2>
          <p>{error}</p>
          <button type="button" className="btn btn-outline" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && bookings.length === 0 && (
        <div className="empty-state">
          <span className="empty-icon">
            <CalendarDays size={22} />
          </span>
          <h2>No bookings yet</h2>
          <p>Your weekend slots will appear here once you reserve a room or lab.</p>
          <Link to="/app/rooms" className="btn btn-primary">
            Explore spaces
          </Link>
        </div>
      )}

      {!loading && !error && bookings.length > 0 && (
        <>
          <section className="booking-section" aria-labelledby="upcoming-heading">
            <div className="section-row">
              <h2 id="upcoming-heading">Upcoming</h2>
              <span className="mono-label">{upcoming.length} active</span>
            </div>
            {upcoming.length === 0 ? (
              <p className="section-empty">No upcoming bookings.</p>
            ) : (
              <div className="booking-list">
                {upcoming.map((booking) => (
                  <BookingCard
                    key={booking.reservationId}
                    booking={booking}
                    onCancel={setTarget}
                    onPay={setPayTarget}
                  />
                ))}
              </div>
            )}
          </section>

          {history.length > 0 && (
            <section className="booking-section" aria-labelledby="history-heading">
              <div className="section-row">
                <h2 id="history-heading">History</h2>
                <span className="mono-label">{history.length} records</span>
              </div>
              <div className="booking-list">
                {history.map((booking) => (
                  <BookingCard
                    key={booking.reservationId}
                    booking={booking}
                    onCancel={setTarget}
                    onPay={setPayTarget}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {target && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setTarget(null);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
            <div className="modal-head">
              <div>
                <p className="eyebrow">Cancellation</p>
                <h2 id="cancel-title">Release this slot?</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setTarget(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <p className="modal-text">
              {target.resource.name} · {formatLongDate(target.startTime)} ·{' '}
              {formatTime(target.startTime)} – {formatTime(target.endTime)}
            </p>

            <div className="field">
              <label htmlFor="cancelReason">Reason</label>
              <textarea
                id="cancelReason"
                className="input textarea"
                rows={3}
                placeholder="Why are you releasing the room?"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>

            {cancelError && (
              <div className="alert alert-error" role="alert">
                {cancelError}
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setTarget(null)}>
                Keep booking
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void submitCancel()}
                disabled={cancelling}
              >
                {cancelling ? 'Cancelling…' : 'Cancel booking'}
              </button>
            </div>
          </div>
        </div>
      )}

      <p className="booking-footnote">
        <AlertTriangle size={14} /> Cancellations are final. The slot is released immediately for
        other students.
      </p>

      {payTarget && (
        <PaymentModal
          isOpen={true}
          type="booking"
          title={`Pay for ${payTarget.resource.name}`}
          subtitle={`${payTarget.title} · ${formatLongDate(payTarget.startTime)}`}
          amountPaise={Math.round((payTarget.entryFeeAmount || 0) * 100)}
          amountInr={Number(payTarget.entryFeeAmount || 0).toFixed(2)}
          holdExpiresAt={payTarget.holdExpiresAt}
          reservationId={payTarget.reservationId}
          onSuccess={() => {
            setPayTarget(null);
            setNotice(`Payment successful! Reservation confirmed for ${payTarget.resource.name}.`);
            void load();
          }}
          onCancel={() => setPayTarget(null)}
        />
      )}
    </div>
  );
}
