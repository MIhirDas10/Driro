import { dhakaDate } from '../lib/format.js';
import { Field } from './Field.jsx';

export function PatientFields({ errors }) {
  return (
    <>
      <Field
        label="Full name"
        name="fullName"
        autoComplete="name"
        required
        error={errors.fullName}
      />
      <Field
        label="Mobile number"
        name="phone"
        type="tel"
        autoComplete="tel"
        placeholder="01XXXXXXXXX"
        required
        error={errors.phone}
      />
      <div className="field-pair">
        <Field
          label="Date of birth"
          name="dateOfBirth"
          type="date"
          min="1900-01-01"
          max={dhakaDate()}
          autoComplete="bday"
          required
          error={errors.dateOfBirth}
        />
        <Field
          label="Gender"
          name="gender"
          as="select"
          defaultValue=""
          required
          error={errors.gender}
        >
          <option value="" disabled>
            Choose
          </option>
          <option value="FEMALE">Female</option>
          <option value="MALE">Male</option>
          <option value="OTHER">Other</option>
        </Field>
      </div>
    </>
  );
}
