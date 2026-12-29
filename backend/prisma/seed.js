// Fictional demo data. Safe to run twice: it stops if data already exists.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const password = process.env.SEED_PASSWORD;
const DAYS_OF_SESSIONS = 60; // enough for the demo to stay usable for weeks

// Dhaka is UTC+6 all year. dayOffset 0 is today in Dhaka.
function dhakaTime(dayOffset, hour) {
  const day = new Date(Date.now() + (6 + dayOffset * 24) * 3_600_000).toISOString().slice(0, 10);
  return new Date(`${day}T${String(hour).padStart(2, '0')}:00:00+06:00`);
}

async function seed(tx, passwordHash) {
  const addUser = (email, fullName, role, branchId) =>
    tx.user.create({ data: { email, fullName, role, branchId, passwordHash } });

  const dhanmondi = await tx.branch.create({
    data: {
      code: 'DHN',
      name: 'Dhanmondi Branch',
      address: 'Road 7, Dhanmondi, Dhaka',
      phone: '01000000001',
    },
  });
  const uttara = await tx.branch.create({
    data: {
      code: 'UTT',
      name: 'Uttara Branch',
      address: 'Sector 11, Uttara, Dhaka',
      phone: '01000000002',
    },
  });

  await addUser('admin@clinic.test', 'Nasrin Haque', 'ADMIN');
  await addUser('reception.dhanmondi@clinic.test', 'Sadia Islam', 'RECEPTIONIST', dhanmondi.id);
  await addUser('reception.uttara@clinic.test', 'Rakib Hossain', 'RECEPTIONIST', uttara.id);
  const labTech = await addUser(
    'lab.dhanmondi@clinic.test',
    'Arif Chowdhury',
    'LAB_TECHNICIAN',
    dhanmondi.id,
  );
  await addUser('lab.uttara@clinic.test', 'Mitu Akter', 'LAB_TECHNICIAN', uttara.id);

  const doctors = [];
  for (const [email, name, speciality, qualifications, photo] of [
    [
      'doctor.rahman@clinic.test',
      'Dr. Tanvir Rahman',
      'Medicine',
      'MBBS, FCPS (Medicine)',
      'tanvir-rahman',
    ],
    [
      'doctor.sultana@clinic.test',
      'Dr. Nusrat Sultana',
      'Cardiology',
      'MBBS, MD (Cardiology)',
      'nusrat-sultana',
    ],
    ['doctor.karim@clinic.test', 'Dr. Imran Karim', 'Paediatrics', 'MBBS, DCH', 'imran-karim'],
    ['doctor.nahar@clinic.test', 'Dr. Shirin Nahar', 'General Practice', 'MBBS', 'shirin-nahar'],
  ]) {
    const user = await addUser(email, name, 'DOCTOR');
    const photoUrl = `/doctors/${photo}.webp`; // served by the website
    doctors.push(
      await tx.doctor.create({ data: { userId: user.id, speciality, qualifications, photoUrl } }),
    );
  }

  const patients = [];
  const patientNames = [
    'Ayesha Khatun',
    'Babul Mia',
    'Chitra Roy',
    'Dipu Barua',
    'Esha Karmakar',
    'Farid Uddin',
  ];
  for (const [index, name] of patientNames.entries()) {
    // The last two are walk-ins without a login.
    const user =
      index < 4 ? await addUser(`patient${index + 1}@clinic.test`, name, 'PATIENT') : null;
    patients.push(
      await tx.patient.create({
        data: {
          userId: user?.id,
          fullName: name,
          phone: `0100000010${index + 1}`,
          dateOfBirth: new Date(Date.UTC(1980 + index * 4, index, 10)),
          gender: index % 2 === 0 ? 'FEMALE' : 'MALE',
        },
      }),
    );
  }

  // Three doctors work mornings in one branch and evenings in the other. The
  // fourth is on duty all day, so the live queue can be tried at any hour.
  const allDayDoctor = doctors.pop();
  const schedule = [];
  for (let day = 0; day < DAYS_OF_SESSIONS; day += 1) {
    for (const [index, doctor] of doctors.entries()) {
      const [first, second] = index % 2 === 0 ? [dhanmondi, uttara] : [uttara, dhanmondi];
      const addSession = (branch, startHour, endHour) =>
        schedule.push({
          doctorId: doctor.id,
          branchId: branch.id,
          slotMinutes: 15,
          startsAt: dhakaTime(day, startHour),
          endsAt: dhakaTime(day, endHour),
        });
      addSession(first, 10, 13);
      addSession(second, 17, 20);
    }
    schedule.push({
      doctorId: allDayDoctor.id,
      branchId: dhanmondi.id,
      slotMinutes: 15,
      startsAt: dhakaTime(day, 0),
      endsAt: dhakaTime(day + 1, 0),
    });
  }
  await tx.doctorSession.createMany({ data: schedule });
  const tomorrowMorning = await tx.doctorSession.findFirstOrThrow({
    where: { doctorId: doctors[0].id, startsAt: dhakaTime(1, 10) },
  });

  for (const [index, patient] of patients.slice(0, 4).entries()) {
    await tx.appointment.create({
      data: { sessionId: tomorrowMorning.id, patientId: patient.id, slotNumber: index + 1 },
    });
  }

  // One lab order at each stage.
  const base = { branchId: dhanmondi.id, orderedByDoctorId: allDayDoctor.id };
  const bloodCount =
    'Haemoglobin 13.2 g/dL, white cells 7,400 per µL, platelets 265,000 per µL. All within the normal range.';
  const lipids =
    'Total cholesterol 186 mg/dL, LDL 112 mg/dL, HDL 48 mg/dL, triglycerides 130 mg/dL.';
  await tx.labOrder.createMany({
    data: [
      {
        ...base,
        patientId: patients[0].id,
        testName: 'Complete Blood Count',
        status: 'RELEASED',
        result: bloodCount,
        resultEnteredById: labTech.id,
        approvedById: allDayDoctor.userId,
        releasedAt: new Date(),
      },
      {
        ...base,
        patientId: patients[0].id,
        testName: 'Lipid Profile',
        status: 'AWAITING_APPROVAL',
        result: lipids,
        resultEnteredById: labTech.id,
      },
      { ...base, patientId: patients[1].id, testName: 'Blood Glucose', status: 'TESTING' },
      {
        ...base,
        patientId: patients[2].id,
        testName: 'Thyroid Profile',
        status: 'SAMPLE_COLLECTED',
      },
      { ...base, patientId: patients[3].id, testName: 'Urine Routine', status: 'ORDERED' },
    ],
  });

  await tx.auditLog.create({
    data: {
      action: 'DEMO_DATA_CREATED',
      entityType: 'Branch',
      entityId: dhanmondi.id,
      reason: 'Initial demo data',
    },
  });
}

try {
  if (!password) throw new Error('Set SEED_PASSWORD in .env first. See .env.example.');
  if ((await prisma.user.count()) > 0) {
    console.log('The database already has data, so nothing was added.');
  } else {
    const passwordHash = await bcrypt.hash(password, 12);
    // One transaction: a failure halfway leaves no partial data.
    await prisma.$transaction((tx) => seed(tx, passwordHash), { timeout: 60_000 });
    console.log('Demo data added.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
