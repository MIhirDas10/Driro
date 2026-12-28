import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { post } from '../lib/api.js';
import { serial } from '../lib/format.js';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { Field } from './Field.jsx';

export function CancelAppointment({ id, serialNumber, askReason = false }) {
  const [isOpen, setIsOpen] = useState(false);
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: ({ reason }) => post(`/appointments/${id}/cancel`, reason ? { reason } : {}),
    onSuccess: () => {
      setIsOpen(false);
      return Promise.all(
        ['appointments', 'queue', 'session', 'sessions', 'day'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  const open = () => {
    cancel.reset();
    setIsOpen(true);
  };

  return (
    <>
      <button type="button" className="button button-small button-quiet" onClick={open}>
        Cancel
      </button>
      {isOpen && (
        <ConfirmDialog
          title={`Cancel serial ${serial(serialNumber)}?`}
          confirmLabel="Cancel appointment"
          isPending={cancel.isPending}
          error={cancel.error}
          onConfirm={cancel.mutate}
          onClose={() => setIsOpen(false)}
        >
          <p>The slot becomes free for someone else straight away.</p>
          {askReason && (
            <Field
              label="Reason (the patient will see this)"
              name="reason"
              required
              minLength={3}
              maxLength={300}
              error={cancel.error?.fields?.reason}
            />
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
