import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { post } from '../lib/api.js';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { Field } from './Field.jsx';

const COMMON_TESTS = [
  'Blood Glucose',
  'Complete Blood Count',
  'Creatinine',
  'Lipid Profile',
  'Liver Function Test',
  'Thyroid Profile',
  'Urine Routine',
];

export function OrderTest({ appointmentId, patientName }) {
  const [isOpen, setIsOpen] = useState(false);
  const listId = useId();
  const queryClient = useQueryClient();
  const order = useMutation({
    mutationFn: ({ testName }) => post('/lab-orders', { appointmentId, testName }),
    onSuccess: () => {
      setIsOpen(false);
      return queryClient.invalidateQueries({ queryKey: ['lab-orders'] });
    },
  });

  return (
    <>
      <button
        type="button"
        className="button button-small"
        onClick={() => {
          order.reset();
          setIsOpen(true);
        }}
      >
        Order a test
      </button>
      {order.isSuccess && (
        <p className="small" role="status">
          {order.data.labOrder.testName} ordered
        </p>
      )}
      {isOpen && (
        <ConfirmDialog
          tone="primary"
          title={`Order a test for ${patientName}`}
          confirmLabel="Order test"
          isPending={order.isPending}
          error={order.error}
          onConfirm={order.mutate}
          onClose={() => setIsOpen(false)}
        >
          <Field
            label="Test"
            name="testName"
            list={listId}
            placeholder="Choose or type a test"
            autoComplete="off"
            required
            minLength={2}
            maxLength={100}
            error={order.error?.fields?.testName}
          />
          <datalist id={listId}>
            {COMMON_TESTS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </ConfirmDialog>
      )}
    </>
  );
}
