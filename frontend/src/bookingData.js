import { useEffect, useState } from 'react';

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

export function useResource(load) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    if (!load) return undefined;
    load(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResponse({ load, revision, data }); },
      (error) => { if (!controller.signal.aborted) setResponse({ load, revision, error }); },
    );
    return () => controller.abort();
  }, [load, revision]);

  const result = response?.load === load && response.revision === revision ? response : null;
  return { ...result, loading: Boolean(load) && !result, retry: () => setRevision((value) => value + 1) };
}
