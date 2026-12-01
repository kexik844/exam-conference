import { useRef, useState } from 'react';

export function useSubmit(action) {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});

  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;

    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    lock.current = true;
    setPending(true);
    setErrors({});

    try {
      await action(values, form);
    } catch (error) {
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

  return { submit, clear, pending, errors };
}

export function Field({ name, label, hint, errors = {}, options, ...props }) {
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
      {options ? <select {...attributes}>{options}</select> : <input {...attributes} />}
      {error && <span id={`${name}-error`} className="field-error" role="alert">{error}</span>}
      {hint && <span id={`${name}-hint`} className="field-hint">{hint}</span>}
    </div>
  );
}

export function FormError({ errors }) {
  return errors.detail && <p className="notice error" role="alert">{errors.detail}</p>;
}

export function SubmitButton({ pending, busyLabel, children, className = '' }) {
  return (
    <button className={`button primary ${className}`} type="submit" disabled={pending}>
      {pending && <span className="spinner" aria-hidden="true" />}
      {pending ? busyLabel : children}
    </button>
  );
}
