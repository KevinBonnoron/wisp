import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { createContext, useContext, useEffect, useState } from 'react';
import * as collections from '@/collections';
import { pb } from '@/lib/pb';
import type { UserRecord } from '@/lib/types';

interface AuthContextValue {
  user: UserRecord | null;
  loginWithPassword: (identity: string, password: string) => Promise<UserRecord>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserRecord | null>((pb.authStore.record as UserRecord | null) ?? null);
  const [scope, setScope] = useState(user?.id);
  const queryClient = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    const unsubscribe = pb.authStore.onChange(() => {
      setUser((pb.authStore.record as UserRecord | null) ?? null);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (scope === user?.id) {
      return;
    }

    // PocketBase binds a realtime connection to its first authenticated profile.
    let active = true;
    async function switchProfile() {
      queryClient.clear();
      await Promise.all([pb.realtime.unsubscribe(), ...Object.values(collections).map((collection) => collection.cleanup())]);
      if (active) {
        await router.invalidate();
      }
      if (active) {
        setScope(user?.id);
      }
    }
    void switchProfile();
    return () => {
      active = false;
    };
  }, [scope, user?.id, queryClient, router]);

  if (scope !== user?.id) {
    return null;
  }

  const value: AuthContextValue = {
    user,
    loginWithPassword: async (identity, password) => {
      const result = await pb.collection<UserRecord>('users').authWithPassword(identity, password);
      return result.record;
    },
    logout: () => pb.authStore.clear(),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return ctx;
}

export function useUser() {
  const { user } = useAuth();

  if (!user) {
    throw new Error('useUser must be used within an AuthProvider and when a user is logged in');
  }

  return user;
}
