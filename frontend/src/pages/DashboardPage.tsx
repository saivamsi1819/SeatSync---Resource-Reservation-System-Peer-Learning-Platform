import { BookOpen, Building2, CalendarDays, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const DEPARTMENTS: Record<string, string> = {
  cs: 'Computer Science',
  ec: 'Electronics and Communication',
  me: 'Mechanical Engineering',
  ad: 'AI & Data Science',
};

const PROGRAMMES: Record<string, string> = {
  '1': 'B.Tech',
  '2': 'M.Tech',
  '5': 'Dual Degree',
};

export function DashboardPage() {
  const { user } = useAuth();

  const today = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

  const firstName = user?.firstName || user?.fullName.split(' ')[0] || 'there';

  const actions = [
    {
      icon: Building2,
      title: 'Book a room',
      body: 'Choose a classroom, lab, or seminar hall for a weekend slot.',
      phase: 'Live',
      to: '/app/rooms',
    },
    {
      icon: CalendarDays,
      title: 'My bookings',
      body: 'See upcoming slots, past sessions, and cancellation records.',
      phase: 'Live',
      to: '/app/bookings',
    },
    {
      icon: BookOpen,
      title: 'Find a session',
      body: 'Join a peer-learning workshop or offer one of your own.',
      phase: 'Live',
      to: '/app/learning',
    },
  ];

  return (
    <div className="dashboard">
      <header className="page-head">
        <div>
          <p className="eyebrow">{today} · IST</p>
          <h1>Good to see you, {firstName}.</h1>
          <p className="page-lede">
            What would you like to do today? Browse the campus catalogue, reserve a weekend slot,
            and manage your bookings.
          </p>
        </div>
        <span className="chip chip-outline">
          <ShieldCheck size={14} /> {user?.role === 'admin' ? 'Administrator' : 'Student'}
        </span>
      </header>

      <section aria-labelledby="actions-heading">
        <h2 id="actions-heading" className="sr-only">
          Primary actions
        </h2>
        <div className="action-grid">
          {actions.map((action) => {
            const Icon = action.icon;
            const content = (
              <>
                <span className="feature-icon">
                  <Icon size={20} />
                </span>
                <div>
                  <h3>{action.title}</h3>
                  <p>{action.body}</p>
                </div>
                <span className="action-phase">{action.phase}</span>
              </>
            );

            return action.to ? (
              <Link className="action-card action-card-link" key={action.title} to={action.to}>
                {content}
              </Link>
            ) : (
              <article className="action-card is-planned" key={action.title}>
                {content}
              </article>
            );
          })}
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="panel" aria-labelledby="account-heading">
          <div className="panel-head">
            <h2 id="account-heading">Your account</h2>
            <span className="mono-label">Read-only</span>
          </div>

          <dl className="detail-list">
            <div>
              <dt>Name</dt>
              <dd>{user?.fullName}</dd>
            </div>
            <div>
              <dt>Roll number</dt>
              <dd className="mono-value">{user?.rollNumber ?? '—'}</dd>
            </div>
            <div>
              <dt>College email</dt>
              <dd>{user?.email}</dd>
            </div>
            <div>
              <dt>Department</dt>
              <dd>{user?.department ? DEPARTMENTS[user.department] ?? user.department : '—'}</dd>
            </div>
            <div>
              <dt>Programme</dt>
              <dd>{user?.programCode ? PROGRAMMES[user.programCode] ?? user.programCode : '—'}</dd>
            </div>
            <div>
              <dt>Admission year</dt>
              <dd>{user?.admissionYear ?? '—'}</dd>
            </div>
          </dl>
        </section>

        <aside className="side-stack">
          <section className="panel panel-forest">
            <CalendarDays size={20} />
            <h2>Booking rules</h2>
            <ul className="mini-rules">
              <li>Saturday and Sunday only, in IST.</li>
              <li>15-minute changeover between bookings.</li>
              <li>Maximum four hours per slot.</li>
              <li>Entry fees must be declared for paid events.</li>
            </ul>
          </section>

          {user?.role === 'admin' && (
            <section className="panel">
              <h2>Administrator</h2>
              <p className="panel-text">
                Resource management, the booking ledger, and the DBMS inspection lab are built in
                Phase 5. The admin account is already the only one that can reach them.
              </p>
            </section>
          )}

          <section className="panel panel-quiet">
            <h2>Phase 3 live</h2>
            <p className="panel-text">
              The catalogue, availability, booking transaction, and cancellation flow are now
            connected to PostgreSQL. Peer learning and equipment are now live too.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
