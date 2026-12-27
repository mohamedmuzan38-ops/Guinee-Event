import React from 'react';
import { Link } from 'react-router-dom';
import { QrCode, ShieldCheck, Smartphone, Users, Calendar, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function AboutPage() {
  const { user } = useAuth();

  return (
    <div className="grid info-page-stack" style={{ gap: '1.5rem' }}>
      <section className="card info-hero-card">
        <div className="info-hero-badge">À propos de Guinée-Event</div>
        <h1 style={{ margin: '0.45rem 0 0.65rem' }}>
          La billetterie digitale conçue pour simplifier vos événements
        </h1>
        <p className="page-subtitle" style={{ maxWidth: '64ch' }}>
          Guinée-Event réunit organisateurs, participants et agents de contrôle autour d’une
          plateforme fiable de réservation, de paiement et de validation d’accès par QR Code unique.
        </p>
        <div className="row responsive-stack-xs" style={{ marginTop: '1.2rem' }}>
          <Link to="/" className="btn btn-coral">
            <span>Découvrir les événements</span>
            <ArrowRight size={16} />
          </Link>
          <Link
            to={user && ['organizer', 'admin'].includes(user.role) ? '/organizer' : '/auth?mode=register'}
            className="btn btn-secondary"
          >
            <span>{user && ['organizer', 'admin'].includes(user.role) ? 'Mon espace organisateur' : 'Devenir organisateur'}</span>
          </Link>
        </div>
      </section>

      <div className="grid grid-2">
        <article className="card">
          <div className="info-icon-pill"><QrCode size={20} /></div>
          <h2 style={{ margin: '0.5rem 0 0.45rem' }}>Contrôle d’accès rapide &amp; anti-fraude</h2>
          <p className="muted" style={{ margin: 0 }}>
            Chaque billet génère un QR Code unique signé cryptographiquement (HMAC). À l’entrée, le
            scan vérifie immédiatement la validité du billet pour l’événement concerné et empêche
            toute réutilisation multiple.
          </p>
        </article>

        <article className="card">
          <div className="info-icon-pill"><Smartphone size={20} /></div>
          <h2 style={{ margin: '0.5rem 0 0.45rem' }}>Paiement adapté aux réalités locales</h2>
          <p className="muted" style={{ margin: 0 }}>
            Selon la configuration de la plateforme, les participants peuvent régler par Mobile Money
            (lorsqu’un opérateur est activé) ou réserver pour payer sur place auprès d’un agent de
            billetterie autorisé (Espèces, Orange Money, MTN Mobile Money).
          </p>
        </article>

        <article className="card">
          <div className="info-icon-pill"><Users size={20} /></div>
          <h2 style={{ margin: '0.5rem 0 0.45rem' }}>Achat groupé &amp; attribution par bénéficiaire</h2>
          <p className="muted" style={{ margin: 0 }}>
            Vous pouvez acheter un billet pour vous-même et pour vos proches dans une même commande :
            chaque participant retrouve son propre billet dans « Mes billets », tandis que l’acheteur
            suit toute sa commande dans « Mes commandes ».
          </p>
        </article>

        <article className="card">
          <div className="info-icon-pill"><ShieldCheck size={20} /></div>
          <h2 style={{ margin: '0.5rem 0 0.45rem' }}>Suivi en temps réel pour les organisateurs</h2>
          <p className="muted" style={{ margin: 0 }}>
            Les organisateurs créent leurs catégories (Standard, VIP, VVIP), gèrent leurs affiches,
            suivent les ventes et contrôlent les entrées (y compris via le mode scan hors-ligne) depuis
            leur tableau de bord dédié.
          </p>
        </article>
      </div>

      <section className="card between responsive-stack-xs">
        <div className="meta-item">
          <Calendar size={20} />
          <div>
            <strong>Besoin d’assistance ?</strong>
            <div className="muted">Consultez les guides étape par étape dans notre Centre d’aide.</div>
          </div>
        </div>
        <Link to="/aide" className="btn btn-primary btn-sm">
          Ouvrir le Centre d’aide
        </Link>
      </section>
    </div>
  );
}
