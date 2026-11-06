import { Link } from 'react-router-dom';
import { ShieldCheck, Wallet, KeyRound, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWallet } from '../context/WalletContext';

function safeInitials(name?: string, roll?: string | null): string {
  if (name && name.trim()) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }
  if (roll) return roll.slice(0, 2).toUpperCase();
  return 'SS';
}

export function ProfilePage() {
  const { user } = useAuth();
  const { wallet, openSetPinModal } = useWallet();

  if (!user) return null;

  return (
    <div className="profile-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Academic Identity · Campus Profile</p>
          <h1>Student Profile</h1>
          <p className="page-lede">
            Institutional credentials, registered academic program details, and virtual campus wallet security.
          </p>
        </div>
        <span className="chip chip-outline">
          <ShieldCheck size={14} /> {user.role === 'admin' ? 'Administrator' : 'Student'}
        </span>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px', alignItems: 'start' }}>
        {/* Academic Identity Details Panel */}
        <section className="panel" aria-labelledby="identity-heading">
          <div className="panel-head" style={{ borderBottom: '1px solid var(--line)', paddingBottom: '18px', marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <span
                className="avatar"
                style={{
                  width: '46px',
                  height: '46px',
                  fontSize: '16px',
                  fontWeight: 700,
                  background: 'var(--forest)',
                  color: 'var(--paper)',
                }}
                aria-hidden="true"
              >
                {safeInitials(user.fullName, user.rollNumber)}
              </span>
              <div>
                <h2 id="identity-heading" style={{ fontSize: '18px', margin: 0, fontWeight: 600, color: 'var(--ink)' }}>
                  {user.fullName}
                </h2>
                <span className="mono-value" style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  {user.rollNumber ? user.rollNumber.toUpperCase() : user.email}
                </span>
              </div>
            </div>
            <span className={user.isActive ? 'chip chip-forest' : 'chip chip-danger'}>
              {user.isActive ? 'Active' : 'Suspended'}
            </span>
          </div>

          <dl className="detail-list">
            <div>
              <dt>Roll Number</dt>
              <dd className="mono-value">{user.rollNumber || 'Not assigned'}</dd>
            </div>

            <div>
              <dt>Campus Email</dt>
              <dd className="mono-value">{user.email}</dd>
            </div>

            <div>
              <dt>Department</dt>
              <dd>{user.department ? user.department.toUpperCase() : 'Computer Science'}</dd>
            </div>

            <div>
              <dt>Academic Program</dt>
              <dd className="mono-value">{user.programCode || 'UG'} · Batch of {user.admissionYear || '—'}</dd>
            </div>

            <div>
              <dt>Role &amp; Permissions</dt>
              <dd style={{ textTransform: 'capitalize' }}>{user.role} access</dd>
            </div>

            <div>
              <dt>Account ID</dt>
              <dd className="mono-value">#{user.userId}</dd>
            </div>
          </dl>
        </section>

        {/* Side Stack for Wallet & PIN Security */}
        <div className="side-stack">
          {/* Virtual Campus Wallet Panel */}
          <section className="panel" aria-labelledby="wallet-heading">
            <div className="panel-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span className="feature-icon" style={{ width: '36px', height: '36px' }}>
                  <Wallet size={18} />
                </span>
                <h2 id="wallet-heading" style={{ fontSize: '17px', margin: 0, fontWeight: 600 }}>
                  Campus Wallet
                </h2>
              </div>
              <span className="mono-label">Phase 8</span>
            </div>

            <div style={{ margin: '14px 0 10px' }}>
              <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', color: 'var(--muted)', letterSpacing: '0.05em' }}>
                Available Balance
              </div>
              <div style={{ fontSize: '30px', fontWeight: 700, color: 'var(--forest)', fontFamily: 'var(--font-mono)', lineHeight: 1.2 }}>
                ₹{wallet?.balanceInr || '0.00'}
              </div>
            </div>

            <p className="panel-text" style={{ margin: '0 0 18px' }}>
              Used to cover temporary room booking holds and event registration fees without real money.
            </p>

            <Link
              to="/app/wallet"
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center', gap: '8px' }}
            >
              <span>Manage Wallet &amp; Ledger</span>
              <ArrowRight size={15} />
            </Link>
          </section>

          {/* Payment PIN Security Panel */}
          <section className="panel" aria-labelledby="pin-heading">
            <div className="panel-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span className="feature-icon" style={{ width: '36px', height: '36px' }}>
                  <KeyRound size={18} />
                </span>
                <h2 id="pin-heading" style={{ fontSize: '17px', margin: 0, fontWeight: 600 }}>
                  Payment PIN
                </h2>
              </div>
              {wallet?.hasPin ? (
                <span className="chip chip-forest">
                  <ShieldCheck size={12} /> Configured
                </span>
              ) : (
                <span className="chip chip-muted">Not Set</span>
              )}
            </div>

            <p className="panel-text" style={{ margin: '0 0 18px' }}>
              A 4-digit transaction PIN protects your campus wallet from unauthorized deductions and confirms reservations.
            </p>

            <button
              type="button"
              className="btn btn-outline"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={openSetPinModal}
            >
              {wallet?.hasPin ? 'Change 4-Digit PIN' : 'Configure 4-Digit PIN Now'}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
