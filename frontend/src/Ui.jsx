import { Link } from 'react-router-dom';

export function Button({ variant = 'secondary', className = '', to, children, ...props }) {
  const classes = ['button', variant, className].filter(Boolean).join(' ');
  return to
    ? <Link to={to} className={classes} {...props}>{children}</Link>
    : <button type="button" className={classes} {...props}>{children}</button>;
}

export function Input({ multiline, ...props }) {
  return multiline ? <textarea {...props} /> : <input {...props} />;
}

export function Select(props) {
  return <select {...props} />;
}

export function StatusBadge({ booking }) {
  return <span className={`status-tag ${booking.status}`}>{booking.status_label}</span>;
}

export function Loader({ children }) {
  return (
    <p className="loader" role="status">
      <span className="spinner" aria-hidden="true" />
      {children}
    </p>
  );
}

export function EmptyState({ children, action }) {
  return <div className="empty-state"><p>{children}</p>{action}</div>;
}

export function Pagination({ data, page, onPageChange, label }) {
  if (!data?.previous && !data?.next) return null;
  return (
    <nav className="pagination" aria-label={label}>
      <Button disabled={!data.previous} onClick={() => onPageChange(page - 1)}>Назад</Button>
      <span>Страница {page}</span>
      <Button disabled={!data.next} onClick={() => onPageChange(page + 1)}>Далее</Button>
    </nav>
  );
}
