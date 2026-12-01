import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { crisisStore } from '../../services/crisisStore';
import { useSession } from '../../context/SessionContext';
import { useLiveRoomOptional } from '../../context/LiveRoomContext';
import { clockMinutes } from './catalog';

export function useCrisis() {
  return useSyncExternalStore(crisisStore.subscribe, crisisStore.getSnapshot, crisisStore.getSnapshot);
}

// The committee's delegations: the Mesa's own list, or the room's for everyone else.
export function useCrisisPaises(crisis) {
  const session = useSession();
  const live = useLiveRoomOptional();
  const paises = useMemo(() => {
    const roomList = live?.remoteSessionState?.paises;
    const own = session?.paises;
    if (crisis.mode === 'room' && crisis.role !== 'chair' && Array.isArray(roomList) && roomList.length) return roomList;
    return Array.isArray(own) && own.length ? own : (Array.isArray(roomList) ? roomList : []);
  }, [crisis.mode, crisis.role, live?.remoteSessionState?.paises, session?.paises]);
  useEffect(() => { crisisStore.setPaises(paises); }, [paises]);
  return paises;
}

// The simulated time now, refreshed every second while the clock runs.
export function useCrisisMinutes(clock, serverOffset = 0) {
  const running = Number.isFinite(clock?.since);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!running) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, clock]);
  return Math.floor(clockMinutes(clock, now + serverOffset));
}

// A displayable URL for an event's image (uploaded ones are read with the session).
export function useCrisisImage(image) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (image) crisisStore.imageUrl(image).then(value => { if (alive) setUrl(value); });
    return () => { alive = false; };
  }, [image]);
  return url;
}
