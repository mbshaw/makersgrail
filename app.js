(() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const state = {
    config: null,
    data: null,
    events: [],
    eventMap: new Map(),
    tracks: [],
    trackMap: new Map(),
    activeTracks: new Set(),
    activeTypes: new Set(),
    query: '',
    layout: null,
    viewBox: null,
    originalViewBox: null,
    pan: null
  };

  const els = {
    title: document.getElementById('page-title'),
    subtitle: document.getElementById('page-subtitle'),
    svg: document.getElementById('timeline-svg'),
    loading: document.getElementById('loading'),
    error: document.getElementById('error'),
    trackFilters: document.getElementById('track-filters'),
    typeFilters: document.getElementById('type-filters'),
    search: document.getElementById('search-input'),
    resetFilters: document.getElementById('reset-filters'),
    zoomIn: document.getElementById('zoom-in'),
    zoomOut: document.getElementById('zoom-out'),
    zoomReset: document.getElementById('zoom-reset'),
    exportButton: document.getElementById('export-button'),
    exportOptions: document.getElementById('export-options'),
    mobile: document.getElementById('mobile-view'),
    tooltip: document.getElementById('tooltip'),
    details: document.getElementById('details-panel'),
    detailsContent: document.getElementById('details-content'),
    detailsClose: document.getElementById('details-close'),
    scrim: document.getElementById('panel-scrim'),
    helpButton: document.getElementById('help-button'),
    helpDialog: document.getElementById('help-dialog')
  };

  init().catch(showError);

  async function init() {
    const params = new URLSearchParams(location.search);
    const dataUrl = params.get('data') || './data/making.json';
    const [config, data] = await Promise.all([loadJson('config.json'), loadJson(dataUrl)]);

    state.config = config;
    state.data = data;
    normalizeData();
    buildFilters();
    bindUi();
    renderAll();
    els.loading.hidden = true;
  }

  async function loadJson(url) {
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return await response.json();
    } catch (error) {
      if (location.protocol === 'file:') {
        throw new Error('This page loads JSON with fetch(), so most browsers will block it when opened with file://. Serve the folder locally (for example with a simple local web server) or publish it to GitHub Pages.');
      }
      throw new Error(`Could not load ${url}: ${error.message}`);
    }
  }

  function normalizeData() {
    state.tracks = [...(state.data.tracks || [])].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    state.trackMap = new Map(state.tracks.map(track => [track.id, track]));

    state.events = (state.data.events || []).map((event, sourceIndex) => {
      const parsed = parseFlexibleDate(event.date);
      return {
        ...event,
        tracks: Array.isArray(event.tracks) ? event.tracks : [event.track].filter(Boolean),
        _date: parsed,
        _sourceIndex: sourceIndex
      };
    }).sort(compareEvents);

    state.eventMap = new Map(state.events.map(event => [event.id, event]));
    state.activeTracks = new Set(state.tracks.map(track => track.id));
    state.activeTypes = new Set(Object.keys(state.config.eventTypes || {}));

    validateData();
  }

  function validateData() {
    const ids = new Set();
    const problems = [];
    for (const event of state.events) {
      if (!event.id) problems.push('An event is missing an id.');
      if (ids.has(event.id)) problems.push(`Duplicate event id: ${event.id}`);
      ids.add(event.id);
      if (!event._date) problems.push(`Event ${event.id || '(unknown)'} has an invalid date: ${event.date}`);
      if (!state.config.eventTypes[event.type]) problems.push(`Event ${event.id} uses unknown type: ${event.type}`);
      for (const trackId of event.tracks) {
        if (!state.trackMap.has(trackId)) problems.push(`Event ${event.id} uses unknown track: ${trackId}`);
      }
    }
    for (const link of state.data.connections || []) {
      if (!ids.has(link.from) || !ids.has(link.to)) problems.push(`Connection ${link.from} → ${link.to} references a missing event.`);
    }
    if (problems.length) console.warn('Timeline data validation:', problems);
  }

  function parseFlexibleDate(value) {
    if (typeof value !== 'string') return null;
    let match = value.match(/^(\d{4})$/);
    if (match) return { year: +match[1], month: null, day: null, precision: 'year', sort: Date.UTC(+match[1], 0, 1) };
    match = value.match(/^(\d{4})-(\d{2})$/);
    if (match) return { year: +match[1], month: +match[2], day: null, precision: 'month', sort: Date.UTC(+match[1], +match[2] - 1, 1) };
    match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) return { year: +match[1], month: +match[2], day: +match[3], precision: 'day', sort: Date.UTC(+match[1], +match[2] - 1, +match[3]) };
    return null;
  }

  function compareEvents(a, b) {
    const aSort = a._date?.sort ?? Number.MAX_SAFE_INTEGER;
    const bSort = b._date?.sort ?? Number.MAX_SAFE_INTEGER;
    return aSort - bSort || a._sourceIndex - b._sourceIndex;
  }

  function buildFilters() {
    els.trackFilters.innerHTML = '';
    state.tracks.forEach(track => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'filter-chip';
      button.style.setProperty('--chip-color', track.color);
      button.textContent = track.label;
      button.dataset.track = track.id;
      button.setAttribute('aria-pressed', 'true');
      button.addEventListener('click', () => {
        toggleSet(state.activeTracks, track.id);
        button.setAttribute('aria-pressed', String(state.activeTracks.has(track.id)));
        applyFilters();
      });
      els.trackFilters.append(button);
    });

    els.typeFilters.innerHTML = '';
    Object.entries(state.config.eventTypes || {}).forEach(([id, type]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'filter-chip type-chip';
      button.style.setProperty('--chip-color', '#5f5b54');
      button.textContent = type.label || id;
      button.dataset.type = id;
      button.setAttribute('aria-pressed', 'true');
      button.addEventListener('click', () => {
        toggleSet(state.activeTypes, id);
        button.setAttribute('aria-pressed', String(state.activeTypes.has(id)));
        applyFilters();
      });
      els.typeFilters.append(button);
    });
  }

  function toggleSet(set, value) {
    if (set.has(value)) set.delete(value); else set.add(value);
  }

  function bindUi() {
    els.search.addEventListener('input', () => {
      state.query = els.search.value.trim().toLowerCase();
      applyFilters();
    });

    els.resetFilters.addEventListener('click', () => {
      state.activeTracks = new Set(state.tracks.map(track => track.id));
      state.activeTypes = new Set(Object.keys(state.config.eventTypes || {}));
      state.query = '';
      els.search.value = '';
      document.querySelectorAll('.filter-chip').forEach(button => button.setAttribute('aria-pressed', 'true'));
      applyFilters();
    });

    els.zoomIn.addEventListener('click', () => zoomBy(0.82));
    els.zoomOut.addEventListener('click', () => zoomBy(1.22));
    els.zoomReset.addEventListener('click', resetZoom);

    els.svg.addEventListener('wheel', onWheel, { passive: false });
    els.svg.addEventListener('pointerdown', startPan);
    window.addEventListener('pointermove', movePan);
    window.addEventListener('pointerup', endPan);

    els.detailsClose.addEventListener('click', closeDetails);
    els.scrim.addEventListener('click', closeDetails);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeDetails(); });

    els.exportButton.addEventListener('click', () => {
      const expanded = els.exportButton.getAttribute('aria-expanded') === 'true';
      els.exportButton.setAttribute('aria-expanded', String(!expanded));
      els.exportOptions.hidden = expanded;
    });
    els.exportOptions.addEventListener('click', event => {
      const mode = event.target.dataset.export;
      if (!mode) return;
      els.exportOptions.hidden = true;
      els.exportButton.setAttribute('aria-expanded', 'false');
      if (mode === 'svg') exportSvg();
      if (mode === 'png') exportPng();
      if (mode === 'print') window.print();
    });

    els.helpButton.addEventListener('click', () => els.helpDialog.showModal());
  }

  function renderAll() {
    els.title.textContent = state.data.title || 'Timeline';
    els.subtitle.textContent = state.data.subtitle || '';
    document.title = state.data.title || 'Timeline';
    renderSvg();
    renderMobile();
    applyFilters();
  }

  function calculateLayout() {
    const cfg = state.config.layout;
    const tracks = state.tracks;
    const years = [...new Set(state.events.map(e => e._date?.year).filter(Boolean))].sort((a, b) => a - b);
    const byYear = new Map(years.map(year => [year, state.events.filter(event => event._date?.year === year)]));

    const yearBands = [];
    let yCursor = cfg.top;
    for (const year of years) {
      const count = byYear.get(year).length;
      const height = Math.max(cfg.yearMinHeight, (count + 1) * cfg.eventSpacing);
      yearBands.push({ year, top: yCursor, height, bottom: yCursor + height, events: byYear.get(year) });
      yCursor += height;
    }

    const trackStartX = cfg.leftAxisWidth + 56;
    const trackPositions = new Map(tracks.map((track, index) => [track.id, trackStartX + index * cfg.trackGap]));
    const lastTrackX = trackStartX + Math.max(0, tracks.length - 1) * cfg.trackGap;
    const listX = lastTrackX + cfg.rightListGap;
    const width = listX + cfg.rightListWidth;
    const height = yCursor + cfg.bottom;

    const eventPositions = new Map();
    yearBands.forEach(band => {
      band.events.forEach((event, index) => {
        const fraction = (index + 1) / (band.events.length + 1);
        const y = band.top + fraction * band.height;
        const xs = event.tracks.map(id => trackPositions.get(id)).filter(Number.isFinite);
        const primary = event.primaryTrack && trackPositions.has(event.primaryTrack)
          ? trackPositions.get(event.primaryTrack)
          : null;
        const x = primary ?? (xs.length ? xs.reduce((sum, n) => sum + n, 0) / xs.length : trackStartX);
        eventPositions.set(event.id, { x, y, trackXs: xs });
      });
    });

    return { width, height, years, yearBands, trackPositions, eventPositions, trackStartX, lastTrackX, listX };
  }

  function renderSvg() {
    state.layout = calculateLayout();
    const { width, height, yearBands, trackPositions, eventPositions, listX } = state.layout;
    els.svg.replaceChildren();
    els.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    els.svg.setAttribute('width', width);
    els.svg.setAttribute('height', height);
    state.originalViewBox = { x: 0, y: 0, width, height };
    state.viewBox = { ...state.originalViewBox };

    addSvgTitleAndDesc();

    const grid = svgEl('g', { class: 'grid-layer' });
    yearBands.forEach(band => {
      grid.append(svgEl('line', { x1: 20, x2: width - 20, y1: band.top, y2: band.top, class: 'axis-line' }));
      grid.append(svgText(18, band.top + band.height / 2 + 4, String(band.year), 'year-label'));
    });
    if (yearBands.length) {
      const last = yearBands[yearBands.length - 1];
      grid.append(svgEl('line', { x1: 20, x2: width - 20, y1: last.bottom, y2: last.bottom, class: 'axis-line' }));
    }

    state.tracks.forEach(track => {
      const x = trackPositions.get(track.id);
      grid.append(svgEl('line', { x1: x, x2: x, y1: 82, y2: height - 35, class: 'track-line', 'data-track-line': track.id }));
      const label = svgText(x, 54, track.label, 'track-label');
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('transform', `rotate(-46 ${x} 54)`);
      grid.append(label);
    });
    grid.append(svgText(listX, 52, 'CHRONOLOGY', 'list-heading'));
    els.svg.append(grid);

    const linksLayer = svgEl('g', { class: 'links-layer' });
    (state.data.connections || []).forEach(link => {
      const from = eventPositions.get(link.from);
      const to = eventPositions.get(link.to);
      if (!from || !to) return;
      const type = state.config.connectionTypes?.[link.type] || {};
      const source = state.eventMap.get(link.from);
      const track = state.trackMap.get(source?.primaryTrack || source?.tracks?.[0]);
      const midY = from.y + (to.y - from.y) * 0.5;
      const path = svgEl('path', {
        d: `M ${from.x} ${from.y} C ${from.x} ${midY}, ${to.x} ${midY}, ${to.x} ${to.y}`,
        class: 'connection',
        stroke: link.color || track?.color || '#777',
        'stroke-width': type.width || 2,
        'stroke-linecap': 'round',
        'data-from': link.from,
        'data-to': link.to,
        'data-connection-type': link.type || ''
      });
      if (type.style === 'dotted') path.setAttribute('stroke-dasharray', '1 7');
      if (type.style === 'dashed') path.setAttribute('stroke-dasharray', '8 7');
      linksLayer.append(path);
    });
    els.svg.append(linksLayer);

    const nodesLayer = svgEl('g', { class: 'nodes-layer' });
    state.events.forEach(event => {
      const position = eventPositions.get(event.id);
      if (!position) return;
      const primaryTrack = state.trackMap.get(event.primaryTrack || event.tracks[0]);
      const color = primaryTrack?.color || '#555';

      if (event.tracks.length > 1) {
        position.trackXs.forEach(trackX => {
          if (Math.abs(trackX - position.x) < 1) return;
          nodesLayer.append(svgEl('line', {
            x1: Math.min(trackX, position.x), x2: Math.max(trackX, position.x),
            y1: position.y, y2: position.y,
            stroke: state.trackMap.get(event.tracks.find(id => trackPositions.get(id) === trackX))?.color || color,
            'stroke-width': 2,
            class: 'multi-track-link',
            'data-event-id': event.id
          }));
        });
      }

      const node = renderNode(event, position, color);
      attachEventInteraction(node, event);
      nodesLayer.append(node);

      nodesLayer.append(svgEl('line', {
        x1: position.x + 12,
        x2: listX - 10,
        y1: position.y,
        y2: position.y,
        class: 'list-guide',
        'data-event-id': event.id
      }));

      const labelGroup = svgEl('g', { class: 'event-label-group', 'data-event-id': event.id, tabindex: '0', role: 'button' });
      const title = svgText(listX, position.y - 2, event.title, 'event-label');
      const date = svgText(listX, position.y + 12, formatDate(event._date), 'event-date');
      labelGroup.append(title, date);
      attachEventInteraction(labelGroup, event);
      nodesLayer.append(labelGroup);
    });
    els.svg.append(nodesLayer);
  }

  function addSvgTitleAndDesc() {
    const title = svgEl('title', { id: 'svg-title' });
    title.textContent = state.data.title || 'Timeline';
    const desc = svgEl('desc', { id: 'svg-desc' });
    desc.textContent = 'Chronological events arranged across skill and hobby tracks, with explicit relationship lines between events.';
    els.svg.append(title, desc);
  }

  function renderNode(event, position, color) {
    const type = state.config.eventTypes[event.type] || {};
    const group = svgEl('g', {
      class: 'event-node',
      transform: `translate(${position.x} ${position.y})`,
      'data-event-id': event.id,
      tabindex: '0',
      role: 'button',
      'aria-label': `${type.label || event.type}: ${event.title}`
    });

    let shape;
    if (type.shape === 'square') {
      shape = svgEl('rect', { x: -8, y: -8, width: 16, height: 16, rx: 1.5, class: 'node-shape' });
    } else if (type.shape === 'diamond') {
      shape = svgEl('path', { d: 'M 0 -10 L 10 0 L 0 10 L -10 0 Z', class: 'node-shape' });
    } else {
      shape = svgEl('circle', { cx: 0, cy: 0, r: 8.5, class: 'node-shape' });
    }
    shape.setAttribute('stroke', color);
    shape.setAttribute('fill', type.fill === 'outline' ? '#fffefa' : color);
    group.append(shape);
    return group;
  }

  function attachEventInteraction(element, event) {
    element.addEventListener('mouseenter', e => {
      highlightEvent(event.id);
      showTooltip(e, event);
    });
    element.addEventListener('mousemove', e => moveTooltip(e));
    element.addEventListener('mouseleave', () => {
      clearHighlight();
      hideTooltip();
    });
    element.addEventListener('focus', () => highlightEvent(event.id));
    element.addEventListener('blur', clearHighlight);
    element.addEventListener('click', e => handleEventClick(e, event));
    element.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleEventClick(e, event);
      }
    });
  }

  function handleEventClick(event, item) {
    if ((event.metaKey || event.ctrlKey) && item.url) {
      window.open(item.url, '_blank', 'noopener');
      return;
    }
    if (state.config.eventClick === 'url' && item.url) {
      window.location.href = item.url;
      return;
    }
    openDetails(item);
  }

  function highlightEvent(id) {
    const visibleIds = new Set(visibleEvents().map(e => e.id));
    const related = new Set([id]);
    document.querySelectorAll('.connection').forEach(path => {
      const touches = path.dataset.from === id || path.dataset.to === id;
      path.classList.toggle('is-active', touches);
      if (touches) {
        related.add(path.dataset.from);
        related.add(path.dataset.to);
      }
    });
    document.querySelectorAll('[data-event-id]').forEach(el => {
      const eventId = el.dataset.eventId;
      if (!visibleIds.has(eventId)) return;
      el.classList.toggle('is-dimmed', !related.has(eventId));
      el.classList.toggle('is-active', eventId === id);
    });
    document.querySelectorAll('.connection').forEach(path => {
      if (!(path.dataset.from === id || path.dataset.to === id)) path.classList.add('is-dimmed');
    });
  }

  function clearHighlight() {
    document.querySelectorAll('.is-dimmed, .is-active').forEach(el => el.classList.remove('is-dimmed', 'is-active'));
    applyFilters();
  }

  function showTooltip(mouseEvent, event) {
    if (!event.secondary && !event.description) return;
    els.tooltip.innerHTML = `<strong>${escapeHtml(event.title)}</strong><span>${escapeHtml(event.secondary || event.description || '')}</span>`;
    els.tooltip.hidden = false;
    moveTooltip(mouseEvent);
  }

  function moveTooltip(event) {
    if (els.tooltip.hidden) return;
    const pad = 14;
    const rect = els.tooltip.getBoundingClientRect();
    let x = event.clientX + 14;
    let y = event.clientY + 14;
    if (x + rect.width > innerWidth - pad) x = event.clientX - rect.width - 14;
    if (y + rect.height > innerHeight - pad) y = event.clientY - rect.height - 14;
    els.tooltip.style.left = `${Math.max(pad, x)}px`;
    els.tooltip.style.top = `${Math.max(pad, y)}px`;
  }

  function hideTooltip() { els.tooltip.hidden = true; }

  function openDetails(event) {
    const type = state.config.eventTypes[event.type] || {};
    const trackTags = event.tracks.map(id => state.trackMap.get(id)).filter(Boolean);
    const relations = (state.data.connections || []).filter(link => link.from === event.id || link.to === event.id);

    const images = (event.images || []).map(src => `<img class="details-image" src="${escapeAttr(src)}" alt="${escapeAttr(event.title)}">`).join('');
    const meta = event.meta && Object.keys(event.meta).length
      ? `<dl class="details-meta">${Object.entries(event.meta).map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(String(value))}</dd>`).join('')}</dl>`
      : '';
    const relationHtml = relations.length
      ? `<div class="details-relations"><h3>Related events</h3><ul>${relations.map(link => {
          const otherId = link.from === event.id ? link.to : link.from;
          const other = state.eventMap.get(otherId);
          const arrow = link.from === event.id ? '→' : '←';
          return `<li>${arrow} ${escapeHtml(other?.title || otherId)}</li>`;
        }).join('')}</ul></div>`
      : '';
    const link = event.url ? `<p><a class="button" href="${escapeAttr(event.url)}" target="_blank" rel="noopener">Open link ↗</a></p>` : '';

    els.detailsContent.innerHTML = `
      <p class="details-kicker">${escapeHtml(type.label || event.type)}</p>
      <h2>${escapeHtml(event.title)}</h2>
      <p class="details-date">${escapeHtml(formatDate(event._date, true))}</p>
      <div class="details-tags">${trackTags.map(track => `<span class="details-tag" style="border-left:4px solid ${escapeAttr(track.color)}">${escapeHtml(track.label)}</span>`).join('')}</div>
      ${images}
      ${event.description ? `<p class="details-description">${escapeHtml(event.description)}</p>` : ''}
      ${meta}
      ${relationHtml}
      ${link}
    `;
    els.details.classList.add('is-open');
    els.details.setAttribute('aria-hidden', 'false');
    els.scrim.hidden = false;
  }

  function closeDetails() {
    els.details.classList.remove('is-open');
    els.details.setAttribute('aria-hidden', 'true');
    els.scrim.hidden = true;
  }

  function renderMobile() {
    els.mobile.innerHTML = '';
    let currentYear = null;
    state.events.forEach(event => {
      if (event._date?.year !== currentYear) {
        currentYear = event._date?.year;
        const heading = document.createElement('h2');
        heading.className = 'mobile-year';
        heading.textContent = currentYear;
        heading.dataset.year = String(currentYear);
        els.mobile.append(heading);
      }
      const type = state.config.eventTypes[event.type] || {};
      const track = state.trackMap.get(event.primaryTrack || event.tracks[0]);
      const card = document.createElement('article');
      card.className = 'mobile-card';
      card.dataset.eventId = event.id;
      card.tabIndex = 0;
      card.innerHTML = `
        <div class="mobile-marker ${type.fill === 'outline' ? 'outline' : ''} ${type.shape === 'square' ? 'square' : ''}" style="color:${escapeAttr(track?.color || '#555')}"></div>
        <div>
          <div class="mobile-title">${escapeHtml(event.title)}</div>
          <div class="mobile-meta">${escapeHtml(formatDate(event._date))} · ${event.tracks.map(id => state.trackMap.get(id)?.label).filter(Boolean).map(escapeHtml).join(' · ')}</div>
          ${event.secondary ? `<div class="mobile-secondary">${escapeHtml(event.secondary)}</div>` : ''}
        </div>`;
      card.addEventListener('click', e => handleEventClick(e, event));
      card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') handleEventClick(e, event); });
      els.mobile.append(card);
    });
  }

  function visibleEvents() {
    return state.events.filter(event => {
      const trackMatch = event.tracks.some(track => state.activeTracks.has(track));
      const typeMatch = state.activeTypes.has(event.type);
      if (!trackMatch || !typeMatch) return false;
      if (!state.query) return true;
      return searchText(event).includes(state.query);
    });
  }

  function searchText(event) {
    const meta = event.meta ? Object.values(event.meta).join(' ') : '';
    const tracks = event.tracks.map(id => state.trackMap.get(id)?.label || '').join(' ');
    return `${event.title || ''} ${event.secondary || ''} ${event.description || ''} ${meta} ${tracks}`.toLowerCase();
  }

  function applyFilters() {
    const visible = new Set(visibleEvents().map(event => event.id));
    document.querySelectorAll('[data-event-id]').forEach(el => {
      el.classList.toggle('is-hidden', !visible.has(el.dataset.eventId));
    });
    document.querySelectorAll('.connection').forEach(path => {
      path.classList.toggle('is-hidden', !(visible.has(path.dataset.from) && visible.has(path.dataset.to)));
    });
    document.querySelectorAll('[data-track-line]').forEach(line => {
      const active = state.activeTracks.has(line.dataset.trackLine);
      line.style.opacity = active ? '1' : '0.18';
    });

    const visibleYears = new Set([...visible].map(id => state.eventMap.get(id)?._date?.year));
    els.mobile.querySelectorAll('.mobile-year').forEach(heading => {
      heading.hidden = !visibleYears.has(Number(heading.dataset.year));
    });
  }

  function formatDate(date, long = false) {
    if (!date) return '';
    const mode = state.config.dateDisplay || 'month-year';
    if (mode === 'year' || date.precision === 'year') return String(date.year);
    const d = new Date(Date.UTC(date.year, (date.month || 1) - 1, date.day || 1));
    if (long && date.precision === 'day') return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
    return new Intl.DateTimeFormat(undefined, { month: long ? 'long' : 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
  }

  function zoomBy(factor, center = null) {
    if (!state.viewBox) return;
    const vb = state.viewBox;
    const minWidth = state.originalViewBox.width * 0.25;
    const maxWidth = state.originalViewBox.width * 1.8;
    const newWidth = clamp(vb.width * factor, minWidth, maxWidth);
    const scale = newWidth / vb.width;
    const newHeight = vb.height * scale;
    const cx = center?.x ?? vb.x + vb.width / 2;
    const cy = center?.y ?? vb.y + vb.height / 2;
    state.viewBox = {
      x: cx - (cx - vb.x) * scale,
      y: cy - (cy - vb.y) * scale,
      width: newWidth,
      height: newHeight
    };
    updateViewBox();
  }

  function resetZoom() {
    state.viewBox = { ...state.originalViewBox };
    updateViewBox();
  }

  function onWheel(event) {
    if (innerWidth <= (state.config.mobileBreakpoint || 760)) return;
    event.preventDefault();
    const point = clientToSvg(event.clientX, event.clientY);
    zoomBy(event.deltaY > 0 ? 1.1 : 0.9, point);
  }

  function startPan(event) {
    if (event.button !== 0 || !state.viewBox) return;
    state.pan = { startX: event.clientX, startY: event.clientY, viewBox: { ...state.viewBox } };
    els.svg.classList.add('is-panning');
    els.svg.setPointerCapture?.(event.pointerId);
  }

  function movePan(event) {
    if (!state.pan) return;
    const rect = els.svg.getBoundingClientRect();
    const dx = (event.clientX - state.pan.startX) * (state.pan.viewBox.width / rect.width);
    const dy = (event.clientY - state.pan.startY) * (state.pan.viewBox.height / rect.height);
    state.viewBox.x = state.pan.viewBox.x - dx;
    state.viewBox.y = state.pan.viewBox.y - dy;
    updateViewBox();
  }

  function endPan() {
    state.pan = null;
    els.svg.classList.remove('is-panning');
  }

  function clientToSvg(clientX, clientY) {
    const rect = els.svg.getBoundingClientRect();
    return {
      x: state.viewBox.x + (clientX - rect.left) / rect.width * state.viewBox.width,
      y: state.viewBox.y + (clientY - rect.top) / rect.height * state.viewBox.height
    };
  }

  function updateViewBox() {
    const vb = state.viewBox;
    els.svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.width} ${vb.height}`);
  }

  function exportSvg() {
    const clone = els.svg.cloneNode(true);
    clone.setAttribute('xmlns', NS);
    clone.setAttribute('viewBox', `0 0 ${state.layout.width} ${state.layout.height}`);
    clone.setAttribute('width', state.layout.width);
    clone.setAttribute('height', state.layout.height);
    clone.querySelectorAll('.is-hidden').forEach(node => node.remove());
    const style = document.createElementNS(NS, 'style');
    style.textContent = `
      text { font-family: Inter, Arial, sans-serif; }
      .axis-line,.track-line{stroke:#eae6de;stroke-width:1}.year-label{font-size:13px;fill:#6f6b64;font-weight:700}.track-label{font-size:12px;fill:#2b2926;font-weight:800}.event-label{font-size:13px;fill:#25221f}.event-date{font-size:10px;fill:#8a857d}.list-guide{stroke:#eae6de;stroke-width:1;stroke-dasharray:2 4}.list-heading{font-size:11px;fill:#858077;font-weight:800}.connection{fill:none;opacity:.78}`;
    clone.prepend(style);
    const xml = new XMLSerializer().serializeToString(clone);
    downloadBlob(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }), `${slugify(state.data.title || 'timeline')}.svg`);
  }

  async function exportPng() {
    const clone = els.svg.cloneNode(true);
    clone.setAttribute('xmlns', NS);
    clone.setAttribute('viewBox', `0 0 ${state.layout.width} ${state.layout.height}`);
    clone.setAttribute('width', state.layout.width);
    clone.setAttribute('height', state.layout.height);
    clone.querySelectorAll('.is-hidden').forEach(node => node.remove());
    const style = document.createElementNS(NS, 'style');
    style.textContent = `text{font-family:Arial,sans-serif}.axis-line,.track-line{stroke:#eae6de}.year-label{font-size:13px;fill:#6f6b64;font-weight:700}.track-label{font-size:12px;fill:#2b2926;font-weight:800}.event-label{font-size:13px;fill:#25221f}.event-date{font-size:10px;fill:#8a857d}.list-guide{stroke:#eae6de;stroke-dasharray:2 4}.connection{fill:none}`;
    clone.prepend(style);
    const xml = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = state.layout.width * scale;
    canvas.height = state.layout.height * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#fffefa';
    ctx.fillRect(0, 0, state.layout.width, state.layout.height);
    ctx.drawImage(img, 0, 0, state.layout.width, state.layout.height);
    URL.revokeObjectURL(url);
    canvas.toBlob(pngBlob => downloadBlob(pngBlob, `${slugify(state.data.title || 'timeline')}.png`), 'image/png');
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function showError(error) {
    els.loading.hidden = true;
    els.error.hidden = false;
    els.error.textContent = error.message || String(error);
    console.error(error);
  }

  function svgEl(name, attrs = {}) {
    const el = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  }

  function svgText(x, y, text, className) {
    const el = svgEl('text', { x, y, class: className });
    el.textContent = text;
    return el;
  }

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function slugify(value) { return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'timeline'; }
  function escapeHtml(value) { return String(value).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c])); }
  function escapeAttr(value) { return escapeHtml(value); }
})();
