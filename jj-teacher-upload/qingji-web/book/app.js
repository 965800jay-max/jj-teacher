'use strict';
const invitation = new URLSearchParams(location.hash.slice(1)).get('customerId');
const element = id => document.getElementById(id);
const { inline: inlineCalendar, kirsSite, shop } = window.BookingDatePicker;
const customerSessionKey = `3628:booking-customer:${shop}`;
function readCustomerSession() {
  try { return sessionStorage.getItem(customerSessionKey); } catch { return null; }
}
function saveCustomerSession(code) {
  try {
    if (code) sessionStorage.setItem(customerSessionKey, code);
    else sessionStorage.removeItem(customerSessionKey);
  } catch { /* Booking also works in browsers that block storage. */ }
}
function clearInvitation() {
  if (new URLSearchParams(location.hash.slice(1)).has('customerId')) {
    history.replaceState(null, '', location.pathname + location.search);
  }
}
const phoneInput = element('phone');
const notesInput = element('notes');
if (inlineCalendar) {
  const address = element('visit-address');
  address.classList.add('card');
  address.querySelector('.directions').remove();
  address.append(element('entrance-guide').content.cloneNode(true));
  document.querySelector('#content > footer').before(address);
}
if (kirsSite) {
  for (const input of [phoneInput, notesInput]) {
    for (const label of [...input.labels]) label.remove();
    input.remove();
  }
}
if (shop === '3552330955') element('access-note').textContent = 'To help prevent unauthorized bookings and ensure a smooth experience for all clients, a Customer ID is required. Please contact Kris to obtain your Customer ID. Thank you for your understanding.';
document.querySelector('.brand').href = `/3628/book/?shop=${encodeURIComponent(shop)}`;
const base = `/qingji/v1/public-booking/${encodeURIComponent(shop)}`;
let catalog;
let service;
let serviceOptions = [];
function servicePrice(item) {
  return editingAppointment && item.id === editingAppointment.serviceId ? editingAppointment.priceCents : window.BookingPricing.priceOnDate(item, element('date').value);
}
function renderServicePrice(label, item) {
  // Without a date, the Kirs catalog base price may differ from the appointment price.
  label.hidden = kirsSite && !element('date').value;
  label.textContent = label.hidden ? '' : money(servicePrice(item));
}
function refreshServicePrices() {
  for (const button of element('services').children) {
    const item = serviceOptions.find(option => option.id === button.dataset.serviceId);
    if (item) renderServicePrice(button.querySelector('.service-price'), item);
  }
}
let selectedSlot;
let slotsEpoch = 0;
let monthEpoch = 0;
let monthDates = {};
let initializationEpoch = 0;
let submitting = false;
let requestId = crypto.randomUUID();
let previousPayload = '';
let customerCredential = '';
let customerName = '';
let editingAppointment;
let upcomingCount = 0;
const accessDialog = element('access-dialog');
const accessSubmit = element('access-submit');
const customerIdInput = element('customer-id');
const policyDialog = element('policy-dialog');
const cancelDialog = element('cancel-dialog');
const timeDialog = element('booking-time-dialog');
const timeTrigger = element('booking-time-trigger');
let timeReturnFocus;
if (inlineCalendar) {
  timeDialog.hidden = false;
  element('booking-time-options').append(element('slots'), element('availability'));
  timeTrigger.addEventListener('click', () => openTimes(true));
  element('booking-time-close').addEventListener('click', () => timeDialog.close());
  timeDialog.addEventListener('close', () => {
    if (!customerCredential || accessDialog.open) return;
    (timeReturnFocus?.isConnected ? timeReturnFocus : timeTrigger).focus({ preventScroll: true });
  });
  timeDialog.addEventListener('click', event => {
    if (event.target !== timeDialog) return;
    const bounds = timeDialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) timeDialog.close();
  });
  document.addEventListener('booking-language-change', refreshTimeDate);
  element('date').addEventListener('booking-month-change', () => void loadMonth(true));
}

function refreshTimeDate() {
  const date = element('date').value;
  element('booking-time-date').textContent = window.BookingDatePicker.formatDate(date, document.documentElement.lang);
}

function openTimes(preserveSelection) {
  if (!customerCredential || submitting || !service || !element('date').value || timeDialog.open) return;
  timeReturnFocus = document.activeElement;
  refreshTimeDate();
  timeDialog.showModal();
  element('booking-time-title').focus();
  void loadSlots(preserveSelection);
}
let pendingCancellation;
cancelDialog.addEventListener('cancel', event => { if (submitting) event.preventDefault(); });
element('cancel-back').addEventListener('click', () => { if (!submitting) { cancelDialog.close(); pendingCancellation = undefined; } });
element('cancel-confirm').addEventListener('click', () => void cancelAppointment());
accessDialog.removeAttribute('open');
accessDialog.showModal();
accessDialog.addEventListener('cancel', event => event.preventDefault());
const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
const timeLabel = instant => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(instant);
async function api(path, payload, signal) {
  const credential = customerCredential;
  const response = await fetch(base + path, { method: payload ? 'POST' : 'GET', headers: { ...(payload ? { 'Content-Type': 'application/json' } : {}), 'X-Booking-Customer-ID': encodeURIComponent(customerCredential), 'X-Booking-Customer-ID-Encoding': 'uri' }, body: payload ? JSON.stringify(payload) : undefined, cache: 'no-store', credentials: 'omit', signal });
  let data;
  try { data = await response.json(); }
  catch { throw new Error('Connection unavailable. Please try again.'); }
  if (response.status === 401 && credential === customerCredential && !accessDialog.open) lockAccess();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Please try again.'), { status: response.status });
  return data;
}
function summary() {
  if (inlineCalendar) {
    timeTrigger.hidden = !service || !element('date').value;
    timeTrigger.textContent = selectedSlot ? timeLabel(selectedSlot.startsAt) : 'Choose a time';
  }
  element('submit').disabled = !service || !selectedSlot || submitting || (!editingAppointment && upcomingCount >= 3);
  element('submit').textContent = editingAppointment ? 'Save appointment changes ↗' : 'Confirm appointment ↗';
  element('summary').textContent = service && selectedSlot ? `${service.name} · ${money(servicePrice(service))}\n${element('date').value} · ${timeLabel(selectedSlot.startsAt)} – ${timeLabel(selectedSlot.endsAt)} (New York)` : 'Choose a service and time to continue.';
}
function bookingDateStatus(result) {
  if (result.calendarStatus) return result.calendarStatus;
  if (result.calendarFull) return 'full';
  if (!result.slots.length || typeof result.calendarCount !== 'number') return 'unavailable';
  return result.calendarCount >= 5 ? 'busy' : 'quiet';
}
async function loadMonth(reset = false) {
  if (!inlineCalendar) return;
  const epoch = ++monthEpoch;
  const month = window.BookingDatePicker.month();
  if (reset) {
    monthDates = {};
    window.BookingDatePicker.setAvailability(monthDates);
  }
  if (!customerCredential || !service || !month) return;
  const params = new URLSearchParams({ serviceId: service.id, month });
  if (editingAppointment) params.set('appointmentId', editingAppointment.reference);
  try {
    const result = await api('/availability?' + params);
    if (epoch !== monthEpoch || result.month !== month) return;
    monthDates = result.dates || {};
    window.BookingDatePicker.setAvailability(monthDates);
  } catch (error) {
    if (error.status === 401 || error.status === 429) return;
  }

  // If the monthly summary omitted a day or failed, use the same lookup as the time picker.
  const pending = [...element('date-days').querySelectorAll('button[data-date]:not(:disabled)')]
    .map(button => button.dataset.date)
    .filter(date => date.startsWith(month) && !Object.hasOwn(monthDates, date));
  params.delete('month');
  async function checkDays() {
    while (pending.length && epoch === monthEpoch && customerCredential) {
      const date = pending.shift();
      try {
        const result = await api('/slots?' + new URLSearchParams({ ...Object.fromEntries(params), date }));
        if (epoch !== monthEpoch) return;
        monthDates[date] = bookingDateStatus(result);
        window.BookingDatePicker.setAvailability(monthDates);
      } catch (error) {
        if (error.status === 401 || error.status === 429) return;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, pending.length) }, checkDays));
}
async function loadSlots(preserve = false) {
  refreshServicePrices();
  const epoch = ++slotsEpoch;
  const oldSlot = preserve ? selectedSlot : undefined;
  selectedSlot = undefined;
  element('slots').replaceChildren();
  element('availability').textContent = 'Checking availability…';
  summary();
  if (!service || !element('date').value) return;
  const date = element('date').value;
  try {
    const result = await api(`/slots?serviceId=${encodeURIComponent(service.id)}&date=${encodeURIComponent(date)}${editingAppointment ? `&appointmentId=${encodeURIComponent(editingAppointment.reference)}` : ''}`);
    if (epoch !== slotsEpoch) return;
    if (inlineCalendar && date.startsWith(window.BookingDatePicker.month())) {
      monthDates[date] = bookingDateStatus(result);
      window.BookingDatePicker.setAvailability(monthDates);
    }
    const availability = element('availability');
    if (!result.slots.length) {
      availability.textContent = inlineCalendar && bookingDateStatus(result) === 'full'
        ? 'This date is fully booked. No appointments are currently available. Please choose another date.'
        : 'No available times on this date. Please choose another day. The shop may be closed or fully booked.';
    } else {
      availability.textContent = kirsSite
        ? 'Choose a start time. We’ll check availability again when you confirm.'
        : 'Appointments start on the hour. Choose a start time; availability is checked again when you confirm.';
    }
    for (const slot of result.slots) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = timeLabel(slot.startsAt); button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        if (submitting) return;
        selectedSlot = slot;
        for (const other of element('slots').children) { other.classList.remove('selected'); other.setAttribute('aria-pressed', 'false'); }
        button.classList.add('selected'); button.setAttribute('aria-pressed', 'true'); summary();
        if (inlineCalendar && timeDialog.open) {
          timeReturnFocus = timeTrigger;
          timeDialog.close();
        }
      });
      element('slots').append(button);
      if (oldSlot?.startsAt === slot.startsAt) { selectedSlot = slot; button.classList.add('selected'); button.setAttribute('aria-pressed', 'true'); }
    }
    summary();
  } catch (error) { if (epoch === slotsEpoch) element('availability').textContent = error.message; }
}
element('date').addEventListener('change', () => {
  if (inlineCalendar && customerCredential && service && !submitting && !timeDialog.open) openTimes(false);
  else void loadSlots();
});
element('booking-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!readyToSubmit() || policyDialog.open) return;
  policyDialog.showModal(); element('policy-title').focus();
});
element('policy-back').addEventListener('click', () => policyDialog.close());
element('policy-confirm').addEventListener('click', () => {
  if (!policyDialog.open || submitting) return;
  policyDialog.close(); void submitBooking();
});
function readyToSubmit() {
  if (submitting || !service || !selectedSlot || !customerCredential || (!editingAppointment && upcomingCount >= 3) || element('website').value || !element('booking-form').reportValidity()) return false;
  if (element('email').value.trim().toLowerCase() !== element('email-confirm').value.trim().toLowerCase()) { element('message').textContent = 'The email addresses do not match. Please check and try again.'; element('email-confirm').focus(); return false; }
  const phone = kirsSite ? '' : phoneInput.value.trim();
  if (phone && (!/^[+\d() .-]{7,30}$/.test(phone) || phone.replace(/\D/g, '').length < 7)) { element('message').textContent = 'Please enter a valid phone number.'; return false; }
  return true;
}
async function submitBooking() {
  if (!readyToSubmit()) return;
  const payload = { serviceId: service.id, startsAt: selectedSlot.startsAt, email: element('email').value.trim(), phone: kirsSite ? editingAppointment?.phone ?? '' : phoneInput.value.trim(), notes: kirsSite ? editingAppointment?.notes ?? '' : notesInput.value.trim(), expectedPriceCents: servicePrice(service), expectedDurationMinutes: service.durationMinutes };
  const serialized = JSON.stringify(payload);
  if (previousPayload && previousPayload !== serialized) requestId = crypto.randomUUID();
  previousPayload = serialized;
  submitting = true; element('fields').disabled = true; element('message').textContent = 'Confirming your appointment…'; summary();
  try {
    const result = await api(editingAppointment ? '/change' : '/appointments', { ...payload, requestId, ...(editingAppointment ? { appointmentId: editingAppointment.reference, revision: editingAppointment.revision } : {}) });
    editingAppointment = undefined;
    element('booking').hidden = true; element('success').hidden = false; element('message').textContent = '';
    element('confirmation').textContent = `${result.customerName || customerName}\n${result.serviceName} · ${money(result.priceCents)}\n${element('date').value}\n${timeLabel(result.startsAt)} – ${timeLabel(result.endsAt)} · New York\nStatus: ${result.status}`;
    element('reference').textContent = `Confirmation: ${result.reference}`;
    element('email-status').textContent = result.emailStatus === 'sent' ? 'Your confirmation email has been submitted to the mail server. Please check your inbox and spam folder.' : result.emailStatus === 'queued' ? 'Your booking is confirmed. Your confirmation email is queued for sending.' : result.emailStatus === 'failed' ? 'Your booking is confirmed, but the confirmation email could not be sent. Please save this confirmation.' : 'Your booking is confirmed. The shop has not connected email sending yet; no email has been sent. Please save this confirmation.';
    element('email').value = ''; element('email-confirm').value = ''; phoneInput.value = ''; notesInput.value = '';
    await refreshAppointments().catch(() => {});
    element('success').scrollIntoView({ block: 'start', behavior: 'smooth' });
  } catch (error) {
    element('message').textContent = error.status ? error.message : 'Connection interrupted. Your appointment may already be confirmed. Retry without changing your details to avoid a duplicate.';
    if (error.status === 409) { await refreshAppointments().catch(() => {}); await loadSlots(); }
  } finally { submitting = false; element('fields').disabled = false; summary(); }
}
function newBooking() {
  if (submitting) return;
  editingAppointment = undefined;
  element('booking-title').textContent = 'Book your next visit.'; element('cancel-edit').hidden = true;
  element('email').value = ''; element('email-confirm').value = ''; phoneInput.value = ''; notesInput.value = '';
  element('booking').hidden = false; element('success').hidden = true; element('confirmation').textContent = ''; element('reference').textContent = '';
  element('message').textContent = '';
  requestId = crypto.randomUUID(); previousPayload = ''; void initialize(catalog).catch(() => {});
}
element('another').addEventListener('click', newBooking);
element('cancel-edit').addEventListener('click', newBooking);
async function refreshAppointments(signal) {
  const credential = customerCredential;
  const data = await api('/my-appointments', undefined, signal);
  if (credential !== customerCredential || !customerCredential) return;
  upcomingCount = data.upcomingCount;
  element('my-bookings').hidden = false;
  element('booking-count').textContent = `${upcomingCount} / 3`;
  element('booking-limit').textContent = upcomingCount >= 3 ? 'Your ID has reached the limit of 3 upcoming appointments. You can change an existing appointment below.' : '';
  element('my-appointments').replaceChildren();
  for (const appointment of data.appointments) {
    const card = document.createElement('div'); card.className = 'my-appointment'; card.dataset.appointmentId = appointment.reference;
    const details = document.createElement('p');
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(appointment.startsAt);
    details.textContent = `${appointment.serviceName} · ${money(appointment.priceCents)}\n${date} · ${timeLabel(appointment.startsAt)} – ${timeLabel(appointment.endsAt)}`;
    const button = document.createElement('button'); button.type = 'button'; button.textContent = appointment.canChange ? 'Change appointment' : 'Changes closed · less than 24 hours'; button.disabled = !appointment.canChange;
    button.addEventListener('click', () => {
      if (submitting) return;
      editingAppointment = appointment; requestId = crypto.randomUUID(); previousPayload = '';
      element('booking-title').textContent = 'Change your appointment.'; element('cancel-edit').hidden = false;
      element('booking').hidden = false; element('success').hidden = true; element('message').textContent = '';
      element('email').value = appointment.email; element('email-confirm').value = ''; phoneInput.value = appointment.phone; notesInput.value = appointment.notes;
      void initialize().catch(() => {});
      element('booking').scrollIntoView({ behavior: 'smooth' });
    });
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'cancel-appointment';
    cancel.textContent = appointment.canChange ? 'Cancel appointment' : 'Cancellation closed · less than 24 hours'; cancel.disabled = !appointment.canChange;
    cancel.addEventListener('click', () => {
      if (submitting || cancelDialog.open) return;
      pendingCancellation = { appointment, requestId: crypto.randomUUID() };
      element('cancel-details').textContent = details.textContent;
      element('cancel-error').textContent = '';
      cancelDialog.showModal(); element('cancel-title').focus();
    });
    const actions = document.createElement('div'); actions.className = 'appointment-actions'; actions.append(button, cancel);
    card.append(details, actions); element('my-appointments').append(card);
  }
  summary();
}
async function refreshVisible() {
  if (!customerCredential || accessDialog.open || cancelDialog.open || policyDialog.open || timeDialog.open || submitting) return;
  try { await refreshAppointments(); if (service && !element('booking').hidden) await Promise.all([loadSlots(true), loadMonth()]); }
  catch { if (customerCredential) element('message').textContent = 'Could not refresh your appointments. Please try again.'; }
}
async function initialize(preloaded) {
  const epoch = ++initializationEpoch;
  service = undefined; selectedSlot = undefined; slotsEpoch++; monthEpoch++;
  element('fields').disabled = true; summary();
  try {
    const result = preloaded || await api('/catalog');
    if (epoch !== initializationEpoch) return;
    catalog = result;
    element('services').replaceChildren();
    element('date').min = catalog.today;
    const maximum = new Date(`${catalog.today}T12:00:00Z`); maximum.setUTCDate(maximum.getUTCDate() + 90);
    element('date').max = maximum.toISOString().slice(0, 10);
    const editingDate = editingAppointment ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(editingAppointment.startsAt) : kirsSite ? '' : catalog.today;
    element('date').value = editingDate;
    window.BookingDatePicker.refresh();
    const services = editingAppointment ? [{ id: editingAppointment.serviceId, name: editingAppointment.serviceName, priceCents: editingAppointment.priceCents, durationMinutes: editingAppointment.durationMinutes }, ...catalog.services.filter(item => item.id !== editingAppointment.serviceId)] : catalog.services;
    serviceOptions = services;
    for (const item of services) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'service'; button.dataset.serviceId = item.id; button.setAttribute('aria-pressed', 'false');
      const title = document.createElement('span'); title.textContent = item.name;
      const detail = document.createElement('small'); detail.textContent = window.BookingDisplay.serviceDurationLabel(item); title.append(detail);
      const price = document.createElement('span'); price.className = 'service-price'; renderServicePrice(price, item); button.append(title, price);
      button.addEventListener('click', () => {
        if (submitting) return;
        service = item;
        for (const other of element('services').children) { other.classList.remove('selected'); other.setAttribute('aria-pressed', 'false'); }
        button.classList.add('selected'); button.setAttribute('aria-pressed', 'true'); void loadSlots(); void loadMonth(true);
      });
      element('services').append(button);
    }
    element('fields').disabled = false;
    if (!services.length) element('message').textContent = 'Online booking is not yet available. Please contact the shop.';
    else element('services').firstElementChild.click();
  } catch (error) { if (epoch === initializationEpoch) { element('message').textContent = 'Online booking is temporarily unavailable. Please contact the shop or try again later.'; throw error; } }
}
async function cancelAppointment() {
  if (!pendingCancellation || !cancelDialog.open || submitting || !customerCredential) return;
  const pending = pendingCancellation;
  submitting = true; element('fields').disabled = true; element('cancel-confirm').disabled = true; element('cancel-back').disabled = true;
  element('cancel-error').textContent = 'Cancelling your appointment…'; summary();
  let resetForm = false;
  try {
    const result = await api('/cancel', { appointmentId: pending.appointment.reference, revision: pending.appointment.revision, requestId: pending.requestId });
    if (!customerCredential) return;
    if (result.status !== 'cancelled') throw new Error('Please try again.');
    cancelDialog.close(); pendingCancellation = undefined;
    resetForm = editingAppointment?.reference === pending.appointment.reference || element('reference').textContent.endsWith(pending.appointment.reference);
    for (const card of element('my-appointments').children) if (card.dataset.appointmentId === pending.appointment.reference) card.remove();
    upcomingCount = Math.max(0, upcomingCount - 1); element('booking-count').textContent = `${upcomingCount} / 3`; element('booking-limit').textContent = '';
    await refreshAppointments().catch(() => {});
    element('message').textContent = 'Your appointment has been cancelled. We hope to see you another time.';
  } catch (error) {
    element('cancel-error').textContent = error.status ? error.message : 'Connection interrupted. Your appointment may already be cancelled. Please retry to check.';
  } finally {
    submitting = false; element('fields').disabled = !customerCredential; element('cancel-confirm').disabled = false; element('cancel-back').disabled = false;
    if (customerCredential && resetForm) { newBooking(); element('message').textContent = 'Your appointment has been cancelled. We hope to see you another time.'; }
    else if (customerCredential && !cancelDialog.open && service && !element('booking').hidden) await loadSlots(true);
    summary();
  }
}
function lockAccess() {
  saveCustomerSession(null);
  window.BookingDatePicker.close();
  if (timeDialog.open) timeDialog.close();
  if (policyDialog.open) policyDialog.close();
  if (cancelDialog.open) cancelDialog.close(); pendingCancellation = undefined; initializationEpoch++;
  customerCredential = ''; slotsEpoch++; monthEpoch++; service = undefined; selectedSlot = undefined;
  element('fields').disabled = true; element('services').replaceChildren(); element('slots').replaceChildren();
  customerName = '';
  editingAppointment = undefined; upcomingCount = 0; element('my-appointments').replaceChildren(); element('my-bookings').hidden = true;
  element('booking-title').textContent = 'Book your next visit.'; element('cancel-edit').hidden = true; element('booking-limit').textContent = '';
  element('email').value = ''; element('email-confirm').value = ''; phoneInput.value = ''; notesInput.value = '';
  element('email-status').textContent = '';
  element('confirmation').textContent = ''; element('reference').textContent = '';
  element('content').hidden = true; element('content').inert = true;
  element('access-error').textContent = 'Please enter a valid customer ID from the shop owner.';
  if (!accessDialog.open) accessDialog.showModal();
}
let unlocking = false;
async function unlockCustomer(code) {
  if (unlocking) return;
  unlocking = true;
  accessSubmit.disabled = true; customerIdInput.disabled = true; element('access-error').textContent = '';
  accessSubmit.textContent = 'Opening booking…';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  customerCredential = window.BookingCustomerId.normalize(code);
  try {
    if (!window.BookingCustomerId.validText(code) || !window.BookingCustomerId.validText(customerCredential)) {
      throw Object.assign(new Error('Please enter the customer ID provided by your shop.'), { status: 400 });
    }
    const access = await api('/access', {}, controller.signal);
    saveCustomerSession(customerCredential);
    clearInvitation();
    customerName = access.customerName || 'Customer';
    const initialCatalog = await api('/catalog', undefined, controller.signal);
    await initialize(initialCatalog);
    await refreshAppointments(controller.signal);
    customerIdInput.value = ''; accessDialog.close();
    element('content').hidden = false; element('content').inert = false;
    element('booking').hidden = false; element('success').hidden = true;
    element('message').textContent = '';
    requestId = crypto.randomUUID(); previousPayload = '';
  } catch (error) {
    customerCredential = '';
    if (error.status === 401 || error.status === 400) {
      saveCustomerSession(null);
      clearInvitation();
      element('access-error').textContent = 'This customer ID is invalid or no longer active. Ask the shop for a new personal booking link.';
    } else {
      customerIdInput.value = code;
      element('access-error').textContent = 'Could not open booking. Check your connection and tap Retry.';
    }
    accessSubmit.textContent = error.status === 401 || error.status === 400 ? 'Done' : 'Retry';
  } finally {
    clearTimeout(timeout);
    unlocking = false;
    accessSubmit.disabled = false;
    customerIdInput.disabled = false;
    if (!accessDialog.open) accessSubmit.textContent = 'Done';
  }
}
element('access-form').addEventListener('submit', event => {
  event.preventDefault(); void unlockCustomer(customerIdInput.value);
});
const startingCredential = invitation ?? readCustomerSession();
if (startingCredential) void unlockCustomer(startingCredential);
window.addEventListener('focus', () => void refreshVisible());
setInterval(() => { if (document.visibilityState === 'visible') void refreshVisible(); }, 20000);
