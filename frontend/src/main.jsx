import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { LoginPage, RegisterPage, ResetPage } from './AuthPages';
import { BookingDetailPage, ProfilePage, Portal } from './ProfilePage';
import { AdminBookings } from './AdminBookings';
import { RoomsPage } from './RoomsPage';
import './style.css';

function GuestOnly({ children }) {
  const { user } = useAuth();
  const { state } = useLocation();
  const destination = /^\/(?:admin\/bookings|profile(?:\/bookings\/\d+)?|rooms|bookings\/\d+)\/?$/.test(state?.from)
    ? state.from : '/profile';
  return user ? <Navigate to={destination} replace /> : children;
}

function PrivatePortal() {
  const { user, sessionError, restore } = useAuth();
  const location = useLocation();

  if (sessionError) {
    return (
      <main className="page-status">
        <p role="alert">{sessionError}</p>
        <button type="button" className="button secondary" onClick={restore}>Повторить</button>
      </main>
    );
  }
  return user ? <Portal /> : <Navigate to="/login" state={{ from: location.pathname }} replace />;
}

function App() {
  const { ready, user } = useAuth();
  if (!ready) return <main className="page-status"><p role="status">Проверяем вход…</p></main>;

  return (
    <Routes>
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/reset-password" element={<GuestOnly><ResetPage /></GuestOnly>} />
      <Route element={<PrivatePortal />}>
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/admin/bookings" element={<AdminBookings />} />
        <Route path="/rooms" element={<RoomsPage />} />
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
