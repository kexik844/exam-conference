import { useEffect, useState } from 'react';

const dateFormat = new Intl.DateTimeFormat('ru', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Moscow',
});

export function formatBookingDate(value) {
  return dateFormat.format(new Date(value));
}

export function BookingStatus({ booking }) {
  return <span className={`status-tag ${booking.status}`}>{booking.status_label}</span>;
}

export function useBookingData(path, request) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!path) return undefined;
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);
    request(path)
      .then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path, request, revision]);

  return { data, setData, error, loading, reload: () => setRevision((value) => value + 1) };
}
