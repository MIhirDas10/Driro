export function Loading({ label = 'Loading' }) {
  return (
    <p className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}
    </p>
  );
}

export function ErrorNotice({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="notice notice-error" role="alert">
      <p>{error.message}</p>
      {onRetry && (
        <button type="button" className="button button-small" onClick={() => onRetry()}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

const LABELS = {
  BOOKED: 'Not arrived',
  CHECKED_IN: 'Waiting',
  IN_CONSULTATION: 'With the doctor',
  COMPLETED: 'Seen',
  NO_SHOW: 'Missed',
  CANCELLED: 'Cancelled',
  OPEN: 'Not started',
  RUNNING: 'Running',
  FINISHED: 'Finished',
  ORDERED: 'Ordered',
  SAMPLE_COLLECTED: 'Sample collected',
  TESTING: 'Testing',
  AWAITING_APPROVAL: 'Awaiting approval',
  RELEASED: 'Released',
};

export function Status({ value, label }) {
  return <span className={`status status-${value.toLowerCase()}`}>{label ?? LABELS[value]}</span>;
}
