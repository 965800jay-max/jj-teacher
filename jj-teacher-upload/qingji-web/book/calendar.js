'use strict';
(() => {
  const parse = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
  };
  const iso = date => date.toISOString().slice(0, 10);
  const locale = language => language.startsWith('zh') ? 'zh-CN' : 'en-US';
  const formatDate = (value, language = 'en', options = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) => {
    const date = parse(value);
    return date ? new Intl.DateTimeFormat(locale(language), { ...options, timeZone: 'UTC' }).format(date) : '';
  };
  const within = (value, min, max) => !!parse(value) && (!parse(min) || value >= min) && (!parse(max) || value <= max);
  const shiftDay = (value, amount) => { const date = parse(value); if (!date) return ''; date.setUTCDate(date.getUTCDate() + amount); return iso(date); };
  const shiftMonth = (value, amount) => { const date = parse(value); if (!date) return ''; date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + amount); return iso(date); };
  function monthDays(value) {
    const date = parse(value);
    if (!date) return [];
    date.setUTCDate(1); date.setUTCDate(1 - date.getUTCDay());
    return Array.from({ length: 42 }, (_, index) => shiftDay(iso(date), index));
  }
  if (typeof module !== 'undefined') module.exports = { formatDate, within, shiftDay, shiftMonth, monthDays };
  if (typeof document === 'undefined') return;
  const element = id => document.getElementById(id);
  const input = element('date'), trigger = element('date-trigger'), dialog = element('date-dialog');
  let visibleMonth = '';
  const inline = location.hostname.toLowerCase() === 'kirs.3628newyork.com' ? element('kirs-calendar') : null;
  const weekStrip = inline ? document.createElement('div') : null;
  let range = '', weekIndex = -1, weekAnchor = '', previousDate = '', previousMinimum = '', scrollTimer;
  const startOfWeek = value => shiftDay(value, -((parse(value).getUTCDay() + 6) % 7));
  const weekNumber = value => Math.round((parse(startOfWeek(value)) - parse(startOfWeek(input.min))) / (7 * 86400000));
  if (inline) {
    document.documentElement.classList.add('kirs-booking');
    document.querySelector('meta[name="theme-color"]').content = '#0d0e10';
    trigger.hidden = true;
    document.querySelector('label[for="date-trigger"]').hidden = true;
    const frame = document.createElement('div');
    frame.className = 'kirs-month-grid';
    frame.append(element('date-weekdays'), element('date-days'));
    weekStrip.className = 'kirs-weeks';
    weekStrip.setAttribute('role', 'group');
    weekStrip.setAttribute('aria-label', 'Browse weeks');
    inline.append(dialog.querySelector('.date-navigation'), weekStrip, frame, element('date-today'));
    inline.hidden = false;
    weekStrip.addEventListener('scroll', () => {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        if (!weekStrip.clientWidth || !parse(input.min)) return;
        const index = Math.round(weekStrip.scrollLeft / weekStrip.clientWidth);
        if (index === weekIndex || !weekStrip.children[index]) return;
        weekIndex = index;
        const midweek = shiftDay(startOfWeek(input.min), index * 7 + 3);
        weekAnchor = midweek < input.min ? input.min : midweek > input.max ? input.max : midweek;
        visibleMonth = weekAnchor.slice(0, 7) + '-01';
        render(false);
      }, 90);
    }, { passive: true });
    window.addEventListener('resize', () => alignWeek(), { passive: true });
  }

  function alignWeek() {
    if (!parse(weekAnchor) || !parse(input.min) || !weekStrip.clientWidth) return;
    weekIndex = weekNumber(weekAnchor);
    weekStrip.scrollLeft = weekIndex * weekStrip.clientWidth;
  }

  function renderWeeks(align) {
    if (!parse(input.min) || !parse(input.max)) return;
    const key = [input.min, input.max, language()].join(':');
    if (range !== key) {
      range = key;
      const monday = startOfWeek(input.min);
      const pages = Array.from({ length: weekNumber(input.max) + 1 }, (_, index) => {
        const page = document.createElement('div');
        page.className = 'kirs-week';
        for (let day = 0; day < 7; day++) {
          const value = shiftDay(monday, index * 7 + day);
          const button = document.createElement('button');
          const weekday = document.createElement('span');
          const number = document.createElement('strong');
          button.type = 'button';
          button.dataset.weekDate = value;
          button.disabled = !within(value, input.min, input.max);
          button.setAttribute('aria-label', formatDate(value, language(), { weekday: 'long', month: 'long', day: 'numeric' }));
          weekday.textContent = formatDate(value, language(), { weekday: 'short' });
          number.textContent = String(Number(value.slice(-2)));
          button.append(weekday, number);
          button.addEventListener('click', () => {
            weekAnchor = value;
            visibleMonth = value.slice(0, 7) + '-01';
            render();
          });
          page.append(button);
        }
        return page;
      });
      weekStrip.replaceChildren(...pages);
    }
    for (const button of weekStrip.querySelectorAll('button')) {
      const current = button.dataset.weekDate === weekAnchor;
      button.setAttribute('aria-pressed', String(current));
      button.tabIndex = current ? 0 : -1;
    }
    if (align) alignWeek();
  }
  const language = () => document.documentElement.lang || 'en';
  const today = () => {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-');
  };
  const canMonth = value => {
    const first = value.slice(0, 7) + '-01';
    const last = shiftDay(shiftMonth(first, 1), -1);
    return (!parse(input.min) || last >= input.min) && (!parse(input.max) || first <= input.max);
  };
  function refresh() {
    const value = formatDate(input.value, language());
    element('date-display').textContent = value || (language().startsWith('zh') ? '请选择日期' : 'Select a date');
    if (inline && parse(input.min)) {
      const anchor = within(input.value, input.min, input.max) ? input.value : input.min;
      if (!visibleMonth || input.min !== previousMinimum || input.value !== previousDate) {
        weekAnchor = anchor;
        visibleMonth = anchor.slice(0, 7) + '-01';
      }
      previousMinimum = input.min;
      previousDate = input.value;
      render();
      // The content is hidden during ID validation, so align once layout is visible.
      requestAnimationFrame(alignWeek);
    } else if (dialog.open) render();
  }
  function choose(value) {
    if (!within(value, input.min, input.max)) return;
    input.value = value;
    if (inline) { weekAnchor = value; visibleMonth = value.slice(0, 7) + '-01'; }
    if (!inline) dialog.close();
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function render(align = true) {
    const focused = document.activeElement?.dataset?.date;
    const lang = language();
    const currentToday = today();
    element('date-month').textContent = formatDate(visibleMonth, lang, { year: 'numeric', month: 'long' });
    element('date-weekdays').replaceChildren(...Array.from({ length: 7 }, (_, index) => {
      const label = document.createElement('span');
      label.textContent = formatDate(shiftDay('2026-11-15', index), lang, { weekday: 'short' });
      return label;
    }));
    const dates = monthDays(visibleMonth);
    const tabStop = dates.includes(focused) ? focused : dates.includes(input.value) && within(input.value, input.min, input.max) ? input.value : dates.find(value => within(value, input.min, input.max));
    element('date-days').replaceChildren(...dates.map(value => {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.date = value;
      button.textContent = String(Number(value.slice(-2)));
      button.setAttribute('aria-label', formatDate(value, lang, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }));
      button.setAttribute('aria-pressed', String(value === input.value));
      button.disabled = !within(value, input.min, input.max);
      button.tabIndex = value === tabStop ? 0 : -1;
      if (value.slice(0, 7) !== visibleMonth.slice(0, 7)) button.classList.add('adjacent-date');
      if (value === currentToday) { button.classList.add('today-date'); button.setAttribute('aria-current', 'date'); }
      button.addEventListener('click', () => choose(value));
      return button;
    }));
    element('date-previous').disabled = !canMonth(shiftMonth(visibleMonth, -1));
    element('date-next').disabled = !canMonth(shiftMonth(visibleMonth, 1));
    element('date-today').disabled = !within(today(), input.min, input.max);
    if (inline) renderWeeks(align);
    if (focused) element('date-days').querySelector(`[data-date="${focused}"]`)?.focus();
  }
  trigger.addEventListener('click', () => {
    visibleMonth = (parse(input.value) ? input.value : input.min || today()).slice(0, 7) + '-01';
    dialog.showModal(); trigger.setAttribute('aria-expanded', 'true'); render();
    (element('date-days').querySelector('[aria-pressed="true"]:not(:disabled)') || element('date-days').querySelector('button:not(:disabled)'))?.focus();
  });
  for (const [id, amount] of [['date-previous', -1], ['date-next', 1]]) element(id).addEventListener('click', () => {
    visibleMonth = shiftMonth(visibleMonth, amount);
    if (inline) weekAnchor = visibleMonth < input.min ? input.min : visibleMonth;
    render();
  });
  if (inline) weekStrip.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const value = shiftDay(weekAnchor, event.key === 'ArrowLeft' ? -7 : 7);
    if (!value) return;
    event.preventDefault();
    weekAnchor = value < input.min ? input.min : value > input.max ? input.max : value;
    visibleMonth = weekAnchor.slice(0, 7) + '-01';
    render();
    weekStrip.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  });
  element('date-close').addEventListener('click', () => dialog.close());
  element('date-today').addEventListener('click', () => choose(today()));
  dialog.addEventListener('close', () => { trigger.setAttribute('aria-expanded', 'false'); trigger.focus(); });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  input.addEventListener('change', refresh);
  document.addEventListener('booking-language-change', refresh);
  element('date-days').addEventListener('keydown', event => {
    const value = event.target.dataset.date;
    if (!value) return;
    const amount = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    let next = amount ? shiftDay(value, amount) : '';
    if (event.key === 'Home') next = shiftDay(value, -parse(value).getUTCDay());
    if (event.key === 'End') next = shiftDay(value, 6 - parse(value).getUTCDay());
    if (event.key === 'PageUp' || event.key === 'PageDown') next = shiftMonth(value, event.key === 'PageUp' ? -1 : 1);
    if (!next) return;
    event.preventDefault();
    if (!within(next, input.min, input.max)) return;
    if (inline) weekAnchor = next;
    visibleMonth = next.slice(0, 7) + '-01'; render();
    element('date-days').querySelector(`[data-date="${next}"]`)?.focus();
  });
  window.BookingDatePicker = { refresh, formatDate, close: () => { if (dialog.open) dialog.close(); } };
  refresh();
})();
