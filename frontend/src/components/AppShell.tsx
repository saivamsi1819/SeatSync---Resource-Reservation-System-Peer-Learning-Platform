import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, User, Wallet, X } from 'lucide-react';
import { Brand } from './Brand';
import { WalletChip } from './WalletChip';
import { useAuth } from '../context/AuthContext';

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
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isSigningOut) setShowSignOutConfirm(false);
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-modal-title"
            style={{ maxWidth: '440px' }}
          >
            <div className="modal-head">
              <div>
                <p className="eyebrow">Session</p>
                <h2 id="signout-modal-title">Sign out of SeatSync?</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setShowSignOutConfirm(false)}
                disabled={isSigningOut}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <p className="modal-text">
              Are you sure you want to end your current session? You will need your roll number and password to sign in again.
            </p>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowSignOutConfirm(false)}
                disabled={isSigningOut}
              >
                Stay signed in
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmLogout}
                disabled={isSigningOut}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <LogOut size={14} />
                <span>{isSigningOut ? 'Signing out…' : 'Sign out'}</span>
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
