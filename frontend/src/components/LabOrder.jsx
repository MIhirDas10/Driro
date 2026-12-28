import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { post } from '../lib/api.js';
import { formatDate, formatTime } from '../lib/format.js';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { ErrorNotice, Status } from './Feedback.jsx';
import { Field } from './Field.jsx';

// What each role can do next. The API checks every step again.
const ACTIONS = {
  LAB_TECHNICIAN: {
    ORDERED: [{ step: 'collect', label: 'Mark as collected' }],
    SAMPLE_COLLECTED: [{ step: 'start', label: 'Start testing' }],
    TESTING: [{ step: 'submit', label: 'Enter result', dialog: 'submit' }],
  },
  DOCTOR: {
    AWAITING_APPROVAL: [
      { step: 'release', label: 'Approve and release', dialog: 'release' },
      { step: 'return', label: 'Send back', dialog: 'return' },
    ],
  },
};

function StepDialog({ order, action, run, onClose }) {
  const fields = run.error?.fields ?? {};
  const shared = {
    isPending: run.isPending,
    error: run.error,
    onConfirm: (input) => run.mutate({ step: action.step, input }),
    onClose,
  };
  if (action.dialog === 'submit') {
    return (
      <ConfirmDialog
        {...shared}
        tone="primary"
        title={`${order.testName} for ${order.patient.fullName}`}
        confirmLabel="Send for approval"
      >
        <p>Check that {order.patient.patientNumber} matches the label on the sample.</p>
        <Field
          as="textarea"
          rows={5}
          label="Result"
          name="result"
          required
          maxLength={5000}
          defaultValue={order.result ?? ''}
          error={fields.result}
        />
      </ConfirmDialog>
    );
  }
  if (action.dialog === 'return') {
    return (
      <ConfirmDialog
        {...shared}
        tone="primary"
        title="Send this result back?"
        confirmLabel="Send back"
      >
        <Field
          label="What should the laboratory check?"
          name="reason"
          required
          minLength={3}
          maxLength={300}
          error={fields.reason}
        />
      </ConfirmDialog>
    );
  }
  return (
    <ConfirmDialog
      {...shared}
      tone="primary"
      title={`Release this report to ${order.patient.fullName}?`}
      confirmLabel="Approve and release"
    >
      <p className="result">{order.result}</p>
      <p>The patient can read it straight away. A released report cannot be changed.</p>
    </ConfirmDialog>
  );
}

export function LabOrder({ order, role }) {
  const [openAction, setOpenAction] = useState(null);
  const queryClient = useQueryClient();
  const run = useMutation({
    mutationFn: ({ step, input }) =>
      post(`/lab-orders/${order.id}/${step}`, { version: order.version, ...input }),
    onSuccess: () => setOpenAction(null),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['lab-orders'] }),
  });
  const actions = ACTIONS[role]?.[order.status] ?? [];
  const isReleased = order.status === 'RELEASED';

  return (
    <li className="row">
      <div className="row-main">
        <h3>{order.testName}</h3>
        {role !== 'PATIENT' && (
          <p>
            {order.patient.fullName}, {order.patient.patientNumber}
          </p>
        )}
        <p className="small">
          {order.branch.name}, ordered by {order.orderedBy} on {formatDate(order.createdAt)}
        </p>
        {order.returnReason && (
          <p className="result result-returned">Sent back by the doctor: {order.returnReason}</p>
        )}
        {order.result && <p className="result">{order.result}</p>}
        {order.resultEnteredBy && role !== 'PATIENT' && (
          <p className="small">Result entered by {order.resultEnteredBy}</p>
        )}
        {isReleased && (
          <p className="small">
            Approved by {order.approvedBy} on {formatDate(order.releasedAt)},{' '}
            {formatTime(order.releasedAt)}
          </p>
        )}
        {!openAction && <ErrorNotice error={run.error} />}
      </div>
      <div className="row-status">
        <Status value={order.status} />
        {!isReleased && (
          <p className="small">
            Since {formatDate(order.statusSince)}, {formatTime(order.statusSince)}
          </p>
        )}
      </div>
      {actions.length > 0 && (
        <div className="row-actions">
          {actions.map((action, index) => (
            <button
              key={action.step}
              type="button"
              className={index === 0 ? 'button button-small button-primary' : 'button button-small'}
              disabled={run.isPending}
              onClick={() => {
                run.reset();
                if (action.dialog) setOpenAction(action);
                else run.mutate({ step: action.step });
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
      {openAction && (
        <StepDialog
          order={order}
          action={openAction}
          run={run}
          onClose={() => setOpenAction(null)}
        />
      )}
    </li>
  );
}
