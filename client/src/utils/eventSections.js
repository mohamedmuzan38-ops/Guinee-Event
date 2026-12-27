export function buildCuratedEventSections(events) {
  const list = Array.isArray(events) ? events : [];

  // 1. Événements populaires : triés par places réservées/vendues et taux de remplissage
  const popular = [...list].sort((a, b) => {
    const soldDiff = Number(b.used_capacity || 0) - Number(a.used_capacity || 0);
    if (soldDiff !== 0) return soldDiff;
    const rateA = a.max_capacity > 0 ? Number(a.used_capacity || 0) / a.max_capacity : 0;
    const rateB = b.max_capacity > 0 ? Number(b.used_capacity || 0) / b.max_capacity : 0;
    if (rateB !== rateA) return rateB - rateA;
    return new Date(a.start_at || 0) - new Date(b.start_at || 0);
  });

  // 2. Événements à venir (ordre chronologique des dates à venir)
  const nowMinusHour = Date.now() - 3600_000;
  const upcomingCandidates = list
    .filter((ev) => ev.start_at && new Date(ev.start_at).getTime() >= nowMinusHour)
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
  const upcoming =
    upcomingCandidates.length > 0
      ? upcomingCandidates
      : [...list].sort((a, b) => new Date(a.start_at || 0) - new Date(b.start_at || 0));

  return {
    popular,
    upcoming,
  };
}
