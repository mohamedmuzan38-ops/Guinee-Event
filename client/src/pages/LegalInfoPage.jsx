import React from 'react';
import { Link } from 'react-router-dom';
import { FileText, ShieldCheck, RefreshCw, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function LegalInfoPage() {
  const { user } = useAuth();

  return (
    <div className="grid info-page-stack" style={{ gap: '1.5rem' }}>
      <section className="card info-hero-card">
        <div className="info-hero-badge">Informations &amp; Engagements</div>
        <h1 style={{ margin: '0.45rem 0 0.65rem' }}>Conditions &amp; politiques de la plateforme</h1>
        <p className="page-subtitle" style={{ maxWidth: '64ch' }}>
          Transparence sur l’utilisation de Guinée-Event, la protection de vos données personnelles et
          les règles de gestion des commandes et remboursements.
        </p>
      </section>

      <section id="cgu" className="card info-anchor-section">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <FileText size={20} style={{ color: 'var(--navy)' }} />
          <h2 style={{ margin: 0 }}>Conditions générales d’utilisation</h2>
        </div>
        <ul className="info-bullet-list">
          <li>
            <strong>Validité des billets :</strong> chaque billet émis sur Guinée-Event est nominatif,
            associé à une catégorie définie par l’organisateur et muni d’un QR Code unique à usage
            strictement individuel (un seul scan d’entrée autorisé).
          </li>
          <li>
            <strong>Réservations non payées :</strong> une réservation temporaire expire si le paiement
            n’est pas finalisé dans le délai imparti, libérant automatiquement les places pour les
            autres participants et la liste d’attente.
          </li>
          <li>
            <strong>Sécurité des paiements :</strong> les billets ne sont jamais validés sur simple
            capture d’écran. Seule une confirmation officielle fournisseur ou un encaissement validé
            par un agent autorisé active le billet.
          </li>
        </ul>
      </section>

      <section id="confidentialite" className="card info-anchor-section">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <ShieldCheck size={20} style={{ color: 'var(--blue-modern)' }} />
          <h2 style={{ margin: 0 }}>Politique de confidentialité</h2>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Les données saisies lors de votre inscription ou de vos achats (nom, adresse e-mail, numéro
          de téléphone guinéen, réponses aux formulaires d’événement) servent exclusivement à la
          gestion des billets, à l’attribution aux bénéficiaires et à l’envoi des confirmations.
        </p>
        <p className="muted" style={{ marginBottom: '0.85rem' }}>
          Vous pouvez à tout moment exporter l’ensemble de vos données au format JSON ou supprimer et
          anonymiser définitivement votre compte depuis votre espace personnel.
        </p>
        <Link to="/auth" className="btn btn-secondary btn-sm">
          Gérer mes données &amp; confidentialité
        </Link>
      </section>

      <section id="remboursement" className="card info-anchor-section">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <RefreshCw size={20} style={{ color: 'var(--coral)' }} />
          <h2 style={{ margin: 0 }}>Politique de remboursement</h2>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Les conditions d’annulation et de remboursement applicables à chaque billet sont définies
          pour chaque événement et affichées clairement avant la validation de votre réservation sur
          la fiche de l’événement.
        </p>
        <p className="muted" style={{ marginBottom: 0 }}>
          En cas d’annulation d’une commande approuvée ou de litige traité par l’administration, le
          statut des billets concernés est immédiatement révoqué et les places sont remises en stock.
        </p>
      </section>

      <section id="organisateur" className="card between responsive-stack-xs">
        <div>
          <h2 style={{ margin: '0 0 0.25rem' }}>Devenir organisateur sur Guinée-Event</h2>
          <p className="muted" style={{ margin: 0 }}>
            Créez un compte organisateur pour publier vos événements, configurer vos catégories de
            billets et suivre vos entrées en temps réel.
          </p>
        </div>
        <Link
          to={user && ['organizer', 'admin'].includes(user.role) ? '/organizer' : '/auth?mode=register'}
          className="btn btn-coral"
        >
          <span>{user && ['organizer', 'admin'].includes(user.role) ? 'Accéder à mon espace' : 'Créer un compte organisateur'}</span>
          <ArrowRight size={16} />
        </Link>
      </section>
    </div>
  );
}
