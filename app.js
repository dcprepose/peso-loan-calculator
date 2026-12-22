const currency = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  maximumFractionDigits: 0
});

const preciseCurrency = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const controls = [
  { number: document.querySelector('#amount-number'), range: document.querySelector('#amount-range'), grouped: true },
  { number: document.querySelector('#rate-number'), range: document.querySelector('#rate-range') },
  { number: document.querySelector('#term-number'), range: document.querySelector('#term-range') },
  { number: document.querySelector('#extra-number'), range: document.querySelector('#extra-range'), grouped: true }
];

function formatCompact(value) {
  if (value >= 1000000) return `₱${(value / 1000000).toFixed(value % 1000000 === 0 ? 0 : 1)}m`;
  if (value >= 1000) return `₱${Math.round(value / 1000)}k`;
  return currency.format(value);
}

function updateRangeProgress(range) {
  const min = Number(range.min);
  const max = Number(range.max);
  const progress = ((Number(range.value) - min) / (max - min)) * 100;
  range.style.setProperty('--progress', `${progress}%`);
}

function getControlValue({ number, grouped }) {
  const rawValue = grouped ? number.value.replace(/\D/g, '') : number.value;
  return rawValue === '' ? NaN : Number(rawValue);
}

function formatControlValue({ number, grouped }, value) {
  number.value = grouped ? Number(value).toLocaleString('en-PH') : String(value);
}

function getLoanSchedule(principal, monthlyRatePercent, termMonths, extraPayment) {
  const monthlyRate = monthlyRatePercent / 100;
  const regularPayment = monthlyRate === 0
    ? principal / termMonths
    : principal * monthlyRate / (1 - Math.pow(1 + monthlyRate, -termMonths));
  const monthlyPayments = [];
  let balance = principal;
  let totalInterest = 0;
  let totalPayments = 0;

  for (let month = 1; month <= termMonths && balance > 0.005; month += 1) {
    const interest = balance * monthlyRate;
    const payment = Math.min(balance + interest, regularPayment + extraPayment);
    const principalPaid = Math.min(balance, payment - interest);
    balance = Math.max(0, balance - principalPaid);
    totalInterest += interest;
    totalPayments += payment;
    monthlyPayments.push({ month, principalPaid, interest, payment });
  }

  return { regularPayment, monthlyPayments, totalInterest, totalPayments };
}

function renderChart(payments, totalPaid) {
  const svg = document.querySelector('#payment-chart');
  const rect = svg.getBoundingClientRect();
  const width = Math.max(rect.width, 280);
  const height = Math.max(rect.height, 180);
  const margin = { top: 8, right: 10, bottom: 32, left: 52 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const yearlyTotals = [];

  payments.forEach((payment) => {
    const yearIndex = Math.floor((payment.month - 1) / 12);
    if (!yearlyTotals[yearIndex]) yearlyTotals[yearIndex] = { principal: 0, interest: 0 };
    yearlyTotals[yearIndex].principal += payment.principalPaid;
    yearlyTotals[yearIndex].interest += payment.interest;
  });

  if (!yearlyTotals.length) {
    svg.innerHTML = '';
    return;
  }

  const maxYearTotal = Math.max(...yearlyTotals.map((year) => year.principal + year.interest), 1);
  const scaleMax = maxYearTotal * 1.18;
  const ticks = 4;
  const gap = Math.min(20, plotWidth / (yearlyTotals.length * 5));
  const barWidth = Math.max(3, (plotWidth - gap * (yearlyTotals.length - 1)) / yearlyTotals.length);
  const elements = [];

  for (let index = 0; index <= ticks; index += 1) {
    const value = scaleMax * (ticks - index) / ticks;
    const y = margin.top + (plotHeight * index / ticks);
    elements.push(`<line x1="${margin.left}" y1="${y}" x2="${width - margin.right}" y2="${y}" stroke="#2b3140" stroke-width="1"/>`);
    elements.push(`<text x="${margin.left - 9}" y="${y + 4}" fill="#8994a9" font-size="10" text-anchor="end">${formatCompact(value)}</text>`);
  }

  yearlyTotals.forEach((year, index) => {
    const x = margin.left + index * (barWidth + gap);
    const principalHeight = (year.principal / scaleMax) * plotHeight;
    const interestHeight = (year.interest / scaleMax) * plotHeight;
    const baseY = margin.top + plotHeight;
    const principalY = baseY - principalHeight;
    const interestY = principalY - interestHeight;
    const radius = Math.min(5, barWidth / 2);

    elements.push(`<rect x="${x}" y="${principalY}" width="${barWidth}" height="${principalHeight}" fill="#5285ff" rx="${radius}"><title>Year ${index + 1} principal: ${preciseCurrency.format(year.principal)}</title></rect>`);
    elements.push(`<rect x="${x}" y="${interestY}" width="${barWidth}" height="${interestHeight}" fill="#f6bd4b" rx="${radius}"><title>Year ${index + 1} interest: ${preciseCurrency.format(year.interest)}</title></rect>`);
    const label = yearlyTotals.length > 10 && index % Math.ceil(yearlyTotals.length / 8) !== 0
      ? ''
      : `Yr ${index + 1}`;
    if (label) elements.push(`<text x="${x + barWidth / 2}" y="${height - 8}" fill="#9aa4b8" font-size="10" text-anchor="middle">${label}</text>`);
  });

  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-label', `Total payments of ${preciseCurrency.format(totalPaid)}, shown as principal and interest paid per year.`);
  svg.innerHTML = elements.join('');
}

function updateCalculator() {
  const values = controls.map((control) => {
    const value = getControlValue(control);
    const { range } = control;
    return Number.isFinite(value)
      ? Math.min(Number(range.max), Math.max(Number(range.min), value))
      : Number(range.value);
  });
  const [amount, rate, term, extra] = values;
  const schedule = getLoanSchedule(amount, rate, term, extra);
  const months = schedule.monthlyPayments.length;
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  let payoffTime = '';

  if (years > 0) payoffTime = `${years} ${years === 1 ? 'year' : 'years'}`;
  if (remainingMonths > 0) payoffTime += `${payoffTime ? ' ' : ''}${remainingMonths} ${remainingMonths === 1 ? 'month' : 'months'}`;
  if (!payoffTime) payoffTime = 'Paid off';

  document.querySelector('#monthly-payment').textContent = preciseCurrency.format(schedule.regularPayment);
  document.querySelector('#total-interest').textContent = currency.format(schedule.totalInterest);
  document.querySelector('#total-payments').textContent = currency.format(schedule.totalPayments);
  document.querySelector('#payoff-time').textContent = payoffTime;
  renderChart(schedule.monthlyPayments, schedule.totalPayments);
  controls.forEach(({ range }) => updateRangeProgress(range));
}

controls.forEach((control) => {
  const { number, range, grouped } = control;
  number.addEventListener('input', () => {
    const caret = number.selectionStart;
    const digitsBeforeCaret = grouped
      ? number.value.slice(0, caret).replace(/\D/g, '').length
      : 0;
    const value = getControlValue(control);
    if (grouped) {
      if (!Number.isFinite(value)) return;
      formatControlValue(control, value);
      let nextCaret = 0;
      let digitCount = 0;
      while (nextCaret < number.value.length && digitCount < digitsBeforeCaret) {
        if (/\d/.test(number.value[nextCaret])) digitCount += 1;
        nextCaret += 1;
      }
      number.setSelectionRange(nextCaret, nextCaret);
    }
    const min = Number(number.min);
    const max = Number(number.max);
    if (!grouped && Number.isFinite(min) && Number.isFinite(max)) {
      if (!Number.isFinite(value)) return;
      const boundedValue = Math.min(max, Math.max(min, value));
      number.value = String(boundedValue);
      range.value = String(boundedValue);
      updateCalculator();
      return;
    }
    if (!Number.isFinite(value)) return;
    const boundedValue = Math.min(Number(range.max), Math.max(Number(range.min), value));
    range.value = String(boundedValue);
    updateCalculator();
  });
  number.addEventListener('change', () => {
    const value = getControlValue(control);
    const boundedValue = Number.isFinite(value)
      ? Math.min(Number(range.max), Math.max(Number(range.min), value))
      : Number(range.value);
    formatControlValue(control, boundedValue);
    range.value = String(boundedValue);
    updateCalculator();
  });
  range.addEventListener('input', () => {
    formatControlValue(control, range.value);
    updateCalculator();
  });
});

window.addEventListener('resize', updateCalculator);
updateCalculator();
