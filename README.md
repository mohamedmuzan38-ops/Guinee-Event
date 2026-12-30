# Guinée-Event — Application de gestion d’événements, inscriptions & tickets QR

Implémentation complète (v1) basée sur le [cahier des charges](docs/cahier-des-charges.md).

## Fonctionnalités incluses
- **Découverte & inscriptions** : recherche et filtres multi-critères (catégorie, lieu, tarif), inscription avec ou sans compte (mode invité), tickets groupés nominatifs, formulaires configurables, codes promo, liste d’attente automatique.
- **Réservation & paiement** : verrouillage temporaire de 10 minutes avec libération automatique, paiement en ligne Mobile Money (webhooks signés HMAC-SHA256 & vérification fournisseur) et paiement sur place encaissé par un agent autorisé (`/cashier`), reçus, remboursements et séparation **Mes billets** / **Mes commandes**.
- **Tickets QR sécurisés** : jetons signés cryptographiquement (`HMAC-SHA256`), téléchargement en PDF (`pdfkit`), renvoi par notification, transfert de titulaire avec révocation de l’ancien QR code.
- **Contrôle d’accès (Scanner)** : interface mobile-first utilisable d’une main, scan caméra (`html5-qrcode`) + saisie manuelle + recherche de participant, retours visuels et sonores, verrouillage atomique anti-double-scan, mode hors-ligne avec synchronisation et gestion des conflits.
- **Espace organisateur** : création, duplication, publication/dépublication/annulation, sessions/programme, gestion d’équipe (co-organisateurs, scanners), suivi en temps réel, exports CSV (inscrits, présences, paiements), messages groupés.
- **Administration & RGPD** : gestion utilisateurs/événements, paramètres plateforme (commission, TVA, devise, langue), gestion des litiges, journal d’audit, export/suppression RGPD.

## Démarrage rapide

```powershell
# Mode développement complet (API + Vite en une seule commande)
npm.cmd run dev
```

Ou séparément :

```powershell
# 1. Construire le frontend (génère client/dist)
npm.cmd --prefix client run build

# 2. Démarrer le serveur (API + Frontend sur http://localhost:4000)
npm.cmd --prefix server start
```

## Déploiement Vercel (projet `festiva-x`)

Dans **Vercel → Project Settings → Environment Variables**, configurez :
- `DATABASE_URL` (PostgreSQL Supabase)
- `JWT_SECRET` et `QR_HMAC_SECRET` (secrets longs uniques de production)
- `PUBLIC_APP_URL` et `CLIENT_ORIGIN` (`https://<votre-domaine>.vercel.app`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`
- `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` *(sans `GOOGLE_REDIRECT_URI` localhost)*
- `PENDING_PAYMENT_EXPIRATION_HOURS=24`

## Tests automatisés

```powershell
npm.cmd --prefix server test
```

## Comptes de démonstration pré-chargés
| Rôle | E-mail | Mot de passe |
|---|---|---|
| Participant | `participant@evt.local` | `Part123!` |
| Organisateur | `orga@evt.local` | `Orga123!` |
| Agent de contrôle (Scanner) | `scanner@evt.local` | `Scan123!` |
| Administrateur | `admin@evt.local` | `Admin123!` |
