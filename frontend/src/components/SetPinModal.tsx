import { useState, type FormEvent } from 'react';
import { X, Lock, KeyRound } from 'lucide-react';
import { walletApi } from '../lib/api';
import { useWallet } from '../context/WalletContext';

export function SetPinModal() {
  const { wallet, isSetPinOpen, closeSetPinModal, refreshWallet } = useWallet();
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!isSetPinOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!/^\d{4}$/.test(pin)) {
      setError('PIN must be exactly 4 numeric digits.');
      return;
    }
    if (pin !== confirmPin) {
      setError('PIN and confirmation PIN do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await walletApi.setPin(pin);
      setSuccess(res.message || 'Transaction PIN updated successfully!');
      await refreshWallet();
      setTimeout(() => {
        setPin('');
        setConfirmPin('');
        setSuccess(null);
        closeSetPinModal();
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set PIN.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setPin('');
    setConfirmPin('');
    setError(null);
    setSuccess(null);
    closeSetPinModal();
  };

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <KeyRound size={22} color="var(--forest)" />
            <h2>{wallet?.hasPin ? 'Change Transaction PIN' : 'Set 4-Digit PIN'}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={handleClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <p className="modal-text">
          {wallet?.hasPin
            ? 'Enter a new 4-digit numeric PIN to authorize campus wallet debits.'
            : 'Configure a 4-digit numeric PIN to authorize campus wallet payments for events and room reservations.'}
        </p>

        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group" style={{ marginBottom: '14px' }}>
            <label htmlFor="pin-input">4-Digit PIN</label>
            <div style={{ position: 'relative' }}>
              <input
                id="pin-input"
                type="password"
                inputMode="numeric"
                maxLength={4}
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                autoFocus
                required
                style={{
                  fontSize: '20px',
                  letterSpacing: '8px',
                  textAlign: 'center',
                  fontWeight: 600,
                }}
              />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '18px' }}>
            <label htmlFor="confirm-pin-input">Confirm 4-Digit PIN</label>
            <input
              id="confirm-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="••••"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              required
              style={{
                fontSize: '20px',
                letterSpacing: '8px',
                textAlign: 'center',
                fontWeight: 600,
              }}
            />
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={handleClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-small"
              disabled={submitting || pin.length !== 4 || confirmPin.length !== 4}
            >
              <Lock size={14} style={{ marginRight: '6px' }} />
              {submitting ? 'Saving…' : wallet?.hasPin ? 'Update PIN' : 'Save PIN'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

