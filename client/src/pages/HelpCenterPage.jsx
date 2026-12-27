import React from 'react';
import { Link } from 'react-router-dom';
import { HelpCircle, Ticket, QrCode, ShoppingBag, ShieldCheck, MessageSquare } from 'lucide-react';

export default function HelpCenterPage() {
  return (
    <div className="grid info-page-stack" style={{ gap: '1.5rem' }}>
      <section className="card info-hero-card">
        <div className="info-hero-badge">Centre d’aide Guinée-Event</div>
        <h1 style={{ margin: '0.45rem 0 0.65rem' }}>Comment pouvons-nous vous aider ?</h1>
        <p className="page-subtitle" style={{ maxWidth: '64ch' }}>
          Retrouvez ici le fonctionnement exact de la réservation, du paiement et de l’utilisation de
          vos billets QR sur Guinée-Event.
        </p>
      </section>

      <section id="reserver" className="card info-anchor-section">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <ShoppingBag size={20} style={{ color: 'var(--blue-modern)' }} />
          <h2 style={{ margin: 0 }}>Comment réserver ?</h2>
        </div>
        <ol className="info-step-list">
          <li>
            Parcourez les événements depuis <Link to="/" className="link-interactive">la page d’accueil</Link> (par recherche, ville, tarif ou catégorie) puis cliquez sur <strong>Voir les détails</strong>.
          </li>
          <li>
            Choisissez la catégorie et la quantité de billets souhaitée (Standard, VIP, VVIP…), puis indiquez le bénéficiaire de chaque billet (pour vous-même ou pour un proche).
          </li>
          <li>
            Validez la réservation : vos places sont temporairement bloquées pendant le choix du paiement.
          </li>
          <li>
            Choisissez le mode de paiement disponible (<strong>Mobile Money</strong> en ligne s’il est activé, ou <strong>Payer sur place</strong> auprès d’un agent avec votre référence unique <code>CMD-...</code>).
          </li>
        </ol>
      </section>

      <section id="billet-qr" className="card info-anchor-section">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <QrCode size={20} style={{ color: 'var(--coral)' }} />
          <h2 style={{ margin: 0 }}>Comment utiliser mon billet ?</h2>
        </div>
        <ul className="info-bullet-list">
          <li>
            Une fois le paiement confirmé, vos billets passent automatiquement au statut <strong>Approuvé</strong> et chaque QR Code devient actif.
          </li>
          <li>
            Retrouvez vos billets dans <Link to="/tickets" className="link-interactive">Mes billets</Link> (avec votre compte ou via recherche invité par numéro de commande + e-mail), téléchargez le PDF/QR PNG, ou ouvrez le lien sécurisé reçu par e-mail/WhatsApp/SMS.
          </li>
          <li>
            Présentez le QR Code à l’entrée le jour de l’événement. Chaque QR Code est unique et ne peut être validé qu’une seule fois par l’équipe de contrôle.
          </li>
        </ul>
      </section>

      <section id="faq" className="card info-anchor-section">
        <div className="row" style={{ marginBottom: '0.75rem' }}>
          <HelpCircle size={20} style={{ color: 'var(--navy)' }} />
          <h2 style={{ margin: 0 }}>Questions fréquentes</h2>
        </div>
        <div className="grid" style={{ gap: '0.85rem' }}>
          <div className="info-faq-item">
            <h3>Où voir les billets achetés pour un ami ?</h3>
            <p className="muted" style={{ margin: '0.25rem 0 0' }}>
              Si votre ami possède un compte, son billet apparaît directement dans son espace « Mes billets ». Vous retrouvez l’ensemble de votre achat et le suivi de chaque bénéficiaire dans <Link to="/orders" className="link-interactive">Mes commandes</Link>.
            </p>
          </div>
          <div className="info-faq-item">
            <h3>Mon billet « Paiement sur place » affiche encore « En attente »</h3>
            <p className="muted" style={{ margin: '0.25rem 0 0' }}>
              C’est normal : le choix du paiement sur place réserve vos places avec une référence unique, mais le QR Code n’est activé qu’après encaissement confirmé par un agent de billetterie autorisé.
            </p>
          </div>
          <div className="info-faq-item">
            <h3>Puis-je transférer mon billet à quelqu’un d’autre ?</h3>
            <p className="muted" style={{ margin: '0.25rem 0 0' }}>
              Oui, depuis votre espace <Link to="/tickets" className="link-interactive">Mes billets</Link> pour un billet valide : un nouveau QR Code et un nouveau lien sécurisé sont immédiatement générés pour le nouveau titulaire, et les anciens sont révoqués.
            </p>
          </div>
        </div>
      </section>

      <section id="contact" className="card info-anchor-section">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <MessageSquare size={20} style={{ color: 'var(--blue-modern)' }} />
          <h2 style={{ margin: 0 }}>Nous contacter</h2>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Pour toute question liée à un événement précis (horaires, accès, programme, modalités sur place), reportez-vous aux coordonnées indiquées directement sur la fiche de l’événement concerné.
        </p>
        <div className="row responsive-stack-xs">
          <Link to="/" className="btn btn-primary btn-sm">
            <Ticket size={15} /> Consulter un événement
          </Link>
          <Link to="/orders" className="btn btn-secondary btn-sm">
            <ShieldCheck size={15} /> Suivre mes commandes
          </Link>
          <Link to="/auth" className="btn btn-secondary btn-sm">
            Mon compte &amp; confidentialité
          </Link>
        </div>
      </section>
    </div>
  );
}
