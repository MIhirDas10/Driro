import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Clock, MapPin } from 'lucide-react';
import { Link } from 'react-router';
import { dhakaDate, formatDate, formatTime, serial } from '../lib/format.js';
import { queueQuery } from '../lib/useLiveQueue.js';
import { Avatar } from './Avatar.jsx';
import { CancelAppointment } from './CancelAppointment.jsx';
import { Status } from './Feedback.jsx';

const REFRESH_MS = 20_000;

function QueueStrip({ sessionId, mySerial }) {
  const { data: queue } = useQuery({ ...queueQuery(sessionId), refetchInterval: REFRESH_MS });
  return (
    <div className="strip">
      <p className="strip-live">
        <span className="dot" />
        Queue today
      </p>
      <div>
        <span>Your serial</span>
        <strong>{serial(mySerial)}</strong>
      </div>
      <div>
        <span>Now serving</span>
        <strong>{queue?.nowServing ? serial(queue.nowServing) : '--'}</strong>
      </div>
      {queue?.mine?.patientsAhead != null && (
        <div>
          <span>Ahead of you</span>
          <strong>{queue.mine.patientsAhead}</strong>
        </div>
      )}
    </div>
  );
}

export function VisitCard({ appointment }) {
  const { id, status, startsAt, doctor, branch, sessionId } = appointment;
  const isToday = dhakaDate(startsAt) === dhakaDate();
  return (
    <li className="panel visit">
      <div className="visit-head">
        <div className="person">
          <Avatar name={doctor.fullName} photo={doctor.photoUrl} size="large" />
          <div>
            <h2>{doctor.fullName}</h2>
            <p>{doctor.speciality}</p>
          </div>
        </div>
        <Status
          value={status === 'BOOKED' ? 'CONFIRMED' : status}
          label={status === 'BOOKED' ? 'Booked' : undefined}
        />
      </div>
      <ul className="facts">
        <li>
          <CalendarDays size={19} aria-hidden="true" />
          {formatDate(startsAt)}
        </li>
        <li>
          <Clock size={19} aria-hidden="true" />
          {formatTime(startsAt)}, serial {serial(appointment.serial)}
        </li>
        <li>
          <MapPin size={19} aria-hidden="true" />
          {branch.name}
        </li>
      </ul>
      {isToday && <QueueStrip sessionId={sessionId} mySerial={appointment.serial} />}
      {(isToday || status === 'BOOKED') && (
        <div className="visit-actions">
          {isToday && (
            <Link to={`/queue/${sessionId}`} className="button button-primary">
              Follow the queue
            </Link>
          )}
          {status === 'BOOKED' && <CancelAppointment id={id} serialNumber={appointment.serial} />}
        </div>
      )}
    </li>
  );
}
