import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { Avatar } from '../components/Avatar.jsx';
import { Empty, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { Field } from '../components/Field.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PatientFields } from '../components/PatientFields.jsx';
import { api, post, withQuery } from '../lib/api.js';
import { useMe } from '../lib/auth.js';

function RegisterPatient() {
  const queryClient = useQueryClient();
  const register = useMutation({
    mutationFn: ({ details }) => post('/patients', details),
    onSuccess: (data, { form }) => {
      form.reset();
      return queryClient.invalidateQueries({ queryKey: ['patients'] });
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
      <p>Search first. A patient of any branch is already in the list.</p>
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
    </form>
  );
}

export function PatientsPage() {
  const { data: user } = useMe();
  const [text, setText] = useState('');
  const search = useDeferredValue(text.trim());
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['patients', search],
    queryFn: async () => (await api(withQuery('/patients', { search }))).patients,
    placeholderData: keepPreviousData,
  });
  const isReception = user?.role === 'RECEPTIONIST';

  return (
    <>
      <PageHeader title={user?.role === 'DOCTOR' ? 'My patients' : 'Patients'}>
        <p>
          {user?.role === 'DOCTOR'
            ? 'People who booked with you or have a test you ordered.'
            : 'One record per person, shared by every branch.'}
        </p>
      </PageHeader>
      <div className={isReception ? 'columns' : undefined}>
        <section aria-label="Patient list">
          <Field
            label="Search"
            type="search"
            placeholder="Name, phone or patient number"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {isPending && <Loading />}
          <ErrorNotice error={error} onRetry={refetch} />
          {data?.length === 0 && <Empty title="No patients found" />}
          <ul className="rows">
            {(data ?? []).map((patient) => (
              <li key={patient.id} className="row">
                <div className="row-main person">
                  <Avatar name={patient.fullName} />
                  <div>
                    <h3>{patient.fullName}</h3>
                    <p>
                      {patient.patientNumber}, {patient.phone}
                    </p>
                  </div>
                </div>
                <p className="small">{patient.hasLogin ? 'Has an account' : 'Walk-in'}</p>
              </li>
            ))}
          </ul>
        </section>
        {isReception && <RegisterPatient />}
      </div>
    </>
  );
}
