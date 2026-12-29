import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, FileText, Smartphone } from 'lucide-react';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { AccountBenefits } from '../components/AccountBenefits.jsx';
import { DoctorCard } from '../components/DoctorCard.jsx';
import { DoctorFinder } from '../components/DoctorFinder.jsx';
import { Empty, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { Hero } from '../components/Hero.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { api, withQuery } from '../lib/api.js';
import { useMe } from '../lib/auth.js';
import { dayParts, dhakaDate, plural } from '../lib/format.js';

const DAYS = 14;

function DayPicker({ date, onChange }) {
  return (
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
            onClick={() => onChange(day)}
          >
            <span>{parts.weekday}</span>
            <strong>{parts.day}</strong>
            <span>{parts.month}</span>
          </button>
        );
      })}
    </div>
  );
}

// One entry per doctor, even when they work at two branches on the same day.
// Whoever can see a patient soonest comes first.
function groupByDoctor(sessions) {
  const doctors = new Map();
  for (const session of sessions) {
    const entry = doctors.get(session.doctor.id) ?? { doctor: session.doctor, sessions: [] };
    entry.sessions.push(session);
    doctors.set(session.doctor.id, entry);
  }
  const soonest = ({ sessions: own }) =>
    Math.min(
      ...own.map(({ nextFreeAt }) =>
        nextFreeAt ? Date.parse(nextFreeAt) : Number.MAX_SAFE_INTEGER,
      ),
    );
  return [...doctors.values()].sort((x, y) => soonest(x) - soonest(y));
}

function HowItWorks() {
  return (
    <section className="steps" aria-labelledby="steps-title">
      <h2 id="steps-title">How a visit works</h2>
      <ol>
        <li>
          <CalendarCheck size={28} aria-hidden="true" />
          <span className="step-number">Step 1</span>
          <h3>Book your serial</h3>
          <p>The time you choose is yours. Nobody else can book the same slot.</p>
        </li>
        <li>
          <Smartphone size={28} aria-hidden="true" />
          <span className="step-number">Step 2</span>
          <h3>Follow the queue</h3>
          <p>See who is being served and when to come back to the waiting room.</p>
        </li>
        <li>
          <FileText size={28} aria-hidden="true" />
          <span className="step-number">Step 3</span>
          <h3>Get your report online</h3>
          <p>You are notified as soon as your doctor has approved the result.</p>
        </li>
      </ol>
    </section>
  );
}

export function FindDoctorPage() {
  const { data: user, isSuccess: isUserKnown } = useMe();
  const isStaff = Boolean(user) && user.role !== 'PATIENT';
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? dhakaDate();
  const filters = {
    name: params.get('name') ?? '',
    speciality: params.get('speciality') ?? '',
    branch: params.get('branch') ?? '',
  };

  useEffect(() => {
    document.title = 'Find a doctor | Driro';
  }, []);

  const setFilter = (name, value) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await api('/branches')).branches,
    staleTime: Infinity,
  });
  const sessions = useQuery({
    queryKey: ['sessions', date],
    queryFn: async () => {
      const { sessions: found } = await api(withQuery('/sessions', { date }));
      // Nobody can book a session that is already over.
      return found.filter(({ endsAt }) => Date.parse(endsAt) > Date.now());
    },
    refetchInterval: 30_000,
  });

  const all = sessions.data ?? [];
  // The chosen speciality stays in the list, even on a day without such a doctor.
  const specialities = [
    ...new Set([...all.map((session) => session.doctor.speciality), filters.speciality]),
  ]
    .filter(Boolean)
    .sort();
  const name = filters.name.trim().toLowerCase();
  const shown = all.filter(
    ({ branch, doctor }) =>
      (!filters.branch || branch.id === filters.branch) &&
      (!filters.speciality || doctor.speciality === filters.speciality) &&
      doctor.fullName.toLowerCase().includes(name),
  );
  const doctors = groupByDoctor(shown);

  return (
    <>
      {isStaff ? (
        <PageHeader title="Find a doctor">
          <p>Choose a session to see its free slots.</p>
        </PageHeader>
      ) : (
        <Hero />
      )}
      <DoctorFinder
        filters={filters}
        branches={branches}
        specialities={specialities}
        onChange={setFilter}
        isPlain={isStaff}
      />

      <section id="doctors" aria-labelledby="doctors-title">
        <div className="section-head">
          <h2 id="doctors-title" className="section-title">
            {date === dhakaDate() ? 'Doctors available today' : `Doctors on ${dayParts(date).full}`}
          </h2>
          {shown.length > 0 && (
            <p className="small">{plural(doctors.length, 'doctor')}, soonest free time first</p>
          )}
        </div>
        <DayPicker date={date} onChange={(day) => setFilter('date', day)} />

        {sessions.isPending && <Loading label="Finding doctors" />}
        <ErrorNotice error={sessions.error} onRetry={sessions.refetch} />
        {sessions.isSuccess && shown.length === 0 && (
          <Empty title="No doctors match this day">
            <p>Choose another day, branch or speciality.</p>
          </Empty>
        )}
        <ul className="doctor-grid">
          {doctors.map((entry) => (
            <DoctorCard key={entry.doctor.id} doctor={entry.doctor} sessions={entry.sessions} />
          ))}
        </ul>
      </section>
      {!isStaff && <HowItWorks />}
      {isUserKnown && !user && <AccountBenefits />}
    </>
  );
}
