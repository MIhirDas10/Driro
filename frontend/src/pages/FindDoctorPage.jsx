import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Empty, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { Field } from '../components/Field.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { api, withQuery } from '../lib/api.js';
import { dayParts, dhakaDate, formatRange, plural } from '../lib/format.js';

const DAYS = 14;

export function FindDoctorPage() {
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? dhakaDate();
  const branchId = params.get('branch') ?? '';
  const speciality = params.get('speciality') ?? '';

  const setFilter = (name, value) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );

  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await api('/branches')).branches,
    staleTime: Infinity,
  });
  const sessions = useQuery({
    queryKey: ['sessions', date],
    queryFn: async () => (await api(withQuery('/sessions', { date }))).sessions,
    refetchInterval: 30_000,
  });

  const all = sessions.data ?? [];
  const specialities = [...new Set(all.map((session) => session.doctor.speciality))].sort();
  const shown = all.filter(
    (session) =>
      (!branchId || session.branch.id === branchId) &&
      (!speciality || session.doctor.speciality === speciality),
  );

  return (
    <>
      <PageHeader title="Find a doctor">
        <p>See who is available before you travel. Your slot number is your serial.</p>
      </PageHeader>

      <div className="days" role="group" aria-label="Choose a day">
        {Array.from({ length: DAYS }, (_, index) => dhakaDate(new Date(), index)).map((day) => {
          const parts = dayParts(day);
          return (
            <button
              key={day}
              type="button"
              className="day"
              aria-pressed={day === date}
              aria-label={parts.full}
              onClick={() => setFilter('date', day)}
            >
              <span>{parts.weekday}</span>
              <strong>{parts.day}</strong>
              <span>{parts.month}</span>
            </button>
          );
        })}
      </div>

      <div className="filters">
        <Field
          label="Branch"
          as="select"
          value={branchId}
          onChange={(event) => setFilter('branch', event.target.value)}
        >
          <option value="">All branches</option>
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </Field>
        <Field
          label="Speciality"
          as="select"
          value={speciality}
          onChange={(event) => setFilter('speciality', event.target.value)}
        >
          <option value="">All specialities</option>
          {(speciality && !specialities.includes(speciality)
            ? [...specialities, speciality]
            : specialities
          ).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </Field>
      </div>

      {sessions.isPending && <Loading label="Finding doctors" />}
      <ErrorNotice error={sessions.error} onRetry={sessions.refetch} />
      {sessions.isSuccess && shown.length === 0 && (
        <Empty title="No doctors match this day">
          <p>Choose another day, branch or speciality.</p>
        </Empty>
      )}

      <ul className="rows">
        {shown.map((session) => (
          <li key={session.id} className="row">
            <div className="row-main">
              <h2>{session.doctor.fullName}</h2>
              <p>
                {session.doctor.speciality}, {session.doctor.qualifications}
              </p>
            </div>
            <div className="row-side">
              <p className="row-time">{formatRange(session.startsAt, session.endsAt)}</p>
              <p>{session.branch.name}</p>
            </div>
            {session.freeSlotCount > 0 ? (
              <Link to={`/sessions/${session.id}`} className="button button-primary">
                {plural(session.freeSlotCount, 'free slot')}
              </Link>
            ) : (
              <span className="full">Fully booked</span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
