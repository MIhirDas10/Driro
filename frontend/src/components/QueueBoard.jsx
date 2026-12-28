import { serial } from '../lib/format.js';

// The "now serving" board from the waiting room, on every screen.
export function QueueBoard({ nowServing, children }) {
  return (
    <section className="board" aria-label="Queue">
      <div className="board-cell board-now" aria-live="polite">
        <span>Now serving</span>
        <strong key={nowServing}>{nowServing ? serial(nowServing) : '--'}</strong>
      </div>
      {children}
    </section>
  );
}

export function BoardCell({ label, children }) {
  return (
    <div className="board-cell">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}
