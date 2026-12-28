import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { Link } from 'react-router';
import { api, withQuery } from '../lib/api.js';
import { ErrorNotice } from './Feedback.jsx';
import { Field } from './Field.jsx';

export function PatientPicker({ patient, onChange, error }) {
  const [text, setText] = useState('');
  const search = useDeferredValue(text.trim());
  const { data: patients = [], error: searchError } = useQuery({
    queryKey: ['patients', search],
    queryFn: async () => (await api(withQuery('/patients', { search }))).patients,
    enabled: !patient && search.length >= 2,
    placeholderData: keepPreviousData,
  });

  if (patient) {
    return (
      <div className="picked">
        <p>
          Booking for <strong>{patient.fullName}</strong> ({patient.patientNumber})
        </p>
        <button type="button" className="button button-small" onClick={() => onChange(null)}>
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="picker">
      <Field
        label="Which patient is this for?"
        type="search"
        placeholder="Name, phone or patient number"
        value={text}
        onChange={(event) => setText(event.target.value)}
        error={error}
      />
      <ErrorNotice error={searchError} />
      {search.length >= 2 && (
        <ul className="picker-results">
          {patients.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => onChange(item)}>
                <strong>{item.fullName}</strong> {item.patientNumber}, {item.phone}
              </button>
            </li>
          ))}
          <li className="picker-new">
            Not listed? <Link to="/patients">Register a new patient</Link>
          </li>
        </ul>
      )}
    </div>
  );
}
