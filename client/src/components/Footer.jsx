import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ShieldCheck, Globe } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

const CONFIGURED_SOCIALS = [
  import.meta.env.VITE_SOCIAL_FACEBOOK && {
    name: 'Facebook',
    href: import.meta.env.VITE_SOCIAL_FACEBOOK,
    short: 'f',
  },
  import.meta.env.VITE_SOCIAL_INSTAGRAM && {
    name: 'Instagram',
    href: import.meta.env.VITE_SOCIAL_INSTAGRAM,
    short: 'ig',
  },
  import.meta.env.VITE_SOCIAL_LINKEDIN && {
    name: 'LinkedIn',
    href: import.meta.env.VITE_SOCIAL_LINKEDIN,
    short: 'in',
  },
  import.meta.env.VITE_SOCIAL_X && {
    name: 'X',
    href: import.meta.env.VITE_SOCIAL_X,
    short: 'x',
  },
].filter(Boolean);

export default function Footer() {
  const { user } = useAuth();
  const footerRef = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = footerRef.current;
    if (!node) return undefined;
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.06 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const currentYear = new Date().getFullYear();
  const organizerHref =
    user && ['organizer', 'admin'].includes(user.role) ? '/organizer' : '/auth?mode=register';

  return (
    <footer ref={footerRef} className={`footer${visible ? ' footer--visible' : ''}`}>
      <div className="footer-shell">
        {/* Grille principale à 4 colonnes */}
        <div className="footer-grid">
          {/* Colonne 1 : À propos */}
          <div className="footer-col footer-col--brand">
            <Link to="/" className="footer-logo-lockup" aria-label="Guinée-Event Accueil">
              <img
                src="/logo-guineevent.jpg"
                alt="Logo Guinée-Event"
                className="footer-logo-img"
                loading="lazy"
                decoding="async"
              />
              <span className="footer-logo-text">
                Guinée-<span className="footer-logo-accent">Event</span>
              </span>
            </Link>
            <p className="footer-about-text">
              Plateforme moderne de billetterie en ligne et de gestion d’événements : réservation en
              quelques clics, paiement Mobile Money ou sur place auprès d’un agent, et contrôle par
              QR Code unique.
            </p>
            <div className="footer-trust-pill">
              <ShieldCheck size={14} />
              <span>Billets QR sécurisés &amp; vérifiés</span>
            </div>

            {CONFIGURED_SOCIALS.length > 0 && (
              <div className="footer-social-list" aria-label="Réseaux sociaux Guinée-Event">
                {CONFIGURED_SOCIALS.map((soc) => (
                  <a
                    key={soc.name}
                    href={soc.href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="footer-social-link"
                    aria-label={soc.name}
                    title={soc.name}
                  >
                    <Globe size={15} />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Colonne 2 : Navigation */}
          <div className="footer-col">
            <h3 className="footer-col-title">Navigation</h3>
            <ul className="footer-nav-list">
              <li>
                <Link to="/" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Accueil</span>
                </Link>
              </li>
              <li>
                <Link to="/#events" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Événements</span>
                </Link>
              </li>
              <li>
                <Link to="/#categories" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Catégories</span>
                </Link>
              </li>
              <li>
                <Link to="/tickets" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Mes billets</span>
                </Link>
              </li>
              <li>
                <Link to="/a-propos" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>À propos</span>
                </Link>
              </li>
            </ul>
          </div>

          {/* Colonne 3 : Assistance */}
          <div className="footer-col">
            <h3 className="footer-col-title">Assistance</h3>
            <ul className="footer-nav-list">
              <li>
                <Link to="/aide" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Centre d’aide</span>
                </Link>
              </li>
              <li>
                <Link to="/aide#faq" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Questions fréquentes</span>
                </Link>
              </li>
              <li>
                <Link to="/aide#reserver" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Comment réserver ?</span>
                </Link>
              </li>
              <li>
                <Link to="/aide#billet-qr" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Comment utiliser mon billet ?</span>
                </Link>
              </li>
              <li>
                <Link to="/aide#contact" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Nous contacter</span>
                </Link>
              </li>
            </ul>
          </div>

          {/* Colonne 4 : Informations */}
          <div className="footer-col">
            <h3 className="footer-col-title">Informations</h3>
            <ul className="footer-nav-list">
              <li>
                <Link to="/informations#cgu" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Conditions générales d’utilisation</span>
                </Link>
              </li>
              <li>
                <Link to="/informations#confidentialite" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Politique de confidentialité</span>
                </Link>
              </li>
              <li>
                <Link to="/informations#remboursement" className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Politique de remboursement</span>
                </Link>
              </li>
              <li>
                <Link to={organizerHref} className="footer-nav-link">
                  <ChevronRight size={14} />
                  <span>Devenir organisateur</span>
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bas du Footer */}
        <div className="footer-bottom">
          <span>© {currentYear} Guinée-Event. Tous droits réservés.</span>
          <span className="footer-origin-badge">Conçu avec passion en Guinée 🇬🇳</span>
        </div>
      </div>
    </footer>
  );
}
