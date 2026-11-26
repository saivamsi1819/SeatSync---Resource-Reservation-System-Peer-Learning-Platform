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
    <div className="wallet-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Virtual Campus Wallet · Phase 8</p>
          <h1>Campus Wallet</h1>
          <p className="page-lede">
            PostgreSQL ACID transaction wallet for room reservation holds, event registrations, and equipment deposits.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline"
          onClick={handleRefresh}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <RefreshCw size={14} />
          <span>Refresh</span>
        </button>
      </header>

      {/* Hero Balance Card */}
      <section
        className="panel"
        style={{
          padding: '28px 32px',
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          borderRadius: 'var(--radius-md)',
          marginBottom: '32px',
        }}
        aria-labelledby="balance-heading"
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '24px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--muted)', marginBottom: '6px' }}>
              <Wallet size={18} style={{ color: 'var(--forest)' }} />
              <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Available Balance
              </span>
            </div>
            <div id="balance-heading" style={{ fontSize: '42px', fontWeight: 800, color: 'var(--forest)', fontFamily: 'var(--font-mono)', lineHeight: 1.1 }}>
              ₹{wallet?.balanceInr || '0.00'}
            </div>
            <div style={{ fontSize: '13px', color: 'var(--ink-2)', marginTop: '8px' }}>
              <span className="mono-value">{(wallet?.balancePaise || 0).toLocaleString('en-IN')}</span> paise · Non-negative balance constraint enforced
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={openTopUpModal}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '10px 18px' }}
            >
              <PlusCircle size={16} />
              <span>Add Balance</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={openSetPinModal}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '10px 16px' }}
            >
              <KeyRound size={15} />
              <span>{wallet?.hasPin ? 'Change PIN' : 'Configure PIN'}</span>
            </button>
          </div>
        </div>

        <div
          style={{
            marginTop: '24px',
            paddingTop: '18px',
            borderTop: '1px solid var(--line)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '16px',
            fontSize: '13px',
            color: 'var(--ink-2)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={16} style={{ color: wallet?.hasPin ? 'var(--forest)' : 'var(--clay)' }} />
            <span>
              4-digit PIN: <strong>{wallet?.hasPin ? 'Configured & Active' : 'Not set'}</strong>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={16} style={{ color: 'var(--muted)' }} />
            <span>
              Booking holds: <strong>10-min temporary lock</strong>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={16} style={{ color: 'var(--forest)' }} />
            <span>
              Concurrency: <strong>PostgreSQL row-level locking</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Transaction History Section */}
      <section aria-labelledby="ledger-heading">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
          <div>
            <h2 id="ledger-heading" style={{ fontSize: '20px', margin: '0 0 4px', fontWeight: 600 }}>
              Fee Ledger &amp; Wallet Activity
            </h2>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)' }}>
              Showing last {transactions.length} transactions across bookings, events, and top-ups.
            </p>
          </div>
          <span className="mono-label">ACID Log</span>
        </div>

        {error && <div className="alert-error" style={{ marginBottom: '16px' }}>{error}</div>}

        {loading ? (
          <div className="panel" style={{ padding: '36px', textAlign: 'center', color: 'var(--muted)' }}>
            Loading transaction history...
          </div>
        ) : transactions.length === 0 ? (
          <div className="panel" style={{ padding: '48px', textAlign: 'center', color: 'var(--muted)' }}>
            <Wallet size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p style={{ margin: '0 0 6px', fontWeight: 600, color: 'var(--ink)' }}>No transactions recorded</p>
            <p style={{ margin: 0, fontSize: '13px' }}>
              Your campus credits will appear here when you pay for room reservations, register for events, or top up balance.
            </p>
          </div>
        ) : (
          <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13.5px' }}>
                <thead>
                  <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--line)' }}>
                    <th style={{ padding: '12px 16px', fontWeight: 600, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', fontFamily: 'var(--font-mono)' }}>Type</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', fontFamily: 'var(--font-mono)' }}>Description</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', fontFamily: 'var(--font-mono)' }}>Date &amp; Time</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', fontFamily: 'var(--font-mono)' }}>Status</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', fontFamily: 'var(--font-mono)', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((tx) => {
                    const isCredit = tx.type === 'topup' || tx.kind === 'refund' || tx.kind === 'credit';
                    const typeLabel =
                      tx.type === 'topup'
                        ? 'Top-Up'
                        : tx.kind === 'refund'
                          ? 'Refund'
                          : tx.kind === 'credit'
                            ? 'Event Fee'
                            : tx.kind === 'refund_debit'
                              ? 'Refund Issued'
                              : 'Debit';
                    return (
                      <tr key={tx.id} style={{ borderBottom: '1px solid var(--line)' }}>
                        <td style={{ padding: '14px 16px' }}>
                          <span
                            className={isCredit ? 'chip chip-forest' : 'chip chip-outline'}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', padding: '2px 8px' }}
                          >
                            {isCredit ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                            {typeLabel}
                          </span>
                        </td>
                        <td style={{ padding: '14px 16px', fontWeight: 500, color: 'var(--ink)' }}>{tx.title}</td>
                        <td style={{ padding: '14px 16px', color: 'var(--muted)', fontSize: '12.5px', fontFamily: 'var(--font-mono)' }}>
                          {new Date(tx.createdAt).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                            timeZone: 'Asia/Kolkata',
                          })}
                        </td>
                        <td style={{ padding: '14px 16px' }}>
                          <span
                            className={tx.status === 'succeeded' ? 'chip chip-success' : 'chip chip-muted'}
                            style={{ fontSize: '11px', padding: '2px 8px', textTransform: 'capitalize' }}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: '14px 16px',
                            textAlign: 'right',
                            fontWeight: 700,
                            fontFamily: 'var(--font-mono)',
                            color: isCredit ? 'var(--forest)' : 'var(--ink)',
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
      </section>
    </div>
  );
}
