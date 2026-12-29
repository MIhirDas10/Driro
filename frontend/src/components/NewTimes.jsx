import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { api, post } from '../lib/api.js';
import { formatDate, formatTime, serial } from '../lib/format.js';
import { Empty, ErrorNotice, Loading } from './Feedback.jsx';

// New times for a visit the clinic had to cancel. One click moves the patient.
export function NewTimes({ appointmentId, patientId }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const queryKey = ['new-times', appointmentId];
  const offers = useQuery({
    queryKey,
    queryFn: async () => (await api(`/appointments/${appointmentId}/new-times`)).offers,
  });
  const move = useMutation({
    mutationFn: ({ sessionId, serial: slotNumber }) =>
      post('/appointments', {
        sessionId,
        slotNumber,
        patientId,
        rescheduledFromId: appointmentId,
      }),
    onSuccess: ({ appointment }) => {
      queryClient.invalidateQueries();
      // Reception stays on its list. A patient sees the new booking confirmed.
      if (!patientId) navigate('/appointments', { state: { bookedId: appointment.id } });
    },
    onError: () => queryClient.invalidateQueries({ queryKey }), // show what is still free
  });

  if (offers.isPending) return <Loading label="Looking for new times" />;
  if (!offers.data) return <ErrorNotice error={offers.error} onRetry={offers.refetch} />;
  return (
    <div>
      <ErrorNotice error={move.error} />
      {offers.data.length === 0 && (
        <Empty title="No similar session in the next two weeks">
          <Link to="/">See every doctor</Link>
        </Empty>
      )}
      <ul className="offer-list">
        {offers.data.map((offer) => (
          <li key={offer.sessionId} className="offer">
            <div>
              <strong>
                {formatDate(offer.startsAt)}, {formatTime(offer.startsAt)}
              </strong>
              <p className="small">
                {offer.isSameDoctor ? 'Same doctor' : offer.doctor.fullName}, {offer.branch.name},
                serial {serial(offer.serial)}
              </p>
            </div>
            <div className="offer-actions">
              <Link
                to={`/sessions/${offer.sessionId}`}
                state={{ rescheduledFromId: appointmentId, patientId }}
                className="button button-small"
              >
                Other times
              </Link>
              <button
                type="button"
                className="button button-small button-primary"
                disabled={move.isPending}
                onClick={() => move.mutate(offer)}
              >
                Choose
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
