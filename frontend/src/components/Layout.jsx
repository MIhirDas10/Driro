import { Bell } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import logo from '../assets/logo.webp';
import { slowRequests } from '../lib/api.js';
import { useLogout, useMe } from '../lib/auth.js';
import { ROLE_NAMES } from '../lib/format.js';
import { useFollowUps, useNotifications } from '../lib/inbox.js';
import { Avatar } from './Avatar.jsx';

const LINKS = {
  PATIENT: [
    ['/', 'Find a doctor'],
    ['/appointments', 'My appointments'],
    ['/lab', 'My reports'],
  ],
  RECEPTIONIST: [
    ['/today', 'Sessions'],
    ['/follow-ups', 'Follow-ups'],
    ['/', 'Book a slot'],
    ['/patients', 'Patients'],
    ['/lab', 'Lab progress'],
  ],
  DOCTOR: [
    ['/today', 'My sessions'],
    ['/patients', 'My patients'],
    ['/lab', 'Lab orders'],
  ],
  LAB_TECHNICIAN: [['/lab', 'Lab orders']],
  ADMIN: [
    ['/today', 'Sessions'],
    ['/follow-ups', 'Follow-ups'],
    ['/patients', 'Patients'],
    ['/lab', 'Lab progress'],
  ],
};

export function Layout() {
  const { data: user, isPending } = useMe();
  const notifications = useNotifications(user?.role === 'PATIENT');
  const followUps = useFollowUps(['RECEPTIONIST', 'ADMIN'].includes(user?.role));
  const unread = notifications.data?.unreadCount ?? 0;
  const badges = { '/follow-ups': followUps.data?.length };
  const logout = useLogout();
  const navigate = useNavigate();
  const isSlow = useSyncExternalStore(slowRequests.subscribe, slowRequests.isSlow);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand">
            <img src={logo} alt="" width="48" height="40" />
            Driro
          </Link>
          {user && (
            <nav aria-label="Main">
              {LINKS[user.role].map(([to, label]) => (
                <NavLink key={to} to={to} end>
                  {label}
                  {badges[to] > 0 && <span className="badge">{badges[to]}</span>}
                </NavLink>
              ))}
            </nav>
          )}
          <div className="account">
            {user && (
              <>
                {user.role === 'PATIENT' && (
                  <Link to="/notifications" className="icon-button">
                    <Bell size={22} aria-hidden="true" />
                    <span className="visually-hidden">Notifications</span>
                    {unread > 0 && <span className="badge">{unread}</span>}
                  </Link>
                )}
                <Avatar name={user.fullName} photo={user.photoUrl} size="small" />
                <span className="account-name">
                  {user.fullName}
                  <small>
                    {ROLE_NAMES[user.role]}
                    {user.branch && `, ${user.branch.name}`}
                  </small>
                </span>
                <button
                  type="button"
                  className="button button-small"
                  disabled={logout.isPending}
                  onClick={() => logout.mutate(undefined, { onSuccess: () => navigate('/login') })}
                >
                  Log out
                </button>
              </>
            )}
            {!user && !isPending && (
              <>
                <Link to="/login" className="button button-small button-plain">
                  Log in
                </Link>
                <Link to="/register" className="button button-small button-primary">
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      {isSlow && (
        <p className="waking" role="status">
          The server is waking up. The first visit can take up to a minute.
        </p>
      )}
      <main id="main">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="footer-inner">
          <p>Driro is a demonstration. All people and medical data are fictional.</p>
          <a href="/api/docs">API documentation</a>
        </div>
      </footer>
    </>
  );
}
