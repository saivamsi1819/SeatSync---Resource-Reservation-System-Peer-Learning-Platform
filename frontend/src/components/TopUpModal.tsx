import { useState } from 'react';
import { PlusCircle, Wallet, X } from 'lucide-react';
import { useWallet } from '../context/WalletContext';

const PRESETS = [100, 500, 1000, 2000];

export function TopUpModal() {
  const { wallet, isTopUpOpen, closeTopUpModal, topUp, refreshWallet } = useWallet();
  const [selectedPreset, setSelectedPreset] = useState<number>(500);
  const [customAmount, setCustomAmount] = useState<string>('500');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!isTopUpOpen) return null;

  const currentBalanceInr = wallet?.balanceInr || '0.00';
  const currentBalancePaise = wallet?.balancePaise || 0;
  const numAmount = Math.max(0, parseInt(customAmount, 10) || 0);
  const newBalancePaise = currentBalancePaise + numAmount * 100;
  const newBalanceInr = (newBalancePaise / 100).toFixed(2);

  const handlePreset = (val: number) => {
    setSelectedPreset(val);
    setCustomAmount(String(val));
    setError(null);
  };

  const handleCustomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '');
    setCustomAmount(raw);
    setSelectedPreset(0);
    setError(null);
  };

  const handleTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (numAmount < 1) {
      setError('Please enter an amount of at least ₹1.00');
      return;
    }

    if (numAmount > 100000) {
      setError('Maximum single top-up amount is ₹100,000.00');
      return;
    }

    setLoading(true);
    try {
      await topUp(numAmount * 100);
      setSuccess(`Successfully added ₹${numAmount.toLocaleString('en-IN')}.00 to your campus wallet!`);
      await refreshWallet();
      setTimeout(() => {
        setSuccess(null);
        closeTopUpModal();
      }, 1300);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Top-up failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (loading) return;
    setError(null);
    setSuccess(null);
    closeTopUpModal();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="topup-title">
      <div className="modal" style={{ maxWidth: '420px', padding: '28px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Wallet size={20} style={{ color: 'var(--forest)' }} />
            <h3 id="topup-title" style={{ margin: 0, fontSize: '1.25rem', fontFamily: 'var(--font-serif)', color: 'var(--ink)' }}>
              Top Up Campus Wallet
            </h3>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={handleClose}
            disabled={loading}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <p style={{ color: 'var(--muted)', fontSize: '13px', lineHeight: 1.5, marginTop: 0, marginBottom: '16px' }}>
          Add simulated campus credits to your account. No actual money or external gateway required.
        </p>

        <div
          style={{
            background: 'var(--surface-2)',
            border: '1px solid var(--line)',
            padding: '12px 16px',
            borderRadius: 'var(--radius-md)',
            marginBottom: '16px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', color: 'var(--muted)', letterSpacing: '0.04em' }}>Current Balance</span>
          <strong style={{ fontSize: '18px', color: 'var(--forest)', fontFamily: 'var(--font-mono)' }}>₹{currentBalanceInr}</strong>
        </div>

        {error && (
          <div className="alert-error" style={{ marginBottom: '16px', fontSize: '13px' }}>
            {error}
          </div>
        )}

        {success && (
          <div
            className="chip-forest"
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--radius-md)',
              fontSize: '13px',
              marginBottom: '16px',
              fontWeight: 500,
              width: '100%',
              display: 'block',
              textAlign: 'center',
            }}
          >
            {success}
          </div>
        )}

        <form onSubmit={handleTopUp}>
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '8px', color: 'var(--ink)' }}>
              Select Amount
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '12px' }}>
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handlePreset(p)}
                  className={selectedPreset === p ? 'btn btn-primary' : 'btn btn-outline'}
                  style={{
                    padding: '8px 4px',
                    fontSize: '12.5px',
                    textAlign: 'center',
                    justifyContent: 'center',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  +₹{p}
                </button>
              ))}
            </div>

            <div style={{ position: 'relative' }}>
              <span
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontWeight: 600,
                  color: 'var(--muted)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                ₹
              </span>
              <input
                type="text"
                inputMode="numeric"
                className="input"
                style={{ paddingLeft: '28px', fontSize: '15px', fontWeight: 600, fontFamily: 'var(--font-mono)' }}
                placeholder="Enter custom amount"
                value={customAmount}
                onChange={handleCustomChange}
                disabled={loading}
              />
            </div>
          </div>

          <div
            style={{
              padding: '12px 14px',
              background: 'var(--paper)',
              border: '1px dashed var(--line-strong)',
              borderRadius: 'var(--radius-md)',
              marginBottom: '20px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '13px',
            }}
          >
            <span style={{ color: 'var(--muted)' }}>Balance after top-up:</span>
            <strong style={{ color: 'var(--forest)', fontFamily: 'var(--font-mono)', fontSize: '14px' }}>₹{newBalanceInr}</strong>
          </div>

          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading || numAmount < 1}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <PlusCircle size={15} />
              <span>{loading ? 'Adding funds...' : `Add ₹${numAmount > 0 ? numAmount.toLocaleString('en-IN') : '0'}`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
