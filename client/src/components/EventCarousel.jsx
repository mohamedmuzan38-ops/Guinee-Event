import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import EventCard from './EventCard.jsx';

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

/**
 * Carrousel horizontal animé, responsive et tactile avec navigation,
 * barre/points de progression, lecture automatique facultative et apparition progressive.
 */
export default function EventCarousel({
  title,
  subtitle = '',
  icon: Icon = null,
  events = [],
  onOpenPoster,
  autoPlay = true,
  autoPlayIntervalMs = 4200,
  emptyMessage = 'Aucun événement disponible dans cette sélection pour le moment.',
  emptyAction = null,
  headerExtra = null,
}) {
  const sectionRef = useRef(null);
  const trackRef = useRef(null);
  const touchResumeTimerRef = useRef(null);
  const headingId = useId();
  const prefersReducedMotion = usePrefersReducedMotion();

  const [isVisible, setIsVisible] = useState(false);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [pageCount, setPageCount] = useState(1);
  const [activePage, setActivePage] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  // Apparition progressive à l'entrée dans le viewport
  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return undefined;
    if (prefersReducedMotion || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [prefersReducedMotion]);

  const measureScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const maxScroll = Math.max(0, scrollWidth - clientWidth);

    setCanPrev(scrollLeft > 8);
    setCanNext(scrollLeft < maxScroll - 8);

    if (clientWidth <= 0 || maxScroll <= 8) {
      setPageCount(1);
      setActivePage(0);
      return;
    }

    const stepSize = Math.max(220, el.clientWidth * 0.72);
    const totalPages = maxScroll <= 12 ? 1 : Math.max(2, Math.ceil(maxScroll / stepSize) + 1);
    const ratio = maxScroll > 0 ? scrollLeft / maxScroll : 0;
    const current = Math.min(totalPages - 1, Math.max(0, Math.round(ratio * (totalPages - 1))));
    setPageCount(totalPages);
    setActivePage(current);
  }, []);

  // Revenir au début lorsque la liste filtrée change (ex. changement de ville)
  useEffect(() => {
    const el = trackRef.current;
    if (el) {
      el.scrollTo({ left: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }
    const raf = requestAnimationFrame(measureScroll);
    return () => cancelAnimationFrame(raf);
  }, [events, measureScroll, prefersReducedMotion]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;

    let rafId = 0;
    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measureScroll);
    };

    measureScroll();
    const lateMeasureTimer = setTimeout(measureScroll, 150);
    el.addEventListener('scroll', onScroll, { passive: true });

    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measureScroll);
      ro.observe(el);
    } else {
      window.addEventListener('resize', measureScroll, { passive: true });
    }

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(lateMeasureTimer);
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      window.removeEventListener('resize', measureScroll);
    };
  }, [measureScroll]);

  const scrollByDirection = useCallback(
    (dir) => {
      const el = trackRef.current;
      if (!el) return;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      if (maxScroll <= 12) return;

      const trackRect = el.getBoundingClientRect();
      const offsets = Array.from(el.querySelectorAll('.carousel-slide')).map((slide) =>
        Math.min(
          maxScroll,
          Math.max(0, Math.round(slide.getBoundingClientRect().left - trackRect.left + el.scrollLeft))
        )
      );

      let targetLeft = el.scrollLeft;
      if (dir > 0) {
        const nextOffset = offsets.find((off) => off > el.scrollLeft + 14);
        targetLeft = nextOffset !== undefined ? nextOffset : maxScroll;
      } else {
        const prevOffsets = offsets.filter((off) => off < el.scrollLeft - 14);
        targetLeft = prevOffsets.length > 0 ? prevOffsets[prevOffsets.length - 1] : 0;
      }

      el.scrollTo({
        left: targetLeft,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    },
    [prefersReducedMotion]
  );

  const scrollToPage = useCallback(
    (pageIndex) => {
      const el = trackRef.current;
      if (!el || pageCount <= 1) return;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const targetLeft = (pageIndex / (pageCount - 1)) * maxScroll;
      el.scrollTo({
        left: targetLeft,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    },
    [pageCount, prefersReducedMotion]
  );

  // Nettoyage du minuteur de reprise tactile au démontage
  useEffect(() => {
    return () => {
      if (touchResumeTimerRef.current) {
        clearTimeout(touchResumeTimerRef.current);
      }
    };
  }, []);

  // Circulation automatique douce tant que le curseur n'est pas sur un événement
  const advanceAutoSlide = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 12) return;

    if (el.scrollLeft >= maxScroll - 14) {
      el.scrollTo({ left: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      return;
    }

    const trackRect = el.getBoundingClientRect();
    const offsets = Array.from(el.querySelectorAll('.carousel-slide')).map((slide) =>
      Math.min(
        maxScroll,
        Math.max(0, Math.round(slide.getBoundingClientRect().left - trackRect.left + el.scrollLeft))
      )
    );
    const nextOffset = offsets.find((off) => off > el.scrollLeft + 14);

    el.scrollTo({
      left: nextOffset !== undefined ? nextOffset : maxScroll,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (!autoPlay || isPaused || pageCount <= 1) {
      return undefined;
    }
    const timer = setInterval(() => {
      if (document.hidden) return;
      advanceAutoSlide();
    }, autoPlayIntervalMs);
    return () => clearInterval(timer);
  }, [autoPlay, isPaused, pageCount, autoPlayIntervalMs, advanceAutoSlide]);

  const progressPercent = pageCount <= 1 ? 100 : Math.round(((activePage + 1) / pageCount) * 100);

  return (
    <section
      ref={sectionRef}
      className={`carousel-section${isVisible ? ' carousel-section--visible' : ''}`}
      aria-labelledby={headingId}
    >
      <div className="carousel-header">
        <div className="carousel-title-block">
          <div className="carousel-title-row">
            {Icon && (
              <span className="carousel-title-icon" aria-hidden="true">
                <Icon size={18} />
              </span>
            )}
            <h2 id={headingId} style={{ margin: 0 }}>{title}</h2>
            {events.length > 0 && (
              <span className="events-count-pill">{events.length}</span>
            )}
          </div>
          {subtitle && <p className="carousel-subtitle">{subtitle}</p>}
        </div>

        <div
          className="carousel-controls"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
        >
          {events.length > 0 && (
            <div className="carousel-nav-group" role="group" aria-label={`Navigation ${title}`}>
              <button
                type="button"
                className="carousel-nav-btn"
                aria-label={`Précédent — ${title}`}
                disabled={!canPrev}
                onClick={() => scrollByDirection(-1)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                className="carousel-nav-btn"
                aria-label={`Suivant — ${title}`}
                disabled={!canNext}
                onClick={() => scrollByDirection(1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </div>
      </div>

      {headerExtra && <div className="carousel-subbar">{headerExtra}</div>}

      {events.length === 0 ? (
        <div className="card carousel-empty">
          <div className="meta-item">
            <Calendar size={18} />
            <span className="muted">{emptyMessage}</span>
          </div>
          {emptyAction}
        </div>
      ) : (
        <>
          <div
            className="carousel-viewport"
            onFocusCapture={() => setIsPaused(true)}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setIsPaused(false);
              }
            }}
            onTouchStart={() => {
              if (touchResumeTimerRef.current) clearTimeout(touchResumeTimerRef.current);
              setIsPaused(true);
            }}
            onTouchEnd={() => {
              if (touchResumeTimerRef.current) clearTimeout(touchResumeTimerRef.current);
              touchResumeTimerRef.current = setTimeout(() => setIsPaused(false), 3500);
            }}
          >
            <div
              ref={trackRef}
              className="carousel-track"
              tabIndex={0}
              role="region"
              aria-roledescription="carrousel"
              aria-label={title}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  scrollByDirection(1);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  scrollByDirection(-1);
                }
              }}
            >
              {events.map((ev, idx) => (
                <div key={ev.id} className="carousel-slide">
                  <EventCard
                    event={ev}
                    onOpenPoster={onOpenPoster}
                    index={idx}
                    reveal={isVisible}
                    onMouseEnter={() => setIsPaused(true)}
                    onMouseLeave={() => setIsPaused(false)}
                  />
                </div>
              ))}
            </div>
          </div>

          {pageCount > 1 && (
            <div
              className="carousel-footer"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
            >
              <div className="carousel-progress-track" aria-hidden="true">
                <div
                  className="carousel-progress-fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="carousel-dots" role="tablist" aria-label={`Pages ${title}`}>
                {Array.from({ length: pageCount }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    role="tab"
                    aria-selected={activePage === i}
                    aria-label={`Aller à la diapositive ${i + 1}`}
                    className={`carousel-dot${activePage === i ? ' is-active' : ''}`}
                    onClick={() => scrollToPage(i)}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
