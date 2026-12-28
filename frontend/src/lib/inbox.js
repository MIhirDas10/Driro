import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, post } from './api.js';

const REFRESH_MS = 30_000;

export const useNotifications = (enabled = true) =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () => api('/notifications'),
    refetchInterval: REFRESH_MS,
    enabled,
  });

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messages) =>
      post('/notifications/read', { ids: messages.map((message) => message.id) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export const useFollowUps = (enabled = true) =>
  useQuery({
    queryKey: ['follow-ups'],
    queryFn: async () => (await api('/follow-ups')).followUps,
    refetchInterval: REFRESH_MS,
    enabled,
  });
