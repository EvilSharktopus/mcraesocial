// src/App.jsx
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './auth/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import LegacyNotice from './components/LegacyNotice';

import Login        from './pages/Login';
import Dashboard    from './pages/Dashboard';
import Reading      from './pages/Reading';
import Seminar      from './pages/Seminar';
import Teacher      from './pages/Teacher';
import StudyPackage from './pages/StudyPackage';
import FinalProject from './pages/FinalProject';
import CountryProject from './pages/CountryProject';

// One Reading per time period. Going from one period straight to the next
// (the missing-work queue does) would otherwise keep the same component, and
// with it the last period's marker and text, ready to be autosaved into this
// one. Keying on the id gives each period a fresh page.
function ReadingRoute() {
  const { id } = useParams();
  return <Reading key={id} />;
}

function RootRedirect() {
  const { user, isTeacher, isLegacyStudent } = useAuth();
  // Signed in but the role has not come back yet — hold, don't guess.
  if (user === undefined || (user && isTeacher === undefined)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ backgroundColor: 'var(--pg-bg)' }}>
        <div
          className="w-8 h-8 rounded-full border-4 animate-spin"
          style={{ borderColor: 'var(--pg-border2)', borderTopColor: 'var(--pg-primary)' }}
        />
        <p className="text-sm" style={{ color: 'var(--pg-muted)' }}>Signing you in…</p>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (isLegacyStudent) return <LegacyNotice />;
  return <Navigate to={isTeacher ? '/teacher' : '/dashboard'} replace />;
}

export default function App() {
  const basename = window.location.pathname.startsWith('/gravity') ? '/gravity' : '';

  return (
    <ThemeProvider>
      <ErrorBoundary>
        <BrowserRouter basename={basename}>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/" element={<RootRedirect />} />
              <Route path="/dashboard"     element={<ProtectedRoute role="student"><Dashboard /></ProtectedRoute>} />
              <Route path="/reading/:id"   element={<ProtectedRoute role="student"><ReadingRoute /></ProtectedRoute>} />
              <Route path="/study-package" element={<ProtectedRoute role="student"><StudyPackage /></ProtectedRoute>} />
              <Route path="/final-project" element={<ProtectedRoute role="student"><FinalProject /></ProtectedRoute>} />
              <Route path="/country-project" element={<ProtectedRoute role="student"><CountryProject /></ProtectedRoute>} />
              <Route path="/teacher/country-project" element={<ProtectedRoute role="teacher"><CountryProject preview /></ProtectedRoute>} />
              <Route path="/teacher/student-view" element={<ProtectedRoute role="teacher"><FinalProject preview /></ProtectedRoute>} />
              <Route path="/teacher"       element={<ProtectedRoute role="teacher"><Teacher /></ProtectedRoute>} />
              <Route path="/seminar/:id"   element={<ProtectedRoute role="teacher"><Seminar /></ProtectedRoute>} />
              <Route path="*"              element={<Navigate to="/" replace />} />
            </Routes>
          </AuthProvider>
        </BrowserRouter>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
