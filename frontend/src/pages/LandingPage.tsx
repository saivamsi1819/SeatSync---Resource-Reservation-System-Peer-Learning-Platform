import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  MapPin,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { Brand } from '../components/Brand';
import { useAuth } from '../context/AuthContext';

const rules = [
  {
    index: '01',
    title: 'Weekends only',
    body: 'Bookings open on Saturday and Sunday, evaluated in Indian Standard Time.',
  },
  {
    index: '02',
    title: '15-minute changeover',
    body: 'Every booking blocks the room for 15 minutes afterwards so the next group can start on time.',
  },
  {
    index: '03',
    title: 'Four hours at most',
    body: 'Events and workshops are capped at four hours. Slots cannot be extended after booking.',
  },
  {
    index: '04',
    title: 'Fees declared up front',
    body: 'If an event charges an entry fee, the amount and what it covers appear before anyone registers.',
  },
];

export function LandingPage() {
  const { status } = useAuth();
  const isAuthenticated = status === 'authenticated';

  return (
    <div className="site">
      <header className="site-header">
        <div className="container site-header-inner">
          <Brand />
          <nav className="site-nav" aria-label="Sections">
            <a href="#how">How it works</a>
            <a href="#rules">Rules</a>
            <a href="#organisers">For organisers</a>
          </nav>
          <div className="site-actions">
            {isAuthenticated ? (
              <Link to="/app" className="btn btn-primary">
                Open dashboard <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost">
                  Sign in
                </Link>
                <Link to="/register" className="btn btn-primary">
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="container hero">
          <div className="hero-copy">
            <p className="eyebrow">IIITDM Kurnool · Campus operations</p>
            <h1>
              Reserve the room.
              <br />
              Run the workshop.
            </h1>
            <p className="hero-lede">
              SeatSync brings weekend room bookings, student-led workshops, and borrowable lab
              equipment into one clear place — with the rules enforced by the database, not by a
              group chat.
            </p>
            <div className="hero-actions">
              {isAuthenticated ? (
                <Link to="/app" className="btn btn-primary btn-lg">
                  Open your dashboard <ArrowRight size={17} />
                </Link>
              ) : (
                <>
                  <Link to="/register" className="btn btn-primary btn-lg">
                    Create your account <ArrowRight size={17} />
                  </Link>
                  <Link to="/login" className="btn btn-outline btn-lg">
                    Sign in
                  </Link>
                </>
              )}
            </div>
            <p className="hero-meta">
              <span>Weekends only</span>
              <span>IST</span>
              <span>25 spaces across four blocks</span>
            </p>
          </div>

          <div className="hero-visual" aria-label="Example reservation preview">
            <div className="preview-card">
              <div className="preview-head">
                <span className="mono-label">Reservation preview</span>
                <span className="chip chip-success">
                  <Check size={13} /> Confirmed
                </span>
              </div>

              <div className="preview-room">
                <span className="preview-code">CS-101</span>
                <h2>CS Classroom 101</h2>
                <p>
                  <MapPin size={14} /> Computer Science Block · 60 seats
                </p>
              </div>

              <div className="preview-slot">
                <div className="preview-slot-head">
                  <span>
                    <CalendarDays size={15} /> Saturday, 31 October
                  </span>
                  <strong>10:00 – 12:00</strong>
                </div>
                <div className="week-strip" aria-hidden="true">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => (
                    <span
                      key={day}
                      className={`week-day${index === 5 ? ' is-active' : ''}${
                        index < 4 ? ' is-closed' : ''
                      }`}
                    >
                      {day}
                    </span>
                  ))}
                </div>
              </div>

              <div className="preview-foot">
                <Clock size={15} />
                <span>
                  15-minute changeover until <strong>12:15</strong>
                </span>
              </div>
            </div>

            <div className="preview-note">
              <ShieldCheck size={16} />
              <span>Overlaps are rejected by a PostgreSQL exclusion constraint.</span>
            </div>
          </div>
        </section>

        <section className="section" id="how">
          <div className="container">
            <div className="section-head">
              <p className="eyebrow">How it works</p>
              <h2>Built for the way campus actually runs.</h2>
              <p>
                Three tasks, one account. No spreadsheets, no forwarded screenshots, no guessing
                whether a room is free.
              </p>
            </div>

            <div className="feature-grid">
              <article className="feature-card">
                <span className="feature-icon">
                  <CalendarDays size={20} />
                </span>
                <h3>Book a room or lab</h3>
                <p>
                  Classrooms in CS, EC, and ME, department labs, and the seminar complex — with
                  capacity and occupancy rules attached to each space.
                </p>
                <span className="feature-foot">Rooms &amp; labs</span>
              </article>

              <article className="feature-card">
                <span className="feature-icon">
                  <Users size={20} />
                </span>
                <h3>Run a workshop</h3>
                <p>
                  Publish an event, declare an entry fee and team size, and invite teammates by
                  roll number even before they create an account.
                </p>
                <span className="feature-foot">Workshops &amp; events</span>
              </article>

              <article className="feature-card">
                <span className="feature-icon">
                  <Wrench size={20} />
                </span>
                <h3>Borrow equipment</h3>
                <p>
                  Soldering stations, multimeters, resistor packs, and workshop tools — with
                  availability tracked per item, not per rumour.
                </p>
                <span className="feature-foot">Equipment loans</span>
              </article>
            </div>
          </div>
        </section>

        <section className="section" id="rules">
          <div className="container">
            <div className="rules-band">
              {rules.map((rule) => (
                <div className="rule" key={rule.index}>
                  <span className="rule-index">{rule.index}</span>
                  <h3>{rule.title}</h3>
                  <p>{rule.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section" id="organisers">
          <div className="container split">
            <div>
              <p className="eyebrow">For organisers</p>
              <h2>Say what the event is before people commit.</h2>
              <p className="split-lede">
                Every booking carries a purpose, expected attendance, and a description. Paid
                events must state the amount and what it covers. Team events record the team name,
                size, and members.
              </p>
              <ul className="check-list">
                <li>
                  <Check size={16} /> Seminar halls enforce minimum attendance: Krishna 151+,
                  Thungabhadra and Hundri 81+.
                </li>
                <li>
                  <Check size={16} /> Entry fees are recorded as payment transactions, not a text
                  note.
                </li>
                <li>
                  <Check size={16} /> A failed payment releases the seat automatically.
                </li>
              </ul>
            </div>

            <div className="organiser-panel">
              <p className="mono-label">Before you publish</p>
              <div className="organiser-row">
                <span>Room</span>
                <strong>CS-101 · 60 seats</strong>
              </div>
              <div className="organiser-row">
                <span>Slot</span>
                <strong>Sat 10:00 – 12:00</strong>
              </div>
              <div className="organiser-row">
                <span>Attendance</span>
                <strong>40 expected</strong>
              </div>
              <div className="organiser-row">
                <span>Entry fee</span>
                <strong>₹100 per person</strong>
              </div>
              <div className="organiser-row">
                <span>Team</span>
                <strong>2–4 members</strong>
              </div>
              <p className="organiser-note">
                Example only. The real form appears in Phase 3 and validates every field against
                the database.
              </p>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="cta-band">
              <div>
                <p className="eyebrow eyebrow-light">Ready when you are</p>
                <h2>Start with your college roll number.</h2>
                <p>No email verification. No demo accounts. One account, tied to IIITDM.</p>
              </div>
              <div className="cta-actions">
                {isAuthenticated ? (
                  <Link to="/app" className="btn btn-cream btn-lg">
                    Open dashboard <ArrowRight size={17} />
                  </Link>
                ) : (
                  <>
                    <Link to="/register" className="btn btn-cream btn-lg">
                      Create account <ArrowRight size={17} />
                    </Link>
                    <Link to="/login" className="btn btn-ghost-light btn-lg">
                      Sign in
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container site-footer-inner">
          <Brand />
          <p>
            Campus Resource Reservation &amp; Peer Learning · Indian Institute of Information
            Technology Design and Manufacturing, Kurnool
          </p>
          <span className="footer-meta">PostgreSQL 16 · Node.js · React</span>
        </div>
      </footer>
    </div>
  );
}
