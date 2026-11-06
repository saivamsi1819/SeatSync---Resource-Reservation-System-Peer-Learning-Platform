import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { WalletProvider } from '../context/WalletContext';
import { SetPinModal } from '../components/SetPinModal';
import { TopUpModal } from '../components/TopUpModal';
import { RequireAuth } from '../components/RequireAuth';
import { RequireAdmin } from '../components/RequireAdmin';
import { AppShell } from '../components/AppShell';
import { AdminShell } from '../components/AdminShell';

import { LandingPage } from '../pages/LandingPage';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { DashboardPage } from '../pages/DashboardPage';
import { ResourcesPage } from '../pages/ResourcesPage';
import { ResourceDetailPage } from '../pages/ResourceDetailPage';
import { BookingsPage } from '../pages/BookingsPage';
import { LearningPage } from '../pages/LearningPage';
import { EquipmentPage } from '../pages/EquipmentPage';
import { EventsPage } from '../pages/EventsPage';
import { ProfilePage } from '../pages/ProfilePage';
import { WalletPage } from '../pages/WalletPage';
import { NotFoundPage } from '../pages/NotFoundPage';

// Admin Portal Pages (Phase 5)
import { AdminOverviewPage } from '../pages/admin/AdminOverviewPage';
import { AdminResourcesPage } from '../pages/admin/AdminResourcesPage';
import { AdminBookingsPage } from '../pages/admin/AdminBookingsPage';
import { AdminMaintenancePage } from '../pages/admin/AdminMaintenancePage';
import { AdminEquipmentPage } from '../pages/admin/AdminEquipmentPage';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import { AdminLabPage } from '../pages/admin/AdminLabPage';

function ScrollToTop() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <WalletProvider>
          <ScrollToTop />
          <SetPinModal />
          <TopUpModal />
          <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          {/* Student App Shell */}
          <Route element={<RequireAuth />}>
            <Route path="/app" element={<AppShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="rooms" element={<ResourcesPage />} />
              <Route path="rooms/:resourceId" element={<ResourceDetailPage />} />
              <Route path="bookings" element={<BookingsPage />} />
              <Route path="learning" element={<LearningPage />} />
              <Route path="equipment" element={<EquipmentPage />} />
              <Route path="events" element={<EventsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="wallet" element={<WalletPage />} />
            </Route>
          </Route>

          {/* Administrator Portal Shell (Phase 5) */}
          <Route element={<RequireAdmin />}>
            <Route path="/admin" element={<AdminShell />}>
              <Route index element={<AdminOverviewPage />} />
              <Route path="resources" element={<AdminResourcesPage />} />
              <Route path="bookings" element={<AdminBookingsPage />} />
              <Route path="maintenance" element={<AdminMaintenancePage />} />
              <Route path="equipment" element={<AdminEquipmentPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="lab" element={<AdminLabPage />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </WalletProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
