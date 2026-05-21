const DEFAULT_STATE = {
  config: {
    rho: 1000,
    rhos: 2650,
    g: 9.81,
    porosity: 0.38,
    dx: 100,
    totalLength: 1000,
    durationHours: 24,
    dtHours: 1,
    thetaC: 0.047,
    maxDzStep: 0.08,
    useArmoring: 'si'
  },
  sections: [],
  hydrograph: [
    { t: 0, factor: 0.65, supply: 0.004 },
    { t: 4, factor: 1.00, supply: 0.006 },
    { t: 8, factor: 1.35, supply: 0.007 },
    { t: 12, factor: 1.70, supply: 0.009 },
    { t: 18, factor: 1.20, supply: 0.006 },
    { t: 24, factor: 0.75, supply: 0.004 }
  ],
  results: null
};

let state = structuredClone(DEFAULT_STATE);

const CONFIG_FIELDS = [
  ['rho', 'Densidad del agua ρ', 'kg/m³'],
  ['rhos', 'Densidad del sedimento ρs', 'kg/m³'],
  ['g', 'Gravedad g', 'm/s²'],
  ['porosity', 'Porosidad λp', '0 a 1'],
  ['dx', 'Distancia entre secciones Δx', 'm'],
  ['totalLength', 'Longitud total del tramo', 'm'],
  ['durationHours', 'Duración de simulación', 'horas'],
  ['dtHours', 'Paso de tiempo interno', 'horas'],
  ['thetaC', 'Shields crítico θc', 'adimensional'],
  ['maxDzStep', 'Límite |Δz| por paso', 'm/paso'],
  ['useArmoring', 'Usar acorazamiento', 'si / no']
];

const SECTION_FIELDS = [
  ['station', 'Estación m'],
  ['bed', 'Cota fondo m'],
  ['width', 'Ancho hidráulico B m'],
  ['mobileWidth', 'Ancho móvil Bm m'],
  ['depth', 'Tirante h m'],
  ['slope', 'Pendiente S'],
  ['n', 'Manning n'],
  ['q', 'Caudal Q m³/s'],
  ['tr', 'Tr años'],
  ['d16', 'D16 mm'],
  ['d50', 'D50 mm'],
  ['d84', 'D84 mm'],
  ['d90', 'D90 mm'],
  ['dm', 'Dm LL mm'],
  ['mu', 'μ'],
  ['phi', 'φ'],
  ['activeLayer', 'Capa activa m'],
  ['maxErosion', 'Límite erosión m']
];

const RESULT_COLUMNS = [
  ['station', 'Estación m'],
  ['sectionLength', 'Δx usado m'],
  ['area', 'Área m²'],
  ['radius', 'R m'],
  ['velocity', 'V m/s'],
  ['froude', 'Fr'],
  ['tau', 'τ N/m²'],
  ['theta', 'θ'],
  ['llScour', 'Socav. LL m'],
  ['bedChange', 'Δz temporal m'],
  ['finalBed', 'Cota final m'],
  ['effectiveD50', 'D50 efectivo mm'],
  ['qbCapacity', 'Capacidad Qb m³/s'],
  ['class', 'Estado']
];

function initExampleSections() {
  const rows = [];
  const dx = Math.max(1, num(state.config.dx, 100));
  const totalLength = Math.max(dx, num(state.config.totalLength, 1000));
  const stations = [];
  for (let station = 0; station <= totalLength + 1e-9; station += dx) {
    stations.push(round(Math.min(station, totalLength), 3));
  }
  if (stations.at(-1) < totalLength - 1e-9) stations.push(round(totalLength, 3));

  stations.forEach((station, i) => {
    const progress = totalLength > 0 ? station / totalLength : 0;
    const bend = Math.sin((i + 1) / 2.1);
    const width = round(36 + progress * 8 + bend * 3.5, 2);
    const depth = round(1.35 + Math.sin((i + 1) / 1.7) * 0.28 + progress * 0.25, 2);
    const d50 = round(18 + progress * 16 + Math.max(0, bend) * 4, 2);
    rows.push({
      station,
      bed: round(100 - station * 0.0012 + Math.sin((i + 1) / 2) * 0.10, 3),
      width,
      mobileWidth: round(width * 0.78, 2),
      depth,
      slope: 0.0012,
      n: 0.035,
      q: round(82 + progress * 12, 2),
      tr: 100,
      d16: round(d50 * 0.42, 2),
      d50,
      d84: round(d50 * 2.2, 2),
      d90: round(d50 * 2.7, 2),
      dm: round(d50 * 1.15, 2),
      mu: 1,
      phi: 1,
      activeLayer: 0.45,
      maxErosion: 3.5
    });
  });
  state.sections = rows;
}

function round(value, digits = 3) {
  if (!Number.isFinite(value)) return 0;
  const f = Math.pow(10, digits);
  return Math.round(value * f) / f;
}

function num(value, fallback = 0) {
  const x = Number(value);
  return Number.isFinite(x) ? x : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function sortSectionsByStation() {
  state.sections.sort((a, b) => num(a.station) - num(b.station));
}

function sectionDx(index) {
  const fallback = Math.max(1, num(state.config.dx, 100));
  if (!state.sections.length) return fallback;
  const current = num(state.sections[index]?.station, index * fallback);
  const prev = index > 0 ? Math.abs(current - num(state.sections[index - 1].station, current - fallback)) : null;
  const next = index < state.sections.length - 1 ? Math.abs(num(state.sections[index + 1].station, current + fallback) - current) : null;
  if (prev && next) return Math.max(1, (prev + next) / 2);
  if (next) return Math.max(1, next);
  if (prev) return Math.max(1, prev);
  return fallback;
}

function betaFromTr(tr) {
  return 0.7929 + 0.0973 * Math.log10(Math.max(1.01, tr));
}

function zFromDm(dmMm) {
  const logDm = Math.log10(Math.max(0.001, dmMm));
  return 0.394557 - 0.04136 * logDm - 0.00891 * logDm * logDm;
}

function hydraulic(sec, factor = 1, bedChange = 0) {
  const cfg = state.config;
  const h = Math.max(0.05, num(sec.depth, 0.1) - bedChange);
  const width = Math.max(0.1, num(sec.width, 1));
  const slope = Math.max(0.0000001, num(sec.slope, 0.001));
  const area = width * h;
  const perimeter = width + 2 * h;
  const radius = area / perimeter;
  const q = Math.max(0.0001, num(sec.q, 1) * factor);
  const velocity = q / area;
  const froude = velocity / Math.sqrt(cfg.g * h);
  const tau = cfg.rho * cfg.g * radius * slope;
  return { h, width, slope, area, perimeter, radius, q, velocity, froude, tau };
}

function llScour(sec, factor = 1, bedChange = 0) {
  const hdata = hydraulic(sec, factor, bedChange);
  const dm = Math.max(0.001, num(sec.dm, sec.d50 || 1));
  const alpha = hdata.q / (hdata.width * Math.pow(hdata.h, 5 / 3));
  const beta = betaFromTr(num(sec.tr, 100));
  const z = zFromDm(dm);
  const mu = Math.max(0.01, num(sec.mu, 1));
  const phi = Math.max(0.01, num(sec.phi, 1));
  const denom = 0.68 * beta * mu * phi * Math.pow(dm, 0.28);
  const hs = Math.pow((alpha * Math.pow(hdata.h, 5 / 3)) / denom, 1 / (1 + z));
  const scour = Math.max(0, hs - hdata.h);
  return { alpha, beta, z, hs, scour };
}

function effectiveD50(sec, erosionDepth) {
  const d50 = Math.max(0.001, num(sec.d50, 1));
  const d84 = Math.max(d50, num(sec.d84, d50));
  if (state.config.useArmoring !== 'si') return d50;
  const activeLayer = Math.max(0.001, num(sec.activeLayer, 0.3));
  const ratio = clamp(erosionDepth / activeLayer, 0, 1);
  return d50 + (d84 - d50) * ratio;
}

function transport(sec, factor = 1, bedChange = 0, forcedD50Mm = null) {
  const cfg = state.config;
  const hdata = hydraulic(sec, factor, bedChange);
  const d50mm = forcedD50Mm ?? Math.max(0.001, num(sec.d50, 1));
  const d = d50mm / 1000;
  const s = cfg.rhos / cfg.rho;
  const theta = hdata.tau / ((cfg.rhos - cfg.rho) * cfg.g * d);
  const excess = Math.max(0, theta - num(cfg.thetaC, 0.047));
  const qStar = 8 * Math.pow(excess, 1.5);
  const qbUnit = qStar * Math.sqrt((s - 1) * cfg.g * Math.pow(d, 3));
  const mobileWidth = Math.max(0.1, num(sec.mobileWidth, sec.width));
  const qbTotal = qbUnit * mobileWidth;
  return { ...hdata, d50mm, theta, qStar, qbUnit, qbTotal, mobileWidth };
}

function computeStaticSection(sec) {
  const h = hydraulic(sec);
  const ll = llScour(sec);
  const tr = transport(sec);
  const bedChange = state.results?.bedChanges?.[state.sections.indexOf(sec)] ?? 0;
  return {
    station: sec.station,
    sectionLength: sectionDx(state.sections.indexOf(sec)),
    area: h.area,
    radius: h.radius,
    velocity: h.velocity,
    froude: h.froude,
    tau: h.tau,
    theta: tr.theta,
    llScour: ll.scour,
    bedChange,
    finalBed: num(sec.bed) + bedChange,
    effectiveD50: effectiveD50(sec, Math.max(0, -bedChange)),
    qbCapacity: tr.qbTotal,
    class: classifySection(h, tr, ll.scour, bedChange)
  };
}

function classifySection(h, tr, ll, dz) {
  if (h.froude > 1) return 'Supercrítico';
  if (tr.theta <= state.config.thetaC) return 'Sin inicio de movimiento';
  if (dz < -0.05 || ll > 0.4) return 'Erosión relevante';
  if (dz > 0.05) return 'Depósito';
  return 'Lecho móvil moderado';
}

function simulateMovableBed() {
  sortSectionsByStation();
  const n = state.sections.length;
  const bedChanges = Array(n).fill(0);
  const snapshots = [];
  const cfg = state.config;
  const sortedHydro = [...state.hydrograph].sort((a, b) => num(a.t) - num(b.t));
  const endTime = Math.max(num(cfg.durationHours, 24), sortedHydro.at(-1)?.t ?? 24);
  let currentTime = 0;
  snapshots.push({ t: 0, values: [...bedChanges] });

  for (let hIndex = 0; hIndex < sortedHydro.length; hIndex++) {
    const row = sortedHydro[hIndex];
    const next = sortedHydro[hIndex + 1];
    const intervalStart = num(row.t, currentTime);
    const intervalEnd = next ? num(next.t, endTime) : endTime;
    if (intervalEnd <= intervalStart) continue;
    currentTime = Math.max(currentTime, intervalStart);

    while (currentTime < intervalEnd - 1e-9) {
      const dtH = Math.min(num(cfg.dtHours, 1), intervalEnd - currentTime);
      const dtS = dtH * 3600;
      let qSedIn = Math.max(0, num(row.supply, 0));

      for (let i = 0; i < n; i++) {
        const sec = state.sections[i];
        const erosionDepth = Math.max(0, -bedChanges[i]);
        const dEff = effectiveD50(sec, erosionDepth);
        const tr = transport(sec, num(row.factor, 1), bedChanges[i], dEff);
        let qSedOut = tr.qbTotal;
        const mobileWidth = Math.max(0.1, tr.mobileWidth);
        const volumeBalance = qSedIn - qSedOut;
        const dxLocal = sectionDx(i);
        let dz = volumeBalance * dtS / ((1 - num(cfg.porosity, 0.38)) * mobileWidth * dxLocal);
        dz = clamp(dz, -Math.abs(num(cfg.maxDzStep, 0.08)), Math.abs(num(cfg.maxDzStep, 0.08)));
        const minBedChange = -Math.max(0, num(sec.maxErosion, 3));
        if (bedChanges[i] + dz < minBedChange) dz = minBedChange - bedChanges[i];
        bedChanges[i] += dz;
        qSedIn = qSedOut;
      }

      currentTime += dtH;
      snapshots.push({ t: round(currentTime, 3), values: bedChanges.map(v => round(v, 4)) });
    }
  }

  state.results = { bedChanges, snapshots, staticRows: state.sections.map(computeStaticSection) };
  state.results.staticRows = state.sections.map(computeStaticSection);
}

function renderConfig() {
  const root = document.getElementById('configForm');
  root.innerHTML = '';
  CONFIG_FIELDS.forEach(([key, label, hint]) => {
    const div = document.createElement('div');
    div.className = 'field';
    const value = state.config[key];
    if (key === 'useArmoring') {
      div.innerHTML = `<label>${label}</label><select data-config="${key}"><option value="si">Sí</option><option value="no">No</option></select><small>${hint}</small>`;
      div.querySelector('select').value = value;
    } else {
      div.innerHTML = `<label>${label}</label><input data-config="${key}" type="number" step="any" value="${value}"><small>${hint}</small>`;
    }
    root.appendChild(div);
  });
  root.querySelectorAll('[data-config]').forEach(input => {
    input.addEventListener('input', e => {
      const key = e.target.dataset.config;
      state.config[key] = key === 'useArmoring' ? e.target.value : num(e.target.value, state.config[key]);
      if (['dx', 'totalLength'].includes(key)) state.results = null;
    });
  });
}

function renderSectionsTable() {
  const table = document.getElementById('sectionsTable');
  const head = SECTION_FIELDS.map(([, label]) => `<th>${label}</th>`).join('') + '<th>Acción</th>';
  const rows = state.sections.map((sec, i) => {
    const cells = SECTION_FIELDS.map(([key]) => {
      const step = ['slope', 'n', 'mu', 'phi'].includes(key) ? '0.0001' : 'any';
      return `<td><input type="number" step="${step}" data-row="${i}" data-key="${key}" value="${sec[key]}"></td>`;
    }).join('');
    return `<tr>${cells}<td><button class="danger" data-delete-section="${i}">Eliminar</button></td></tr>`;
  }).join('');
  table.innerHTML = `<thead><tr>${head}</tr></thead><tbody>${rows}</tbody>`;
  table.querySelectorAll('input').forEach(input => {
    input.addEventListener('input', e => {
      const i = Number(e.target.dataset.row);
      const key = e.target.dataset.key;
      state.sections[i][key] = num(e.target.value, state.sections[i][key]);
    });
  });
  table.querySelectorAll('[data-delete-section]').forEach(btn => {
    btn.addEventListener('click', e => {
      const i = Number(e.target.dataset.deleteSection);
      state.sections.splice(i, 1);
      renderSectionsTable();
    });
  });
}

function renderHydroTable() {
  const table = document.getElementById('hydroTable');
  const rows = state.hydrograph.map((row, i) => `
    <tr>
      <td><input type="number" step="any" data-hydro-row="${i}" data-key="t" value="${row.t}"></td>
      <td><input type="number" step="any" data-hydro-row="${i}" data-key="factor" value="${row.factor}"></td>
      <td><input type="number" step="any" data-hydro-row="${i}" data-key="supply" value="${row.supply}"></td>
      <td><button class="danger" data-delete-hydro="${i}">Eliminar</button></td>
    </tr>`).join('');
  table.innerHTML = `<thead><tr><th>Tiempo h</th><th>Factor Q</th><th>Aporte sólido entrada m³/s</th><th>Acción</th></tr></thead><tbody>${rows}</tbody>`;
  table.querySelectorAll('input').forEach(input => {
    input.addEventListener('input', e => {
      const i = Number(e.target.dataset.hydroRow);
      const key = e.target.dataset.key;
      state.hydrograph[i][key] = num(e.target.value, state.hydrograph[i][key]);
    });
  });
  table.querySelectorAll('[data-delete-hydro]').forEach(btn => {
    btn.addEventListener('click', e => {
      state.hydrograph.splice(Number(e.target.dataset.deleteHydro), 1);
      renderHydroTable();
    });
  });
}

function runAndRender() {
  simulateMovableBed();
  renderSectionsTable();
  renderSummary();
  renderResultsTable();
  renderTimeTable();
  drawCharts();
  activateTab('resultados');
}

function renderSummary() {
  const root = document.getElementById('summaryCards');
  const rows = state.results?.staticRows ?? [];
  if (!rows.length) {
    root.innerHTML = '';
    return;
  }
  const maxLL = rows.reduce((a, b) => a.llScour > b.llScour ? a : b);
  const maxErosion = rows.reduce((a, b) => a.bedChange < b.bedChange ? a : b);
  const avgDz = rows.reduce((s, r) => s + r.bedChange, 0) / rows.length;
  const mobileCount = rows.filter(r => r.theta > state.config.thetaC).length;
  const cards = [
    ['Socavación LL máxima', `${round(maxLL.llScour, 2)} m`, `Estación ${maxLL.station} m`],
    ['Erosión temporal máxima', `${round(Math.abs(Math.min(0, maxErosion.bedChange)), 2)} m`, `Estación ${maxErosion.station} m`],
    ['Cambio medio de fondo', `${round(avgDz, 3)} m`, avgDz < 0 ? 'Tendencia erosiva' : 'Tendencia deposicional'],
    ['Secciones con lecho móvil', `${mobileCount}/${rows.length}`, `θ > θc = ${state.config.thetaC}`]
  ];
  root.innerHTML = cards.map(([label, value, note]) => `<div class="metric"><div class="label">${label}</div><div class="value">${value}</div><div class="note">${note}</div></div>`).join('');
}

function renderResultsTable() {
  const table = document.getElementById('resultsTable');
  const rows = state.results?.staticRows ?? state.sections.map(computeStaticSection);
  const head = RESULT_COLUMNS.map(([, label]) => `<th>${label}</th>`).join('');
  const body = rows.map(row => {
    const cells = RESULT_COLUMNS.map(([key]) => {
      const val = row[key];
      if (key === 'class') return `<td>${statusBadge(val)}</td>`;
      return `<td class="output">${format(val)}</td>`;
    }).join('');
    return `<tr>${cells}</tr>`;
  }).join('');
  table.innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;
}

function statusBadge(text) {
  let cls = 'ok';
  if (text.includes('Erosión') || text.includes('Super')) cls = 'danger';
  else if (text.includes('Depósito') || text.includes('móvil')) cls = 'warn';
  return `<span class="badge ${cls}">${text}</span>`;
}

function renderTimeTable() {
  const table = document.getElementById('timeTable');
  const snapshots = state.results?.snapshots ?? [];
  if (!snapshots.length) {
    table.innerHTML = '';
    return;
  }
  const stations = state.sections.map(s => s.station);
  const head = '<th>Tiempo h</th>' + stations.map(s => `<th>Δz est. ${s} m</th>`).join('');
  const display = snapshots.filter((_, i) => i === 0 || i === snapshots.length - 1 || i % Math.max(1, Math.floor(snapshots.length / 12)) === 0);
  const body = display.map(s => `<tr><td>${s.t}</td>${s.values.map(v => `<td class="output">${format(v)}</td>`).join('')}</tr>`).join('');
  table.innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;
}

function format(value) {
  if (typeof value === 'string') return value;
  if (!Number.isFinite(value)) return '-';
  const abs = Math.abs(value);
  if (abs >= 100) return round(value, 1).toLocaleString('es-CL');
  if (abs >= 10) return round(value, 2).toLocaleString('es-CL');
  if (abs >= 1) return round(value, 3).toLocaleString('es-CL');
  return round(value, 4).toLocaleString('es-CL');
}

function drawCharts() {
  const rows = state.results?.staticRows ?? state.sections.map(computeStaticSection);
  drawProfile(rows);
  drawScour(rows);
}

function getRange(values, pad = 0.1) {
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) { min -= 1; max += 1; }
  const p = (max - min) * pad;
  return [min - p, max + p];
}

function clearCanvas(ctx, canvas) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fbfdff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawAxes(ctx, box, xRange, yRange, xLabel, yLabel) {
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(box.left, box.top);
  ctx.lineTo(box.left, box.bottom);
  ctx.lineTo(box.right, box.bottom);
  ctx.stroke();
  ctx.fillStyle = '#475569';
  ctx.font = '14px system-ui';
  ctx.fillText(xLabel, (box.left + box.right) / 2 - 45, box.bottom + 38);
  ctx.save();
  ctx.translate(18, (box.top + box.bottom) / 2 + 50);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();

  for (let i = 0; i <= 5; i++) {
    const x = box.left + (box.right - box.left) * i / 5;
    const xv = xRange[0] + (xRange[1] - xRange[0]) * i / 5;
    ctx.fillText(round(xv, 0), x - 12, box.bottom + 18);
    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath(); ctx.moveTo(x, box.top); ctx.lineTo(x, box.bottom); ctx.stroke();
  }
  for (let i = 0; i <= 5; i++) {
    const y = box.bottom - (box.bottom - box.top) * i / 5;
    const yv = yRange[0] + (yRange[1] - yRange[0]) * i / 5;
    ctx.fillText(round(yv, 2), 36, y + 4);
    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath(); ctx.moveTo(box.left, y); ctx.lineTo(box.right, y); ctx.stroke();
  }
}

function drawLine(ctx, points, box, xRange, yRange, color, label) {
  const xMap = x => box.left + (x - xRange[0]) / (xRange[1] - xRange[0]) * (box.right - box.left);
  const yMap = y => box.bottom - (y - yRange[0]) / (yRange[1] - yRange[0]) * (box.bottom - box.top);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  points.forEach((p, idx) => {
    const x = xMap(p.x), y = yMap(p.y);
    if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.fillStyle = color;
  points.forEach(p => {
    const x = xMap(p.x), y = yMap(p.y);
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
  });
  ctx.font = 'bold 14px system-ui';
  ctx.fillText(label, box.right - 170, box.top + (label.includes('final') ? 42 : 20));
}

function drawProfile(rows) {
  const canvas = document.getElementById('profileCanvas');
  const ctx = canvas.getContext('2d');
  clearCanvas(ctx, canvas);
  const box = { left: 72, top: 35, right: canvas.width - 30, bottom: canvas.height - 62 };
  const xVals = rows.map(r => r.station);
  const initial = state.sections.map(s => ({ x: s.station, y: num(s.bed) }));
  const final = rows.map(r => ({ x: r.station, y: r.finalBed }));
  const xRange = getRange(xVals, 0.03);
  const yRange = getRange([...initial.map(p => p.y), ...final.map(p => p.y)], 0.18);
  drawAxes(ctx, box, xRange, yRange, 'Distancia longitudinal (m)', 'Cota de fondo (m)');
  drawLine(ctx, initial, box, xRange, yRange, '#2563eb', 'Fondo inicial');
  drawLine(ctx, final, box, xRange, yRange, '#dc2626', 'Fondo final');
}

function drawScour(rows) {
  const canvas = document.getElementById('scourCanvas');
  const ctx = canvas.getContext('2d');
  clearCanvas(ctx, canvas);
  const box = { left: 72, top: 35, right: canvas.width - 30, bottom: canvas.height - 62 };
  const xVals = rows.map(r => r.station);
  const ll = rows.map(r => ({ x: r.station, y: r.llScour }));
  const temporal = rows.map(r => ({ x: r.station, y: Math.max(0, -r.bedChange) }));
  const xRange = getRange(xVals, 0.03);
  const yRange = getRange([...ll.map(p => p.y), ...temporal.map(p => p.y), 0], 0.15);
  drawAxes(ctx, box, xRange, yRange, 'Distancia longitudinal (m)', 'Profundidad / cambio (m)');
  drawLine(ctx, ll, box, xRange, yRange, '#0f766e', 'Socavación LL');
  drawLine(ctx, temporal, box, xRange, yRange, '#f97316', 'Erosión temporal');
}

function exportCSV() {
  if (!state.results) simulateMovableBed();
  const rows = state.results.staticRows;
  const header = RESULT_COLUMNS.map(([, label]) => label).join(';');
  const lines = rows.map(r => RESULT_COLUMNS.map(([key]) => typeof r[key] === 'string' ? r[key] : round(r[key], 6)).join(';'));
  const csv = [header, ...lines].join('\n');
  downloadBlob(csv, 'resultados_socavacion_sedimentos.csv', 'text/csv;charset=utf-8');
}

function exportProject() {
  const data = JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2);
  downloadBlob(data, 'proyecto_socavacion_sedimentos.json', 'application/json');
}

function downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function activateTab(id) {
  document.querySelectorAll('.tab').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === id));
  document.querySelectorAll('.panel').forEach(panel => panel.classList.toggle('active', panel.id === id));
}

function wireEvents() {
  document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => activateTab(btn.dataset.tab)));
  document.getElementById('runModelBtn').addEventListener('click', runAndRender);
  document.getElementById('exportReportBtn').addEventListener('click', exportCSV);
  document.getElementById('exportProjectBtn').addEventListener('click', exportProject);
  document.getElementById('resetExampleBtn').addEventListener('click', () => {
    state = structuredClone(DEFAULT_STATE);
    initExampleSections();
    renderAll();
  });
  document.getElementById('addSectionBtn').addEventListener('click', () => {
    const last = state.sections.at(-1) ?? { station: 0, bed: 100, width: 35, mobileWidth: 28, depth: 1.5, slope: 0.001, n: 0.035, q: 80, tr: 100, d16: 8, d50: 20, d84: 45, d90: 55, dm: 23, mu: 1, phi: 1, activeLayer: 0.4, maxErosion: 3 };
    const dx = Math.max(1, num(state.config.dx, 100));
    const newStation = num(last.station) + dx;
    state.sections.push({ ...last, station: newStation, bed: round(num(last.bed) - num(last.slope, 0.001) * dx, 3) });
    state.config.totalLength = Math.max(num(state.config.totalLength, 0), newStation);
    state.results = null;
    renderAll();
  });
  document.getElementById('fillEvery100Btn').addEventListener('click', () => { initExampleSections(); state.results = null; renderAll(); });
  document.getElementById('clearBedChangesBtn').addEventListener('click', () => { state.results = null; renderSummary(); renderResultsTable(); renderTimeTable(); drawCharts(); });
  document.getElementById('addHydroRowBtn').addEventListener('click', () => {
    const last = state.hydrograph.at(-1) ?? { t: 0, factor: 1, supply: 0.005 };
    state.hydrograph.push({ t: num(last.t) + 4, factor: num(last.factor, 1), supply: num(last.supply, 0.005) });
    renderHydroTable();
  });
  document.getElementById('importProjectInput').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const imported = JSON.parse(text);
    if (!imported.config || !Array.isArray(imported.sections)) throw new Error('Archivo JSON no válido');
    state = { ...structuredClone(DEFAULT_STATE), ...imported };
    renderAll();
  });
}

function renderAll() {
  renderConfig();
  renderSectionsTable();
  renderHydroTable();
  simulateMovableBed();
  renderSummary();
  renderResultsTable();
  renderTimeTable();
  setTimeout(drawCharts, 40);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

initExampleSections();
wireEvents();
renderAll();
