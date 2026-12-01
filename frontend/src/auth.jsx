import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, sessionRequest } from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const token = useRef('');
  const refreshPending = useRef(null);

  const refresh = useCallback(() => {
    if (!refreshPending.current) {
      refreshPending.current = sessionRequest('/token/refresh/')
        .then(({ access }) => {
          token.current = access;
          return access;
        })
        .catch((error) => {
          if (error.status === 401) {
            token.current = '';
            setUser(null);
          }
          throw error;
        })
        .finally(() => {
          refreshPending.current = null;
        });
    }
    return refreshPending.current;
  }, []);

  const restore = useCallback(async () => {
    setReady(false);
    setSessionError('');
    try {
      const access = await refresh();
      setUser(await api('/me/', { token: access }));
    } catch (error) {
      if (error.status !== 401) setSessionError('Не удалось проверить вход. Повторите попытку.');
    } finally {
      setReady(true);
    }
  }, [refresh]);

  useEffect(() => {
    restore();
  }, [restore]);

  async function login(credentials) {
    const { access, user: account } = await sessionRequest('/login/', credentials);
    token.current = access;
    setSessionError('');
    setUser(account);
  }

  async function logout() {
    await sessionRequest('/logout/');
    token.current = '';
    setUser(null);
  }

  const withAuth = useCallback(async (path, options = {}) => {
    try {
      return await api(path, { ...options, token: token.current });
    } catch (error) {
      if (error.status !== 401) throw error;
      const access = await refresh();
      return api(path, { ...options, token: access });
    }
  }, [refresh]);

  return (
    <AuthContext.Provider value={{ ready, user, sessionError, restore, login, logout, withAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
