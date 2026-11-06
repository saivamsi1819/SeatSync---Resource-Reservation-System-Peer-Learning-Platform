import { useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Lock, Clock, AlertCircle, X, CheckCircle2 } from 'lucide-react';
import { useWallet } from '../context/WalletContext';
import { walletApi, type PaymentResult } from '../lib/api';

export interface PaymentModalProps {
  isOpen: boolean;
  type: 'event' | 'booking';
  title: string;
  subtitle?: string;
  amountPaise: number;
  amountInr: string;
  holdExpiresAt?: string | null;
  eventId?: number;
  registrationId?: number;
  reservationId?: number;
  onSuccess: (result: PaymentResult) => void;
  onCancel: () => void;
}

export function PaymentModal({
  isOpen,
  type,
  title,
  subtitle,
  amountPaise,
  amountInr,
  holdExpiresAt,
  eventId,
  registrationId,
  reservationId,
  onSuccess,
  onCancel,
}: PaymentModalProps) {
  const { wallet, refreshWallet, openSetPinModal } = useWallet();
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);

  // Hold countdown timer
  useEffect(() => {
    if (!isOpen || !holdExpiresAt) {
      setTimeLeft(null);
      return;
    }

    const targetTime = new Date(holdExpiresAt).getTime();

    const updateTimer = () => {
      const remaining = Math.max(0, Math.floor((targetTime - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        setError('Your temporary payment hold has expired. The slot has been released.');
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [isOpen, holdExpiresAt]);

  if (!isOpen) return null;

  const currentBalancePaise = wallet ? wallet.balancePaise : 0;
  const hasSufficientBalance = currentBalancePaise >= amountPaise;
  const isExpired = timeLeft !== null && timeLeft <= 0;

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handlePay = async (e: FormEvent) => {
    e.preventDefault();
    if (isExpired) {
      setError('This payment hold has expired. Please rebook.');
      return;
    }
    if (!wallet?.hasPin) {
      setError('Please configure your 4-digit transaction PIN first.');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setError('PIN must be exactly 4 numeric digits.');
      return;
    }
    if (!hasSufficientBalance) {
      setError(`Insufficient wallet balance. You have ₹${wallet.balanceInr}, but ₹${amountInr} is required.`);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      let result: PaymentResult;
      if (type === 'event' && eventId && registrationId) {
        result = await walletApi.payEvent(eventId, registrationId, pin);
      } else if (type === 'booking' && reservationId) {
        result = await walletApi.payBooking(reservationId, pin);
      } else {
        throw new Error('Missing payment target parameters.');
      }

      await refreshWallet();
      setPin('');
      onSuccess(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CreditCard size={22} color="var(--forest)" />
            <h2>Authorize Campus Payment</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onCancel}
            aria-label="Close"
            disabled={submitting}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--ink)' }}>{title}</h3>
          {subtitle && (
            <p style={{ fontSize: '13px', color: 'var(--ink-2)', marginTop: '2px' }}>{subtitle}</p>
          )}
        </div>

        {/* Hold Expiration Countdown banner for reservations */}
        {timeLeft !== null && (
          <div
            className={`alert ${timeLeft > 60 ? 'alert-amber' : 'alert-error'}`}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}
          >
            <Clock size={16} />
            <span>
              {isExpired ? (
                <strong>Hold expired. Slot released.</strong>
              ) : (
                <>
                  Hold expires in <strong>{formatTimer(timeLeft)}</strong>. Complete payment to secure your booking.
                </>
              )}
            </span>
          </div>
        )}

        {/* Financial Breakdown Table */}
        <div
          style={{
            background: 'var(--surface-2)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius-md)',
            padding: '12px 16px',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '13px', color: 'var(--ink-2)' }}>Amount to Pay</span>
            <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--forest)' }}>₹{amountInr}</span>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              borderTop: '1px solid var(--line)',
              paddingTop: '8px',
            }}
          >
            <span style={{ fontSize: '13px', color: 'var(--ink-2)' }}>Wallet Balance</span>
            <span
              style={{
                fontSize: '13px',
                fontWeight: 600,
                color: hasSufficientBalance ? 'var(--ink)' : 'var(--danger)',
              }}
            >
              ₹{wallet?.balanceInr ?? '0.00'}
            </span>
          </div>
        </div>

        {/* Warnings */}
        {!hasSufficientBalance && (
          <div className="alert alert-error" style={{ marginBottom: '14px' }}>
            <AlertCircle size={15} style={{ marginRight: '6px' }} />
            Insufficient balance in your campus wallet. Required: ₹{amountInr}.
          </div>
        )}

        {!wallet?.hasPin && (
          <div className="alert alert-amber" style={{ marginBottom: '14px' }}>
            <AlertCircle size={15} style={{ marginRight: '6px' }} />
            <span>
              You have not set a 4-digit transaction PIN.{' '}
              <button
                type="button"
                onClick={openSetPinModal}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'inherit',
                  textDecoration: 'underline',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                Set PIN now
              </button>
            </span>
          </div>
        )}

        {error && <div className="alert alert-error" style={{ marginBottom: '14px' }}>{error}</div>}

        <form onSubmit={handlePay}>
          <div className="form-group" style={{ marginBottom: '18px' }}>
            <label htmlFor="pay-pin-input">Enter 4-Digit Transaction PIN</label>
            <input
              id="pay-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="••••"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              autoFocus
              disabled={submitting || isExpired || !hasSufficientBalance}
              required
              style={{
                fontSize: '22px',
                letterSpacing: '10px',
                textAlign: 'center',
                fontWeight: 600,
              }}
            />
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={onCancel}
              disabled={submitting}
            >
              {type === 'event' ? 'Cancel Registration' : 'Cancel Hold'}
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-small"
              disabled={
                submitting ||
                pin.length !== 4 ||
                isExpired ||
                !hasSufficientBalance ||
                !wallet?.hasPin
              }
            >
              <Lock size={14} style={{ marginRight: '6px' }} />
              {submitting ? 'Debiting Wallet…' : `Confirm & Pay ₹${amountInr}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

