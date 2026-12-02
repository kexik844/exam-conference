import { Link } from 'react-router-dom';

export function CalendarIcon({ className = '' }) {
  return <i className={`calendar-icon ${className}`} aria-hidden="true" />;
}

export function BackLink({ to, children }) {
  return <Link className="back-link" to={to}><span aria-hidden="true">←</span> {children}</Link>;
}

export function StatusTag({ booking }) {
  return <span className={`status-tag ${booking.status}`}>{booking.status_label}</span>;
}

export function ResourceFeedback({ resource, loading, error }) {
  if (resource.loading) return <p className="resource-message" role="status">{loading}</p>;
  if (!resource.error) return null;
  return (
    <div className="inline-notice resource-message">
      <p role="alert">{error}</p>
      <button className="button secondary" type="button" onClick={resource.retry}>Повторить</button>
    </div>
  );
}
