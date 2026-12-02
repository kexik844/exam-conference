import { useEffect, useRef, useState } from 'react';

export function useSubmit(action, { trackCooldown = false } = {}) {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});
  const [retryAt, setRetryAt] = useState(0);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!retryAt) return undefined;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setCooldown(remaining);
      if (!remaining) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [retryAt]);

  async function submit(event) {
    event.preventDefault();
    if (lock.current || Date.now() < retryAt) return;

    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    lock.current = true;
    setPending(true);
    setErrors({});

    try {
      await action(values, form);
    } catch (error) {
      if (trackCooldown && error.status === 429 && error.retryAfter > 0) {
        setRetryAt(Date.now() + error.retryAfter * 1000);
        setCooldown(Math.ceil(error.retryAfter));
        return;
      }

      const fields = error.fields || {};
      const firstField = Object.keys(fields).find((key) => form.elements.namedItem(key));
      setErrors(firstField ? fields : {
        ...fields,
        detail: error.status ? error.message : 'Сервер недоступен. Повторите попытку.',
      });
      if (firstField) form.elements.namedItem(firstField).focus();
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  function clear(event) {
    const name = event.target.name;
    setErrors(({ [name]: previousField, detail, ...other }) => other);
  }

  return { submit, clear, pending, errors, cooldown };
}

export function Field({ name, label, hint, errors = {}, options, multiline, ...props }) {
  const error = errors[name]?.[0];
  const describedBy = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(' ');
  const attributes = {
    ...props,
    id: name,
    name,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy || undefined,
  };

  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {options ? <select {...attributes}>{options}</select> : multiline ? <textarea {...attributes} /> : <input {...attributes} />}
      {error && <span id={`${name}-error`} className="field-error" role="alert">{error}</span>}
      {hint && <span id={`${name}-hint`} className="field-hint">{hint}</span>}
    </div>
  );
}

export function FormError({ errors, cooldown = 0 }) {
  if (cooldown > 0) {
    return (
      <div className="notice error">
        <p role="alert">Слишком много попыток. Попробуйте позже.</p>
        <p role="timer">До следующей попытки: {cooldown} сек.</p>
      </div>
    );
  }

  return errors.detail && <p className="notice error" role="alert">{errors.detail}</p>;
}

export function SubmitButton({ pending, busyLabel, children, className = '', blocked = false }) {
  return (
    <button className={`button primary ${className}`} type="submit" disabled={pending || blocked}>
      {pending && <span className="spinner" aria-hidden="true" />}
      {pending ? busyLabel : children}
    </button>
  );
}
