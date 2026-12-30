import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell,
  Calendar,
  CheckCheck,
  Ticket,
  ShoppingBag,
  LayoutDashboard,
  QrCode,
  Store,
  Shield,
  LogIn,
  LogOut,
  User,
  Menu,
  X,
} from 'lucide-react';
import { apiRequest, formatDate } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const notifRef = useRef(null);

  const isActive = (path) => (location.pathname === path ? 'nav-link active' : 'nav-link');
  const closeMenu = () => setMenuOpen(false);
  const firstName = user?.name ? user.name.trim().split(/\s+/)[0] : 'Profil';
  const avatarInitial = (user?.name || 'U').trim().charAt(0).toUpperCase();

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const data = await apiRequest('/api/notifications/mine');
      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount || 0));
    } catch {
      // ignorer erreur réseau ponctuelle
    }
  }, [user]);

  useEffect(() => {
    setMenuOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    loadNotifications();
    if (!user) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadNotifications();
      }
    }, 20_000);
    return () => clearInterval(timer);
  }, [user, loadNotifications]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen && !notifOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setNotifOpen(false);
      }
    };
    const onPointerDown = (e) => {
      if (notifOpen && notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [menuOpen, notifOpen]);

  async function handleToggleNotifications() {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next) {
      setMenuOpen(false);
      await loadNotifications();
    }
  }

  async function handleMarkAllRead() {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      const nowIso = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at || nowIso })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  }

  async function handleMarkOneRead(notif) {
    if (notif.read_at) return;
    try {
      await apiRequest(`/api/notifications/${notif.id}/read`, { method: 'POST' });
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read_at: new Date().toISOString() } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  }

  return (
    <>
      {menuOpen && (
        <div
          className="nav-mobile-backdrop"
          aria-hidden="true"
          onClick={closeMenu}
        />
      )}
      <header className={`navbar${scrolled ? ' navbar--scrolled' : ''}`}>
        <div className="navbar-inner">
          <Link to="/" className="brand" aria-label="Guinée-Event Accueil" onClick={closeMenu}>
            <img
              src="/logo-guineevent.jpg"
              alt="Logo Guinée-Event"
              className="brand-logo-img"
              decoding="async"
            />
            <span className="brand-wordmark">
              Guinée-<span className="brand-wordmark-accent">Event</span>
            </span>
          </Link>

          <nav className="nav-links nav-links--desktop" aria-label="Navigation principale">
            <Link to="/" className={isActive('/')}>
              <Calendar size={16} />
              <span>Événements</span>
            </Link>
            <Link to="/tickets" className={isActive('/tickets')}>
              <Ticket size={16} />
              <span>Mes billets</span>
            </Link>
            {user && (
              <Link to="/orders" className={isActive('/orders')}>
                <ShoppingBag size={16} />
                <span>Mes commandes</span>
              </Link>
            )}
            {user && ['organizer', 'admin'].includes(user.role) && (
              <Link to="/organizer" className={isActive('/organizer')}>
                <LayoutDashboard size={16} />
                <span>Organisateur</span>
              </Link>
            )}
            {user && ['organizer', 'scanner', 'admin'].includes(user.role) && (
              <>
                <Link to="/scanner" className={isActive('/scanner')}>
                  <QrCode size={16} />
                  <span>Scanner</span>
                </Link>
                <Link to="/cashier" className={isActive('/cashier')}>
                  <Store size={16} />
                  <span>Encaissement</span>
                </Link>
              </>
            )}
            {user?.role === 'admin' && (
              <Link to="/admin" className={isActive('/admin')}>
                <Shield size={16} />
                <span>Admin</span>
              </Link>
            )}
            <span className="nav-divider" aria-hidden="true" />
            {user ? (
              <>
                <Link
                  to="/auth"
                  className={`${isActive('/auth')} nav-user-pill`}
                  aria-label="Profil utilisateur"
                  title={`Profil de ${user.name}`}
                >
                  <span className="nav-user-avatar" aria-hidden="true">{avatarInitial}</span>
                  <span>{firstName}</span>
                </Link>
                <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>
                  <LogOut size={15} />
                  <span>Déconnexion</span>
                </button>
              </>
            ) : (
              <Link to="/auth" className="btn btn-primary btn-sm">
                <LogIn size={15} />
                <span>Connexion</span>
              </Link>
            )}
          </nav>

          <div className="nav-right-controls">
            {user && (
              <div className="nav-notif-wrap" ref={notifRef}>
                <button
                  type="button"
                  className={`nav-notif-btn${notifOpen ? ' open' : ''}`}
                  aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} non lues)` : ''}`}
                  aria-expanded={notifOpen}
                  onClick={handleToggleNotifications}
                >
                  <Bell size={18} />
                  {unreadCount > 0 && (
                    <span className="nav-notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
                  )}
                </button>

                {notifOpen && (
                  <div className="nav-notif-dropdown" role="dialog" aria-label="Vos notifications">
                    <div className="nav-notif-head">
                      <strong>Notifications ({notifications.length})</strong>
                      {unreadCount > 0 && (
                        <button type="button" className="nav-notif-readall" onClick={handleMarkAllRead}>
                          <CheckCheck size={14} />
                          <span>Tout lire</span>
                        </button>
                      )}
                    </div>
                    <div className="nav-notif-list">
                      {notifications.length === 0 ? (
                        <p className="muted" style={{ margin: 0, padding: '1rem', fontSize: '0.86rem' }}>
                          Aucune notification pour le moment.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            className={`nav-notif-item${n.read_at ? '' : ' unread'}`}
                            onClick={() => handleMarkOneRead(n)}
                          >
                            <div className="nav-notif-item-top">
                              <strong>{n.subject}</strong>
                              {!n.read_at && <span className="nav-notif-dot" aria-hidden="true" />}
                            </div>
                            <p className="nav-notif-item-body">{n.body}</p>
                            <span className="nav-notif-item-time">{formatDate(n.created_at)}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="nav-toggle-btn"
              aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        <nav className={`nav-mobile-drawer ${menuOpen ? 'open' : ''}`} aria-label="Navigation mobile">
          <Link to="/" className={isActive('/')} onClick={closeMenu}>
            <Calendar size={17} />
            <span>Événements</span>
          </Link>
          <Link to="/tickets" className={isActive('/tickets')} onClick={closeMenu}>
            <Ticket size={17} />
            <span>Mes billets</span>
          </Link>
          {user && (
            <Link to="/orders" className={isActive('/orders')} onClick={closeMenu}>
              <ShoppingBag size={17} />
              <span>Mes commandes</span>
            </Link>
          )}
          {user && ['organizer', 'admin'].includes(user.role) && (
            <Link to="/organizer" className={isActive('/organizer')} onClick={closeMenu}>
              <LayoutDashboard size={17} />
              <span>Organisateur</span>
            </Link>
          )}
          {user && ['organizer', 'scanner', 'admin'].includes(user.role) && (
            <>
              <Link to="/scanner" className={isActive('/scanner')} onClick={closeMenu}>
                <QrCode size={17} />
                <span>Scanner</span>
              </Link>
              <Link to="/cashier" className={isActive('/cashier')} onClick={closeMenu}>
                <Store size={17} />
                <span>Encaissement</span>
              </Link>
            </>
          )}
          {user?.role === 'admin' && (
            <Link to="/admin" className={isActive('/admin')} onClick={closeMenu}>
              <Shield size={17} />
              <span>Admin</span>
            </Link>
          )}
          <div className="nav-mobile-actions">
            {user ? (
              <>
                <Link to="/auth" className="btn btn-secondary btn-sm" onClick={closeMenu}>
                  <User size={15} />
                  <span>Profil ({firstName})</span>
                </Link>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    logout();
                    closeMenu();
                  }}
                >
                  <LogOut size={15} />
                  <span>Déconnexion</span>
                </button>
              </>
            ) : (
              <Link to="/auth" className="btn btn-primary btn-sm" onClick={closeMenu}>
                <LogIn size={15} />
                <span>Connexion</span>
              </Link>
            )}
          </div>
        </nav>
      </header>
    </>
  );
}
