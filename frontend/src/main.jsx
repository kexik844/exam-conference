import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { LoginPage, RegisterPage, ResetPage } from './AuthPages';
import { BookingDetailPage, ProfilePage, Portal } from './ProfilePage';
import { AdminBookings } from './AdminBookings';
import { BookingCreatePage, RoomsPage } from './RoomsPage';
import { Button, Loader } from './Ui';
import './style.css';

function GuestOnly({ children }) {
  const { user } = useAuth();
  const { state } = useLocation();
  const from = state?.from || '';
  const destination = /^\/(?:admin\/bookings|profile(?:\/bookings\/\d+)?|rooms(?:\/\d+\/book)?|bookings\/\d+)\/?$/.test(from.split('?')[0])
    ? from : '/profile';
  return user ? <Navigate to={destination} replace /> : children;
}

function PrivatePortal() {
  const { user, sessionError, restore } = useAuth();
  const location = useLocation();

  if (sessionError) {
    return (
      <main className="page-status">
        <p role="alert">{sessionError}</p>
        <Button onClick={restore}>Повторить</Button>
      </main>
    );
  }
  return user ? <Portal /> : <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
}

function App() {
  const { ready, user } = useAuth();
  if (!ready) return <main className="page-status"><Loader>Проверяем вход…</Loader></main>;

  return (
    <Routes>
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/reset-password" element={<GuestOnly><ResetPage /></GuestOnly>} />
      <Route element={<PrivatePortal />}>
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/admin/bookings" element={<AdminBookings />} />
        <Route path="/rooms" element={<RoomsPage />} />
        <Route path="/rooms/:id/book" element={<BookingCreatePage />} />
        <Route path="/bookings/:id" element={<BookingDetailPage />} />
        <Route path="/profile/bookings/:id" element={<BookingDetailPage />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/profile' : '/login'} replace />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AuthProvider><App /></AuthProvider>
  </BrowserRouter>,
);
