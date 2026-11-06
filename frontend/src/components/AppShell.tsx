import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, PlusCircle, User, Wallet } from 'lucide-react';
import { Brand } from './Brand';
import { WalletChip } from './WalletChip';
import { useAuth } from '../context/AuthContext';
import { useWallet } from '../context/WalletContext';

function initials(name: string | undefined): string {
  if (!name) return 'SS';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function AppShell() {
  const { user, logout } = useAuth();
  const { openTopUpModal } = useWallet();
  const navigate = useNavigate();

  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState<boolean>(false);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleConfirmLogout = async () => {
    setIsSigningOut(true);
    try {
      await logout();
      navigate('/', { replace: true });
    } finally {
      setIsSigningOut(false);
      setShowSignOutConfirm(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="container app-header-inner">
          <Brand to="/app" />

          <nav className="app-nav" aria-label="Primary">
            <NavLink to="/app" end className="app-nav-link">
              Overview
            </NavLink>
            <NavLink to="/app/rooms" className="app-nav-link">
              Rooms &amp; labs
            </NavLink>
            <NavLink to="/app/bookings" className="app-nav-link">
              My bookings
            </NavLink>
            <NavLink to="/app/events" className="app-nav-link">Events</NavLink>
            <NavLink to="/app/learning" className="app-nav-link">Learning</NavLink>
            <NavLink to="/app/equipment" className="app-nav-link">Equipment</NavLink>
            {user?.role === 'admin' && (
              <NavLink to="/admin" className="app-nav-link">
                Admin
              </NavLink>
            )}
          </nav>

          <div className="app-user">
            <WalletChip />

            {/* Dropdown Container */}
            <div className="user-dropdown-container" ref={dropdownRef}>
              <button
                type="button"
                className="user-dropdown-trigger"
                onClick={() => setIsMenuOpen((prev) => !prev)}
                aria-expanded={isMenuOpen}
                aria-haspopup="true"
                title="Account menu"
              >
                <span className="avatar" aria-hidden="true">
                  {initials(user?.fullName)}
                </span>
                <span className="app-user-name">{user?.fullName}</span>
                <ChevronDown size={14} style={{ color: 'var(--muted)', transform: isMenuOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
              </button>

              {isMenuOpen && (
                <div className="user-dropdown-menu" role="menu">
                  <div className="user-dropdown-header">
                    <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--ink)' }}>
                      {user?.fullName}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '2px' }}>
                      {user?.rollNumber || user?.email}
                    </div>
                  </div>

                  <div className="user-dropdown-items">
                    <button
                      type="button"
                      className="dropdown-item"
                      role="menuitem"
                      onClick={() => {
                        setIsMenuOpen(false);
                        navigate('/app/profile');
                      }}
                    >
                      <User size={15} style={{ color: 'var(--forest)' }} />
                      <span>Profile Page</span>
                    </button>

                    <button
                      type="button"
                      className="dropdown-item"
                      role="menuitem"
                      onClick={() => {
                        setIsMenuOpen(false);
                        navigate('/app/wallet');
                      }}
                    >
                      <Wallet size={15} style={{ color: 'var(--forest)' }} />
                      <span>Campus Wallet</span>
                    </button>

                    <button
                      type="button"
                      className="dropdown-item"
                      role="menuitem"
                      onClick={() => {
                        setIsMenuOpen(false);
                        openTopUpModal();
                      }}
                    >
                      <PlusCircle size={15} style={{ color: '#047857' }} />
                      <span>Top Up Balance</span>
                    </button>

                    <div className="dropdown-divider" />

                    <button
                      type="button"
                      className="dropdown-item dropdown-item-danger"
                      role="menuitem"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setShowSignOutConfirm(true);
                      }}
                    >
                      <LogOut size={15} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Sign Out icon button */}
            <button
              type="button"
              className="icon-button"
              onClick={() => setShowSignOutConfirm(true)}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* Sign Out Confirmation Modal */}
      {showSignOutConfirm && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="signout-modal-title">
          <div className="modal" style={{ maxWidth: '380px', textAlign: 'center', padding: '28px 24px' }}>
            <div
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '50%',
                background: '#fef2f2',
                color: '#b91c1c',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
              }}
            >
              <LogOut size={22} />
            </div>

            <h3 id="signout-modal-title" style={{ margin: '0 0 8px', fontSize: '1.25rem', fontFamily: 'var(--font-serif)' }}>
              Sign Out of SeatSync?
            </h3>

            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', margin: '0 0 24px', lineHeight: 1.45 }}>
              Are you sure you want to end your current session? You will need your password to sign in again.
            </p>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
              <button
                type="button"
                className="button-outline"
                onClick={() => setShowSignOutConfirm(false)}
                disabled={isSigningOut}
                style={{ minWidth: '100px' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button-primary"
                style={{ background: '#b91c1c', borderColor: '#b91c1c', minWidth: '100px' }}
                onClick={handleConfirmLogout}
                disabled={isSigningOut}
              >
                {isSigningOut ? 'Signing out...' : 'Sign Out'}
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="app-main">
        <div className="container">
          <Outlet />
        </div>
      </main>

      <footer className="app-footer">
        <div className="container app-footer-inner">
          <span>SeatSync · IIITDM Kurnool</span>
          <span>PostgreSQL 16 · React · Node.js</span>
        </div>
      </footer>
    </div>
  );
}
