import { useNavigate } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import { useWallet } from '../context/WalletContext';

export function WalletChip() {
  const { wallet, loading } = useWallet();
  const navigate = useNavigate();

  const balanceText = wallet ? `₹${wallet.balanceInr}` : loading ? '…' : '₹2,000.00';

  return (
    <button
      type="button"
      className="wallet-chip"
      onClick={() => navigate('/app/wallet')}
      title="Campus Wallet · View balance & activity"
      aria-label="Campus Wallet"
    >
      <Wallet size={16} className="wallet-chip-icon" />
      <span className="wallet-chip-label">Wallet:</span>
      <span className="wallet-chip-amount">{balanceText}</span>
    </button>
  );
}

