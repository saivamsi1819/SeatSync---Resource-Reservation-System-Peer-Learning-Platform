import { Wallet, ShieldAlert, KeyRound } from 'lucide-react';
import { useWallet } from '../context/WalletContext';

export function WalletChip() {
  const { wallet, loading, openSetPinModal } = useWallet();

  const balanceText = wallet ? `₹${wallet.balanceInr}` : loading ? '…' : '₹2,000.00';

  return (
    <button
      type="button"
      className="wallet-chip"
      onClick={openSetPinModal}
      title={wallet?.hasPin ? 'Campus Wallet · Click to manage PIN' : 'Campus Wallet · Click to set up transaction PIN'}
      aria-label="Campus Wallet"
    >
      <Wallet size={16} className="wallet-chip-icon" />
      <span className="wallet-chip-label">Wallet:</span>
      <span className="wallet-chip-amount">{balanceText}</span>
      {!wallet?.hasPin && (
        <span className="wallet-chip-pin-badge" title="Configure 4-digit PIN">
          <KeyRound size={11} style={{ marginRight: '3px' }} />
          Set PIN
        </span>
      )}
    </button>
  );
}

