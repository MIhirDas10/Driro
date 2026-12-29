import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Clock, MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Avatar } from '../components/Avatar.jsx';
import { Empty, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PatientPicker } from '../components/PatientPicker.jsx';
import { SlotPicker } from '../components/SlotPicker.jsx';
import { api, post, withQuery } from '../lib/api.js';
import { useMe } from '../lib/auth.js';
import { dayParts, dhakaDate, formatDate, formatRange, formatTime, serial } from '../lib/format.js';

// The same doctor's sessions in the next two weeks.
function OtherSessions({ session, replacing }) {
  const { data: sessions = [] } = useQuery({
    queryKey: ['sessions', 'doctor', session.doctor.id],
    queryFn: async () =>
      (await api(withQuery('/sessions', { doctorId: session.doctor.id }))).sessions,
  });
  // The chosen day may be outside the visible part of the strip.
  const strip = useRef(null);
  useEffect(() => {
    const chosen = strip.current?.querySelector('[aria-current]');
    if (chosen) strip.current.scrollLeft = chosen.offsetLeft - strip.current.offsetLeft;
  }, [sessions.length]);

  if (sessions.length < 2) return null;
  return (
    <section>
      <h2 className="section-title section-title-first">Choose a day</h2>
      <nav ref={strip} className="days" aria-label="Sessions of this doctor">
        {sessions.map(({ id, startsAt, endsAt, branch }) => {
          const parts = dayParts(dhakaDate(startsAt));
          return (
            <Link
              key={id}
              to={`/sessions/${id}`}
              state={replacing}
              replace
              preventScrollReset
              className="day day-wide"
              aria-current={id === session.id ? 'true' : undefined}
              aria-label={`${parts.full}, ${formatRange(startsAt, endsAt)}, ${branch.name}`}
            >
              <span>{parts.weekday}</span>
              <strong>
                {parts.day} {parts.month}
              </strong>
              <span>{formatRange(startsAt, endsAt).split(' to ')[0]}</span>
            </Link>
          );
        })}
      </nav>
    </section>
  );
}

function DoctorSummary({ session }) {
  const { doctor, branch, startsAt, endsAt } = session;
  return (
    <section className="panel booking-doctor" aria-label="Doctor">
      <div className="person">
        <Avatar name={doctor.fullName} photo={doctor.photoUrl} size="large" />
        <div>
          <h2>{doctor.fullName}</h2>
          <p>{doctor.speciality}</p>
          <p className="small">{doctor.qualifications}</p>
        </div>
      </div>
      <ul className="facts">
        <li>
          <CalendarDays size={19} aria-hidden="true" />
          {formatDate(startsAt)}
        </li>
        <li>
          <Clock size={19} aria-hidden="true" />
          {formatRange(startsAt, endsAt)}
        </li>
        <li>
          <MapPin size={19} aria-hidden="true" />
          <span>
            {branch.name}
            <span className="small fact-note">{branch.address}</span>
          </span>
        </li>
      </ul>
    </section>
  );
}

function Booking({ id, replacing, patient, onPatientChange }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: user } = useMe();
  // A visitor who had to log in first comes back with the time they chose.
  const [params] = useSearchParams();
  const [slotNumber, setSlotNumber] = useState(Number(params.get('slot')) || null);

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
        slotNumber,
        patientId: replacing?.patientId ?? patient?.id,
        rescheduledFromId: replacing?.rescheduledFromId,
      }),
    onSuccess: ({ appointment }) => {
      queryClient.invalidateQueries();
      navigate(user.role === 'PATIENT' ? '/appointments' : `/queue/${id}`, {
        state: { bookedId: appointment.id },
      });
    },
    onError: (error) => {
      if (error.code === 'SLOT_TAKEN') {
        // The answer already lists the slots that are still free.
        queryClient.setQueryData(queryKey, (old) => ({
          ...old,
          freeSlots: error.details.freeSlots,
        }));
        setSlotNumber(null);
      } else if (['SESSION_CLOSED', 'SLOT_PASSED'].includes(error.code)) {
        queryClient.invalidateQueries({ queryKey });
        setSlotNumber(null);
      }
    },
  });

  if (session.isPending) return <Loading />;
  if (session.error && !session.data) {
    return <ErrorNotice error={session.error} onRetry={session.refetch} />;
  }

  const { doctor, branch, freeSlots } = session.data;
  const isReception = user?.role === 'RECEPTIONIST';
  const isOtherBranch = isReception && user.branch.id !== branch.id;
  const canBook = !user || user.role === 'PATIENT' || (isReception && !isOtherBranch);
  // Someone else may have taken the chosen slot since it was picked.
  const slot = freeSlots.find((item) => item.slotNumber === slotNumber);
  const isGone = slotNumber !== null && !slot && !book.isPending && !book.isSuccess;
  const loginState = slot && {
    from: `/sessions/${id}?slot=${slotNumber}`,
    booking: {
      doctorName: doctor.fullName,
      day: formatDate(slot.startsAt),
      time: formatTime(slot.startsAt),
    },
  };

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Find a doctor</Link>
        <span aria-hidden="true">/</span>
        <span>{doctor.fullName}</span>
      </nav>
      <PageHeader title="Book an appointment" />

      {isOtherBranch && <p className="notice">You can book patients at {user.branch.name} only.</p>}
      {replacing && <p className="notice">This booking replaces the cancelled visit.</p>}

      <div className="booking">
        <div>
          <OtherSessions session={session.data} replacing={replacing} />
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
                  onChange={onPatientChange}
                  error={book.error?.fields.patientId}
                />
              )}
              <h2 className="section-title">Choose a time</h2>
              <p className="section-note">
                Your serial is your place in the queue. A lower number is seen earlier.
              </p>
              <SlotPicker
                slots={freeSlots}
                chosenNumber={slotNumber}
                disabled={!canBook || book.isPending}
                onChoose={(item) => {
                  book.reset();
                  setSlotNumber(item.slotNumber);
                }}
              />
            </>
          )}
        </div>

        <div className="booking-side">
          <DoctorSummary session={session.data} />
          {(slot || isGone || book.error) && (
            <section className="panel booking-confirm" aria-label="Your choice">
              <ErrorNotice error={book.error} />
              {isGone && (
                <p className="notice notice-error" role="alert">
                  That time is no longer free. Please choose another one.
                </p>
              )}
              {slot && (
                <>
                  <div className="chosen">
                    <div>
                      <span>Time</span>
                      <strong>{formatTime(slot.startsAt)}</strong>
                    </div>
                    <div>
                      <span>Your serial</span>
                      <strong>{serial(slot.slotNumber)}</strong>
                    </div>
                  </div>
                  {user ? (
                    <button
                      type="button"
                      className="button button-primary button-block"
                      disabled={book.isPending || (isReception && !patient && !replacing)}
                      onClick={() => book.mutate()}
                    >
                      {book.isPending ? 'Booking' : 'Confirm appointment'}
                    </button>
                  ) : (
                    <>
                      <p>To book this time, log in or create a free account.</p>
                      <Link
                        to="/login"
                        state={loginState}
                        className="button button-primary button-block"
                      >
                        Log in to book
                      </Link>
                      <Link to="/register" state={loginState} className="button button-block">
                        I am new here
                      </Link>
                    </>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}

export function SessionPage() {
  const { id } = useParams();
  // Set when this booking replaces a visit the clinic cancelled.
  const { state: replacing } = useLocation();
  // Kept here so that choosing another day does not forget the patient.
  const [patient, setPatient] = useState(null);
  return (
    <Booking
      key={id}
      id={id}
      replacing={replacing}
      patient={patient}
      onPatientChange={setPatient}
    />
  );
}
