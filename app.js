// Child Health Coverage Explorer
// Loads UNICEF Long-form data and renders filter-driven line/bar/table views.

(() => {
  const state = {
    columns: [],
    data: [],
    facets: {},
    indicators: {},
    agg: null, // {columns, data, notes} from aggregates.json
    aggCol: {},
    aggCategory: 'UNICEF Reporting Region',
    aggChart: null,
    col: {}, // column name -> index
    filters: {
      indicator: null,
      stratifier: 'National',
      level: 'National',
      yearMin: 2000,
      yearMax: 2024,
      regions: new Set(),
      incomes: new Set(),
      countries: new Set(),
    },
    activeTab: 'line',
    lineChart: null,
    barChart: null,
    tableSort: { col: null, dir: 'asc' },
  };

  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));

  // ---------- Load ----------
  async function load() {
    const [dataResp, indResp, aggResp] = await Promise.all([
      fetch('data.json'),
      fetch('indicators.json'),
      fetch('aggregates.json'),
    ]);
    const data = await dataResp.json();
    const indicators = await indResp.json();
    const agg = await aggResp.json();
    state.columns = data.columns;
    state.data = data.data;
    state.facets = data.facets;
    state.indicators = indicators;
    state.col = Object.fromEntries(state.columns.map((c, i) => [c, i]));
    state.agg = agg;
    state.aggCol = Object.fromEntries(agg.columns.map((c, i) => [c, i]));
    initFilters();
    bindEvents();
    render();
  }

  // ---------- Filter init ----------
  function initFilters() {
    // Indicator select (group by subdomain from indicators.json)
    const indSel = $('#f-indicator');
    const bySub = {};
    state.facets.indicator.forEach(id => {
      const meta = state.indicators[id] || {};
      const sub = meta.subdomain || 'Other';
      (bySub[sub] = bySub[sub] || []).push(id);
    });
    const subOrder = ['Diarrhoea', 'Pneumonia', 'Malaria'];
    const subs = Object.keys(bySub).sort((a, b) => {
      const ai = subOrder.indexOf(a), bi = subOrder.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
    subs.forEach(sub => {
      const og = document.createElement('optgroup');
      og.label = sub;
      bySub[sub].forEach(id => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = `${id} — ${indicatorShortName(id)}`;
        og.appendChild(opt);
      });
      indSel.appendChild(og);
    });
    // Default indicator: ORS if present
    state.filters.indicator = state.facets.indicator.includes('ORS') ? 'ORS' : state.facets.indicator[0];
    indSel.value = state.filters.indicator;
    updateIndicatorDesc();

    // Stratifier / Level (cascading)
    populateStratifierLevels();

    // Year range
    const yMin = state.facets.year[0];
    const yMax = state.facets.year[state.facets.year.length - 1];
    state.filters.yearMin = yMin;
    state.filters.yearMax = yMax;
    $('#f-year-min').value = yMin; $('#f-year-min').min = yMin; $('#f-year-min').max = yMax;
    $('#f-year-max').value = yMax; $('#f-year-max').min = yMin; $('#f-year-max').max = yMax;

    // Region checkboxes
    const regionBox = $('#f-region');
    state.facets.reportingRegion
      .filter(r => r !== 'Not Classified')
      .forEach(r => regionBox.appendChild(makeCheck('region', r)));

    // Income checkboxes
    const incomeBox = $('#f-income');
    const incomeOrder = ['Low income', 'Lower middle income', 'Upper middle income', 'High income'];
    state.facets.incomeGroup
      .filter(g => g !== 'Not Classified')
      .sort((a, b) => incomeOrder.indexOf(a) - incomeOrder.indexOf(b))
      .forEach(g => incomeBox.appendChild(makeCheck('income', g)));

    // Countries
    refreshCountryList();
  }

  function makeCheck(group, value) {
    const lbl = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = value;
    cb.dataset.group = group;
    const txt = document.createElement('span');
    txt.textContent = value;
    lbl.appendChild(cb);
    lbl.appendChild(txt);
    return lbl;
  }

  function populateStratifierLevels() {
    // Build allowed stratifier/level pairs from actual data for the selected indicator
    const { indicator: I } = state.filters;
    const pairs = new Set();
    const cI = state.col.indicator, cS = state.col.stratifier, cL = state.col.level;
    for (const row of state.data) {
      if (row[cI] !== I) continue;
      pairs.add(row[cS] + '\u0001' + row[cL]);
    }
    const strat = new Set();
    const byStrat = {};
    for (const p of pairs) {
      const [s, l] = p.split('\u0001');
      strat.add(s);
      (byStrat[s] = byStrat[s] || new Set()).add(l);
    }

    // Stratifier select
    const stratSel = $('#f-stratifier');
    stratSel.innerHTML = '';
    const stratOrder = ['National', 'Area', 'Sex', 'WIQ', "Mother's Education", 'Age'];
    const stratList = [...strat].sort((a, b) => {
      const ai = stratOrder.indexOf(a), bi = stratOrder.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
    stratList.forEach(s => {
      const o = document.createElement('option');
      o.value = s; o.textContent = stratLabel(s);
      stratSel.appendChild(o);
    });
    if (!stratList.includes(state.filters.stratifier)) {
      state.filters.stratifier = stratList.includes('National') ? 'National' : stratList[0];
    }
    stratSel.value = state.filters.stratifier;

    // Level select
    const levelSel = $('#f-level');
    levelSel.innerHTML = '';
    const lvlOrder = ['National', 'Rural', 'Urban', 'Male', 'Female',
      'Poorest', 'Second', 'Middle', 'Fourth', 'Richest',
      'None', 'Primary', 'Sec & Higher', '15-19'];
    const levels = [...(byStrat[state.filters.stratifier] || [])]
      .sort((a, b) => {
        const ai = lvlOrder.indexOf(a), bi = lvlOrder.indexOf(b);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      });
    levels.forEach(l => {
      const o = document.createElement('option');
      o.value = l; o.textContent = l;
      levelSel.appendChild(o);
    });
    if (!levels.includes(state.filters.level)) {
      state.filters.level = levels[0];
    }
    levelSel.value = state.filters.level;
  }

  function refreshCountryList(keepSelection = true) {
    const sel = $('#f-country');
    const prev = new Set(state.filters.countries);
    const search = ($('#f-country-search').value || '').toLowerCase().trim();
    const regions = state.filters.regions;
    const incomes = state.filters.incomes;
    const cR = state.col.reportingRegion, cG = state.col.incomeGroup, cC = state.col.country, cISO = state.col.iso;

    // Map country -> {region, income} from data
    const meta = new Map();
    for (const row of state.data) {
      const c = row[cC];
      if (!meta.has(c)) meta.set(c, { region: row[cR], income: row[cG], iso: row[cISO] });
    }
    const countries = [...meta.entries()]
      .filter(([name, m]) => {
        if (regions.size && !regions.has(m.region)) return false;
        if (incomes.size && !incomes.has(m.income)) return false;
        if (search && !name.toLowerCase().includes(search)) return false;
        return true;
      })
      .map(([name]) => name)
      .sort();

    sel.innerHTML = '';
    countries.forEach(c => {
      const o = document.createElement('option');
      o.value = c; o.textContent = c;
      if (keepSelection && prev.has(c)) o.selected = true;
      sel.appendChild(o);
    });
    if (keepSelection) {
      // prune selections that dropped out of the list
      const visible = new Set(countries);
      for (const c of prev) if (!visible.has(c)) state.filters.countries.delete(c);
    }
    updateCountryCount();
  }

  function updateCountryCount() {
    const total = $('#f-country').options.length;
    const sel = state.filters.countries.size;
    $('#country-count').textContent = `${sel} selected · ${total} in list`;
  }

  function stratLabel(s) {
    if (s === 'WIQ') return 'Wealth quintile';
    if (s === 'Area') return 'Rurality';
    return s;
  }

  function indicatorShortName(id) {
    const meta = state.indicators[id];
    if (!meta) return id;
    const d = (meta.description || '').split(' - ')[0];
    return d || id;
  }

  function updateIndicatorDesc() {
    const meta = state.indicators[state.filters.indicator];
    $('#indicator-desc').textContent = meta ? meta.description : '';
  }

  // ---------- Events ----------
  function bindEvents() {
    $('#f-indicator').addEventListener('change', e => {
      state.filters.indicator = e.target.value;
      updateIndicatorDesc();
      populateStratifierLevels();
      render();
    });
    $('#f-stratifier').addEventListener('change', e => {
      state.filters.stratifier = e.target.value;
      populateStratifierLevels();
      render();
    });
    $('#f-level').addEventListener('change', e => {
      state.filters.level = e.target.value;
      render();
    });
    $('#f-year-min').addEventListener('change', e => {
      state.filters.yearMin = +e.target.value; render();
    });
    $('#f-year-max').addEventListener('change', e => {
      state.filters.yearMax = +e.target.value; render();
    });
    $('#f-region').addEventListener('change', e => {
      const cb = e.target;
      if (cb.checked) state.filters.regions.add(cb.value);
      else state.filters.regions.delete(cb.value);
      refreshCountryList();
      render();
    });
    $('#f-income').addEventListener('change', e => {
      const cb = e.target;
      if (cb.checked) state.filters.incomes.add(cb.value);
      else state.filters.incomes.delete(cb.value);
      refreshCountryList();
      render();
    });
    $('#f-country-search').addEventListener('input', () => {
      refreshCountryList();
    });
    $('#f-country').addEventListener('change', e => {
      state.filters.countries = new Set(
        Array.from(e.target.selectedOptions).map(o => o.value)
      );
      updateCountryCount();
      render();
    });
    $('#country-all').addEventListener('click', () => {
      const sel = $('#f-country');
      Array.from(sel.options).forEach(o => {
        o.selected = true;
        state.filters.countries.add(o.value);
      });
      updateCountryCount();
      render();
    });
    $('#country-none').addEventListener('click', () => {
      const sel = $('#f-country');
      Array.from(sel.options).forEach(o => { o.selected = false; });
      state.filters.countries.clear();
      updateCountryCount();
      render();
    });
    $('#reset').addEventListener('click', () => {
      state.filters.regions.clear();
      state.filters.incomes.clear();
      state.filters.countries.clear();
      $$('#f-region input').forEach(c => c.checked = false);
      $$('#f-income input').forEach(c => c.checked = false);
      $('#f-country-search').value = '';
      state.filters.yearMin = state.facets.year[0];
      state.filters.yearMax = state.facets.year[state.facets.year.length - 1];
      $('#f-year-min').value = state.filters.yearMin;
      $('#f-year-max').value = state.filters.yearMax;
      refreshCountryList(false);
      render();
    });
    $$('.tab').forEach(t => {
      t.addEventListener('click', () => {
        state.activeTab = t.dataset.tab;
        $$('.tab').forEach(x => x.classList.toggle('active', x === t));
        $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== `view-${state.activeTab}`));
        render();
      });
    });
    $('#download-csv').addEventListener('click', downloadCsv);
    $('#agg-category').addEventListener('change', e => {
      state.aggCategory = e.target.value;
      renderAgg();
    });
  }

  // ---------- Core filter application ----------
  function applyFilters() {
    const { indicator, stratifier, level, yearMin, yearMax, regions, incomes, countries } = state.filters;
    const c = state.col;
    const out = [];
    for (const row of state.data) {
      if (row[c.indicator] !== indicator) continue;
      if (row[c.stratifier] !== stratifier) continue;
      if (row[c.level] !== level) continue;
      const y = row[c.year];
      if (y < yearMin || y > yearMax) continue;
      if (regions.size && !regions.has(row[c.reportingRegion])) continue;
      if (incomes.size && !incomes.has(row[c.incomeGroup])) continue;
      if (countries.size && !countries.has(row[c.country])) continue;
      out.push(row);
    }
    return out;
  }

  // ---------- Rendering ----------
  function render() {
    updateCountryCount();
    if (state.activeTab === 'line') renderLine();
    if (state.activeTab === 'bar') renderBar();
    if (state.activeTab === 'agg') renderAgg();
    if (state.activeTab === 'table') renderTable();
  }

  function renderAgg() {
    const { indicator, stratifier, level } = state.filters;
    const ac = state.aggCol;
    const rows = state.agg.data.filter(r =>
      r[ac.category] === state.aggCategory &&
      r[ac.indicator] === indicator &&
      r[ac.stratifier] === stratifier &&
      r[ac.level] === level
    );

    // Sort by period-2 value descending (treat missing as -Infinity)
    rows.sort((a, b) => {
      const av = a[ac.p2] == null ? -Infinity : a[ac.p2];
      const bv = b[ac.p2] == null ? -Infinity : b[ac.p2];
      return bv - av;
    });

    const labels = rows.map(r => r[ac.regionName] || r[ac.region]);
    const p1 = rows.map(r => r[ac.p1]);
    const p2 = rows.map(r => r[ac.p2]);

    const title = `${indicatorShortName(indicator)} — ${stratifier === 'National' ? 'National' : stratLabel(stratifier) + ': ' + level} · by ${state.aggCategory}`;
    $('#agg-title').textContent = title;

    const isModelled = indicator === 'ORS' || indicator === 'PNEUCARE';
    const periodNote = isModelled
      ? 'Values are modelled regional aggregates (UNICEF). Period 1 ≈ 2014, Period 2 ≈ 2024.'
      : 'Population-weighted aggregates (WPP 2024). Period 1: survey closest to 2014 in 2011–2017. Period 2: most recent in 2018–2024. Only countries with data in both periods are included.';
    $('#agg-note').textContent = rows.length
      ? `${rows.length} ${state.aggCategory === 'World Bank Income Group (2025)' ? 'income groups' : 'regions'}. ${periodNote}`
      : `No aggregate data for this combination. Try a different stratifier/level.`;

    // Grouped horizontal bar: two datasets (period 1, period 2)
    if (state.aggChart) state.aggChart.destroy();
    const ctx = document.getElementById('agg-chart').getContext('2d');
    state.aggChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Period 1 (~2014)', data: p1, backgroundColor: '#9ca3af', borderWidth: 0 },
          { label: 'Period 2 (~2024)', data: p2, backgroundColor: '#1f6feb', borderWidth: 0 },
        ],
      },
      options: {
        indexAxis: 'y',
        maintainAspectRatio: false,
        responsive: true,
        scales: {
          x: { beginAtZero: true, max: 100, title: { display: true, text: 'Coverage (%)' } },
          y: { ticks: { autoSkip: false, font: { size: 11 } } },
        },
        plugins: {
          legend: { position: 'bottom' },
          tooltip: {
            callbacks: {
              afterLabel: (ctx) => {
                const r = rows[ctx.dataIndex];
                if (r[ac.p1] == null || r[ac.p2] == null) return '';
                const delta = r[ac.p2] - r[ac.p1];
                const sign = delta >= 0 ? '+' : '';
                return `Change: ${sign}${delta.toFixed(1)} pp`;
              },
            },
          },
        },
      },
    });

    // Table
    const tbody = $('#agg-table tbody');
    tbody.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const r of rows) {
      const tr = document.createElement('tr');
      const region = document.createElement('td');
      region.textContent = r[ac.regionName] || r[ac.region];
      const v1 = document.createElement('td');
      v1.className = 'num';
      v1.textContent = r[ac.p1] == null ? '—' : r[ac.p1].toFixed(1);
      const v2 = document.createElement('td');
      v2.className = 'num';
      v2.textContent = r[ac.p2] == null ? '—' : r[ac.p2].toFixed(1);
      const vd = document.createElement('td');
      vd.className = 'num';
      if (r[ac.p1] == null || r[ac.p2] == null) {
        vd.textContent = '—';
      } else {
        const d = r[ac.p2] - r[ac.p1];
        const sign = d >= 0 ? '+' : '';
        vd.textContent = `${sign}${d.toFixed(1)}`;
        vd.classList.add(d >= 0 ? 'delta-pos' : 'delta-neg');
      }
      tr.appendChild(region); tr.appendChild(v1); tr.appendChild(v2); tr.appendChild(vd);
      frag.appendChild(tr);
    }
    tbody.appendChild(frag);
  }

  function renderLine() {
    const rows = applyFilters();
    const c = state.col;
    const { indicator, stratifier, level } = state.filters;

    // Group by country -> [{year, value}]
    const byC = new Map();
    for (const r of rows) {
      const key = r[c.country];
      if (!byC.has(key)) byC.set(key, []);
      byC.get(key).push({ year: r[c.year], value: r[c.value], source: r[c.source] });
    }
    // Sort each series by year
    for (const arr of byC.values()) arr.sort((a, b) => a.year - b.year);

    const countries = [...byC.keys()].sort();

    const datasets = countries.map((name, i) => {
      const color = colorFor(i, countries.length);
      return {
        label: name,
        data: byC.get(name).map(d => ({ x: d.year, y: d.value, source: d.source })),
        borderColor: color,
        backgroundColor: color,
        borderWidth: 1.6,
        tension: 0.15,
        pointRadius: 3,
        pointHoverRadius: 5,
        spanGaps: true,
      };
    });

    const title = `${indicatorShortName(indicator)} — ${stratifier === 'National' ? 'National' : stratLabel(stratifier) + ': ' + level}`;
    $('#line-title').textContent = title;
    const yearRange = `${state.filters.yearMin}–${state.filters.yearMax}`;
    const selectedSummary = countries.length
      ? `${countries.length} countries plotted · ${yearRange}`
      : `No countries selected. Use the country picker, or pick a region and click "All in region".`;
    $('#line-note').textContent = selectedSummary;

    if (state.lineChart) state.lineChart.destroy();
    const ctx = document.getElementById('line-chart').getContext('2d');
    state.lineChart = new Chart(ctx, {
      type: 'line',
      data: { datasets },
      options: chartBaseOpts({
        xLabel: 'Year',
        yLabel: 'Coverage (%)',
        tooltipExtra: (ctx) => ctx.raw && ctx.raw.source ? `Source: ${ctx.raw.source}` : '',
        legend: countries.length <= 20,
      }),
    });
  }

  function renderBar() {
    const rows = applyFilters();
    const c = state.col;
    const { indicator, stratifier, level } = state.filters;

    // Latest row per country within filter
    const latest = new Map();
    for (const r of rows) {
      const k = r[c.country];
      const cur = latest.get(k);
      if (!cur || r[c.year] > cur[c.year]) latest.set(k, r);
    }
    const arr = [...latest.values()].sort((a, b) => b[c.value] - a[c.value]);

    const labels = arr.map(r => `${r[c.country]} (${r[c.year]})`);
    const values = arr.map(r => r[c.value]);
    const colors = arr.map(r => incomeColor(r[c.incomeGroup]));

    const title = `${indicatorShortName(indicator)} — latest value per country (${stratifier === 'National' ? 'National' : stratLabel(stratifier) + ': ' + level})`;
    $('#bar-title').textContent = title;
    $('#bar-note').textContent = arr.length
      ? `${arr.length} countries. Bar color = WB income group. Years shown are each country's latest within ${state.filters.yearMin}–${state.filters.yearMax}.`
      : `No data in current filter.`;

    if (state.barChart) state.barChart.destroy();
    const ctx = document.getElementById('bar-chart').getContext('2d');
    state.barChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Coverage (%)',
          data: values,
          backgroundColor: colors,
          borderWidth: 0,
        }],
      },
      options: {
        indexAxis: 'y',
        maintainAspectRatio: false,
        responsive: true,
        scales: {
          x: { beginAtZero: true, max: 100, title: { display: true, text: 'Coverage (%)' } },
          y: { ticks: { autoSkip: false, font: { size: 10 } } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              afterLabel: (ctx) => {
                const r = arr[ctx.dataIndex];
                return [
                  `Region: ${r[c.reportingRegion]}`,
                  `Income: ${r[c.incomeGroup]}`,
                  `Source: ${r[c.source]}`,
                ];
              },
            },
          },
        },
      },
    });
  }

  function renderTable() {
    const rows = applyFilters();
    const c = state.col;
    const cols = [
      { key: 'country', label: 'Country' },
      { key: 'reportingRegion', label: 'Region' },
      { key: 'incomeGroup', label: 'Income' },
      { key: 'year', label: 'Year', num: true },
      { key: 'indicator', label: 'Indicator' },
      { key: 'stratifier', label: 'Stratifier' },
      { key: 'level', label: 'Level' },
      { key: 'value', label: 'Value (%)', num: true },
      { key: 'source', label: 'Source' },
    ];

    // Sort
    let sorted = rows.slice();
    if (state.tableSort.col) {
      const key = state.tableSort.col;
      const dir = state.tableSort.dir === 'asc' ? 1 : -1;
      const idx = c[key];
      sorted.sort((a, b) => {
        const av = a[idx], bv = b[idx];
        if (av === bv) return 0;
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
        return String(av).localeCompare(String(bv)) * dir;
      });
    } else {
      sorted.sort((a, b) => {
        const ac = a[c.country].localeCompare(b[c.country]);
        if (ac !== 0) return ac;
        return a[c.year] - b[c.year];
      });
    }

    const theadRow = $('#data-table thead tr');
    theadRow.innerHTML = '';
    cols.forEach(col => {
      const th = document.createElement('th');
      th.textContent = col.label;
      if (state.tableSort.col === col.key) th.classList.add(state.tableSort.dir === 'asc' ? 'sort-asc' : 'sort-desc');
      th.addEventListener('click', () => {
        if (state.tableSort.col === col.key) {
          state.tableSort.dir = state.tableSort.dir === 'asc' ? 'desc' : 'asc';
        } else {
          state.tableSort.col = col.key;
          state.tableSort.dir = col.num ? 'desc' : 'asc';
        }
        renderTable();
      });
      theadRow.appendChild(th);
    });

    const tbody = $('#data-table tbody');
    tbody.innerHTML = '';
    const MAX = 2000;
    const slice = sorted.slice(0, MAX);
    const frag = document.createDocumentFragment();
    for (const row of slice) {
      const tr = document.createElement('tr');
      for (const col of cols) {
        const td = document.createElement('td');
        const v = row[c[col.key]];
        td.textContent = col.num && typeof v === 'number' ? (col.key === 'value' ? v.toFixed(1) : v) : v;
        if (col.num) td.classList.add('num');
        tr.appendChild(td);
      }
      frag.appendChild(tr);
    }
    tbody.appendChild(frag);

    const more = sorted.length > MAX ? ` (showing first ${MAX.toLocaleString()})` : '';
    $('#table-count').textContent = `${sorted.length.toLocaleString()} rows${more}`;
    state._tableSorted = sorted;
    state._tableCols = cols;
  }

  function downloadCsv() {
    const rows = state._tableSorted || applyFilters();
    const cols = state._tableCols || [
      { key: 'country', label: 'Country' },
      { key: 'reportingRegion', label: 'Region' },
      { key: 'incomeGroup', label: 'Income' },
      { key: 'year', label: 'Year' },
      { key: 'indicator', label: 'Indicator' },
      { key: 'stratifier', label: 'Stratifier' },
      { key: 'level', label: 'Level' },
      { key: 'value', label: 'Value' },
      { key: 'source', label: 'Source' },
    ];
    const c = state.col;
    const esc = v => {
      if (v == null) return '';
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [cols.map(x => esc(x.label)).join(',')];
    for (const row of rows) {
      lines.push(cols.map(x => esc(row[c[x.key]])).join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const name = `unicef-child-health_${state.filters.indicator}_${state.filters.stratifier}-${state.filters.level}.csv`.replace(/\s+/g, '-');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ---------- Chart helpers ----------
  function chartBaseOpts({ xLabel, yLabel, tooltipExtra, legend = true }) {
    return {
      maintainAspectRatio: false,
      responsive: true,
      parsing: false,
      interaction: { mode: 'nearest', intersect: false },
      scales: {
        x: {
          type: 'linear',
          title: { display: true, text: xLabel },
          ticks: { precision: 0, stepSize: 1, callback: v => Number.isInteger(v) ? v : '' },
          min: state.filters.yearMin,
          max: state.filters.yearMax,
        },
        y: {
          title: { display: true, text: yLabel },
          beginAtZero: true,
          max: 100,
        },
      },
      plugins: {
        legend: { display: legend, position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(1)}% (${ctx.parsed.x})`,
            afterLabel: tooltipExtra || (() => ''),
          },
        },
      },
    };
  }

  function colorFor(i, n) {
    // Evenly spaced hues
    const hue = Math.round((i * 360) / Math.max(n, 1));
    return `hsl(${hue}, 65%, 45%)`;
  }
  function incomeColor(g) {
    switch (g) {
      case 'Low income': return '#b91c1c';
      case 'Lower middle income': return '#d97706';
      case 'Upper middle income': return '#0284c7';
      case 'High income': return '#166534';
      default: return '#6b7280';
    }
  }

  load().catch(err => {
    document.querySelector('main').innerHTML = `<div class="loading">Failed to load data: ${err.message}</div>`;
    console.error(err);
  });
})();
