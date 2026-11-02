import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, authApi, refreshSession, type ApiUser } from '../lib/api';

type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  user: ApiUser | null;
  status: AuthStatus;
  login: (identifier: string, password: string) => Promise<void>;
  register: (
    firstName: string,
    middleName: string,
    lastName: string,
    rollNumber: string,
    password: string
  ) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    let alive = true;

    const bootstrap = async () => {
      try {
        const current = await authApi.me();
        if (!alive) return;
        setUser(current);
        setStatus('authenticated');
      } catch (err) {
        const unauthorized = err instanceof ApiError && err.status === 401;

        if (unauthorized && (await refreshSession())) {
          try {
            const current = await authApi.me();
            if (!alive) return;
            setUser(current);
            setStatus('authenticated');
            return;
          } catch {
            // Fall through to anonymous.
          }
        }

        if (!alive) return;
        setUser(null);
        setStatus('anonymous');
      }
    };

    void bootstrap();
    return () => {
      alive = false;
    };
  }, []);

  const login = useCallback(async (identifier: string, password: string) => {
    const current = await authApi.login(identifier, password);
    setUser(current);
    setStatus('authenticated');
  }, []);

  const register = useCallback(
    async (
      firstName: string,
      middleName: string,
      lastName: string,
      rollNumber: string,
      password: string
    ) => {
      const current = await authApi.register(
        firstName,
        middleName,
        lastName,
        rollNumber,
        password
      );
      setUser(current);
      setStatus('authenticated');
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, status, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
