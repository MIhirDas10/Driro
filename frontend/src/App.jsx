import { Route, Routes } from 'react-router';
import { Layout } from './components/Layout.jsx';
import { RequireUser } from './components/RequireUser.jsx';
import { AppointmentsPage } from './pages/AppointmentsPage.jsx';
import { FindDoctorPage } from './pages/FindDoctorPage.jsx';
import { FollowUpsPage } from './pages/FollowUpsPage.jsx';
import { LabPage } from './pages/LabPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { NotificationsPage } from './pages/NotificationsPage.jsx';
import { PatientsPage } from './pages/PatientsPage.jsx';
import { QueuePage } from './pages/QueuePage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { SessionPage } from './pages/SessionPage.jsx';
import { TodayPage } from './pages/TodayPage.jsx';

// Hiding a page here is only for convenience. The API checks every request.
const only = (page, ...roles) => <RequireUser roles={roles}>{page}</RequireUser>;

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<FindDoctorPage />} />
        <Route path="sessions/:id" element={<SessionPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="appointments" element={only(<AppointmentsPage />, 'PATIENT')} />
        <Route
          path="queue/:id"
          element={only(<QueuePage />, 'PATIENT', 'RECEPTIONIST', 'DOCTOR', 'ADMIN')}
        />
        <Route path="today" element={only(<TodayPage />, 'RECEPTIONIST', 'DOCTOR', 'ADMIN')} />
        <Route
          path="patients"
          element={only(<PatientsPage />, 'RECEPTIONIST', 'DOCTOR', 'ADMIN')}
        />
        <Route path="notifications" element={only(<NotificationsPage />, 'PATIENT')} />
        <Route path="follow-ups" element={only(<FollowUpsPage />, 'RECEPTIONIST', 'ADMIN')} />
        <Route path="lab" element={only(<LabPage />)} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
