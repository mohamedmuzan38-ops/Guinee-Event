import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import EventsListPage from './pages/EventsListPage.jsx';

const EventDetailPage = lazy(() => import('./pages/EventDetailPage.jsx'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage.jsx'));
const MyTicketsPage = lazy(() => import('./pages/MyTicketsPage.jsx'));
const MyOrdersPage = lazy(() => import('./pages/MyOrdersPage.jsx'));
const OrganizerDashboardPage = lazy(() => import('./pages/OrganizerDashboardPage.jsx'));
const ScannerPage = lazy(() => import('./pages/ScannerPage.jsx'));
const AgentCashierPage = lazy(() => import('./pages/AgentCashierPage.jsx'));
const AdminPage = lazy(() => import('./pages/AdminPage.jsx'));
const AuthPage = lazy(() => import('./pages/AuthPage.jsx'));
const PublicTicketPage = lazy(() => import('./pages/PublicTicketPage.jsx'));
const AboutPage = lazy(() => import('./pages/AboutPage.jsx'));
const HelpCenterPage = lazy(() => import('./pages/HelpCenterPage.jsx'));
const LegalInfoPage = lazy(() => import('./pages/LegalInfoPage.jsx'));

function RouteLoader() {
  return (
    <div className="card" style={{ maxWidth: 680, margin: '1rem auto' }} aria-busy="true" aria-label="Chargement de la page">
      <div className="skeleton-body" style={{ padding: 0 }}>
        <div className="skeleton-shimmer skeleton-line" style={{ width: '42%', height: 24 }} />
        <div className="skeleton-shimmer skeleton-line" style={{ width: '82%' }} />
        <div className="skeleton-shimmer" style={{ width: '100%', height: 120 }} />
      </div>
    </div>
  );
}

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (hash) {
      const targetId = hash.slice(1);
      const timer = setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
        }
      }, 60);
      return () => clearTimeout(timer);
    }
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'instant' });
    return undefined;
  }, [pathname, hash]);

  return null;
}

function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted">Chargement...</p>;
  if (!user) return <Navigate to="/auth" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function AppShell() {
  const location = useLocation();
  const { user } = useAuth();
  const isFullAuthStage = location.pathname === '/auth' && !user;

  return (
    <div className="app-shell">
      <ScrollManager />
      <Navbar />
      <main className={isFullAuthStage ? 'container container--full' : 'container'}>
        <div key={location.pathname} className="page-transition">
          <Suspense fallback={<RouteLoader />}>
            <Routes>
          <Route path="/" element={<EventsListPage />} />
          <Route path="/events/:id" element={<EventDetailPage />} />
          <Route path="/checkout/:orderId" element={<CheckoutPage />} />
          <Route path="/tickets" element={<MyTicketsPage />} />
          <Route path="/orders" element={<MyOrdersPage />} />
          <Route path="/ticket/:shareToken" element={<PublicTicketPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/a-propos" element={<AboutPage />} />
          <Route path="/aide" element={<HelpCenterPage />} />
          <Route path="/informations" element={<LegalInfoPage />} />
          <Route
            path="/organizer"
            element={
              <ProtectedRoute roles={['organizer', 'admin']}>
                <OrganizerDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/scanner"
            element={
              <ProtectedRoute roles={['organizer', 'scanner', 'admin']}>
                <ScannerPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cashier"
            element={
              <ProtectedRoute roles={['organizer', 'scanner', 'admin']}>
                <AgentCashierPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={['admin']}>
                <AdminPage />
              </ProtectedRoute>
            }
          />
            </Routes>
          </Suspense>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AuthProvider>
  );
}
