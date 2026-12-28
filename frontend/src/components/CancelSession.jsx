import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { post } from '../lib/api.js';
import { plural } from '../lib/format.js';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { Field } from './Field.jsx';

export function CancelSession({ sessionId, affectedCount }) {
  const [isOpen, setIsOpen] = useState(false);
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: ({ reason }) => post(`/sessions/${sessionId}/cancel`, { reason }),
    onSuccess: () => {
      setIsOpen(false);
      return queryClient.invalidateQueries();
    },
  });

  return (
    <>
      <button
        type="button"
        className="button button-small button-quiet"
        onClick={() => {
          cancel.reset();
          setIsOpen(true);
        }}
      >
        Cancel session
      </button>
      {isOpen && (
        <ConfirmDialog
          title="Cancel this whole session?"
          confirmLabel="Cancel session"
          isPending={cancel.isPending}
          error={cancel.error}
          onConfirm={cancel.mutate}
          onClose={() => setIsOpen(false)}
        >
          <p>
            {affectedCount === 0
              ? 'Nobody is waiting to be seen.'
              : `${plural(affectedCount, 'patient')} will be told straight away and offered new times. Anyone without an account goes on reception’s call list.`}{' '}
            This cannot be undone.
          </p>
          <Field
            label="Reason (patients will see this)"
            name="reason"
            required
            minLength={3}
            maxLength={300}
            error={cancel.error?.fields?.reason}
          />
        </ConfirmDialog>
      )}
    </>
  );
}
