import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Clock, MapPin, Users, ArrowRight } from 'lucide-react';
import { formatEventDateOnly, formatEventTimeOnly, formatMoney } from '../api/client.js';
import { ClickablePoster } from './PosterModal.jsx';

/**
 * Carte d'événement réutilisable (grilles et carrousels horizontaux).
 */
export default function EventCard({
  event,
  onOpenPoster,
  index = 0,
  reveal = false,
  onMouseEnter,
  onMouseLeave,
}) {
  const isFree = event.min_price_cents === 0;
  const isSoldOut = Number(event.remaining_capacity) <= 0;

  return (
    <article
      className={`event-card${reveal ? ' event-card--reveal' : ''}`}
      style={reveal ? { '--stagger-i': Math.min(index, 6) } : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="event-card-media">
        <div className="event-card-overlay-top">
          <span className="event-card-category">
            <span className="event-card-category-dot" aria-hidden="true" />
            <span>{event.category}</span>
          </span>
          <span className={`event-card-spots${isSoldOut ? ' event-card-spots--full' : ''}`}>
            <Users size={12} />
            <span>
              {isSoldOut
                ? 'Complet'
                : `${event.remaining_capacity} place${event.remaining_capacity > 1 ? 's' : ''}`}
            </span>
          </span>
        </div>
        {event.banner_url ? (
          <ClickablePoster
            src={event.banner_url}
            alt={event.title}
            className="event-banner"
            onOpen={onOpenPoster}
          />
        ) : (
          <div className="event-banner-fallback">
            <Calendar size={30} />
            <span>{event.category}</span>
          </div>
        )}
      </div>

      <div className="event-card-body">
        <Link to={`/events/${event.id}`}>
          <h3 className="event-card-title">{event.title}</h3>
        </Link>

        {event.description && <p className="event-card-desc">{event.description}</p>}

        <div className="event-card-meta">
          <div className="event-card-datetime">
            <span className="event-meta-chip">
              <Calendar size={14} />
              <span>{formatEventDateOnly(event.start_at)}</span>
            </span>
            <span className="event-meta-chip">
              <Clock size={14} />
              <span>{formatEventTimeOnly(event.start_at)}</span>
            </span>
          </div>
          <div className="event-card-location">
            <MapPin size={14} />
            <span>{event.location_name}</span>
          </div>
        </div>

        <div className="event-card-footer">
          <div className="event-price-block">
            <span className="event-price-prefix">{isFree ? 'Accès' : 'À partir de'}</span>
            <span className={`event-price-value${isFree ? ' event-price-value--free' : ''}`}>
              {isFree ? 'Gratuit' : formatMoney(event.min_price_cents)}
            </span>
          </div>
          <Link to={`/events/${event.id}`} className="btn btn-coral event-card-cta">
            <span>Voir les détails</span>
            <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </article>
  );
}
