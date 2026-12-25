import { useCallback, useEffect, useState } from 'react';
import type { LoginInput, SignupInput, UpdateProfileInput } from '@twiggy/shared';
import { authApi, getStoredToken, type UserProfile } from '../services/api';

export function useAuth() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      // Still attempt cookie-based session check
      try {
        const res = await authApi.me();
        setUser(res.user);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const res = await authApi.me();
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const signup = useCallback(async (input: SignupInput) => {
    setError(null);
    const res = await authApi.signup(input);
    setUser(res.user);
    return res.user;
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    setError(null);
    const res = await authApi.login(input);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout();
    setUser(null);
  }, []);

  const updateProfile = useCallback(async (input: UpdateProfileInput) => {
    const res = await authApi.updateProfile(input);
    setUser(res.profile);
    return res.profile;
  }, []);

  return {
    user,
    loading,
    error,
    setError,
    signup,
    login,
    logout,
    updateProfile,
    refreshMe,
  };
}
