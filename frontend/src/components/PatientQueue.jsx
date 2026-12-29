import { useEffect } from 'react';
import { Link } from 'react-router';
import { dhakaDate, formatTime, plural, serial } from '../lib/format.js';
import { BoardCell, QueueBoard } from './QueueBoard.jsx';

function adviceFor({ session, mine }) {
  if (session.status === 'CANCELLED') {
    return ['This session is cancelled', `Reason: ${session.cancelReason}`, true];
  }
  switch (mine.status) {
    case 'IN_CONSULTATION':
      return ['It is your turn', 'Please go to the doctor now.', true];
    case 'COMPLETED':
      return ['Your visit is finished', 'Any test results will appear in My reports.'];
    case 'NO_SHOW':
      return session.status === 'FINISHED'
        ? ['You missed this session', 'Please book another time.']
        : [
            'You were called while away',
            'Tell reception you are here. You will keep your serial.',
            true,
          ];
    case 'CHECKED_IN':
      return mine.patientsAhead === 0
        ? ['You are next', 'Please stay close to the doctor’s room.', true]
        : [
            `${plural(mine.patientsAhead, 'person')} ahead of you`.replace('persons', 'people'),
            'You are checked in.',
          ];
    default:
      return dhakaDate(session.startsAt) === dhakaDate()
        ? [
            'Check in at reception when you arrive',
            'The doctor only calls people who have checked in.',
          ]
        : ['This session is on another day', 'You can follow the queue here on the day.'];
  }
}

export function PatientQueue({ queue }) {
  const { mine } = queue;
  const [title, text, isUrgent] = adviceFor(queue);
  const { fullName } = queue.session.doctor;

  // Also seen by someone who is looking at another browser tab.
  useEffect(() => {
    document.title = `${isUrgent ? title : fullName} | Driro`;
  }, [title, isUrgent, fullName]);

  return (
    <>
      <QueueBoard nowServing={queue.nowServing}>
        <BoardCell label="Your serial">{serial(mine.serial)}</BoardCell>
        {mine.patientsAhead !== null && (
          <>
            <BoardCell label="Ahead of you">{mine.patientsAhead}</BoardCell>
            <BoardCell label="Expected around">{formatTime(mine.estimatedCallAt)}</BoardCell>
          </>
        )}
      </QueueBoard>
      <section className={isUrgent ? 'advice advice-urgent' : 'advice'} aria-live="assertive">
        <h2>{title}</h2>
        <p>{text}</p>
        {queue.session.status === 'CANCELLED' && (
          <Link to="/appointments" className="button">
            Choose a new time
          </Link>
        )}
      </section>
      {mine.patientsAhead !== null && (
        <p className="small">
          The expected time follows the doctor’s real pace, so it can move earlier or later.
        </p>
      )}
    </>
  );
}
