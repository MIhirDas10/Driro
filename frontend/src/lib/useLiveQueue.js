import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from './api.js';

// The server sends a ping every 15 seconds. Missing two means the line is dead,
// even if the browser still believes it is open.
const SILENCE_MS = 35_000;
const RETRY_MS = 5_000;

export const queueQuery = (sessionId) => ({
  queryKey: ['queue', sessionId],
  queryFn: async () => (await api(`/queue/${sessionId}`)).queue,
});

// The server only says "this queue changed", and the page then loads its own
// view. If the live connection drops, regular refreshing takes over.
export function useLiveQueue(sessionId) {
  const queryClient = useQueryClient();
  const [isLive, setIsLive] = useState(false);

  const query = useQuery({
    ...queueQuery(sessionId),
    refetchInterval: isLive ? 60_000 : 10_000,
  });
  const canFollow = query.isSuccess;

  useEffect(() => {
    if (!canFollow) return undefined;
    let timer;
    let source;

    const reconnect = () => {
      source.close();
      setIsLive(false);
      clearTimeout(timer);
      timer = setTimeout(connect, RETRY_MS);
    };
    const heardFromServer = () => {
      setIsLive(true);
      clearTimeout(timer);
      timer = setTimeout(reconnect, SILENCE_MS);
    };
    function connect() {
      source = new EventSource(`/api/queue/${sessionId}/events`);
      source.addEventListener('ping', heardFromServer);
      source.addEventListener('queue', () => {
        heardFromServer();
        queryClient.invalidateQueries({ queryKey: ['queue', sessionId] });
      });
      source.onerror = reconnect;
      timer = setTimeout(reconnect, SILENCE_MS);
    }

    connect();
    return () => {
      clearTimeout(timer);
      source.close();
      setIsLive(false);
    };
  }, [canFollow, queryClient, sessionId]);

  return { ...query, isLive };
}
