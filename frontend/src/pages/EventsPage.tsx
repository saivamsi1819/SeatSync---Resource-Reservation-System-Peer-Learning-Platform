import { useEffect, useState } from 'react';
import { CalendarDays, MapPin, Users, CreditCard } from 'lucide-react';
import { ApiError, eventApi, type CampusEvent, type EventRegistration, type PaymentResult } from '../lib/api';
import { formatLongDate, formatTime } from '../lib/time';
import { useAuth } from '../context/AuthContext';
import { PaymentModal } from '../components/PaymentModal';

interface PendingPaymentState {
  eventId: number;
  registrationId: number;
  title: string;
  amountPaise: number;
  amountInr: string;
}

export function EventsPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [mine, setMine] = useState<CampusEvent[]>([]);
  const [registered, setRegistered] = useState<Map<number, EventRegistration>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingPayment, setPendingPayment] = useState<PendingPaymentState | null>(null);

  const load = async () => {
    try {
      const [allEvents, myEvents, myRegs] = await Promise.all([
        eventApi.list(),
        eventApi.mine(),
        eventApi.registrations(),
      ]);
      setEvents(allEvents);
      setMine(myEvents);
      setRegistered(new Map(myRegs.map((x) => [x.eventId, x])));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load events.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAction = async (e: CampusEvent) => {
    setError(null);
    setNotice(null);

    const reg = registered.get(e.eventId);
    if (reg) {
      // If pending payment, clicking can offer to pay or unregister
      if (reg.status === 'pending_payment') {
        setPendingPayment({
          eventId: e.eventId,
          registrationId: reg.registrationId,
          title: e.title,
          amountPaise: reg.amountPaise,
          amountInr: reg.amountInr.toString(),
        });
        return;
      }

      // Unregister
      try {
        await eventApi.unregister(reg.registrationId);
        setNotice(
          e.hasEntryFee
            ? 'Your event registration was cancelled and the entry fee was refunded to your Campus Wallet.'
            : 'Your event registration was cancelled.'
        );
        await load();
      } catch (x) {
        setError(x instanceof ApiError ? x.message : 'Could not unregister.');
      }
      return;
    }

    // Register
    try {
      const result = await eventApi.register(e.eventId);
      if (result.paymentRequired) {
        const feePaise = result.amountPaise || Math.round((e.entryFeeAmount || 0) * 100);
        const feeInr = (feePaise / 100).toFixed(2);
        setPendingPayment({
          eventId: e.eventId,
          registrationId: result.registrationId,
          title: e.title,
          amountPaise: feePaise,
          amountInr: feeInr,
        });
      } else {
        setNotice('You are successfully registered for this event.');
        await load();
      }
    } catch (x) {
      setError(x instanceof ApiError ? x.message : 'Could not complete registration.');
    }
  };

  const handlePaymentSuccess = async (result: PaymentResult) => {
    setPendingPayment(null);
    setNotice(`Registration confirmed! Payment of ₹${result.amountInr} debited from your campus wallet.`);
    await load();
  };

  return (
    <div className="events-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Campus events &amp; workshops</p>
          <h1>Teach, attend, connect.</h1>
          <p className="page-lede">
            Booked rooms and labs become events. Register for a place, while organisers see the count grow live.
          </p>
        </div>
      </header>

      {notice && <div className="alert alert-success">{notice}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {mine.length > 0 && (
        <section className="learning-section">
          <div className="section-row">
            <h2>Your events</h2>
            <span className="mono-label">live registration</span>
          </div>
          <div className="compact-list">
            {mine.map((e) => (
              <article className="compact-card" key={e.eventId}>
                <div>
                  <h3>{e.title}</h3>
                  <p>
                    {e.registeredCount}/{e.expectedAttendees} registered · {e.venue.name}
                  </p>
                </div>
                <span className="chip chip-success">{e.registeredCount} registered</span>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="learning-section">
        <div className="section-row">
          <h2>Open registrations</h2>
        </div>
        {events.length === 0 ? (
          <div className="empty-state">
            <h2>No public events yet</h2>
            <p>Book a room or lab and publish it as a campus event.</p>
          </div>
        ) : (
          <div className="learning-grid">
            {events.map((e) => {
              const own = e.organizer.userId === user?.userId;
              const reg = registered.get(e.eventId);
              const isRegistered = Boolean(reg);
              const isPendingPayment = reg?.status === 'pending_payment';

              return (
                <article className="learning-card" key={e.eventId}>
                  <div className="learning-card-top">
                    <span className="mono-label">{e.purpose}</span>
                    <span className="chip chip-success">
                      {e.registeredCount}/{e.expectedAttendees}
                    </span>
                  </div>
                  <h2>{e.title}</h2>
                  <p>{e.description}</p>
                  <div className="learning-meta">
                    <span>
                      <CalendarDays size={14} />
                      {formatLongDate(e.startTime)} · {formatTime(e.startTime)}
                    </span>
                    <span>
                      <MapPin size={14} />
                      {e.venue.name}
                    </span>
                    <span>
                      <Users size={14} />
                      {e.registeredCount} registered
                    </span>
                    {e.hasEntryFee && (
                      <span style={{ fontWeight: 600, color: 'var(--forest)' }}>
                        <CreditCard size={14} />
                        ₹{Number(e.entryFeeAmount).toFixed(2)} Entry Fee
                      </span>
                    )}
                  </div>
                  {own ? (
                    <span className="listing-owner">You organise this event</span>
                  ) : (
                    <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                      {isPendingPayment ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-small"
                            onClick={() => handleAction(e)}
                          >
                            Pay ₹{reg?.amountInr}
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-small"
                            onClick={async () => {
                              try {
                                await eventApi.unregister(reg.registrationId);
                                setNotice('Registration cancelled.');
                                await load();
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Failed');
                              }
                            }}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className={`btn ${isRegistered ? 'btn-outline' : 'btn-primary'} btn-small`}
                          onClick={() => void handleAction(e)}
                        >
                          {isRegistered ? 'Unregister' : e.hasEntryFee ? `Register & Pay ₹${Number(e.entryFeeAmount).toFixed(2)}` : 'Register'}
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Payment Modal */}
      {pendingPayment && (
        <PaymentModal
          isOpen={true}
          type="event"
          title={pendingPayment.title}
          subtitle="Event Registration Entry Fee"
          amountPaise={pendingPayment.amountPaise}
          amountInr={pendingPayment.amountInr}
          eventId={pendingPayment.eventId}
          registrationId={pendingPayment.registrationId}
          onSuccess={handlePaymentSuccess}
          onCancel={() => setPendingPayment(null)}
        />
      )}
    </div>
  );
}
