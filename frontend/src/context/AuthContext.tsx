import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { User } from '../types';
import { apiRequest, authApi } from '../api/client';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  /** True while the account must choose a new password before continuing. */
  passwordChangeRequired: boolean;
  login: (user: User) => void;
  logout: () => Promise<void>;
  /** Re-read the signed-in profile from the server (after a password change, for example). */
  refreshUser: () => Promise<User | null>;
  selectedLocation: string;
  setSelectedLocation: (loc: string) => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  passwordChangeRequired: false,
  login: () => {},
  logout: async () => {},
  refreshUser: async () => null,
  selectedLocation: '',
  setSelectedLocation: () => {}
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // The profile is held in memory only. The session itself is an HttpOnly cookie, so nothing
  // sensitive is ever written to localStorage, and a reload always re-validates the session.
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedLocation, setSelectedLocation] = useState<string>(() => {
    try {
      return localStorage.getItem('selectedLocation') || '';
    } catch {
      return '';
    }
  });
  // Remove the cached profile written by earlier versions of the application.
  useEffect(() => {
    try {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
    } catch (e) {}
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const profile = await apiRequest<User>('/auth/me');
      setUser(profile);
      return profile;
    } catch (e: any) {
      if (e?.status === 401) setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadUser() {
      const profile = await refreshUser();
      if (!cancelled && profile) {
        try {
          if (!localStorage.getItem('selectedLocation') && profile.assigned_locations?.length) {
            localStorage.setItem('selectedLocation', profile.assigned_locations[0]);
            setSelectedLocation(profile.assigned_locations[0]);
          }
        } catch (e) {}
      }
      if (!cancelled) setLoading(false);
    }
    loadUser();
    return () => {
      cancelled = true;
    };
  }, [refreshUser]);

  const login = (newUser: User) => {
    setUser(newUser);
    setLoading(false);
    if (newUser.assigned_locations && newUser.assigned_locations.length > 0) {
      setSelectedLocation(newUser.assigned_locations[0]);
      try {
        localStorage.setItem('selectedLocation', newUser.assigned_locations[0]);
      } catch (e) {}
    }
  };

  // Guard against StrictMode double-invocation of the logout handler in development.
  const logoutInFlight = useRef(false);

  const logout = useCallback(async () => {
    if (logoutInFlight.current) return;
    logoutInFlight.current = true;
    setUser(null);
    try {
      await authApi.logout();
    } catch (e) {
      // The session may already be gone; the server-side cookie is cleared either way.
    } finally {
      logoutInFlight.current = false;
    }
  }, []);

  const handleSetLocation = (loc: string) => {
    setSelectedLocation(loc);
    try {
      localStorage.setItem('selectedLocation', loc);
    } catch (e) {}
  };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      passwordChangeRequired: Boolean(user?.must_change_password),
      login,
      logout,
      refreshUser,
      selectedLocation,
      setSelectedLocation: handleSetLocation
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
