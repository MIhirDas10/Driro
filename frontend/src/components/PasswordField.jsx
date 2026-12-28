import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Field } from './Field.jsx';

export function PasswordField(props) {
  const [isShown, setIsShown] = useState(false);
  const Icon = isShown ? EyeOff : Eye;
  return (
    <div className="password">
      <Field label="Password" name="password" type={isShown ? 'text' : 'password'} {...props} />
      <button
        type="button"
        className="password-toggle"
        aria-pressed={isShown}
        aria-label="Show password"
        onClick={() => setIsShown(!isShown)}
      >
        <Icon size={18} aria-hidden="true" />
        {isShown ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}
