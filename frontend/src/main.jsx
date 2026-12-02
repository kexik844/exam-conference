import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { LoginPage, RegisterPage, ResetPage } from './AuthPages';
import { ProfilePage } from './ProfilePage';
import './style.css';

function GuestOnly({ children }) {
  const { user } = useAuth();
  const { state } = useLocation();
  const destination = /^\/profile(?:\/bookings\/\d+)?$/.test(state?.from) ? state.from : '/profile';
  return user ? <Navigate to={destination} replace /> : children;
}

function PrivateProfile() {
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
  return user ? <ProfilePage /> : <Navigate to="/login" state={{ from: location.pathname }} replace />;
}

function App() {
  const { ready, user } = useAuth();
  if (!ready) return <main className="page-status"><p role="status">Проверяем вход…</p></main>;

  return (
    <Routes>
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/reset-password" element={<GuestOnly><ResetPage /></GuestOnly>} />
      <Route path="/profile" element={<PrivateProfile />} />
      <Route path="/profile/bookings/:bookingId" element={<PrivateProfile />} />
      <Route path="*" element={<Navigate to={user ? '/profile' : '/login'} replace />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AuthProvider><App /></AuthProvider>
  </BrowserRouter>,
);
