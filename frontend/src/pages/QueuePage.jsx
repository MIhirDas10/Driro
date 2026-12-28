import { useParams } from 'react-router';
import { ErrorNotice, Loading } from '../components/Feedback.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PatientQueue } from '../components/PatientQueue.jsx';
import { StaffQueue } from '../components/StaffQueue.jsx';
import { formatDate, formatRange } from '../lib/format.js';
import { useLiveQueue } from '../lib/useLiveQueue.js';

export function QueuePage() {
  const { id } = useParams();
  const { data: queue, isPending, error, refetch, isLive } = useLiveQueue(id);

  if (isPending) return <Loading />;
  if (!queue) return <ErrorNotice error={error} onRetry={refetch} />;

  const { doctor, branch, startsAt, endsAt } = queue.session;
  return (
    <>
      <PageHeader title={doctor.fullName}>
        <p>
          {formatDate(startsAt)}, {formatRange(startsAt, endsAt)}, {branch.name}
        </p>
        <p className={isLive ? 'live live-on' : 'live'} role="status">
          {isLive ? 'Live' : 'Reconnecting. Still refreshing every 10 seconds.'}
        </p>
      </PageHeader>
      {queue.mine ? <PatientQueue queue={queue} /> : <StaffQueue queue={queue} />}
    </>
  );
}
