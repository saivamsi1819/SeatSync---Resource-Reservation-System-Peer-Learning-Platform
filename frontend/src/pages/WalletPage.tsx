import { useEffect, useState } from 'react';
import {
  Wallet,
  PlusCircle,
  KeyRound,
  ShieldCheck,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { walletApi, type WalletTransaction } from '../lib/api';
import { useWallet } from '../context/WalletContext';

export function WalletPage() {
  const { wallet, openTopUpModal, openSetPinModal, refreshWallet } = useWallet();
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTransactions = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await walletApi.getTransactions();
      setTransactions(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load transaction history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchTransactions();
  }, []);

  const handleRefresh = async () => {
    await Promise.all([refreshWallet(), fetchTransactions()]);
  };

  return (
    <div style={{ maxWidth: '960px', margin: '0 auto', padding: '16px 0 48px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', margin: '0 0 6px' }}>
            Campus Virtual Wallet
          </h1>
          <p style={{ color: 'var(--color-text-muted)', margin: 0 }}>
            PostgreSQL ACID transaction wallet for room booking holds and event registrations.
          </p>
        </div>
        <button
          type="button"
          className="button-outline"
          onClick={handleRefresh}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      {/* Hero Balance Card */}
      <div
        className="card"
        style={{
          padding: '32px',
          background: 'linear-gradient(135deg, var(--color-surface) 0%, var(--color-surface-raised) 100%)',
          border: '1px solid var(--color-border)',
          marginBottom: '28px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '24px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text-muted)', marginBottom: '8px' }}>
              <Wallet size={20} style={{ color: 'var(--color-primary)' }} />
              <span style={{ fontSize: '0.9rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Available Balance
              </span>
            </div>
            <div style={{ fontSize: '2.75rem', fontWeight: 800, color: 'var(--color-primary)', lineHeight: 1.1 }}>
              ₹{wallet?.balanceInr || '0.00'}
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '8px' }}>
              {(wallet?.balancePaise || 0).toLocaleString('en-IN')} paise · Non-negative balance constraint enforced
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
            <button
              type="button"
              className="button-primary"
              onClick={openTopUpModal}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 20px', fontSize: '1rem' }}
            >
              <PlusCircle size={18} />
              Add Balance
            </button>
            <button
              type="button"
              className="button-outline"
              onClick={openSetPinModal}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 18px', fontSize: '0.95rem' }}
            >
              <KeyRound size={17} />
              {wallet?.hasPin ? 'Change PIN' : 'Configure PIN'}
            </button>
          </div>
        </div>

        <div
          style={{
            marginTop: '24px',
            paddingTop: '20px',
            borderTop: '1px solid var(--color-border)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '16px',
            fontSize: '0.85rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={18} style={{ color: wallet?.hasPin ? '#047857' : '#b45309' }} />
            <span>
              4-digit PIN: <strong>{wallet?.hasPin ? 'Configured & Active' : 'Not set'}</strong>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={18} style={{ color: 'var(--color-text-muted)' }} />
            <span>
              Booking holds: <strong>10 minutes temporary lock</strong>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={18} style={{ color: '#047857' }} />
            <span>
              Concurrency: <strong>PostgreSQL row-level locking</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Transaction History Section */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 style={{ fontSize: '1.35rem', margin: 0, fontWeight: 600 }}>Fee Ledger &amp; Wallet Activity</h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
            Showing last {transactions.length} transactions
          </span>
        </div>

        {error && <div className="alert-error" style={{ marginBottom: '16px' }}>{error}</div>}

        {loading ? (
          <div className="card" style={{ padding: '36px', textAlign: 'center', color: 'var(--color-text-muted)' }}>
            Loading transaction history...
          </div>
        ) : transactions.length === 0 ? (
          <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--color-text-muted)' }}>
            <Wallet size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p style={{ margin: '0 0 6px', fontWeight: 600, color: 'var(--color-text)' }}>No transactions yet</p>
            <p style={{ margin: 0, fontSize: '0.875rem' }}>
              Your wallet balance can be used to pay for room reservations and event registrations.
            </p>
          </div>
        ) : (
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ background: 'var(--color-surface-sunken)', borderBottom: '1px solid var(--color-border)' }}>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Type</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Description</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Date &amp; Time</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Status</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((tx) => {
                    const isCredit = tx.type === 'topup' || tx.kind === 'refund';
                    return (
                      <tr key={tx.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                        <td style={{ padding: '14px 16px' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: '12px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              background: isCredit ? '#ecfdf5' : '#fef2f2',
                              color: isCredit ? '#047857' : '#b91c1c',
                            }}
                          >
                            {isCredit ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                            {tx.type === 'topup' ? 'Top-Up' : tx.kind === 'refund' ? 'Refund' : 'Debit'}
                          </span>
                        </td>
                        <td style={{ padding: '14px 16px', fontWeight: 500 }}>{tx.title}</td>
                        <td style={{ padding: '14px 16px', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                          {new Date(tx.createdAt).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </td>
                        <td style={{ padding: '14px 16px' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 8px',
                              borderRadius: '8px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              background: tx.status === 'succeeded' ? '#ecfdf5' : '#fef3c7',
                              color: tx.status === 'succeeded' ? '#047857' : '#92400e',
                              textTransform: 'capitalize',
                            }}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: '14px 16px',
                            textAlign: 'right',
                            fontWeight: 700,
                            color: isCredit ? '#047857' : 'inherit',
                          }}
                        >
                          {isCredit ? '+' : '-'}₹{tx.amountInr}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

