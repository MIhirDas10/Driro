import { CalendarCheck, Clock, MapPin } from 'lucide-react';
import { Link } from 'react-router';
import { formatRange, formatTime, PLAIN_WORDS, plural } from '../lib/format.js';
import { Avatar } from './Avatar.jsx';

const FEW_SLOTS = 3;

function Visit({ session, doctorName }) {
  const { id, branch, startsAt, endsAt, freeSlotCount, nextFreeAt } = session;
  const isFew = freeSlotCount <= FEW_SLOTS;
  const details = (
    <>
      <span className="visit-option-time">
        <Clock size={18} aria-hidden="true" />
        {formatRange(startsAt, endsAt)}
      </span>
      <span className="visit-option-place">
        <MapPin size={18} aria-hidden="true" />
        {branch.name}
      </span>
    </>
  );
  if (freeSlotCount === 0) {
    return (
      <div className="visit-option visit-option-full">
        {details}
        <span className="visit-option-foot">No free times left</span>
      </div>
    );
  }
  return (
    <Link to={`/sessions/${id}`} className="visit-option">
      {details}
      <span className={isFew ? 'visit-option-place few' : 'visit-option-place'}>
        <CalendarCheck size={18} aria-hidden="true" />
        {isFew && 'Only '}
        {plural(freeSlotCount, 'free slot')}
      </span>
      <span className="visit-option-foot">
        {nextFreeAt && (
          <span>
            <small>Next free time</small>
            <strong>{formatTime(nextFreeAt)}</strong>
          </span>
        )}
        <span className="visit-option-book">
          Book<span className="visually-hidden"> with {doctorName}</span>
        </span>
      </span>
    </Link>
  );
}

export function DoctorCard({ doctor, sessions }) {
  const plainWords = PLAIN_WORDS[doctor.speciality];
  return (
    <li className="doctor-card">
      <div className="person">
        <Avatar name={doctor.fullName} photo={doctor.photoUrl} size="large" />
        <div>
          <h3>{doctor.fullName}</h3>
          <p className="speciality">
            {doctor.speciality}
            {plainWords && <span className="plain-words">{plainWords}</span>}
          </p>
          <p className="small">{doctor.qualifications}</p>
        </div>
      </div>
      <div className="visit-options">
        {sessions.map((session) => (
          <Visit key={session.id} session={session} doctorName={doctor.fullName} />
        ))}
      </div>
    </li>
  );
}
