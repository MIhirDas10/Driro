import { Link } from 'react-router';
import { Empty, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { formatDate, formatTime } from '../lib/format.js';
import { useMarkRead, useNotifications } from '../lib/inbox.js';

const LINKS = {
  SESSION_CANCELLED: ['/appointments', 'Choose a new time'],
  REPORT_RELEASED: ['/lab', 'Open my reports'],
};

export function NotificationsPage() {
  const { data, isPending, error, refetch } = useNotifications();
  const unread = (data?.notifications ?? []).filter((item) => !item.readAt);
  const markRead = useMarkRead();

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          unread.length > 0 && (
            <button
              type="button"
              className="button"
              disabled={markRead.isPending}
              onClick={() => markRead.mutate(unread)}
            >
              Mark all as read
            </button>
          )
        }
      />
      {isPending && <Loading />}
      <ErrorNotice error={error ?? markRead.error} onRetry={error ? refetch : undefined} />
      {data?.notifications.length === 0 && (
        <Empty title="Nothing here yet">
          <p>Messages about your appointments and reports appear here.</p>
        </Empty>
      )}
      <ul className="rows">
        {(data?.notifications ?? []).map(({ id, type, title, body, readAt, createdAt }) => (
          <li key={id} className={readAt ? 'row' : 'row row-unread'}>
            <div className="row-main">
              <h2>
                {title}
                {!readAt && <span className="new-mark">New</span>}
              </h2>
              <p>{body}</p>
              <p className="small">
                {formatDate(createdAt)}, {formatTime(createdAt)}
              </p>
            </div>
            {LINKS[type] && (
              <Link to={LINKS[type][0]} className="button button-small">
                {LINKS[type][1]}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
