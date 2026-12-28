import { useId } from 'react';

export function Field({ label, hint, error, as: Control = 'input', children, ...props }) {
  const id = useId();
  const message = error ?? hint;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <Control
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? `${id}-note` : undefined}
        {...props}
      >
        {children}
      </Control>
      {message && (
        <p id={`${id}-note`} className={error ? 'field-error' : 'field-hint'}>
          {message}
        </p>
      )}
    </div>
  );
}
