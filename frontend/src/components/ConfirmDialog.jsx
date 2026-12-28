import { useEffect, useId, useRef } from 'react';
import { ErrorNotice } from './Feedback.jsx';

// Uses the browser's own dialog: it traps focus and closes with Escape.
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  tone = 'danger',
  isPending,
  error,
  onConfirm,
  onClose,
}) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!isPending) onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(Object.fromEntries(new FormData(event.currentTarget)));
        }}
      >
        <h2 id={titleId}>{title}</h2>
        {children}
        <ErrorNotice error={error} />
        <div className="dialog-actions">
          <button type="button" className="button" disabled={isPending} onClick={onClose}>
            Go back
          </button>
          <button type="submit" className={`button button-${tone}`} disabled={isPending}>
            {isPending ? 'Please wait' : confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
