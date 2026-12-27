import { TEAMS, DIFFICULTY, HALF_LENGTHS, teamById } from './teams.js';

const KEY = 'tsukifc.settings.v2';
const DEFAULTS = {
  sound: true, crowd: 70, sfx: 85, assist: 'assist',
  diff: 'pro', half: 'normal', home: 'tsuki', away: 'northgate'
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch (e) {
    return { ...DEFAULTS };
  }
}

function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ }
}

function el(id) { return document.getElementById(id); }

export function createFrontEnd(hooks = {}) {
  const settings = load();
  const screens = ['front', 'panelSetup', 'panelSettings', 'panelControls', 'panelPause', 'panelFull', 'lineup'];
  let current = 'front';
  let sel = 0;
  let lineupTimer = null;
  const sound = (k) => hooks.onUiSound && hooks.onUiSound(k);

  function show(id) {
    current = id;
    for (const s of screens) {
      const node = el(s);
      if (!node) continue;
      const on = s === id;
      node.classList.toggle('on', on);
      node.classList.toggle('hide', false);
    }
    if (id === 'front') selectMenu(0);
  }

  function hide() {
    current = null;
    for (const s of screens) {
      const node = el(s);
      if (node) { node.classList.remove('on'); node.classList.add('hide'); }
    }
  }

  function isOpen() { return !!current; }

  /* ------------------------------------------------------------ settings -- */
  function applySettings() {
    save(settings);
    if (hooks.onSettings) hooks.onSettings(settings);
    refreshSettingsUI();
  }

  function refreshSettingsUI() {
    const sw = el('swSound');
    if (sw) sw.classList.toggle('on', !!settings.sound);
    const rc = el('rngCrowd');
    if (rc) rc.value = String(settings.crowd);
    const rs = el('rngSfx');
    if (rs) rs.value = String(settings.sfx);
    for (const b of document.querySelectorAll('#chipsAssist .chip')) {
      b.classList.toggle('on', b.dataset.v === settings.assist);
    }
    for (const b of document.querySelectorAll('#chipsDiff2 .chip')) {
      b.classList.toggle('on', b.dataset.v === settings.diff);
    }
    for (const b of document.querySelectorAll('#chipsDiff .chip')) {
      b.classList.toggle('on', b.dataset.v === settings.diff);
    }
    for (const b of document.querySelectorAll('#chipsLength .chip')) {
      b.classList.toggle('on', b.dataset.v === settings.half);
    }
    for (const b of document.querySelectorAll('#listHome .teamBtn')) {
      b.classList.toggle('on', b.dataset.v === settings.home);
    }
    for (const b of document.querySelectorAll('#listAway .teamBtn')) {
      b.classList.toggle('on', b.dataset.v === settings.away);
    }
  }

  /* ------------------------------------------------------------ builders -- */
  function crestStyle(t) {
    return `background:radial-gradient(circle at 34% 28%, ${t.crest[0]}, ${t.crest[1]})`;
  }

  function buildTeamLists() {
    for (const side of ['Home', 'Away']) {
      const host = el(`list${side}`);
      if (!host) continue;
      host.innerHTML = '';
      for (const t of TEAMS) {
        const b = document.createElement('button');
        b.className = 'teamBtn';
        b.dataset.v = t.id;
        b.innerHTML = `<span class="crest" style="${crestStyle(t)}">${t.short}</span>
          <span><span class="nm">${t.name}</span><span class="st">${t.city}</span></span>`;
        b.addEventListener('click', () => {
          const key = side === 'Home' ? 'home' : 'away';
          const other = side === 'Home' ? 'away' : 'home';
          settings[key] = t.id;
          if (settings[other] === t.id) {
            // keep the two sides different: give the other slot the first free club
            const free = TEAMS.find((x) => x.id !== t.id);
            settings[other] = free.id;
          }
          sound('select');
          applySettings();
        });
        host.appendChild(b);
      }
    }
  }

  function buildChips() {
    const lenHost = el('chipsLength');
    if (lenHost) {
      lenHost.innerHTML = '';
      for (const l of HALF_LENGTHS) {
        const b = document.createElement('button');
        b.className = 'chip';
        b.dataset.v = l.id;
        b.textContent = `${l.name} · ${l.minutes}'`;
        b.addEventListener('click', () => { settings.half = l.id; sound('select'); applySettings(); });
        lenHost.appendChild(b);
      }
    }
    for (const hostId of ['chipsDiff', 'chipsDiff2']) {
      const host = el(hostId);
      if (!host) continue;
      host.innerHTML = '';
      for (const d of DIFFICULTY) {
        const b = document.createElement('button');
        b.className = 'chip' + (hostId === 'chipsDiff' ? '' : '');
        b.dataset.v = d.id;
        b.textContent = d.name;
        b.addEventListener('click', () => { settings.diff = d.id; sound('select'); applySettings(); });
        host.appendChild(b);
      }
    }
    const assistHost = el('chipsAssist');
    if (assistHost) {
      assistHost.innerHTML = '';
      for (const a of [{ id: 'assist', name: 'Assisted' }, { id: 'manual', name: 'Manual' }]) {
        const b = document.createElement('button');
        b.className = 'chip';
        b.dataset.v = a.id;
        b.textContent = a.name;
        b.addEventListener('click', () => { settings.assist = a.id; sound('select'); applySettings(); });
        assistHost.appendChild(b);
      }
    }
  }

  /* ------------------------------------------------------------ actions --- */
  function startFromSetup() {
    sound('select');
    hide();
    hooks.onStart && hooks.onStart({
      home: teamById(settings.home),
      away: teamById(settings.away),
      minutes: (HALF_LENGTHS.find((h) => h.id === settings.half) || HALF_LENGTHS[1]).minutes,
      diff: DIFFICULTY.find((d) => d.id === settings.diff) || DIFFICULTY[1]
    });
  }

  function bindActions() {
    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act]');
      if (!t) return;
      const act = t.dataset.act;
      sound(act === 'back' ? 'move' : 'select');
      if (act === 'quick') {
        hide();
        hooks.onStart && hooks.onStart({
          home: TEAMS[0], away: TEAMS[1],
          minutes: (HALF_LENGTHS.find((h) => h.id === settings.half) || HALF_LENGTHS[1]).minutes,
          diff: DIFFICULTY.find((d) => d.id === settings.diff) || DIFFICULTY[1]
        });
      } else if (act === 'setup') show('panelSetup');
      else if (act === 'settings') show('panelSettings');
      else if (act === 'controls') show('panelControls');
      else if (act === 'kickoff') startFromSetup();
      else if (act === 'back') {
        if (hooks.onBack && hooks.onBack(current)) return;
        show('front');
      } else if (act === 'resume') { hide(); hooks.onResume && hooks.onResume(); }
      else if (act === 'replay') { hide(); hooks.onReplay && hooks.onReplay(); }
      else if (act === 'restart') { hide(); hooks.onRestart && hooks.onRestart(); }
      else if (act === 'menu') { hide(); hooks.onMenu && hooks.onMenu(); }
      else if (act === 'again') { hide(); hooks.onAgain && hooks.onAgain(); }
    });

    const sw = el('swSound');
    if (sw) sw.addEventListener('click', () => {
      settings.sound = !settings.sound;
      applySettings();
      sound('select');
    });
    const rc = el('rngCrowd');
    if (rc) rc.addEventListener('input', () => { settings.crowd = +rc.value; applySettings(); });
    const rs = el('rngSfx');
    if (rs) rs.addEventListener('input', () => { settings.sfx = +rs.value; applySettings(); });

    // keyboard: arrows to move around the menu, Enter to choose
    window.addEventListener('keydown', (e) => {
      if (current !== 'front' && current !== 'panelPause') return;
      const items = [...document.querySelectorAll(current === 'front' ? '#mainMenu .mitem' : '#pauseMenu .mitem')];
      if (!items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        selectMenu(sel + (e.key === 'ArrowDown' ? 1 : -1));
        sound('move');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        items[sel] && items[sel].click();
      }
    });
  }

  function selectMenu(i) {
    const items = [...document.querySelectorAll(current === 'front' ? '#mainMenu .mitem' : '#pauseMenu .mitem')];
    if (!items.length) return;
    sel = (i + items.length) % items.length;
    items.forEach((b, k) => b.classList.toggle('sel', k === sel));
  }

  /* -------------------------------------------------------------- public -- */
  function showFront() {
    refreshSettingsUI();
    show('front');
  }

  function showPause(info) {
    const p = el('pauseScore');
    if (p && info) p.textContent = `${info.home} ${info.score} ${info.away}  ·  ${info.minute}'`;
    show('panelPause');
    selectMenu(0);
  }

  function showFull(info) {
    el('fullHome').textContent = info.home;
    el('fullAway').textContent = info.away;
    el('fullScore').textContent = `${info.hs} – ${info.as}`;
    const g = el('statGrid');
    const rows = info.stats || [];
    g.innerHTML = rows.map((r) => `
      <div style="text-align:right;font-weight:800;color:#dceaff">${r.h}</div>
      <div class="v">${r.label}</div>
      <div style="font-weight:800;color:#ffd0d4">${r.a}</div>`).join('');
    show('panelFull');
  }

  function showLineup(home, away, done) {
    el('lineCrestH').textContent = home.short;
    el('lineCrestH').style.cssText = crestStyle(home);
    el('lineCrestA').textContent = away.short;
    el('lineCrestA').style.cssText = crestStyle(away);
    el('lineNameH').textContent = home.name;
    el('lineNameA').textContent = away.name;
    el('lineSub').textContent = `${home.city} · Match Night`;
    show('lineup');
    clearTimeout(lineupTimer);
    lineupTimer = setTimeout(() => {
      hide();
      done && done();
    }, 2400);
  }

  buildTeamLists();
  buildChips();
  bindActions();
  refreshSettingsUI();
  const bt = el('buildTag');
  if (bt) bt.textContent = `build ${window.__BUILD || '1.0'}`;

  return {
    settings, applySettings, refreshSettingsUI,
    showFront, showPause, showFull, showLineup, hide, show, isOpen,
    get screen() { return current; }
  };
}
