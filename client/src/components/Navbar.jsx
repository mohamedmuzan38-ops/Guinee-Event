import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Calendar, Ticket, ShoppingBag, LayoutDashboard, QrCode, Store, Shield, LogIn, LogOut, User, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const isActive = (path) => (location.pathname === path ? 'nav-link active' : 'nav-link');
  const closeMenu = () => setMenuOpen(false);
  const firstName = user?.name ? user.name.trim().split(/\s+/)[0] : 'Profil';
  const avatarInitial = (user?.name || 'U').trim().charAt(0).toUpperCase();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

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
