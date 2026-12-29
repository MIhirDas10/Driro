import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { Link } from 'react-router';
import logo from '../assets/logo.webp';
import { api } from '../lib/api.js';

const VISITOR_LINKS = [
  ['/', 'Find a doctor'],
  ['/login', 'Log in'],
  ['/register', 'Create an account'],
];

export function Footer({ links = VISITOR_LINKS }) {
  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await api('/branches')).branches,
    staleTime: Infinity,
  });

  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-about">
          <Link to="/" className="footer-brand">
            <span>
              <img src={logo} alt="" width="43" height="36" />
            </span>
            Driro
          </Link>
          <p className="footer-promise">Know your serial before you leave home.</p>
          <p>Find a doctor, book a free slot and follow the queue live from your phone.</p>
        </div>
        <nav aria-labelledby="footer-links">
          <h2 id="footer-links">Quick links</h2>
          <ul>
            {links.map(([to, label]) => (
              <li key={to}>
                <Link to={to}>{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        {branches.length > 0 && (
          <div>
            <h2>Our branches</h2>
            <ul>
              {branches.map(({ id, name, address }) => (
                <li key={id} className="footer-branch">
                  <span className="footer-pin">
                    <MapPin size={18} aria-hidden="true" />
                  </span>
                  <span>
                    {name}
                    {address && <small>{address}</small>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <h2>For developers</h2>
          <ul>
            <li>
              <a href="/api/docs">
                API documentation
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </li>
            <li>
              <a href="https://github.com/MIhirDas10/Driro">
                Source code
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </li>
          </ul>
        </div>
        <div className="footer-note">
          <p>© 2026 Driro</p>
          <p>A demonstration. All people and medical data are fictional.</p>
        </div>
      </div>
    </footer>
  );
}
