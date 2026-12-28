import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { Empty, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { Field } from '../components/Field.jsx';
import { NewTimes } from '../components/NewTimes.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { post } from '../lib/api.js';
import { useMe } from '../lib/auth.js';
import { formatDate, formatTime, serial } from '../lib/format.js';
import { useFollowUps } from '../lib/inbox.js';

function FollowUp({ item, canManage }) {
  const { appointmentId, patient, doctor, startsAt, hasAccount } = item;
  const [isChoosing, setIsChoosing] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const queryClient = useQueryClient();
  const close = useMutation({
    mutationFn: ({ note }) => post(`/follow-ups/${appointmentId}/close`, { note }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['follow-ups'] }),
  });

  return (
    <li>
      <div className="row">
        <div className="row-main">
          <h2>{patient.fullName}</h2>
          <p>
            {patient.patientNumber}, <a href={`tel:${patient.phone}`}>{patient.phone}</a>
          </p>
          <p>
            Lost serial {serial(item.serial)} with {doctor.fullName}, {formatDate(startsAt)},{' '}
            {formatTime(startsAt)}
          </p>
          <p>Reason: {item.reason}</p>
        </div>
        <span className={hasAccount ? 'status' : 'status status-in_consultation'}>
          {hasAccount ? 'Told in the app' : 'Needs a call'}
        </span>
        {canManage && (
          <div className="row-actions">
            <button
              type="button"
              className="button button-small button-primary"
              aria-expanded={isChoosing}
              onClick={() => setIsChoosing(!isChoosing)}
            >
              {isChoosing ? 'Hide times' : 'Find a new time'}
            </button>
            <button
              type="button"
              className="button button-small"
              onClick={() => {
                close.reset();
                setIsClosing(true);
              }}
            >
              Close
            </button>
          </div>
        )}
      </div>
      {isChoosing && (
        <div className="row-details">
          <NewTimes appointmentId={appointmentId} patientId={patient.id} />
        </div>
      )}
      {isClosing && (
        <ConfirmDialog
          title={`Close without a new time for ${patient.fullName}?`}
          confirmLabel="Close"
          isPending={close.isPending}
          error={close.error}
          onConfirm={close.mutate}
          onClose={() => setIsClosing(false)}
        >
          <Field
            label="What did the patient say?"
            name="note"
            required
            minLength={3}
            maxLength={300}
            error={close.error?.fields?.note}
          />
        </ConfirmDialog>
      )}
    </li>
  );
}

export function FollowUpsPage() {
  const { data: user } = useMe();
  const { data, isPending, error, refetch } = useFollowUps();
  return (
    <>
      <PageHeader title="Follow-ups">
        <p>Patients whose session was cancelled and who still need a new time.</p>
      </PageHeader>
      {isPending && <Loading />}
      <ErrorNotice error={error} onRetry={refetch} />
      {data?.length === 0 && (
        <Empty title="Everyone is taken care of">
          <p>When a session is cancelled, its patients appear here until they have a new time.</p>
        </Empty>
      )}
      <ul className="rows">
        {(data ?? []).map((item) => (
          <FollowUp
            key={item.appointmentId}
            item={item}
            canManage={user?.role === 'RECEPTIONIST'}
          />
        ))}
      </ul>
    </>
  );
}
