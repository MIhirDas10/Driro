import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { CancelAppointment } from '../components/CancelAppointment.jsx';
import { Empty, ErrorNotice, Loading, Status } from '../components/Feedback.jsx';
import { NewTimes } from '../components/NewTimes.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { api } from '../lib/api.js';
import { dhakaDate, formatDate, formatTime, serial } from '../lib/format.js';

const ACTIVE = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'];
const isUpcoming = ({ status, startsAt }) =>
  ACTIVE.includes(status) && dhakaDate(startsAt) >= dhakaDate();

// Looks like the paper serial slip people already know.
function SerialSlip({ appointment }) {
  const { id, status, startsAt, doctor, branch, sessionId } = appointment;
  const isToday = dhakaDate(startsAt) === dhakaDate();
  return (
    <li className="slip">
      <div className="slip-serial">
        <span>Serial</span>
        <strong>{serial(appointment.serial)}</strong>
      </div>
      <div className="slip-body">
        <Status value={status} label={status === 'BOOKED' ? 'Booked' : undefined} />
        <h3>{doctor.fullName}</h3>
        <p>
          {formatDate(startsAt)}, <strong>{formatTime(startsAt)}</strong>
        </p>
        <p>{branch.name}</p>
        <div className="slip-actions">
          {isToday && (
            <Link to={`/queue/${sessionId}`} className="button button-small button-primary">
              Follow the queue
            </Link>
          )}
          {status === 'BOOKED' && <CancelAppointment id={id} serialNumber={appointment.serial} />}
        </div>
      </div>
    </li>
  );
}

export function AppointmentsPage() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['appointments'],
    queryFn: async () => (await api('/appointments')).appointments,
    refetchInterval: 60_000,
  });
  const upcoming = (data ?? [])
    .filter(isUpcoming)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const displaced = (data ?? []).filter((appointment) => appointment.needsNewTime);
  const past = (data ?? []).filter(
    (appointment) => !isUpcoming(appointment) && !appointment.needsNewTime,
  );

  return (
    <>
      <PageHeader
        title="My appointments"
        actions={
          <Link to="/" className="button button-primary">
            Book an appointment
          </Link>
        }
      />
      {isPending && <Loading />}
      <ErrorNotice error={error} onRetry={refetch} />
      {displaced.map((appointment) => (
        <section key={appointment.id} className="panel displaced">
          <h2>{appointment.doctor.fullName} is not available. Choose a new time.</h2>
          <p>
            Your visit on {formatDate(appointment.startsAt)} at {formatTime(appointment.startsAt)}{' '}
            is cancelled. Reason: {appointment.cancelReason}
          </p>
          <NewTimes appointmentId={appointment.id} />
        </section>
      ))}
      {data && upcoming.length === 0 && displaced.length === 0 && (
        <Empty title="Nothing booked yet">
          <p>Find a doctor and choose a time that suits you.</p>
        </Empty>
      )}
      <ul className="slips">
        {upcoming.map((appointment) => (
          <SerialSlip key={appointment.id} appointment={appointment} />
        ))}
      </ul>
      {past.length > 0 && (
        <section>
          <h2 className="section-title">Earlier</h2>
          <ul className="rows">
            {past.map((appointment) => (
              <li key={appointment.id} className="row">
                <div className="row-main">
                  <h3>{appointment.doctor.fullName}</h3>
                  <p>
                    {formatDate(appointment.startsAt)}, {formatTime(appointment.startsAt)},{' '}
                    {appointment.branch.name}
                  </p>
                </div>
                <Status
                  value={appointment.status}
                  label={appointment.status === 'BOOKED' ? 'Not attended' : undefined}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
