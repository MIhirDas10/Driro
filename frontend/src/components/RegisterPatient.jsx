import { useMutation, useQueryClient } from '@tanstack/react-query';
import { post } from '../lib/api.js';
import { ErrorNotice } from './Feedback.jsx';
import { PatientFields } from './PatientFields.jsx';

export function RegisterPatient({ onRegistered, onClose }) {
  const queryClient = useQueryClient();
  const register = useMutation({
    mutationFn: ({ details }) => post('/patients', details),
    onSuccess: ({ patient }, { form }) => {
      form.reset();
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      onRegistered?.(patient);
    },
  });
  const saved = register.data?.patient;

  return (
    <form
      className="panel form"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        register.mutate({ form, details: Object.fromEntries(new FormData(form)) });
      }}
    >
      <h2>Register a walk-in patient</h2>
      <p>
        {onClose
          ? 'They are chosen for this booking as soon as you save.'
          : 'Search first. A patient of any branch is already in the list.'}
      </p>
      <ErrorNotice error={register.error} />
      {saved && (
        <p className="notice notice-success" role="status">
          {saved.fullName} is registered as {saved.patientNumber}.
        </p>
      )}
      <PatientFields errors={register.error?.fields ?? {}} />
      <button className="button button-primary" disabled={register.isPending}>
        {register.isPending ? 'Registering' : 'Register patient'}
      </button>
      {onClose && (
        <button type="button" className="button" onClick={onClose}>
          Back to search
        </button>
      )}
    </form>
  );
}
