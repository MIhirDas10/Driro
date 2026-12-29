import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { post } from '../lib/api.js';
import { useMe } from '../lib/auth.js';
import { dhakaDate, formatTime, plural, serial } from '../lib/format.js';
import { CancelAppointment } from './CancelAppointment.jsx';
import { CancelSession } from './CancelSession.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { Empty, ErrorNotice, Status } from './Feedback.jsx';
import { OrderTest } from './OrderTest.jsx';
import { BoardCell, QueueBoard } from './QueueBoard.jsx';

// Every queue action answers with the new queue, so the screen updates at once.
function useQueueAction(sessionId, mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: ({ queue }) => queryClient.setQueryData(['queue', sessionId], queue),
    onError: () => queryClient.invalidateQueries({ queryKey: ['queue', sessionId] }),
  });
}

function DoctorControls({ queue }) {
  const { session, currentAppointmentId, patients, waitingCount } = queue;
  const [isFinishing, setIsFinishing] = useState(false);
  const next = useQueueAction(session.id, (outcome) =>
    post(`/queue/${session.id}/call-next`, { currentAppointmentId, outcome }),
  );
  const finish = useQueueAction(session.id, () => post(`/queue/${session.id}/finish`));
  const current = patients.find((item) => item.appointmentId === currentAppointmentId);
  const isBusy = next.isPending || finish.isPending;
  const mainLabel = current
    ? waitingCount > 0
      ? 'Finish visit and call next'
      : 'Finish visit'
    : 'Call next patient';

  return (
    <section className="panel controls" aria-label="Doctor controls">
      <div>
        {current ? (
          <>
            <h2>{current.patient.fullName}</h2>
            <p>
              Serial {serial(current.serial)}, called at {formatTime(current.calledAt)}
            </p>
          </>
        ) : (
          <>
            <h2>Nobody is with you</h2>
            <p>
              {waitingCount > 0
                ? 'Call the next patient when you are ready.'
                : 'No one is waiting.'}
            </p>
          </>
        )}
      </div>
      <div className="controls-actions">
        <button
          type="button"
          className="button button-primary"
          disabled={isBusy || (!current && waitingCount === 0)}
          onClick={() => next.mutate('COMPLETED')}
        >
          {next.isPending ? 'Please wait' : mainLabel}
        </button>
        {current ? (
          <button
            type="button"
            className="button"
            disabled={isBusy}
            onClick={() => next.mutate('NO_SHOW')}
          >
            Patient is not here
          </button>
        ) : (
          <button
            type="button"
            className="button"
            disabled={isBusy || waitingCount > 0}
            onClick={() => setIsFinishing(true)}
          >
            Finish session
          </button>
        )}
      </div>
      <ErrorNotice error={next.error} />
      {isFinishing && (
        <ConfirmDialog
          title="Finish this session?"
          confirmLabel="Finish session"
          isPending={finish.isPending}
          error={finish.error}
          onConfirm={() => finish.mutate(undefined, { onSuccess: () => setIsFinishing(false) })}
          onClose={() => setIsFinishing(false)}
        >
          <p>People who have not arrived are marked as missed. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function QueueRow({ item, sessionId, canManage, isDoctor, isToday }) {
  const checkIn = useQueueAction(sessionId, () =>
    post(`/appointments/${item.appointmentId}/check-in`),
  );
  const { status, patient } = item;
  return (
    <li className={`queue-row queue-row-${status.toLowerCase()}`}>
      <strong className="queue-serial">{serial(item.serial)}</strong>
      <div className="row-main">
        <h3>{patient.fullName}</h3>
        <p>
          {patient.patientNumber}, {patient.phone}
        </p>
        <ErrorNotice error={checkIn.error} />
      </div>
      <p className="row-time">{formatTime(item.slotStartsAt)}</p>
      <Status value={status} />
      {isDoctor && ['IN_CONSULTATION', 'COMPLETED'].includes(status) && (
        <div className="row-actions">
          <OrderTest appointmentId={item.appointmentId} patientName={patient.fullName} />
        </div>
      )}
      {canManage && (
        <div className="row-actions">
          {isToday && ['BOOKED', 'NO_SHOW'].includes(status) && (
            <button
              type="button"
              className="button button-small button-primary"
              disabled={checkIn.isPending}
              onClick={() => checkIn.mutate()}
            >
              Check in
            </button>
          )}
          {['BOOKED', 'CHECKED_IN'].includes(status) && (
            <CancelAppointment id={item.appointmentId} serialNumber={item.serial} askReason />
          )}
        </div>
      )}
    </li>
  );
}

export function StaffQueue({ queue }) {
  const { data: user } = useMe();
  const { session, patients } = queue;
  const { state } = useLocation();
  const justBooked = patients.find((item) => item.appointmentId === state?.bookedId);
  const isActive = ['OPEN', 'RUNNING'].includes(session.status);
  const isToday = dhakaDate(session.startsAt) === dhakaDate();
  const isReception = user?.role === 'RECEPTIONIST';
  const countOf = (...statuses) => patients.filter((item) => statuses.includes(item.status)).length;
  const needNewTime = patients.filter((item) => item.needsNewTime).length;

  return (
    <>
      {justBooked && (
        <p className="notice notice-success" role="status">
          {justBooked.patient.fullName} is booked for {formatTime(justBooked.slotStartsAt)}, serial{' '}
          {serial(justBooked.serial)}.
        </p>
      )}
      <QueueBoard nowServing={queue.nowServing}>
        <BoardCell label="Waiting">{queue.waitingCount}</BoardCell>
        <BoardCell label="Not arrived">{countOf('BOOKED')}</BoardCell>
        <BoardCell label="Seen">{countOf('COMPLETED')}</BoardCell>
      </QueueBoard>

      {session.status === 'FINISHED' && <p className="notice">This session is finished.</p>}
      {session.status === 'CANCELLED' && (
        <div className="notice">
          <p>
            This session is cancelled.{' '}
            {needNewTime > 0
              ? `${plural(needNewTime, 'patient')} still without a new time.`
              : 'Nobody is waiting for a new time.'}{' '}
            Reason: {session.cancelReason}
          </p>
          {needNewTime > 0 && user?.role !== 'DOCTOR' && (
            <Link to="/follow-ups" className="button button-small">
              Open follow-ups
            </Link>
          )}
        </div>
      )}
      {isActive && !isToday && (
        <p className="notice">Check-in and calling open on the day of the session.</p>
      )}
      {user?.role === 'DOCTOR' && isActive && isToday && <DoctorControls queue={queue} />}

      <div className="section-head">
        <h2 className="section-title">Patients</h2>
        {isActive && (
          <div className="row-actions">
            <CancelSession
              sessionId={session.id}
              affectedCount={countOf('BOOKED', 'CHECKED_IN', 'IN_CONSULTATION')}
            />
            {isReception && (
              <Link to={`/sessions/${session.id}`} className="button button-small">
                Book a patient
              </Link>
            )}
          </div>
        )}
      </div>
      {patients.length === 0 ? (
        <Empty title="No bookings yet" />
      ) : (
        <ul className="rows">
          {patients.map((item) => (
            <QueueRow
              key={item.appointmentId}
              item={item}
              sessionId={session.id}
              canManage={isReception && isActive}
              isDoctor={user?.role === 'DOCTOR'}
              isToday={isToday}
            />
          ))}
        </ul>
      )}
    </>
  );
}
