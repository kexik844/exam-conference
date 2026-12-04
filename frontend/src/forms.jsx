import { useEffect, useId, useRef, useState } from 'react';
import { Button, Input, Select } from './Ui';
import { connectionError } from './PortalUi';

export function useSubmit(action, { trackCooldown = false } = {}) {
  const lock = useRef(false);
  const invalidField = useRef(null);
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

  useEffect(() => {
    invalidField.current?.focus();
    invalidField.current = null;
  }, [errors]);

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
      const firstField = Array.from(form.elements).find(({ name }) => fields[name]?.length);
      setErrors(firstField ? fields : {
        ...fields,
        detail: error.status ? error.message : connectionError,
      });
      if (firstField) invalidField.current = firstField;
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  function clear(event) {
    const name = event.target.name;
    if (!name) return;
    setErrors(({ [name]: previousField, detail, ...other }) => other);
  }

  return { submit, clear, pending, errors, cooldown };
}

export function Field({ name, label, hint, errors = {}, options, multiline, ...props }) {
  const id = useId();
  const error = errors[name]?.[0];
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  const attributes = {
    ...props,
    id,
    name,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy || undefined,
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {options ? <Select {...attributes}>{options}</Select> : <Input {...attributes} multiline={multiline} />}
      {error && <span id={`${id}-error`} className="field-error" role="alert">{error}</span>}
      {hint && <span id={`${id}-hint`} className="field-hint">{hint}</span>}
    </div>
  );
}

export function FormError({ errors = {}, message = errors.detail, cooldown = 0 }) {
  if (cooldown > 0) {
    return (
      <div className="notice error">
        <p role="alert">Слишком много попыток. Попробуйте позже.</p>
        <p role="timer">До следующей попытки: {cooldown} сек.</p>
      </div>
    );
  }

  return message ? <p className="notice error" role="alert">{message}</p> : null;
}

export function SubmitButton({ pending, busyLabel, children, className = '', blocked = false }) {
  return (
    <Button variant="primary" className={className} type="submit" disabled={pending || blocked}>
      {pending && <span className="spinner" aria-hidden="true" />}
      {pending ? busyLabel : children}
    </Button>
  );
}
