import { useQuery } from '@tanstack/react-query';
import { Empty, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { LabOrder } from '../components/LabOrder.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { api } from '../lib/api.js';
import { useMe } from '../lib/auth.js';

const PROGRESS_ONLY = {
  title: 'Lab progress',
  intro: 'Progress only. Results are private to the patient, the doctor and the laboratory.',
};
const TEXT = {
  PATIENT: {
    title: 'My reports',
    intro: 'A result appears here once your doctor has approved it.',
  },
  LAB_TECHNICIAN: { title: 'Lab orders', intro: 'The longest waiting orders are at the top.' },
  DOCTOR: { title: 'Lab orders', intro: 'Patients see a result only after you approve it.' },
  RECEPTIONIST: PROGRESS_ONLY,
  ADMIN: PROGRESS_ONLY,
};

const IN_LAB = ['ORDERED', 'SAMPLE_COLLECTED', 'TESTING'];
const APPROVAL = ['AWAITING_APPROVAL'];
const RELEASED = ['RELEASED'];

// Each role sees its own work first.
const SECTIONS = {
  PATIENT: [
    ['Ready', RELEASED],
    ['In progress', [...IN_LAB, ...APPROVAL]],
  ],
  DOCTOR: [
    ['Needs your approval', APPROVAL],
    ['In the laboratory', IN_LAB],
    ['Released', RELEASED],
  ],
};
const DEFAULT_SECTIONS = [
  ['In the laboratory', IN_LAB],
  ['With the doctor for approval', APPROVAL],
  ['Released', RELEASED],
];

export function LabPage() {
  const { data: user } = useMe();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['lab-orders'],
    queryFn: async () => (await api('/lab-orders')).labOrders,
    refetchInterval: 20_000,
  });
  const { title, intro } = TEXT[user.role];

  return (
    <>
      <PageHeader title={title}>
        <p>{intro}</p>
      </PageHeader>
      {isPending && <Loading />}
      <ErrorNotice error={error} onRetry={refetch} />
      {data?.length === 0 && <Empty title="No lab orders yet" />}
      {(SECTIONS[user.role] ?? DEFAULT_SECTIONS).map(([heading, statuses]) => {
        const orders = (data ?? []).filter((order) => statuses.includes(order.status));
        if (orders.length === 0) return null;
        return (
          <section key={heading}>
            <h2 className="section-title">
              {heading} ({orders.length})
            </h2>
            <ul className="rows">
              {orders.map((order) => (
                <LabOrder key={order.id} order={order} role={user.role} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
