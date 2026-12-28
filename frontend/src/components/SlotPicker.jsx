import { dhakaHour, formatTime, serial } from '../lib/format.js';

const PARTS_OF_DAY = [
  ['Morning', 0, 12],
  ['Afternoon', 12, 17],
  ['Evening', 17, 24],
];

export function SlotPicker({ slots, chosenNumber, disabled, onChoose }) {
  return PARTS_OF_DAY.map(([title, from, to]) => {
    const inPart = slots.filter(({ startsAt }) => {
      const hour = dhakaHour(startsAt);
      return hour >= from && hour < to;
    });
    if (inPart.length === 0) return null;
    return (
      <section key={title} className="slot-group" aria-label={`${title} slots`}>
        <h3>{title}</h3>
        <div className="slots">
          {inPart.map((slot) => (
            <button
              key={slot.slotNumber}
              type="button"
              className="slot"
              aria-pressed={slot.slotNumber === chosenNumber}
              disabled={disabled}
              onClick={() => onChoose(slot)}
            >
              <strong>{formatTime(slot.startsAt)}</strong>
              <span>Serial {serial(slot.slotNumber)}</span>
            </button>
          ))}
        </div>
      </section>
    );
  });
}
