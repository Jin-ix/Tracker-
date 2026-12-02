import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';
import { getAuthToken, setAuthToken, clearAuthToken, apiRequest } from '../api/client';

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (token: string, user: User) => void;
  logout: () => void;
  selectedLocation: string;
  setSelectedLocation: (loc: string) => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  loading: true,
  login: () => {},
  logout: () => {},
  selectedLocation: '',
  setSelectedLocation: () => {}
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState<string | null>(getAuthToken());
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedLocation, setSelectedLocation] = useState<string>(() => {
    return localStorage.getItem('selectedLocation') || '';
  });

  useEffect(() => {
    async function loadUser() {
      if (token) {
        try {
          const u = await apiRequest<User>('/auth/me');
          setUser(u);
          localStorage.setItem('user', JSON.stringify(u));
          if (!selectedLocation && u.assigned_locations && u.assigned_locations.length > 0) {
            setSelectedLocation(u.assigned_locations[0]);
            localStorage.setItem('selectedLocation', u.assigned_locations[0]);
          }
        } catch (e: any) {
          if (e?.message === 'Unauthorized') {
            logout();
          }
        }
      }
      setLoading(false);
    }
    loadUser();
  }, [token]);

  const login = (newToken: string, newUser: User) => {
    setToken(newToken);
    setUser(newUser);
    setAuthToken(newToken);
    localStorage.setItem('user', JSON.stringify(newUser));
    if (newUser.assigned_locations && newUser.assigned_locations.length > 0) {
      setSelectedLocation(newUser.assigned_locations[0]);
      localStorage.setItem('selectedLocation', newUser.assigned_locations[0]);
    }
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    clearAuthToken();
  };

  const handleSetLocation = (loc: string) => {
    setSelectedLocation(loc);
    localStorage.setItem('selectedLocation', loc);
  };

  return (
    <AuthContext.Provider value={{
      user,
      token,
      loading,
      login,
      logout,
      selectedLocation,
      setSelectedLocation: handleSetLocation
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
