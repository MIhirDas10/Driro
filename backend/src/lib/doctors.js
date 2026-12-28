// What every page shows about a doctor. Used as { select: doctorSummary }.
export const doctorSummary = {
  id: true,
  speciality: true,
  photoUrl: true,
  user: { select: { fullName: true } },
};

export const toDoctor = ({ id, speciality, photoUrl, user }) => ({
  id,
  fullName: user.fullName,
  speciality,
  photoUrl,
});
