import { useQuery } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Avatar } from '../components/Avatar.jsx';
import { Empty, ErrorNotice, Loading, Status } from '../components/Feedback.jsx';
import { NewTimes } from '../components/NewTimes.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { RecentMessages } from '../components/RecentMessages.jsx';
import { VisitCard } from '../components/VisitCard.jsx';
import { api } from '../lib/api.js';
import { dhakaDate, formatDate, formatTime, serial } from '../lib/format.js';

const ACTIVE = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'];
const groupOf = ({ status, startsAt, needsNewTime }) => {
  if (needsNewTime) return 'displaced';
  if (status === 'CANCELLED') return 'cancelled';
  return ACTIVE.includes(status) && dhakaDate(startsAt) >= dhakaDate() ? 'upcoming' : 'past';
};

const TABS = [
  ['upcoming', 'Upcoming', 'Nothing booked yet'],
  ['past', 'Past', 'No past visits'],
  ['cancelled', 'Cancelled', 'No cancelled visits'],
];

function JustBooked({ appointment }) {
  const { doctor, branch, startsAt } = appointment;
  const isToday = dhakaDate(startsAt) === dhakaDate();
  return (
    <section className="booked" role="status">
      <CircleCheck size={28} aria-hidden="true" />
      <div>
        <h2>Your visit is booked. Your serial is {serial(appointment.serial)}.</h2>
        <p>
          {doctor.fullName}, {formatDate(startsAt)} at {formatTime(startsAt)}, {branch.name}.
        </p>
        <p>
          Check in at reception when you arrive.{' '}
          {isToday
            ? 'You can follow the queue from here until then.'
            : 'On the day, you can follow the queue from this page.'}
        </p>
      </div>
    </section>
  );
}

function DisplacedVisit({ appointment }) {
  const { id, doctor, startsAt, cancelReason } = appointment;
  return (
    <section className="panel displaced">
      <div className="displaced-head">
        <CircleAlert size={24} aria-hidden="true" />
        <div>
          <h2>{doctor.fullName} is not available. Choose a new time.</h2>
          <p>
            Your visit on {formatDate(startsAt)} at {formatTime(startsAt)} is cancelled. Reason:{' '}
            {cancelReason}
          </p>
        </div>
      </div>
      <NewTimes appointmentId={id} />
    </section>
  );
}

function EarlierVisit({ appointment }) {
  const { doctor, branch, startsAt, status } = appointment;
  return (
    <li className="row">
      <div className="row-main person">
        <Avatar name={doctor.fullName} photo={doctor.photoUrl} />
        <div>
          <h2>{doctor.fullName}</h2>
          <p>
            {formatDate(startsAt)}, {formatTime(startsAt)}, {branch.name}
          </p>
        </div>
      </div>
      <Status value={status} label={status === 'BOOKED' ? 'Not attended' : undefined} />
      <Link to={`/?name=${encodeURIComponent(doctor.fullName)}`} className="button button-small">
        Book again
      </Link>
    </li>
  );
}

export function AppointmentsPage() {
  const [tab, setTab] = useState('upcoming');
  const { state } = useLocation();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['appointments'],
    queryFn: async () => (await api('/appointments')).appointments,
    refetchInterval: 60_000,
  });
  const inGroup = (name) => (data ?? []).filter((appointment) => groupOf(appointment) === name);
  const upcoming = inGroup('upcoming').sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const justBooked = upcoming.find(({ id }) => id === state?.bookedId);
  const shown = tab === 'upcoming' ? upcoming : inGroup(tab);
  const emptyTitle = TABS.find(([name]) => name === tab)[2];

  return (
    <>
      <PageHeader
        title="My appointments"
        actions={
          <Link to="/" className="button">
            <Plus size={19} aria-hidden="true" />
            Book appointment
          </Link>
        }
      />
      <ErrorNotice error={error} onRetry={refetch} />
      {justBooked && <JustBooked appointment={justBooked} />}
      {inGroup('displaced').map((appointment) => (
        <DisplacedVisit key={appointment.id} appointment={appointment} />
      ))}
      <div className="with-aside">
        <div>
          <div className="tabs" role="group" aria-label="Show appointments">
            {TABS.map(([name, label]) => (
              <button
                key={name}
                type="button"
                aria-pressed={name === tab}
                onClick={() => setTab(name)}
              >
                {label}
              </button>
            ))}
          </div>
          {isPending && <Loading />}
          {data && shown.length === 0 && (
            <Empty title={emptyTitle}>
              {tab === 'upcoming' && <p>Find a doctor and choose a time that suits you.</p>}
            </Empty>
          )}
          {tab === 'upcoming' ? (
            <ul className="visits">
              {shown.map((appointment) => (
                <VisitCard key={appointment.id} appointment={appointment} />
              ))}
            </ul>
          ) : (
            <ul className="rows">
              {shown.map((appointment) => (
                <EarlierVisit key={appointment.id} appointment={appointment} />
              ))}
            </ul>
          )}
        </div>
        <RecentMessages />
      </div>
    </>
  );
}
