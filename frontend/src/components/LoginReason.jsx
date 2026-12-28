// Tells a visitor why they were asked to log in or sign up.
export function LoginReason({ state }) {
  if (!state?.from) return null;
  if (!state.booking) return <p className="notice">Please log in to open that page.</p>;
  const { doctorName, day, time } = state.booking;
  return (
    <div className="notice">
      <p>
        <strong>One step left to book your visit</strong>
        <br />
        {doctorName}, {day} at {time}. You can confirm it right after this.
      </p>
    </div>
  );
}
