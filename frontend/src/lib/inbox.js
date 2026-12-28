import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';

const REFRESH_MS = 30_000;

export const useNotifications = (enabled = true) =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () => api('/notifications'),
    refetchInterval: REFRESH_MS,
    enabled,
  });

export const useFollowUps = (enabled = true) =>
  useQuery({
    queryKey: ['follow-ups'],
    queryFn: async () => (await api('/follow-ups')).followUps,
    refetchInterval: REFRESH_MS,
    enabled,
  });
