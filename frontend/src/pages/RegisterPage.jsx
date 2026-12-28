import { Link, Navigate, useLocation } from 'react-router';
import { ErrorNotice } from '../components/Feedback.jsx';
import { Field } from '../components/Field.jsx';
import { LoginReason } from '../components/LoginReason.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PasswordField } from '../components/PasswordField.jsx';
import { PatientFields } from '../components/PatientFields.jsx';
import { homeFor, useMe, useStartSession } from '../lib/auth.js';

export function RegisterPage() {
  const { data: user } = useMe();
  const location = useLocation();
  const register = useStartSession('/auth/register');
  const errors = register.error?.fields ?? {};

  if (user) return <Navigate to={location.state?.from ?? homeFor(user)} replace />;

  return (
    <div className="narrow">
      <PageHeader title="Create an account">
        <p>It is free, takes about a minute and works at every branch.</p>
      </PageHeader>
      <LoginReason state={location.state} />
      <form
        className="panel form"
        onSubmit={(event) => {
          event.preventDefault();
          register.mutate(Object.fromEntries(new FormData(event.currentTarget)));
        }}
      >
        <ErrorNotice error={register.error} />
        <PatientFields errors={errors} />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          error={errors.email}
        />
        <PasswordField
          autoComplete="new-password"
          minLength={10}
          required
          hint="At least 10 characters."
          error={errors.password}
        />
        <button className="button button-primary" disabled={register.isPending}>
          {register.isPending ? 'Creating account' : 'Create account'}
        </button>
        <p>
          Already have an account?{' '}
          <Link to="/login" state={location.state}>
            Log in
          </Link>
        </p>
      </form>
    </div>
  );
}
