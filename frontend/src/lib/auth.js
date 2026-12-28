import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, post } from './api.js';

async function fetchMe() {
  try {
    return (await api('/auth/me')).user;
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: fetchMe, staleTime: 5 * 60_000 });

export const homeFor = (user) =>
  ({ PATIENT: '/appointments', LAB_TECHNICIAN: '/lab' })[user.role] ?? '/today';

// Used by both login and sign-up.
export function useStartSession(path) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => post(path, body),
    onSuccess: ({ user }) => {
      // Nothing seen by the previous person may stay in memory.
      queryClient.clear();
      queryClient.setQueryData(['me'], user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => post('/auth/logout'),
    onSuccess: () => {
      queryClient.clear();
      queryClient.setQueryData(['me'], null);
    },
  });
}
