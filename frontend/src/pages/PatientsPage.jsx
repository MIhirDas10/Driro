import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { Avatar } from '../components/Avatar.jsx';
import { Empty, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { Field } from '../components/Field.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { RegisterPatient } from '../components/RegisterPatient.jsx';
import { api, withQuery } from '../lib/api.js';
import { useMe } from '../lib/auth.js';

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
