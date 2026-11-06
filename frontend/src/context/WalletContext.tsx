import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { walletApi, type WalletData } from '../lib/api';
import { useAuth } from './AuthContext';

interface WalletContextValue {
  wallet: WalletData | null;
  loading: boolean;
  error: string | null;
  refreshWallet: () => Promise<void>;
  isSetPinOpen: boolean;
  openSetPinModal: () => void;
  closeSetPinModal: () => void;
  isTopUpOpen: boolean;
  openTopUpModal: () => void;
  closeTopUpModal: () => void;
  topUp: (amountPaise: number) => Promise<void>;
}

const WalletContext = createContext<WalletContextValue | undefined>(undefined);

export function WalletProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSetPinOpen, setIsSetPinOpen] = useState<boolean>(false);
  const [isTopUpOpen, setIsTopUpOpen] = useState<boolean>(false);

  const refreshWallet = useCallback(async () => {
    if (!user) {
      setWallet(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await walletApi.getWallet();
      setWallet(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load wallet.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  const topUp = useCallback(
    async (amountPaise: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await walletApi.topUp(amountPaise);
        setWallet((prev) =>
          prev
            ? {
                ...prev,
                balancePaise: res.balancePaise,
                balanceInr: res.balanceInr,
              }
            : null
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (user) {
      void refreshWallet();
    } else {
      setWallet(null);
    }
  }, [user, refreshWallet]);

  const openSetPinModal = useCallback(() => setIsSetPinOpen(true), []);
  const closeSetPinModal = useCallback(() => setIsSetPinOpen(false), []);
  const openTopUpModal = useCallback(() => setIsTopUpOpen(true), []);
  const closeTopUpModal = useCallback(() => setIsTopUpOpen(false), []);

  return (
    <WalletContext.Provider
      value={{
        wallet,
        loading,
        error,
        refreshWallet,
        isSetPinOpen,
        openSetPinModal,
        closeSetPinModal,
        isTopUpOpen,
        openTopUpModal,
        closeTopUpModal,
        topUp,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const context = useContext(WalletContext);
  if (!context) {
    throw new Error('useWallet must be used within a WalletProvider');
  }
  return context;
}

