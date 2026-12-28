const COLOURS = 5;

const initials = (name) =>
  name
    .replace(/^Dr\.\s+/, '')
    .split(' ')
    .map((word) => word[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

// The same person always gets the same colour.
const colourOf = (name) =>
  [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % COLOURS;

export function Avatar({ name, photo, size }) {
  const classes = ['avatar', `avatar-${colourOf(name)}`, size && `avatar-${size}`];
  return (
    <span className={classes.filter(Boolean).join(' ')} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : initials(name)}
    </span>
  );
}
