import { MapPin, Search, Stethoscope } from 'lucide-react';
import { PLAIN_WORDS } from '../lib/format.js';

export function DoctorFinder({ filters, branches, specialities, onChange, isPlain }) {
  return (
    <form
      className={isPlain ? 'finder finder-plain' : 'finder'}
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        document.getElementById('doctors').scrollIntoView({ behavior: 'smooth' });
      }}
    >
      <label>
        <Search size={22} aria-hidden="true" />
        <span>
          Doctor
          <input
            type="search"
            placeholder="Any name"
            value={filters.name}
            onChange={(event) => onChange('name', event.target.value)}
          />
        </span>
      </label>
      <label>
        <Stethoscope size={22} aria-hidden="true" />
        <span>
          Speciality
          <select
            value={filters.speciality}
            onChange={(event) => onChange('speciality', event.target.value)}
          >
            <option value="">All specialities</option>
            {specialities.map((name) => (
              <option key={name} value={name}>
                {PLAIN_WORDS[name] ? `${name} (${PLAIN_WORDS[name]})` : name}
              </option>
            ))}
          </select>
        </span>
      </label>
      <label>
        <MapPin size={22} aria-hidden="true" />
        <span>
          Branch
          <select
            value={filters.branch}
            onChange={(event) => onChange('branch', event.target.value)}
          >
            <option value="">All branches</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </span>
      </label>
      <button className="button button-primary">Show doctors</button>
    </form>
  );
}
