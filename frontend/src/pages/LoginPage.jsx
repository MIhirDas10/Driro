import { useRef } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { ErrorNotice } from '../components/Feedback.jsx';
import { Field } from '../components/Field.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { homeFor, useMe, useStartSession } from '../lib/auth.js';

const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD;
const DEMO_ACCOUNTS = [
  ['Patient', 'patient1@clinic.test'],
  ['Reception', 'reception.dhanmondi@clinic.test'],
  ['Doctor', 'doctor.nahar@clinic.test'],
  ['Laboratory', 'lab.dhanmondi@clinic.test'],
  ['Admin', 'admin@clinic.test'],
];

export function LoginPage() {
  const { data: user } = useMe();
  const location = useLocation();
  const login = useStartSession('/auth/login');
  const formRef = useRef(null);

  if (user) return <Navigate to={location.state?.from ?? homeFor(user)} replace />;

  const loginAsDemo = (email) => {
    formRef.current.elements.email.value = email;
    formRef.current.elements.password.value = DEMO_PASSWORD;
    login.mutate({ email, password: DEMO_PASSWORD });
  };

  return (
    <div className="narrow">
      <PageHeader title="Log in" />
      <form
        ref={formRef}
        className="panel form"
        onSubmit={(event) => {
          event.preventDefault();
          login.mutate(Object.fromEntries(new FormData(event.currentTarget)));
        }}
      >
        <ErrorNotice error={login.error} />
        <Field label="Email" name="email" type="email" autoComplete="username" required />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <button className="button button-primary" disabled={login.isPending}>
          {login.isPending ? 'Logging in' : 'Log in'}
        </button>
        <p>
          New patient?{' '}
          <Link to="/register" state={location.state}>
            Create an account
          </Link>
        </p>
      </form>

      {DEMO_PASSWORD && (
        <section className="demo" aria-labelledby="demo-title">
          <h2 id="demo-title">Try a demo account</h2>
          <div className="chips">
            {DEMO_ACCOUNTS.map(([label, email]) => (
              <button
                key={email}
                type="button"
                className="chip"
                disabled={login.isPending}
                onClick={() => loginAsDemo(email)}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
