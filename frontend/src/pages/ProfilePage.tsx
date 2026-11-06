import { Link } from 'react-router-dom';
import { User, Mail, GraduationCap, Building2, Calendar, ShieldCheck, Wallet, KeyRound, PlusCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWallet } from '../context/WalletContext';

export function ProfilePage() {
  const { user } = useAuth();
  const { wallet, openSetPinModal, openTopUpModal } = useWallet();

  if (!user) return null;

  return (
    <div style={{ maxWidth: '860px', margin: '0 auto', padding: '16px 0 48px' }}>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', margin: '0 0 8px' }}>
          Student Profile
        </h1>
        <p style={{ color: 'var(--color-text-muted)', margin: 0 }}>
          Manage your personal information, campus identity, and virtual wallet credentials.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
        {/* Personal & Academic Identity Card */}
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '20px' }}>
            <div
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '50%',
                background: 'var(--color-primary)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.25rem',
                fontWeight: 700,
              }}
            >
              {user.firstName[0]}
              {user.lastName[0]}
            </div>
            <div>
              <h2 style={{ fontSize: '1.25rem', margin: '0 0 4px', fontWeight: 600 }}>{user.fullName}</h2>
              <span
                style={{
                  display: 'inline-block',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  background: user.role === 'admin' ? '#fef3c7' : '#e0e7ff',
                  color: user.role === 'admin' ? '#92400e' : '#3730a3',
                }}
              >
                {user.role}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', borderTop: '1px solid var(--color-border)', paddingTop: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <User size={18} style={{ color: 'var(--color-text-muted)' }} />
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Roll Number</div>
                <strong style={{ fontSize: '0.95rem' }}>{user.rollNumber || 'Not assigned'}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Mail size={18} style={{ color: 'var(--color-text-muted)' }} />
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Institutional Email</div>
                <span style={{ fontSize: '0.95rem' }}>{user.email}</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Building2 size={18} style={{ color: 'var(--color-text-muted)' }} />
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Department</div>
                <span style={{ fontSize: '0.95rem' }}>{user.department || 'Not specified'}</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <GraduationCap size={18} style={{ color: 'var(--color-text-muted)' }} />
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Program &amp; Year</div>
                <span style={{ fontSize: '0.95rem' }}>
                  {user.programCode || 'UG'} · Batch of {user.admissionYear || '—'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Calendar size={18} style={{ color: 'var(--color-text-muted)' }} />
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Account Status</div>
                <span style={{ fontSize: '0.85rem', color: user.isActive ? '#047857' : '#b91c1c', fontWeight: 600 }}>
                  {user.isActive ? 'Active Student' : 'Suspended'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Wallet & Security Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Virtual Campus Wallet Card */}
          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Wallet size={20} style={{ color: 'var(--color-primary)' }} />
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600 }}>Campus Virtual Wallet</h3>
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', background: 'var(--color-surface-sunken)', padding: '2px 8px', borderRadius: '8px' }}>
                Phase 8
              </span>
            </div>

            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', marginTop: 0, marginBottom: '16px' }}>
              Used for room reservation holds, event registrations, and equipment loan deposits.
            </p>

            <div
              style={{
                background: 'var(--color-surface-sunken)',
                padding: '16px',
                borderRadius: 'var(--radius-md)',
                marginBottom: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Available Balance</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                  ₹{wallet?.balanceInr || '0.00'}
                </div>
              </div>
              <button
                type="button"
                className="button-primary"
                onClick={openTopUpModal}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }}
              >
                <PlusCircle size={15} />
                Top Up
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Link to="/app/wallet" className="button-outline" style={{ fontSize: '0.85rem' }}>
                View Full Wallet &amp; Ledger →
              </Link>
            </div>
          </div>

          {/* Transaction PIN Card */}
          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <KeyRound size={20} style={{ color: 'var(--color-primary)' }} />
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600 }}>Payment PIN Security</h3>
              </div>
              {wallet?.hasPin ? (
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', color: '#047857', fontWeight: 600 }}>
                  <ShieldCheck size={14} /> Active
                </span>
              ) : (
                <span style={{ fontSize: '0.75rem', color: '#b45309', background: '#fef3c7', padding: '2px 8px', borderRadius: '8px', fontWeight: 600 }}>
                  Not Configured
                </span>
              )}
            </div>

            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', marginTop: 0, marginBottom: '16px' }}>
              A 4-digit PIN is required to authorize any booking fee or event registration deduction.
            </p>

            <button
              type="button"
              className={wallet?.hasPin ? 'button-outline' : 'button-primary'}
              onClick={openSetPinModal}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              {wallet?.hasPin ? 'Change 4-Digit PIN' : 'Configure 4-Digit PIN Now'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

