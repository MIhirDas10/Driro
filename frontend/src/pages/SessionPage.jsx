import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Empty, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PatientPicker } from '../components/PatientPicker.jsx';
import { api, post } from '../lib/api.js';
import { useMe } from '../lib/auth.js';
import { formatDate, formatRange, formatTime, serial } from '../lib/format.js';

export function SessionPage() {
  const { id } = useParams();
  // Set when this booking replaces a visit the clinic cancelled.
  const { state: replacing } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: user } = useMe();
  const [slot, setSlot] = useState(null);
  const [patient, setPatient] = useState(null);

  const queryKey = ['session', id];
  const session = useQuery({
    queryKey,
    queryFn: async () => (await api(`/sessions/${id}`)).session,
    refetchInterval: 20_000,
  });

  const book = useMutation({
    mutationFn: () =>
      post('/appointments', {
        sessionId: id,
        slotNumber: slot.slotNumber,
        patientId: replacing?.patientId ?? patient?.id,
        rescheduledFromId: replacing?.rescheduledFromId,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      navigate(user.role === 'PATIENT' ? '/appointments' : `/queue/${id}`);
    },
    onError: (error) => {
      if (error.code === 'SLOT_TAKEN') {
        // The answer already lists the slots that are still free.
        queryClient.setQueryData(queryKey, (old) => ({
          ...old,
          freeSlots: error.details.freeSlots,
        }));
        setSlot(null);
      } else if (['SESSION_CLOSED', 'SLOT_PASSED'].includes(error.code)) {
        queryClient.invalidateQueries({ queryKey });
        setSlot(null);
      }
    },
  });

  if (session.isPending) return <Loading />;
  if (session.error && !session.data) {
    return <ErrorNotice error={session.error} onRetry={session.refetch} />;
  }

  const { doctor, branch, startsAt, endsAt, freeSlots } = session.data;
  const isReception = user?.role === 'RECEPTIONIST';
  const isOtherBranch = isReception && user.branch.id !== branch.id;
  const canBook = !user || user.role === 'PATIENT' || (isReception && !isOtherBranch);
  // Someone else may have taken the chosen slot since it was picked.
  const isStillFree = slot && freeSlots.some((item) => item.slotNumber === slot.slotNumber);

  return (
    <>
      <PageHeader title={doctor.fullName}>
        <p>
          {doctor.speciality}, {doctor.qualifications}
        </p>
        <p>
          {formatDate(startsAt)}, {formatRange(startsAt, endsAt)}
        </p>
        <p>
          {branch.name}, {branch.address}
        </p>
      </PageHeader>

      {isOtherBranch && <p className="notice">You can book patients at {user.branch.name} only.</p>}
      {replacing && <p className="notice">This booking replaces the cancelled visit.</p>}
      <ErrorNotice error={book.error} />

      {freeSlots.length === 0 ? (
        <Empty title="No free slots left">
          <Link to="/" className="button button-primary">
            Find another session
          </Link>
        </Empty>
      ) : (
        <>
          {isReception && !isOtherBranch && !replacing && (
            <PatientPicker
              patient={patient}
              onChange={setPatient}
              error={book.error?.fields.patientId}
            />
          )}
          <h2 className="section-title">Choose a time</h2>
          <div className="slots" role="group" aria-label="Free slots">
            {freeSlots.map((item) => (
              <button
                key={item.slotNumber}
                type="button"
                className="slot"
                aria-pressed={item.slotNumber === slot?.slotNumber}
                disabled={!canBook || book.isPending}
                onClick={() => {
                  book.reset();
                  setSlot(item);
                }}
              >
                <strong>{formatTime(item.startsAt)}</strong>
                <span>Serial {serial(item.slotNumber)}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {isStillFree && (
        <div className="booking-bar">
          <p>
            Serial <strong>{serial(slot.slotNumber)}</strong> at{' '}
            <strong>{formatTime(slot.startsAt)}</strong>
          </p>
          {user ? (
            <button
              type="button"
              className="button button-primary"
              disabled={book.isPending || (isReception && !patient && !replacing)}
              onClick={() => book.mutate()}
            >
              {book.isPending ? 'Booking' : 'Book this serial'}
            </button>
          ) : (
            <Link to="/login" state={{ from: `/sessions/${id}` }} className="button button-primary">
              Log in to book
            </Link>
          )}
        </div>
      )}
    </>
  );
}
