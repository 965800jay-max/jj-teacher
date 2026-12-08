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
  const kirs = ['kirs.3628newyork.com', 'kris.3628newyork.com'].includes(location.hostname.toLowerCase());
  const shop = kirs ? '3552330955' : new URLSearchParams(location.search).get('shop') || '7629297118';
  const jay = shop === '7629297118';
  const inline = kirs || jay ? element('booking-calendar') : null;
  const monday = value => parse(value)?.getUTCDay() === 1;
  let previousDate = '', previousMinimum = '', shownAvailability = {}, reportedMonth = '';
  if (inline) {
    document.documentElement.classList.add('inline-booking', kirs ? 'kirs-booking' : 'jay-booking');
    if (kirs) document.querySelector('meta[name="theme-color"]').content = '#0d0e10';
    trigger.hidden = true;
    document.querySelector('label[for="date-trigger"]').hidden = true;
    const frame = document.createElement('div');
    frame.className = 'booking-month-grid';
    frame.append(element('date-weekdays'), element('date-days'));
    inline.append(dialog.querySelector('.date-navigation'), frame);
    inline.hidden = false;
    let swipeStart, ignoreClick = false;
    frame.addEventListener('pointerdown', event => {
      ignoreClick = false;
      swipeStart = event.isPrimary && event.pointerType === 'touch' ? event : undefined;
    });
    frame.addEventListener('pointercancel', () => { swipeStart = undefined; });
    frame.addEventListener('pointerup', event => {
      if (event.pointerId !== swipeStart?.pointerId) return;
      const dx = event.clientX - swipeStart.clientX;
      const dy = event.clientY - swipeStart.clientY;
      swipeStart = undefined;
      if (Math.abs(dx) < 48 || Math.abs(dx) < 1.4 * Math.abs(dy)) return;
      ignoreClick = true;
      moveMonth(dx < 0 ? 1 : -1);
    });
    frame.addEventListener('click', event => {
      if (!ignoreClick || !event.detail) return;
      event.preventDefault();
      event.stopPropagation();
      ignoreClick = false;
    }, true);
  }

  function setAvailability(dates) {
    shownAvailability = dates;
    if (!inline) return;
    for (const button of element('date-days').querySelectorAll('[data-date]')) {
      const value = button.dataset.date;
      const status = shownAvailability[value];
      const full = status === 'full';
      button.classList.toggle('full-date', full);
      button.classList.toggle('busy-date', status === 'busy');
      button.classList.toggle('quiet-date', status === 'quiet');
      button.classList.toggle('unavailable-date', status === 'closed' || status === 'unavailable');
      const label = dateLabel(value);
      button.setAttribute('aria-label', full ? label + (language().startsWith('zh') ? '，预约已满' : ', fully booked') : label);
    }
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
        visibleMonth = anchor.slice(0, 7) + '-01';
      }
      previousMinimum = input.min;
      previousDate = input.value;
      render();
    } else if (dialog.open) render();
  }
  function choose(value) {
    if (!within(value, input.min, input.max) || (kirs && monday(value))) return;
    input.value = value;
    if (!inline) dialog.close();
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function dateLabel(value) {
    return formatDate(value, language(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  }

  function render() {
    const focused = document.activeElement?.dataset?.date;
    const lang = language();
    const currentToday = today();
    element('date-month').textContent = formatDate(visibleMonth, lang, { year: 'numeric', month: 'long' });
    element('date-weekdays').replaceChildren(...Array.from({ length: 7 }, (_, index) => index).filter(index => !kirs || index !== 1).map(index => {
      const label = document.createElement('span');
      label.textContent = formatDate(shiftDay('2026-11-15', index), lang, { weekday: 'short' });
      return label;
    }));
    const cells = monthDays(visibleMonth);
    const month = visibleMonth.slice(0, 7);
    const lastDay = shiftDay(shiftMonth(visibleMonth, 1), -1);
    const dates = inline ? cells.slice(0, cells.indexOf(lastDay) + 1).filter(value => !kirs || !monday(value)) : cells;
    const tabStop = dates.includes(focused) ? focused : dates.includes(input.value) && within(input.value, input.min, input.max) ? input.value : dates.find(value => within(value, input.min, input.max));
    element('date-days').replaceChildren(...dates.map(value => {
      if (inline && !value.startsWith(month)) {
        const blank = document.createElement('span');
        blank.setAttribute('aria-hidden', 'true');
        return blank;
      }
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.date = value;
      button.textContent = String(Number(value.slice(-2)));
      button.setAttribute('aria-label', dateLabel(value));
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
    if (inline) {
      if (reportedMonth !== month) {
        reportedMonth = month;
        shownAvailability = {};
        input.dispatchEvent(new CustomEvent('booking-month-change', { detail: month }));
      }
      setAvailability(shownAvailability);
    }
    if (focused) element('date-days').querySelector(`[data-date="${focused}"]`)?.focus();
  }
  trigger.addEventListener('click', () => {
    visibleMonth = (parse(input.value) ? input.value : input.min || today()).slice(0, 7) + '-01';
    dialog.showModal(); trigger.setAttribute('aria-expanded', 'true'); render();
    (element('date-days').querySelector('[aria-pressed="true"]:not(:disabled)') || element('date-days').querySelector('button:not(:disabled)'))?.focus();
  });
  function moveMonth(amount) {
    const target = shiftMonth(visibleMonth, amount);
    if (!canMonth(target)) return;
    visibleMonth = target;
    render();
  }
  for (const [id, amount] of [['date-previous', -1], ['date-next', 1]]) element(id).addEventListener('click', () => moveMonth(amount));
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
    if (kirs && monday(next)) next = shiftDay(next, event.key === 'ArrowLeft' || event.key === 'End' ? -1 : 1);
    if (!next) return;
    event.preventDefault();
    if (!within(next, input.min, input.max)) return;
    visibleMonth = next.slice(0, 7) + '-01'; render();
    element('date-days').querySelector(`[data-date="${next}"]`)?.focus();
  });
  window.BookingDatePicker = { inline: !!inline, kirsSite: kirs, shop, refresh, formatDate, setAvailability, month: () => visibleMonth.slice(0, 7), close: () => { if (dialog.open) dialog.close(); } };
  refresh();
})();
