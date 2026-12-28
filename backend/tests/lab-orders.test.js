import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { addBranch, addDoctor, addPatient, addUser, addWalkIn, logIn } from './helpers.js';

const app = createApp();
const as = (user) => logIn(app, user);
const RESULT = 'Haemoglobin 13.5 g/dL';

let branch, doctor, doctorAgent, lab, otherLab, reception, admin, owner, patientAgent, order;

const step = (agent, name, version, extra = {}, id = order.id) =>
  agent.post(`/api/lab-orders/${id}/${name}`).send({ version, ...extra });
const saved = () => prisma.labOrder.findUnique({ where: { id: order.id } });

// Moves the order to the doctor's desk. The version is then 4.
async function submitResult(result = RESULT) {
  await step(lab, 'collect', 1).expect(200);
  await step(lab, 'start', 2).expect(200);
  await step(lab, 'submit', 3, { result }).expect(200);
}

beforeAll(async () => {
  branch = await addBranch();
  const technician = () => addUser('LAB_TECHNICIAN', { branchId: branch.id });
  [lab, otherLab, reception, admin] = await Promise.all([
    as(await technician()),
    as(await technician()),
    as(await addUser('RECEPTIONIST', { branchId: branch.id })),
    as(await addUser('ADMIN')),
  ]);
  doctor = await addDoctor();
  doctorAgent = await as(doctor.user);
});
beforeEach(async () => {
  owner = await addPatient();
  patientAgent = await as(owner.user);
  order = await prisma.labOrder.create({
    data: {
      patientId: owner.patient.id,
      branchId: branch.id,
      orderedByDoctorId: doctor.doctor.id,
      testName: 'Complete Blood Count',
    },
  });
});
afterAll(() => prisma.$disconnect());

describe('a lab report', () => {
  it('goes from sample to patient, and every step is recorded', async () => {
    await submitResult();
    const read = () => patientAgent.get(`/api/lab-orders/${order.id}`).expect(200);
    expect((await read()).body.labOrder).toMatchObject({
      status: 'AWAITING_APPROVAL',
      result: null,
      resultEnteredBy: null,
    });

    await step(doctorAgent, 'release', 4).expect(200);
    expect((await read()).body.labOrder).toMatchObject({ status: 'RELEASED', result: RESULT });

    const history = await prisma.auditLog.findMany({
      where: { entityId: order.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(history.map((entry) => entry.action)).toEqual([
      'LAB_SAMPLE_COLLECTED',
      'LAB_TESTING_STARTED',
      'LAB_RESULT_SUBMITTED',
      'LAB_REPORT_RELEASED',
    ]);
    expect(JSON.stringify(history)).not.toContain(RESULT);
  });

  it('tells the patient once, without the result, even when approved twice', async () => {
    await submitResult();
    const answers = await Promise.all([1, 2, 3].map(() => step(doctorAgent, 'release', 4)));
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
    const notices = await prisma.notification.findMany({ where: { userId: owner.user.id } });
    expect(notices).toHaveLength(1);
    expect(notices[0].type).toBe('REPORT_RELEASED');
    expect(JSON.stringify(notices)).not.toContain(RESULT);
  });

  it('can be released for a walk-in patient without an account', async () => {
    await prisma.labOrder.update({
      where: { id: order.id },
      data: { patientId: (await addWalkIn()).id },
    });
    await submitResult();
    await step(doctorAgent, 'release', 4).expect(200);
  });

  it('cannot skip a step', async () => {
    await step(lab, 'start', 1).expect(409);
    await step(lab, 'submit', 1, { result: RESULT }).expect(409);
    await step(doctorAgent, 'release', 1).expect(409);
    expect((await saved()).status).toBe('ORDERED');
  });

  it('goes back to the laboratory with a reason, then forward again', async () => {
    await submitResult('Typing mistake');
    await step(doctorAgent, 'return', 4, { reason: ' ' }).expect(400);
    await step(doctorAgent, 'return', 4, { reason: 'Please check the unit' }).expect(200);

    const { body } = await lab.get(`/api/lab-orders/${order.id}`).expect(200);
    expect(body.labOrder).toMatchObject({
      status: 'TESTING',
      returnReason: 'Please check the unit',
    });
    const seenByPatient = await patientAgent.get(`/api/lab-orders/${order.id}`).expect(200);
    expect(seenByPatient.body.labOrder).toMatchObject({ result: null, returnReason: null });

    await step(lab, 'submit', 5, { result: RESULT }).expect(200);
    await step(doctorAgent, 'release', 6).expect(200);
    expect(await saved()).toMatchObject({ result: RESULT, returnReason: null });
  });

  it('is approved only in the version the doctor read', async () => {
    await submitResult('First result');
    // Sent back and corrected in one tab, while an old tab still shows the first result.
    await step(doctorAgent, 'return', 4, { reason: 'Wrong patient' }).expect(200);
    await step(lab, 'submit', 5, { result: 'Second result' }).expect(200);
    const { body } = await step(doctorAgent, 'release', 4).expect(409);
    expect(body.error.code).toBe('CHANGED_BY_SOMEONE_ELSE');
    expect((await saved()).status).toBe('AWAITING_APPROVAL');
  });

  it('keeps one result when two technicians submit at the same moment', async () => {
    await step(lab, 'collect', 1).expect(200);
    await step(lab, 'start', 2).expect(200);
    const answers = await Promise.all([
      step(lab, 'submit', 3, { result: 'From the first' }),
      step(otherLab, 'submit', 3, { result: 'From the second' }),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    const winner = answers.find((answer) => answer.status === 200);
    expect((await saved()).result).toBe(winner.body.labOrder.result);
  });

  it('is final once released, even for someone with database access', async () => {
    await submitResult();
    await step(doctorAgent, 'release', 4).expect(200);
    await step(doctorAgent, 'return', 5, { reason: 'Changed my mind' }).expect(409);
    const change = prisma.labOrder.update({ where: { id: order.id }, data: { result: 'Edited' } });
    await expect(change).rejects.toThrow(/cannot be changed/);
    const remove = prisma.labOrder.delete({ where: { id: order.id } });
    await expect(remove).rejects.toThrow(/cannot be changed/);
  });
});

describe('who may take a step', () => {
  it('only the laboratory of the same branch tests, and only the ordering doctor approves', async () => {
    const otherBranch = await addBranch();
    const elsewhere = await as(await addUser('LAB_TECHNICIAN', { branchId: otherBranch.id }));
    const otherDoctor = await as((await addDoctor()).user);
    await step(elsewhere, 'collect', 1).expect(404);
    for (const agent of [doctorAgent, reception, admin, patientAgent]) {
      await step(agent, 'collect', 1).expect(403);
    }

    await submitResult();
    await step(otherDoctor, 'release', 4).expect(404);
    for (const agent of [lab, reception, admin, patientAgent]) {
      await step(agent, 'release', 4).expect(403);
    }
    expect((await saved()).status).toBe('AWAITING_APPROVAL');
  });

  it('reception and admin follow progress without the result or the reason', async () => {
    await submitResult();
    await step(doctorAgent, 'return', 4, { reason: 'Private medical remark' }).expect(200);
    for (const agent of [reception, admin]) {
      const { body } = await agent.get('/api/lab-orders').expect(200);
      const seen = body.labOrders.find((item) => item.id === order.id);
      expect(seen).toMatchObject({ status: 'TESTING', result: null, returnReason: null });
    }
  });
});

describe('ordering a test', () => {
  let appointment;
  const orderTest = (agent, testName = 'Lipid Profile') =>
    agent.post('/api/lab-orders').send({ appointmentId: appointment.id, testName });

  beforeEach(async () => {
    const own = await addDoctor(); // a new doctor, so sessions never overlap
    doctor = own;
    doctorAgent = await as(own.user);
    const startsAt = new Date();
    const session = await prisma.doctorSession.create({
      data: {
        doctorId: own.doctor.id,
        branchId: branch.id,
        slotMinutes: 15,
        startsAt,
        endsAt: new Date(+startsAt + 3_600_000),
      },
    });
    appointment = await prisma.appointment.create({
      data: {
        sessionId: session.id,
        patientId: owner.patient.id,
        slotNumber: 1,
        status: 'IN_CONSULTATION',
      },
    });
  });

  it('sends it to the laboratory of the visit’s branch', async () => {
    const { body } = await orderTest(doctorAgent).expect(201);
    expect(body.labOrder).toMatchObject({
      status: 'ORDERED',
      patient: { id: owner.patient.id },
      branch: { id: branch.id },
    });
    const list = await lab.get('/api/lab-orders').expect(200);
    expect(list.body.labOrders.map((item) => item.id)).toContain(body.labOrder.id);
  });

  it('creates one order however often it is clicked', async () => {
    const names = ['Lipid Profile', 'lipid profile', ' Lipid  Profile '];
    const answers = await Promise.all(names.map((name) => orderTest(doctorAgent, name)));
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 200, 201]);
    expect(await prisma.labOrder.count({ where: { appointmentId: appointment.id } })).toBe(1);
  });

  it('is only for the doctor of that visit, after it has started', async () => {
    await orderTest(await as((await addDoctor()).user)).expect(404);
    await orderTest(lab).expect(403);
    await orderTest(patientAgent).expect(403);
    await prisma.appointment.update({
      where: { id: appointment.id },
      data: { status: 'CHECKED_IN' },
    });
    await orderTest(doctorAgent).expect(409);
  });
});
