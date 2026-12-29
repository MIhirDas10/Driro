import { Bell, CalendarX, FileCheck } from 'lucide-react';
import { Link } from 'react-router';
import { formatDate, formatTime } from '../lib/format.js';
import { useMarkRead, useNotifications } from '../lib/inbox.js';

const SHOWN = 4;
// Where each message leads. The rest are about appointments.
const PAGES = { REPORT_RELEASED: '/lab' };
const LOOKS = {
  SESSION_CANCELLED: [CalendarX, 'is-bad'],
  APPOINTMENT_CANCELLED: [CalendarX, 'is-bad'],
  REPORT_RELEASED: [FileCheck, 'is-good'],
};

export function RecentMessages() {
  const { data } = useNotifications();
  const messages = data?.notifications ?? [];
  const unread = messages.filter((item) => !item.readAt);
  const markRead = useMarkRead();
  if (messages.length === 0) return null;

  return (
    <aside aria-labelledby="messages-title">
      <div className="section-head section-head-first">
        <h2 id="messages-title" className="section-title">
          Notifications
        </h2>
        {unread.length > 0 && (
          <button
            type="button"
            className="text-button"
            disabled={markRead.isPending}
            onClick={() => markRead.mutate(unread)}
          >
            Mark all as read
          </button>
        )}
      </div>
      <ul className="messages">
        {messages.slice(0, SHOWN).map(({ id, type, title, readAt, createdAt }) => {
          const [Icon, look] = LOOKS[type] ?? [Bell, ''];
          return (
            <li key={id} className={look}>
              <Icon size={21} aria-hidden="true" />
              <div>
                <p>
                  <Link to={PAGES[type] ?? '/appointments'}>
                    {readAt ? title : <strong>{title}</strong>}
                  </Link>
                  {!readAt && <span className="new-mark">New</span>}
                </p>
                <p className="small">
                  {formatDate(createdAt)}, {formatTime(createdAt)}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="messages-more">
        <Link to="/notifications">See all notifications</Link>
      </p>
    </aside>
  );
}
