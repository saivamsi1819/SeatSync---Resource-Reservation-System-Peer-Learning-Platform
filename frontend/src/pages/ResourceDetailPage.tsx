import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Clock,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  ApiError,
  bookingApi,
  resourceApi,
  type Booking,
  type CampusResource,
  type ResourceSchedule,
  type PaymentResult,
} from '../lib/api';
import { PaymentModal } from '../components/PaymentModal';
import {
  formatDate,
  formatCurrency,
  formatTime,
  isWeekendInputValue,
  nextSaturdayInputValue,
  toIso,
  todayInputValue,
} from '../lib/time';

const KIND_LABELS: Record<string, string> = {
  classroom: 'Classroom',
  lab: 'Laboratory',
  seminar_hall: 'Seminar hall',
  workshop: 'Workshop',
};

export function ResourceDetailPage() {
  const { resourceId } = useParams();

  const [resource, setResource] = useState<CampusResource | null>(null);
  const [schedule, setSchedule] = useState<ResourceSchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [date, setDate] = useState(nextSaturdayInputValue());
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('12:00');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [purpose, setPurpose] = useState('workshop');
  const [attendees, setAttendees] = useState('10');
  const [participationMode, setParticipationMode] = useState<'individual' | 'team'>('individual');
  const [maxTeamSize, setMaxTeamSize] = useState('2');
  const [hasEntryFee, setHasEntryFee] = useState(false);
  const [entryFeeAmount, setEntryFeeAmount] = useState('');
  const [entryFeeDetails, setEntryFeeDetails] = useState('');
  const [isPublicEvent, setIsPublicEvent] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState<Booking | null>(null);
  const [pendingHold, setPendingHold] = useState<Booking | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError(null);

    resourceApi
      .get(resourceId ?? '')
      .then((data) => {
        if (!alive) return;
        setResource(data);
        const suggested = data.kind === 'seminar_hall' ? data.minOccupancy : Math.min(10, data.capacity);
        setAttendees(String(Math.min(suggested, data.capacity)));
      })
      .catch((err) => {
        if (!alive) return;
        setLoadError(err instanceof Error ? err.message : 'Could not load this resource.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [resourceId]);

  useEffect(() => {
    if (!resourceId) return;
    let alive = true;
    resourceApi
      .schedule(resourceId, date)
      .then((data) => {
        if (alive) setSchedule(data);
      })
      .catch(() => {
        if (alive) setSchedule(null);
      });
    return () => {
      alive = false;
    };
  }, [resourceId, date]);

  const durationLabel = useMemo(() => {
    const start = new Date(`2000-01-01T${startTime}:00`);
    const end = new Date(`2000-01-01T${endTime}:00`);
    const minutes = (end.getTime() - start.getTime()) / 60000;
    if (!Number.isFinite(minutes) || minutes <= 0) return null;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return [hours ? `${hours}h` : '', rest ? `${rest}m` : ''].filter(Boolean).join(' ');
  }, [startTime, endTime]);

  const validate = () => {
    const next: Record<string, string> = {};
    if (!isWeekendInputValue(date)) next.date = 'Choose a Saturday or Sunday.';
    if (date < todayInputValue()) next.date = 'Choose a future date.';
    if (endTime <= startTime) next.endTime = 'End time must be after start time.';

    const [startHour, startMinute] = startTime.split(':').map(Number);
    const [endHour, endMinute] = endTime.split(':').map(Number);
    const durationMinutes =
      endHour * 60 + endMinute - (startHour * 60 + startMinute);
    if (durationMinutes < 30 || durationMinutes > 240) {
      next.endTime = 'Bookings must last between 30 minutes and 4 hours.';
    }

    if (title.trim().length < 3) next.title = 'Give the booking a short title.';
    if (description.trim().length < 20) {
      next.description = 'Describe the event in at least 20 characters.';
    }
    const count = Number(attendees);
    if (!Number.isInteger(count) || count < 1) next.attendees = 'Enter expected attendance.';
    if (resource && count > resource.capacity) {
      next.attendees = `This room seats ${resource.capacity}.`;
    }
    if (resource?.kind === 'seminar_hall' && count < resource.minOccupancy) {
      next.attendees = `This hall requires at least ${resource.minOccupancy} attendees.`;
    }
    if (hasEntryFee) {
      if (!entryFeeAmount || Number(entryFeeAmount) <= 0) next.entryFeeAmount = 'Enter the fee.';
      if (entryFeeDetails.trim().length < 5) {
        next.entryFeeDetails = 'Explain what the entry fee covers.';
      }
    }
    if (participationMode === 'team') {
      const size = Number(maxTeamSize);
      if (!Number.isInteger(size) || size < 2 || size > 20) {
        next.maxTeamSize = 'Team size must be between 2 and 20.';
      }
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!resource || !validate()) return;

    setSubmitting(true);
    try {
      const result = await bookingApi.create({
        resourceId: resource.resourceId,
        title: title.trim(),
        description: description.trim(),
        purpose,
        expectedAttendees: Number(attendees),
        startTime: toIso(date, startTime),
        endTime: toIso(date, endTime),
        hasEntryFee,
        entryFeeAmount: hasEntryFee ? Number(entryFeeAmount) : null,
        entryFeeDetails: entryFeeDetails.trim() || null,
        participationMode,
        maxTeamSize: participationMode === 'team' ? Number(maxTeamSize) : 1,
        feeBasis: participationMode === 'team' ? 'per_person' : 'per_person',
        isPublicEvent,
      });
      if (result.status === 'payment_hold') {
        setPendingHold(result);
      } else {
        setConfirmed(result);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.details?.length) {
          setFieldErrors(
            Object.fromEntries(err.details.map((detail) => [detail.field, detail.message]))
          );
        }
      } else {
        setFormError('Could not complete the booking. Check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="detail-loading">
        <span className="spinner" aria-hidden="true" /> Loading resource…
      </div>
    );
  }

  if (loadError || !resource) {
    return (
      <div className="empty-state">
        <h2>Resource not available</h2>
        <p>{loadError ?? 'This resource could not be found.'}</p>
        <Link to="/app/rooms" className="btn btn-outline">
          Back to catalogue
        </Link>
      </div>
    );
  }

  if (confirmed) {
    return (
      <div className="success-panel">
        <span className="success-mark">
          <Check size={24} />
        </span>
        <p className="eyebrow">Confirmed</p>
        <h1>Your booking is in.</h1>
        <p className="success-lede">
          {confirmed.resource.name} · {formatDate(confirmed.startTime)} ·{' '}
          {formatTime(confirmed.startTime)} – {formatTime(confirmed.endTime)}
        </p>
        <div className="success-actions">
          <Link to="/app/bookings" className="btn btn-primary">
            View my bookings
          </Link>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setConfirmed(null);
              setTitle('');
              setDescription('');
            }}
          >
            Book another slot
          </button>
        </div>
        <p className="success-note">
          <ShieldCheck size={15} /> The room is blocked for the 15-minute changeover after your
          slot.
        </p>
      </div>
    );
  }

  return (
    <div className="resource-detail">
      <Link to="/app/rooms" className="back-link">
        <ArrowLeft size={16} /> All spaces
      </Link>

      <div className="detail-hero">
        <div className={`detail-visual room-thumb-${resource.kind}`}>
          {resource.imageUrl ? (
            <img src={resource.imageUrl} alt={`Photo of ${resource.name}`} />
          ) : (
            <>
              <span className="room-thumb-code">{resource.code}</span>
              <span className="room-thumb-label">Photo coming soon</span>
            </>
          )}
        </div>
        <div className="detail-summary">
          <p className="eyebrow">{KIND_LABELS[resource.kind] ?? resource.kind}</p>
          <h1>{resource.name}</h1>
          <p className="detail-location">
            <MapPin size={15} /> {resource.blockName ?? 'Block to confirm'}
            {resource.floor !== null ? ` · Floor ${resource.floor}` : ''}
          </p>
          <div className="detail-chips">
            <span className="chip chip-outline">
              <Users size={13} /> {resource.capacity} seats
            </span>
            {resource.kind === 'seminar_hall' && (
              <span className="chip chip-outline">min. {resource.minOccupancy} attendees</span>
            )}
            {resource.dataVerified ? (
              <span className="chip chip-success">Verified</span>
            ) : (
              <span className="chip chip-muted">Provisional data</span>
            )}
          </div>
          <p className="detail-description">{resource.description}</p>
          <div className="room-amenities detail-amenities">
            {resource.amenities.map((amenity) => (
              <span key={amenity}>{amenity}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="booking-layout">
        <form className="booking-panel" onSubmit={handleSubmit} noValidate>
          <div className="panel-head">
            <h2>Reserve this space</h2>
            <span className="mono-label">Weekend · IST</span>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="date">Date</label>
              <input
                id="date"
                className="input"
                type="date"
                min={todayInputValue()}
                value={date}
                onChange={(event) => setDate(event.target.value)}
                aria-invalid={Boolean(fieldErrors.date)}
              />
              {fieldErrors.date && <p className="field-error">{fieldErrors.date}</p>}
            </div>
            <div className="field">
              <label htmlFor="purpose">Purpose</label>
              <select
                id="purpose"
                className="input"
                value={purpose}
                onChange={(event) => setPurpose(event.target.value)}
              >
                <option value="workshop">Workshop</option>
                <option value="event">Event</option>
                <option value="club_activity">Club activity</option>
                <option value="class">Class</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="startTime">Start</label>
              <input
                id="startTime"
                className="input"
                type="time"
                step={900}
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="endTime">End</label>
              <input
                id="endTime"
                className="input"
                type="time"
                step={900}
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                aria-invalid={Boolean(fieldErrors.endTime)}
              />
              {fieldErrors.endTime && <p className="field-error">{fieldErrors.endTime}</p>}
            </div>
            <div className="field">
              <label htmlFor="attendees">Expected attendance</label>
              <input
                id="attendees"
                className="input"
                type="number"
                min={1}
                max={resource.capacity}
                value={attendees}
                onChange={(event) => setAttendees(event.target.value)}
                aria-invalid={Boolean(fieldErrors.attendees)}
              />
              {fieldErrors.attendees && <p className="field-error">{fieldErrors.attendees}</p>}
            </div>
          </div>

          <p className="duration-note">
            <Clock size={14} /> {durationLabel ?? 'Choose a valid slot'} · 30 min minimum, 4 hours
            maximum
          </p>

          <div className="field">
            <label htmlFor="title">Booking title</label>
            <input
              id="title"
              className="input"
              type="text"
              placeholder="e.g. React workshop for second years"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              aria-invalid={Boolean(fieldErrors.title)}
            />
            {fieldErrors.title && <p className="field-error">{fieldErrors.title}</p>}
          </div>

          <div className="field">
            <label htmlFor="description">What will happen here?</label>
            <textarea
              id="description"
              className="input textarea"
              rows={4}
              placeholder="Describe the event, who it is for, and what equipment you need."
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              aria-invalid={Boolean(fieldErrors.description)}
            />
            {fieldErrors.description && <p className="field-error">{fieldErrors.description}</p>}
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="participation">Participation</label>
              <select
                id="participation"
                className="input"
                value={participationMode}
                onChange={(event) =>
                  setParticipationMode(event.target.value as 'individual' | 'team')
                }
              >
                <option value="individual">Individual</option>
                <option value="team">Team</option>
              </select>
            </div>
            {participationMode === 'team' && (
              <div className="field">
                <label htmlFor="teamSize">Maximum team size</label>
                <input
                  id="teamSize"
                  className="input"
                  type="number"
                  min={2}
                  max={20}
                  value={maxTeamSize}
                  onChange={(event) => setMaxTeamSize(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.maxTeamSize)}
                />
                {fieldErrors.maxTeamSize && (
                  <p className="field-error">{fieldErrors.maxTeamSize}</p>
                )}
              </div>
            )}
          </div>

          <label className="checkbox-field">
            <input type="checkbox" checked={isPublicEvent} onChange={(event) => setIsPublicEvent(event.target.checked)} />
            <span><strong>Publish this as a campus event</strong><small>Students can register and you will see the live count.</small></span>
          </label>

          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={hasEntryFee}
              onChange={(event) => setHasEntryFee(event.target.checked)}
            />
            <span>
              <strong>This event charges an entry fee</strong>
              <small>You must state the amount and what it covers.</small>
            </span>
          </label>

          {hasEntryFee && (
            <div className="form-row">
              <div className="field">
                <label htmlFor="feeAmount">Fee amount (₹)</label>
                <input
                  id="feeAmount"
                  className="input"
                  type="number"
                  min={1}
                  step={1}
                  value={entryFeeAmount}
                  onChange={(event) => setEntryFeeAmount(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.entryFeeAmount)}
                />
                {fieldErrors.entryFeeAmount && (
                  <p className="field-error">{fieldErrors.entryFeeAmount}</p>
                )}
              </div>
              <div className="field">
                <label htmlFor="feeDetails">What the fee covers</label>
                <input
                  id="feeDetails"
                  className="input"
                  type="text"
                  placeholder="e.g. materials and printed handouts"
                  value={entryFeeDetails}
                  onChange={(event) => setEntryFeeDetails(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.entryFeeDetails)}
                />
                {fieldErrors.entryFeeDetails && (
                  <p className="field-error">{fieldErrors.entryFeeDetails}</p>
                )}
              </div>
            </div>
          )}

          {formError && (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? (
              <>
                <span className="spinner" aria-hidden="true" /> Confirming…
              </>
            ) : (
              <>
                Confirm booking <CalendarDays size={16} />
              </>
            )}
          </button>
          <p className="form-note">
            The database rejects overlaps and the 15-minute changeover is automatic.
          </p>
        </form>

        <aside className="availability-panel">
          <div className="panel-head">
            <h2>Availability</h2>
            <span className="mono-label">{formatDate(`${date}T12:00:00+05:30`)}</span>
          </div>

          {schedule?.maintenance.map((slot) => (
            <div className="slot-row slot-maintenance" key={`m-${slot.startTime}`}>
              <Clock size={14} />
              <span>
                Maintenance · {formatTime(slot.startTime)}–{formatTime(slot.endTime)}
              </span>
            </div>
          ))}

          {schedule?.reservations.length ? (
            schedule.reservations.map((slot) => (
              <div className="slot-row" key={`${slot.startTime}-${slot.endTime}`}>
                <Clock size={14} />
                <span>
                  Booked · {formatTime(slot.startTime)}–{formatTime(slot.endTime)}
                </span>
              </div>
            ))
          ) : (
            !schedule?.maintenance.length && (
              <p className="availability-empty">No bookings on this date yet.</p>
            )
          )}

          <p className="availability-note">
            Times shown in IST. Your booking blocks the room until 15 minutes after it ends.
          </p>

          <div className="fee-note">
            <span className="mono-label">Entry fee</span>
            <strong>{hasEntryFee ? formatCurrency(Number(entryFeeAmount || 0)) : 'No fee'}</strong>
          </div>
        </aside>
      </div>

      {pendingHold && (
        <PaymentModal
          isOpen={true}
          type="booking"
          title={`Reserve ${pendingHold.resource.name}`}
          subtitle={`${pendingHold.title} · ${formatDate(pendingHold.startTime)}`}
          amountPaise={Math.round((pendingHold.entryFeeAmount || 0) * 100)}
          amountInr={Number(pendingHold.entryFeeAmount || 0).toFixed(2)}
          holdExpiresAt={pendingHold.holdExpiresAt}
          reservationId={pendingHold.reservationId}
          onSuccess={() => {
            setConfirmed({ ...pendingHold, status: 'confirmed' });
            setPendingHold(null);
          }}
          onCancel={() => {
            setPendingHold(null);
            setFormError('Your reservation is placed on hold. Complete payment under My Bookings to confirm before it expires.');
          }}
        />
      )}
    </div>
  );
}
