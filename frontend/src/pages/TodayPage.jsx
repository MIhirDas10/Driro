import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Avatar } from '../components/Avatar.jsx';
import { Empty, ErrorNotice, Loading, Status } from '../components/Feedback.jsx';
import { Field } from '../components/Field.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { api, withQuery } from '../lib/api.js';
import { useMe } from '../lib/auth.js';
import { dayParts, dhakaDate, formatRange } from '../lib/format.js';

export function TodayPage() {
  const { data: user } = useMe();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? dhakaDate();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['day', date],
    queryFn: async () => (await api(withQuery('/queue', { date }))).sessions,
    refetchInterval: 30_000,
  });

  return (
    <>
      <PageHeader
        title={user?.role === 'DOCTOR' ? 'My sessions' : 'Sessions'}
        actions={
          <Field
            label="Day"
            type="date"
            value={date}
            onChange={(event) =>
              setParams(event.target.value ? { date: event.target.value } : {}, { replace: true })
            }
          />
        }
      >
        <p>{dayParts(date).full}</p>
      </PageHeader>
      {isPending && <Loading />}
      <ErrorNotice error={error} onRetry={refetch} />
      {data?.length === 0 && <Empty title="No sessions on this day" />}
      <ul className="rows">
        {(data ?? []).map((session) => (
          <li key={session.id} className="row">
            <div className="row-main person">
              <Avatar name={session.doctor.fullName} photo={session.doctor.photoUrl} />
              <div>
                <h2>{session.doctor.fullName}</h2>
                <p>
                  {session.doctor.speciality}, {session.branch.name}
                </p>
              </div>
            </div>
            <div className="row-side">
              <p className="row-time">{formatRange(session.startsAt, session.endsAt)}</p>
              <p>
                {session.bookedCount} booked, {session.waitingCount} waiting,{' '}
                {session.completedCount} seen
              </p>
            </div>
            <Status value={session.status} />
            <Link to={`/queue/${session.id}`} className="button button-soft">
              Open queue
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
