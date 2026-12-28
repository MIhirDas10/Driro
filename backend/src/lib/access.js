// Who can see which records. Every rule lives in this file.
//
// Each function returns a database filter. Queries add it to their own
// conditions, so a record outside the filter looks like it does not exist.

const NOTHING = { id: { in: [] } };

export function patientScope(user) {
  switch (user.role) {
    case 'ADMIN':
    case 'RECEPTIONIST': // every branch, so nobody has to register twice
      return {};
    case 'DOCTOR': // only people they see or have ordered a test for
      return {
        OR: [
          {
            appointments: {
              some: { status: { not: 'CANCELLED' }, session: { doctor: { userId: user.id } } },
            },
          },
          { labOrders: { some: { orderedBy: { userId: user.id } } } },
        ],
      };
    case 'PATIENT':
      return { userId: user.id };
    default:
      return NOTHING;
  }
}

export function labOrderScope(user) {
  switch (user.role) {
    case 'ADMIN':
      return {};
    case 'RECEPTIONIST':
    case 'LAB_TECHNICIAN':
      return { branchId: user.branchId };
    case 'DOCTOR':
      return { orderedBy: { userId: user.id } };
    case 'PATIENT':
      return { patient: { userId: user.id } };
    default:
      return NOTHING;
  }
}

export function appointmentScope(user) {
  switch (user.role) {
    case 'ADMIN':
      return {};
    case 'RECEPTIONIST':
      return { session: { branchId: user.branchId } };
    case 'DOCTOR':
      return { session: { doctor: { userId: user.id } } };
    case 'PATIENT':
      return { patient: { userId: user.id } };
    default:
      return NOTHING;
  }
}

// Bookings that still count, plus those the clinic itself had to cancel.
export const HELD_OR_DISPLACED = {
  OR: [{ status: { not: 'CANCELLED' } }, { displacedAt: { not: null } }],
};

// Whose queue a user may open. Patients need a booking in it. They keep access
// when the clinic cancels, so an open page can tell them what happened.
export function sessionScope(user) {
  switch (user.role) {
    case 'ADMIN':
      return {};
    case 'RECEPTIONIST':
      return { branchId: user.branchId };
    case 'DOCTOR':
      return { doctor: { userId: user.id } };
    case 'PATIENT':
      return {
        appointments: { some: { patient: { userId: user.id }, ...HELD_OR_DISPLACED } },
      };
    default:
      return NOTHING;
  }
}

// Reception and admin follow progress but never see the medical result.
// Patients see it only after it has been approved and released.
export function canSeeResult(user, order) {
  if (user.role === 'PATIENT') return order.status === 'RELEASED';
  return user.role === 'DOCTOR' || user.role === 'LAB_TECHNICIAN';
}
