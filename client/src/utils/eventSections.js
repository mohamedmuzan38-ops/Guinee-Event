export function extractEventCity(ev) {
  const loc = String(ev?.location_name || '').trim();
  const addr = String(ev?.address || '').trim();
  const raw = loc || addr;
  if (!raw) return '';
  if (raw.includes(',')) {
    const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
    return parts[parts.length - 1] || raw;
  }
  if (raw.includes(' - ')) {
    const parts = raw.split(' - ').map((s) => s.trim()).filter(Boolean);
    return parts[0] || raw;
  }
  return raw;
}

export function extractUniqueCities(events) {
  const seen = new Map();
  for (const ev of events || []) {
    const city = extractEventCity(ev);
    if (!city) continue;
    const key = city.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, city);
    }
  }
  return Array.from(seen.values());
}

function diversifyByCategory(events) {
  const buckets = new Map();
  for (const ev of events) {
    const cat = String(ev.category || 'Autres');
    if (!buckets.has(cat)) buckets.set(cat, []);
    buckets.get(cat).push(ev);
  }
  const result = [];
  let added = true;
  while (added) {
    added = false;
    for (const queue of buckets.values()) {
      if (queue.length > 0) {
        result.push(queue.shift());
        added = true;
      }
    }
  }
  return result;
}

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

  // 2. Événements recommandés : places disponibles + affiche + diversité de catégories
  const availableFirst = [...list].sort((a, b) => {
    const availA = Number(a.remaining_capacity || 0) > 0 ? 1 : 0;
    const availB = Number(b.remaining_capacity || 0) > 0 ? 1 : 0;
    if (availB !== availA) return availB - availA;
    const imgA = a.banner_url ? 1 : 0;
    const imgB = b.banner_url ? 1 : 0;
    if (imgB !== imgA) return imgB - imgA;
    return new Date(a.start_at || 0) - new Date(b.start_at || 0);
  });
  const recommended = diversifyByCategory(availableFirst);

  // 3. Concerts et festivals
  const concertCategories = new Set(['concert', 'spectacle', 'soirée', 'soiree']);
  const concertPattern = /\b(concert|festival|gala|live|showcase|musique)\b/i;
  const concerts = list.filter((ev) => {
    const cat = String(ev.category || '').trim().toLowerCase();
    return (
      concertCategories.has(cat) ||
      concertPattern.test(`${ev.title || ''} ${ev.description || ''}`)
    );
  });

  // 4. Événements à venir (ordre chronologique des dates à venir)
  const nowMinusHour = Date.now() - 3600_000;
  const upcomingCandidates = list
    .filter((ev) => ev.start_at && new Date(ev.start_at).getTime() >= nowMinusHour)
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
  const upcoming =
    upcomingCandidates.length > 0
      ? upcomingCandidates
      : [...list].sort((a, b) => new Date(a.start_at || 0) - new Date(b.start_at || 0));

  // 5. Villes réellement présentes en base
  const cities = extractUniqueCities(list);

  return {
    popular,
    recommended,
    concerts,
    upcoming,
    cities,
  };
}
