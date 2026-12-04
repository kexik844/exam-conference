import { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

export function positiveInteger(value, fallback = 0) {
  const number = Number(value);
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(number) ? number : fallback;
}

export function useListQuery() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const page = positiveInteger(params.get('page'), 1);

  function update(changes, { replace = false } = {}) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (next.toString() !== params.toString()) setParams(next, { replace, state });
  }

  return { params, page, update };
}

export function usePageFallback(resource, enabled, reset) {
  const missingPage = enabled && resource.error?.status === 404;
  useEffect(() => {
    if (missingPage) reset();
  }, [missingPage, reset]);
}
