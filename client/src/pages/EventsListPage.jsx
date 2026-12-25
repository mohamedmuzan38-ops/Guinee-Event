import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  MapPin,
  Calendar,
  Tag,
  CircleDollarSign,
  RotateCcw,
  ArrowUpRight,
  ShieldCheck,
  Smartphone,
  QrCode,
  AlertCircle,
  Loader2,
  Flame,
  Sparkles,
  Music,
  Clock,
  LayoutGrid,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import PosterModal from '../components/PosterModal.jsx';
import EventCard from '../components/EventCard.jsx';
import EventCarousel from '../components/EventCarousel.jsx';
import { EXPLORE_CATEGORIES, EVENT_CATEGORIES } from '../utils/categories.js';
import { buildCuratedEventSections, extractEventCity } from '../utils/eventSections.js';

export default function EventsListPage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ q: '', category: '', location: '', priceType: '' });
  const [selectedCity, setSelectedCity] = useState('');
  const [activePoster, setActivePoster] = useState(null);

  const activeFilterCount = [
    filters.q.trim(),
    filters.category,
    filters.location.trim(),
    filters.priceType,
  ].filter(Boolean).length;

  async function loadEvents(activeFilters = filters) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (activeFilters.q) params.set('q', activeFilters.q);
      if (activeFilters.category) params.set('category', activeFilters.category);
      if (activeFilters.location) params.set('location', activeFilters.location);
      if (activeFilters.priceType) params.set('priceType', activeFilters.priceType);
      const data = await apiRequest(`/api/events?${params.toString()}`);
      setEvents(data.events || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEvents();
  }, []);

  const curated = useMemo(() => buildCuratedEventSections(events), [events]);

  const cityEvents = useMemo(() => {
    if (!selectedCity) return events;
    const target = selectedCity.toLowerCase();
    return events.filter((ev) => extractEventCity(ev).toLowerCase() === target);
  }, [events, selectedCity]);

  function handleSearch(e) {
    e.preventDefault();
    loadEvents(filters);
  }

  function handleReset() {
    const reset = { q: '', category: '', location: '', priceType: '' };
    setFilters(reset);
    setSelectedCity('');
    loadEvents(reset);
  }

  function handleCategorySelect(cat) {
    const nextCategory = filters.category === cat ? '' : cat;
    const nextFilters = { ...filters, category: nextCategory };
    setFilters(nextFilters);
    loadEvents(nextFilters);
  }

  return (
    <div>
      <section className="hero">
        <div className="hero-layout">
          <div className="hero-copy">
            <div className="hero-eyebrow">
              <span className="hero-eyebrow-dot" aria-hidden="true" />
              <span>Billetterie officielle • Guinée-Event</span>
            </div>
            <h1>
              Découvrez les événements et réservez en{' '}
              <span className="typo-decorative">moins de 2 minutes</span>
            </h1>
            <p className="hero-subtitle">
              Billetterie instantanée, QR code sécurisé et contrôle d’accès rapide à l’entrée.
            </p>
            <div className="hero-highlights">
              <span className="hero-highlight-pill">
                <QrCode size={14} />
                <span>QR Code unique</span>
              </span>
              <span className="hero-highlight-pill">
                <Smartphone size={14} />
                <span>Mobile Money &amp; Sur place</span>
              </span>
              <span className="hero-highlight-pill">
                <ShieldCheck size={14} />
                <span>Validation instantanée</span>
              </span>
            </div>
          </div>
          <div className="hero-logo-box">
            <img
              src="/logo-guineevent.jpg"
              alt="Guinée-Event — Vivez vos événements autrement !"
              className="hero-logo-img"
            />
          </div>
        </div>
      </section>

      <form className="card search-filter-card" onSubmit={handleSearch}>
        <div className="search-filter-grid">
          <div className="filter-field">
            <label className="label" htmlFor="filter-q">Recherche</label>
            <div className="filter-input-wrap">
              <span className="filter-input-icon" aria-hidden="true">
                <Search size={16} />
              </span>
              <input
                id="filter-q"
                className="input"
                placeholder="Titre, artiste, mot-clé..."
                value={filters.q}
                onChange={(e) => setFilters({ ...filters, q: e.target.value })}
              />
            </div>
          </div>

          <div className="filter-field">
            <label className="label" htmlFor="filter-cat">Catégorie</label>
            <div className="filter-input-wrap">
              <span className="filter-input-icon" aria-hidden="true">
                <Tag size={16} />
              </span>
              <select
                id="filter-cat"
                className="select"
                value={filters.category}
                onChange={(e) => setFilters({ ...filters, category: e.target.value })}
              >
                <option value="">Toutes</option>
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="filter-field">
            <label className="label" htmlFor="filter-loc">Lieu / Ville</label>
            <div className="filter-input-wrap">
              <span className="filter-input-icon" aria-hidden="true">
                <MapPin size={16} />
              </span>
              <input
                id="filter-loc"
                className="input"
                placeholder="Conakry, Kaloum, Lyon..."
                value={filters.location}
                onChange={(e) => setFilters({ ...filters, location: e.target.value })}
              />
            </div>
          </div>

          <div className="filter-field">
            <label className="label" htmlFor="filter-price">Tarif</label>
            <div className="filter-input-wrap">
              <span className="filter-input-icon" aria-hidden="true">
                <CircleDollarSign size={16} />
              </span>
              <select
                id="filter-price"
                className="select"
                value={filters.priceType}
                onChange={(e) => setFilters({ ...filters, priceType: e.target.value })}
              >
                <option value="">Tous</option>
                <option value="free">Gratuit</option>
                <option value="paid">Payant</option>
              </select>
            </div>
          </div>
        </div>

        <div className="search-filter-actions">
          <div className="muted" style={{ fontSize: '0.84rem' }}>
            {activeFilterCount > 0 ? (
              <span>
                <strong>{activeFilterCount}</strong> filtre{activeFilterCount > 1 ? 's' : ''} actif{activeFilterCount > 1 ? 's' : ''}
              </span>
            ) : (
              <span>Affinez votre recherche par mot-clé, catégorie, ville ou tarif.</span>
            )}
          </div>
          <div className="search-filter-buttons">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleReset}
              disabled={loading && activeFilterCount === 0}
            >
              <RotateCcw size={14} />
              <span>Réinitialiser</span>
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
              {loading ? <Loader2 size={15} className="spin" /> : <Search size={15} />}
              <span>{loading ? 'Recherche...' : 'Filtrer'}</span>
            </button>
          </div>
        </div>
      </form>

      <section className="category-explore-section" aria-label="Explorer par catégorie">
        <div className="category-explore-head">
          <h2 style={{ margin: 0 }}>Explorer par catégorie</h2>
          {filters.category && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => handleCategorySelect(filters.category)}
            >
              <RotateCcw size={14} />
              <span>Toutes les catégories</span>
            </button>
          )}
        </div>
        <div className="category-explore-grid">
          {EXPLORE_CATEGORIES.map((cat) => {
            const isSelected = filters.category === cat;
            return (
              <button
                key={cat}
                type="button"
                className={`category-explore-card${isSelected ? ' category-explore-card--active' : ''}`}
                aria-pressed={isSelected}
                onClick={() => handleCategorySelect(cat)}
              >
                <span className="category-explore-label">{cat}</span>
                <span className="category-explore-arrow" aria-hidden="true">
                  <ArrowUpRight size={15} strokeWidth={2.4} />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="alert alert-error" role="alert">
          <div className="meta-item">
            <AlertCircle size={18} style={{ color: 'var(--danger)' }} />
            <div>
              <strong>Impossible de charger les événements</strong>
              <div style={{ fontSize: '0.88rem', marginTop: 2 }}>{error}</div>
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadEvents(filters)}>
            Réessayer
          </button>
        </div>
      )}

      {loading ? (
        <div aria-busy="true" aria-label="Chargement des événements">
          <div className="events-section-head">
            <div className="skeleton-shimmer" style={{ width: 210, height: 22 }} />
            <div className="skeleton-shimmer" style={{ width: 120, height: 26, borderRadius: 999 }} />
          </div>
          <div className="events-grid">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="skeleton-card">
                <div className="skeleton-shimmer skeleton-media" />
                <div className="skeleton-body">
                  <div className="skeleton-shimmer skeleton-line" style={{ width: '78%', height: 20 }} />
                  <div className="skeleton-shimmer skeleton-line" style={{ width: '94%' }} />
                  <div className="skeleton-shimmer skeleton-line" style={{ width: '62%' }} />
                  <div className="between" style={{ marginTop: 8 }}>
                    <div className="skeleton-shimmer skeleton-line" style={{ width: 90, height: 24 }} />
                    <div className="skeleton-shimmer skeleton-line" style={{ width: 125, height: 36, borderRadius: 10 }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : events.length === 0 ? (
        <div className="card empty-state-card">
          <div className="empty-state-icon" aria-hidden="true">
            <Calendar size={26} />
          </div>
          <h2 style={{ margin: 0 }}>Aucun événement disponible</h2>
          <p className="muted" style={{ margin: 0, maxWidth: '46ch' }}>
            {activeFilterCount > 0
              ? 'Aucun événement publié ne correspond à vos critères actuels. Essayez d’élargir votre recherche.'
              : 'Aucun événement publié pour le moment. Revenez bientôt pour découvrir les prochains rendez-vous.'}
          </p>
          {activeFilterCount > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleReset} style={{ marginTop: 4 }}>
              <RotateCcw size={14} />
              <span>Réinitialiser les filtres</span>
            </button>
          )}
        </div>
      ) : activeFilterCount > 0 ? (
        <section aria-label="Résultats de recherche">
          <div className="events-section-head">
            <h2 style={{ margin: 0 }}>Résultats de votre recherche</h2>
            <span className="events-count-pill">
              {events.length} événement{events.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="events-grid">
            {events.map((ev, idx) => (
              <EventCard
                key={ev.id}
                event={ev}
                onOpenPoster={setActivePoster}
                index={idx}
                reveal={true}
              />
            ))}
          </div>
        </section>
      ) : (
        <div className="home-carousels-stack">
          <EventCarousel
            title="Événements populaires"
            subtitle="Les rendez-vous les plus demandés par la communauté Guinée-Event."
            icon={Flame}
            events={curated.popular}
            onOpenPoster={setActivePoster}
            autoPlayIntervalMs={4000}
          />

          <EventCarousel
            title="Événements recommandés"
            subtitle="Une sélection diversifiée selon les disponibilités actuelles."
            icon={Sparkles}
            events={curated.recommended}
            onOpenPoster={setActivePoster}
            autoPlayIntervalMs={4600}
          />

          <EventCarousel
            title="Concerts et festivals"
            subtitle="Scènes musicales, spectacles et soirées à ne pas manquer."
            icon={Music}
            events={curated.concerts}
            onOpenPoster={setActivePoster}
            autoPlayIntervalMs={5200}
            emptyMessage="Aucun concert, spectacle ou soirée publié pour le moment."
          />

          <EventCarousel
            title="Événements à venir"
            subtitle="Les prochaines dates classées par ordre chronologique."
            icon={Clock}
            events={curated.upcoming}
            onOpenPoster={setActivePoster}
            autoPlayIntervalMs={4800}
          />

          <EventCarousel
            title="Événements par ville"
            subtitle="Explorez facilement les sorties dans votre ville."
            icon={MapPin}
            events={cityEvents}
            onOpenPoster={setActivePoster}
            autoPlayIntervalMs={5400}
            emptyMessage={
              selectedCity
                ? `Aucun événement publié trouvé pour « ${selectedCity} ».`
                : 'Aucune ville disponible.'
            }
            headerExtra={
              curated.cities.length > 0 && (
                <div className="city-filter-pills" role="group" aria-label="Filtrer par ville">
                  <button
                    type="button"
                    className={`city-pill${selectedCity === '' ? ' is-active' : ''}`}
                    onClick={() => setSelectedCity('')}
                  >
                    Toutes ({events.length})
                  </button>
                  {curated.cities.map((city) => (
                    <button
                      key={city}
                      type="button"
                      className={`city-pill${selectedCity === city ? ' is-active' : ''}`}
                      onClick={() => setSelectedCity(selectedCity === city ? '' : city)}
                    >
                      {city}
                    </button>
                  ))}
                </div>
              )
            }
          />

          <section aria-label="Tous les événements" className="all-events-grid-section">
            <div className="events-section-head">
              <div className="carousel-title-row">
                <span className="carousel-title-icon" aria-hidden="true">
                  <LayoutGrid size={18} />
                </span>
                <h2 style={{ margin: 0 }}>Tous les événements</h2>
                <span className="events-count-pill">
                  {events.length} événement{events.length > 1 ? 's' : ''}
                </span>
              </div>
            </div>

            <div className="events-grid">
              {events.map((ev, idx) => (
                <EventCard
                  key={ev.id}
                  event={ev}
                  onOpenPoster={setActivePoster}
                  index={idx}
                  reveal={true}
                />
              ))}
            </div>
          </section>
        </div>
      )}

      <PosterModal
        src={activePoster?.src}
        title={activePoster?.title}
        onClose={() => setActivePoster(null)}
      />
    </div>
  );
}
