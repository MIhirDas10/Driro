import { CalendarDays, FlaskConical, ShieldCheck, Stethoscope, UserRound } from 'lucide-react';
import { useRef } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { ErrorNotice } from '../components/Feedback.jsx';
import { Field } from '../components/Field.jsx';
import { LoginReason } from '../components/LoginReason.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PasswordField } from '../components/PasswordField.jsx';
import { homeFor, useMe, useStartSession } from '../lib/auth.js';

const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD;
const DEMO_ACCOUNTS = [
  ['Patient', 'Book a slot and follow the queue', 'patient1@clinic.test', UserRound],
  ['Reception', 'Check patients in', 'reception.dhanmondi@clinic.test', CalendarDays],
  ['Doctor', 'Call patients and approve reports', 'doctor.nahar@clinic.test', Stethoscope],
  ['Laboratory', 'Process samples and results', 'lab.dhanmondi@clinic.test', FlaskConical],
  ['Admin', 'See every branch', 'admin@clinic.test', ShieldCheck],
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
    <div className={DEMO_PASSWORD ? 'login' : 'narrow'}>
      <div>
        <PageHeader title="Log in" />
        <LoginReason state={location.state} />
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
          <PasswordField autoComplete="current-password" required />
          <button className="button button-primary" disabled={login.isPending}>
            {login.isPending ? 'Logging in' : 'Log in'}
          </button>
          <p className="form-or">New to Driro?</p>
          <Link to="/register" state={location.state} className="button">
            Create a free account
          </Link>
        </form>
      </div>
      {DEMO_PASSWORD && (
        <section className="demo" aria-labelledby="demo-title">
          <h2 id="demo-title">Try a demo account</h2>
          <p>One click logs you in. All data is fictional.</p>
          <ul className="demo-list">
            {DEMO_ACCOUNTS.map(([label, text, email, Icon]) => (
              <li key={email}>
                <button
                  type="button"
                  className="demo-account"
                  disabled={login.isPending}
                  onClick={() => loginAsDemo(email)}
                >
                  <Icon size={24} aria-hidden="true" />
                  <span>
                    <strong>{label}</strong>
                    <small>{text}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
