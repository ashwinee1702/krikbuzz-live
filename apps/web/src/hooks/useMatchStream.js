'use client';

import { useEffect, useState } from 'react';
import { getMatches } from '@/lib/api';
import { WS_URL } from '@/lib/config';
import { createStreamClient } from '@/lib/streamClient';

const KEEP_BALLS = 300;
const INITIAL_BACKFILL = 60; // avoid replaying an endless demo history on first load

/**
 * Streams deliveries over /ws. Resumes from the last seen seq after a disconnect, dedupes by
 * seq, and reconnects with exponential backoff + jitter.
 */
export function useMatchStream(matchId) {
  const [balls, setBalls] = useState([]);
  const [status, setStatus] = useState('connecting');
  const [chat, setChat] = useState([]);
  useEffect(() => {
    let client = null;
    let disposed = false;
    setBalls([]);
    setChat([]);
    setStatus('connecting');
    // Start near the live edge: ask the API where the match is, then replay a short tail.
    getMatches()
      .then(({ matches }) => Math.max(0, (matches.find((x) => x.id === matchId)?.lastSeq ?? 0) - INITIAL_BACKFILL))
      .catch(() => 0)
      .then((since) => {
        if (disposed) return;
        client = createStreamClient({
          url: (seq) => `${WS_URL}/ws?matchId=${encodeURIComponent(matchId)}&since=${seq}`,
          since,
          backfill: INITIAL_BACKFILL,
          onStatus: setStatus,
          onBall: (ball) => setBalls((prev) => [...prev, ball].slice(-KEEP_BALLS)),
          onChat: (m) => setChat((prev) => [...prev, m].slice(-100)),
          onReset: () => setBalls([]),
        });
      });
    return () => {
      disposed = true;
      client?.stop();
    };
  }, [matchId]);
  return { balls, chat, status };
}
