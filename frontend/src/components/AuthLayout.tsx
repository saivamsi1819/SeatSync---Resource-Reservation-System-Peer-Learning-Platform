import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Brand } from './Brand';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <Brand inverse />
        <div className="auth-aside-copy">
          <p className="eyebrow eyebrow-light">IIITDM Kurnool</p>
          <h1 className="auth-aside-title">
            One place for rooms, workshops, and the right equipment.
          </h1>
          <ul className="auth-points">
            <li>Weekend bookings with a real 15-minute changeover.</li>
            <li>Entry fees and team members declared up front.</li>
            <li>Your bookings, sessions, and loans in one account.</li>
          </ul>
        </div>
        <p className="auth-aside-foot">Campus operations, without the group-chat archaeology.</p>
      </aside>

      <main className="auth-main">
        <Link to="/" className="auth-back">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to home
        </Link>
        <div className="auth-card">{children}</div>
        <p className="auth-legal">
          Student accounts use your IIITDM roll number. Administrators use the same sign-in form.
        </p>
      </main>
    </div>
  );
}
