import { Link } from 'react-router-dom';
import { Button, Loader } from './Ui';

export const connectionError = 'Сервер недоступен. Повторите попытку.';

export function CalendarIcon({ className = '' }) {
  return <i className={`calendar-icon ${className}`} aria-hidden="true" />;
}

export function BackLink({ to, state, children }) {
  return <Link className="back-link" to={to} state={state}><span aria-hidden="true">←</span> {children}</Link>;
}

export function ResourceFeedback({ resource, loading, error }) {
  if (resource.loading) return <div className="resource-message"><Loader>{loading}</Loader></div>;
  if (!resource.error) return null;
  return (
    <div className="inline-notice resource-message">
      <p className="notice error" role="alert">{resource.error.status ? error : connectionError}</p>
      <Button onClick={resource.retry}>Повторить</Button>
    </div>
  );
}
