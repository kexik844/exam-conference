import { useEffect, useState } from 'react';
import { api } from './api';

const dateFormat = new Intl.DateTimeFormat('ru', {
  dateStyle: 'medium', timeZone: 'Europe/Moscow',
});
const timeFormat = new Intl.DateTimeFormat('ru', {
  timeStyle: 'short', timeZone: 'Europe/Moscow',
});
const inputFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export const bookingDate = (value) => dateFormat.format(new Date(value));
export const bookingTime = (value) => timeFormat.format(new Date(value));
export const moscowInput = (date) => inputFormat.format(date).replace(' ', 'T');

export async function listRooms() {
  const rooms = [];
  let page = 1;
  let next = true;
  while (next) {
    const data = await api(`/rooms/?page=${page}`);
    rooms.push(...data.results);
    next = Boolean(data.next);
    page += 1;
  }
  return rooms;
}

export function useResource(load) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState(null);

  useEffect(() => {
    let current = true;
    load().then(
      (data) => { if (current) setResponse({ load, revision, data }); },
      (error) => { if (current) setResponse({ load, revision, error }); },
    );
    return () => { current = false; };
  }, [load, revision]);

  const result = response?.load === load && response.revision === revision ? response : null;
  return { ...result, loading: !result, retry: () => setRevision((value) => value + 1) };
}
