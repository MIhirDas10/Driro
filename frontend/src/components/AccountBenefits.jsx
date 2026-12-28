import { Check } from 'lucide-react';
import { Link } from 'react-router';

const LISTS = [
  ['Without an account', ['Find a doctor and see their free times', 'Compare days and branches']],
  [
    'With a free account',
    [
      'Book or cancel a visit',
      'Follow your place in the queue',
      'Read your own lab reports, which stay private',
    ],
  ],
];

export function AccountBenefits() {
  return (
    <section className="benefits" aria-labelledby="benefits-title">
      <h2 id="benefits-title">Do I need an account?</h2>
      <p>Only when you are ready to book. Looking around is open to everyone.</p>
      <div className="benefits-lists">
        {LISTS.map(([title, items]) => (
          <div key={title} className="panel">
            <h3>{title}</h3>
            <ul>
              {items.map((item) => (
                <li key={item}>
                  <Check size={20} aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <Link to="/register" className="button button-primary">
        Create a free account
      </Link>
    </section>
  );
}
