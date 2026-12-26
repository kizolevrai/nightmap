(function () {
  'use strict';
  const GLOBAL_ENDPOINT = 'https://overpass-api.de/api/interpreter';
  const FR_ENDPOINT = 'https://overpass.openstreetmap.fr/api/interpreter';
  const CUISINES = {
    all: ['Toutes les cuisines', ''],
    pizza: ['Pizza / italien', 'pizza|italian'],
    burger: ['Burger / fast-food', 'burger|american|sandwich'],
    kebab: ['Kebab / tacos', 'kebab|turkish|tacos|shawarma'],
    sushi: ['Sushi / japonais', 'sushi|japanese|ramen'],
    asia: ['Asiatique', 'asian|chinese|thai|vietnamese|korean|indian'],
    french: ['Français / bistrot', 'french|regional|brasserie|bistro'],
    veggie: ['Végétarien / vegan', 'vegetarian|vegan']
  };
  const make = (tag, cls, label) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (label) n.textContent = label;
    return n;
  };
  const btn = (label, cls) => { const b = make('button', cls, label); b.type = 'button'; return b; };
  const dist = (a, b) => {
    const R = Math.PI / 180, dLat = (b[1] - a[1]) * R, dLon = (b[0] - a[0]) * R;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * R) * Math.cos(b[1] * R) * Math.sin(dLon / 2) ** 2;
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const distanceText = d => d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toLocaleString('fr-FR', {maximumFractionDigits: 1}) + ' km';
  const valid = c => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;
  const collect = (elements, origin, type) => {
    const list = [];
    for (const e of (Array.isArray(elements) ? elements : [])) {
      if (!e || !e.tags) continue;
      const tags = e.tags;
      const c = e.type === 'node' ? [e.lon, e.lat] : e.center ? [e.center.lon, e.center.lat] : [];
      if (!valid(c)) continue;
      if (type === 'restaurants' && tags.amenity !== 'restaurant' && tags.amenity !== 'fast_food') continue;
      if (type !== 'restaurants' && tags.amenity !== type) continue;
      if (type === 'toilets' && /^(private|no)$/i.test(tags.access || '')) continue;
      const title = tags.name || tags.brand || (type === 'toilets' ? 'Toilettes' : type === 'fuel' ? 'Station-service' : 'Restaurant sans nom');
      const cuisine = tags.cuisine ? String(tags.cuisine).replace(/[_;]/g, ' ').trim() : '';
      const address = [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']].filter(Boolean).join(' ');
      list.push({ coords: c, title, cuisine, address, distance: dist(origin, c) });
    }
    list.sort((a, b) => a.distance - b.distance);
    const out = [];
    for (const p of list) {
      if (!out.some(q => q.title === p.title && dist(q.coords, p.coords) < 40)) out.push(p);
    }
    return out;
  };
  function query(type, center, radius, cuisine) {
    const around = '(around:' + radius + ',' + center[1].toFixed(5) + ',' + center[0].toFixed(5) + ')';
    let body;
    if (type === 'restaurants') {
      const match = CUISINES[cuisine] ? CUISINES[cuisine][1] : '';
      const filter = match ? '["cuisine"~"' + match + '",i]' : '';
      body = 'nwr["amenity"~"^(restaurant|fast_food)$"]' + filter + around + ';';
    } else {
      body = 'nwr["amenity"="' + type + '"]' + (type === 'toilets' ? '["access"!~"^(private|no)$",i]' : '') + around + ';';
    }
    return '[out:json][timeout:8];(' + body + ');out center 300;';
  }
  window.initNearby = function ({map, getPosition, onDestination}) {
    if (document.getElementById('nearby-panel')) return;
    const tools = document.getElementById('tools');
    if (!tools || !map) return;
    const toggle = btn('À proximité');
    toggle.id = 'nearby-button';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'nearby-panel');
    tools.append(toggle);
    const panel = make('section'); panel.id = 'nearby-panel'; panel.hidden = true;
    panel.setAttribute('aria-label', 'Points d’intérêt à proximité');
    const header = make('div', 'nearby-head');
    header.append(make('strong', '', 'À proximité'));
    const close = btn('×', 'nearby-close'); close.setAttribute('aria-label', 'Fermer'); header.append(close);
    const row = make('div', 'nearby-actions');
    const toilets = btn('🚻 Toilettes'); toilets.setAttribute('aria-pressed', 'false');
    const fuel = btn('⛽ Station-service'); row.append(toilets, fuel);
    const label = make('label', 'nearby-food', 'Cuisine souhaitée');
    const select = make('select');
    for (const [id, values] of Object.entries(CUISINES)) {
      const option = make('option', '', values[0]); option.value = id; select.append(option);
    }
    label.append(select);
    const restaurant = btn('🍴 Trouver 3 restaurants', 'nearby-restaurants');
    const status = make('p', 'nearby-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const results = make('ul', 'nearby-results');
    const note = make('small', 'nearby-note');
    note.append('Dist. à vol d’oiseau • données ');
    const attribution = make('a', '', '© OpenStreetMap'); attribution.href = 'https://www.openstreetmap.org/copyright'; attribution.target = '_blank'; attribution.rel = 'noopener noreferrer';
    note.append(attribution, '. Horaires et disponibilité non vérifiés.');
    panel.append(header, row, label, restaurant, status, results, note);
    document.body.append(panel);
    const hide = () => { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); };
    window.closeNearby = hide;
    toggle.onclick = () => {
      if (!panel.hidden) return hide();
      const opts = document.getElementById('opts'); if (opts) opts.hidden = true;
      panel.hidden = false; toggle.setAttribute('aria-expanded', 'true');
    };
    close.onclick = hide;
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
    const mapCenter = () => { const c = map.getCenter(); return [c.lng, c.lat]; };
    const nearbyOrigin = () => {
      const p = getPosition && getPosition();
      return valid(p) ? { coords: p, label: 'ta position' } : { coords: mapCenter(), label: 'le centre affiché (GPS indisponible)' };
    };
    function clearResults() { results.replaceChildren(); }
    const cache = new Map(), pending = {};
    async function request(type, center, radius, cuisine, signal) {
      if (!valid(center)) throw Error('position');
      const key = [type, center[0].toFixed(3), center[1].toFixed(3), radius, cuisine || ''].join(':');
      const cached = cache.get(key);
      if (cached && Date.now() - cached.at < 120000) return cached.elements;
      const data = query(type, center, radius, cuisine);
      // The French public instance is a useful first choice for metropolitan France.
      // Try the general instance as a fallback (or reverse the order outside France).
      const france = center[0] >= -6 && center[0] <= 10 && center[1] >= 41 && center[1] <= 52;
      const endpoints = france ? [FR_ENDPOINT, GLOBAL_ENDPOINT] : [GLOBAL_ENDPOINT, FR_ENDPOINT];
      let json, lastError;
      for (const endpoint of endpoints) {
        if (signal.aborted) throw Error('Annulé');
        const attempt = new AbortController();
        const abort = () => attempt.abort();
        signal.addEventListener('abort', abort, {once:true});
        const timer = setTimeout(abort, 10000);
        try {
          const response = await fetch(endpoint, { method: 'POST', signal: attempt.signal, body: new URLSearchParams({ data }) });
          if (!response.ok) throw Error('Overpass ' + response.status);
          const result = await response.json();
          if (!result || !Array.isArray(result.elements) || result.remark) throw Error('Réponse incomplète');
          json = result; break;
        } catch (e) { lastError = e; }
        finally { clearTimeout(timer); signal.removeEventListener('abort',abort); }
      }
      if (!json) throw lastError || Error('Données indisponibles');
      if (cache.size > 20) cache.delete(cache.keys().next().value);
      cache.set(key, {at: Date.now(), elements: json.elements});
      return json.elements;
    }
    async function run(key, callback) {
      if (pending[key]) pending[key].abort();
      const controller = new AbortController();
      pending[key] = controller;
      const timer = setTimeout(() => controller.abort('timeout'), 22000);
      try { await callback(controller.signal); }
      catch (err) {
        if (pending[key] === controller) status.textContent = 'Données indisponibles pour le moment. Réessaie dans quelques instants.';
      } finally {
        clearTimeout(timer);
        if (pending[key] === controller) delete pending[key];
      }
    }
    function render(items, message) {
      clearResults();
      status.textContent = message;
      for (const item of items) {
        const li = make('li');
        const b = btn('', 'nearby-result');
        b.append(make('strong', '', item.title), make('span', '', distanceText(item.distance) + (item.cuisine ? ' · ' + item.cuisine : '') + (item.address ? ' · ' + item.address : '')));
        b.onclick = () => { hide(); onDestination(item.coords, item.title); };
        li.append(b); results.append(li);
      }
    }
    function search(type, count, radius) {
      const origin = nearbyOrigin(); const cuisine = select.value;
      clearResults();
      status.textContent = 'Recherche autour de ' + origin.label + '…';
      run('search', async signal => {
        let effectiveRadius = radius;
        let elements = await request(type, origin.coords, effectiveRadius, cuisine, signal);
        if (signal.aborted) return;
        let items = collect(elements, origin.coords, type).slice(0, count);
        if (items.length < count) {
          effectiveRadius = type === 'fuel' ? 25000 : 12000;
          status.textContent = 'Élargissement de la recherche à ' + effectiveRadius / 1000 + ' km…';
          try {
            elements = await request(type, origin.coords, effectiveRadius, cuisine, signal);
            if (signal.aborted) return;
            items = collect(elements, origin.coords, type).slice(0,count);
          } catch (e) {
            if (signal.aborted) return;
            effectiveRadius = radius; // keep the first successful result if the expansion failed
          }
        }
        const area = ' autour de ' + origin.label;
        render(items, items.length ? items.length + (type === 'fuel' ? ' station-service' : ' restaurant' + (items.length > 1 ? 's' : '')) + area + ' · rayon ' + effectiveRadius / 1000 + ' km' : 'Aucun résultat trouvé' + area + ' dans un rayon de ' + effectiveRadius / 1000 + ' km.');
      });
    }
    fuel.onclick = () => search('fuel', 1, 10000);
    restaurant.onclick = () => search('restaurants', 3, 5000);
    let toiletsOn = false, markers = [], lastToiletCenter = null, toiletTimer = null;
    const removeMarkers = () => { markers.forEach(m => m.remove()); markers = []; };
    async function showToilets(force) {
      if (!toiletsOn) return;
      const center = mapCenter();
      if (map.getZoom() < 11) { removeMarkers(); lastToiletCenter = null; status.textContent = 'Zoome pour afficher les toilettes à proximité.'; return; }
      if (!force && lastToiletCenter && dist(center, lastToiletCenter) < 500) return;
      status.textContent = 'Recherche des toilettes autour du centre affiché…';
      run('toilets', async signal => {
        const elements = await request('toilets', center, 2000, '', signal);
        if (!toiletsOn || signal.aborted) return;
        const items = collect(elements, center, 'toilets').slice(0, 60);
        removeMarkers();
        lastToiletCenter = center;
        for (const item of items) {
          const pin = btn('WC', 'nearby-pin');
          pin.title = item.title;
          pin.setAttribute('aria-label', item.title + ' – choisir comme destination');
          pin.onclick = e => { e.stopPropagation(); hide(); onDestination(item.coords, item.title); };
          markers.push(new maplibregl.Marker({element: pin, anchor: 'center'}).setLngLat(item.coords).addTo(map));
        }
        status.textContent = items.length ? items.length + ' point' + (items.length > 1 ? 's' : '') + ' WC affiché' + (items.length > 1 ? 's' : '') + ' autour du centre (2 km).' : 'Aucune toilette répertoriée autour du centre (2 km).';
      });
    }
    toilets.onclick = () => {
      toiletsOn = !toiletsOn;
      toilets.setAttribute('aria-pressed', String(toiletsOn));
      if (!toiletsOn) {
        if (pending.toilets) { pending.toilets.abort(); delete pending.toilets; }
        removeMarkers(); lastToiletCenter = null; clearTimeout(toiletTimer); status.textContent = 'Toilettes masquées.';
      } else showToilets(true);
    };
    map.on('moveend', () => {
      clearTimeout(toiletTimer);
      if (toiletsOn) toiletTimer = setTimeout(() => showToilets(false), 900);
    });
  };
}());
