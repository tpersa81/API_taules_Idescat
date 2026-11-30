const API = 'https://api.idescat.cat/taules/v2';
const MAX_CELLS = 20000;

const state = {
  stats: [],
  nodes: [],
  tables: [],
  geos: [],
  metadata: null,
  lastData: null,
  cart: [],
  nextCartId: 1,
  selected: {
    stat: '',
    concept: '',
    cross: '',
    node: '',
    table: '',
    geo: ''
  },
  filters: new Map(),
  fallbackCatalog: [],
  page: 1,
  pageSize: 100,
  requestToken: 0,
  pivot: {
    rows: [],
    columns: []
  },
  temporalOrder: 'desc',
  viz: null
};

const $ = id => document.getElementById(id);

const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c])
  );

async function fetchJson(url, options = {}) {
  const r = await fetch(url, options);

  let data;

  try {
    data = await r.json();
  } catch {
    throw new Error(`Resposta no vàlida de l'API (HTTP ${r.status}).`);
  }

  if (!r.ok || data?.class === 'error') {
    throw new Error(
      data?.label || `Error HTTP ${r.status}.`
    );
  }

  return data;
}

function optionLabel(x) {
  return x?.label ?? x?.value ?? '';
}

function fill(
  sel,
  items,
  placeholder = '— Selecciona —'
) {
  const old = sel.value;

  sel.innerHTML = '';

  if (placeholder !== null) {
    sel.append(new Option(placeholder, ''));
  }

  for (const x of items) {
    sel.append(
      new Option(optionLabel(x), x.value)
    );
  }

  if (
    [...sel.options].some(
      o => o.value === old
    )
  ) {
    sel.value = old;
  }
}

function resetSelect(id) {
  $(id).innerHTML =
    '<option value="">— Selecciona —</option>';

  $(id).disabled = true;
}

function setBusy(b) {
  document.body.classList.toggle('busy', b);
}

function status(s, type = '') {
  $('status').textContent = s;
  $('status').className = type;
}

function currentPath() {
  const s = state.selected;

  return `${API}/${encodeURIComponent(s.stat)}/${encodeURIComponent(s.node)}/${encodeURIComponent(s.table)}/${encodeURIComponent(s.geo)}`;
}

function setStep(step, done) {
  const el = $(`step${step}`);

  if (el) {
    el.classList.toggle('done', done);
  }
}

function resetBelow(level) {
  if (level === 'stat') {
    state.selected.concept = '';
    state.selected.cross = '';
    state.selected.node = '';
    state.selected.table = '';
    state.selected.geo = '';

    resetSelect('concept');
    resetSelect('cross');
    resetSelect('node');
    resetSelect('table');
    resetSelect('geo');

  } else if (
    level === 'concept' ||
    level === 'cross'
  ) {
    state.selected.node = '';
    state.selected.table = '';
    state.selected.geo = '';

    resetSelect('node');
    resetSelect('table');
    resetSelect('geo');

  } else if (level === 'node') {
    state.selected.table = '';
    state.selected.geo = '';

    resetSelect('table');
    resetSelect('geo');

  } else {
    state.selected.geo = '';
    resetSelect('geo');
  }

  state.metadata = null;
  state.filters.clear();

  $('filters').innerHTML = '';
  $('results').innerHTML = '';
  $('resultCount').textContent = '';

  $('query').disabled = true;
  $('exportCsv').disabled = true;
  $('exportXlsx').disabled = true;
  $('addToCart').disabled = true;

  $('tableInfo').hidden = true;
  $('cellInfo').hidden = true;

  state.lastData = null;

  state.pivot.rows = [];
  state.pivot.columns = [];

  $('pivotBuilder').innerHTML = '';

  setStep(2, false);
  setStep(3, false);
  setStep(4, false);
}

async function loadStats() {
  const ds = await fetchJson(
    `${API}?lang=ca`
  );

  state.stats = collectionItems(ds)
    .map(x => ({
      value: String(x.id),
      label: `${x.id} · ${x.label}`
    }))
    .sort((a, b) =>
      a.value.localeCompare(
        b.value,
        'ca',
        { numeric: true }
      )
    );

  fill($('stat'), state.stats);

  const initial =
    new URLSearchParams(location.search)
      .get('stat') || '';

  if (initial) {
    $('stat').value = initial;
    await onStatChange();
  }
}

async function onStatChange() {
  state.selected.stat =
    $('stat').value;

  resetBelow('stat');
  $('themeCount').hidden = true;
  $('themeCount').textContent = '';
  $('themeCount').className = 'selection-count';

  if (!state.selected.stat) {
    status('');
    updateUrl();
    return;
  }

  setBusy(true);
  status(
    "Construint el Catàleg de l'estadística…"
  );

  try {
    const ds = await fetchJson(
      `${API}/${encodeURIComponent(state.selected.stat)}?lang=ca`
    );

    const rawNodes = collectionItems(ds)
      .map(x => ({
        value: String(x.id),
        label: String(x.label || '')
      }));

    const rows = rawNodes.map(n => ({
      Node: n.value,
      NomNode: n.label,
      Concepte: deriveConcept(n.label),
      Encreuament:
        deriveCrossFromNode(n.label)
    }));

    state.nodes = rawNodes;
    state.fallbackCatalog = rows;

    const concepts = unique(
      rows
        .map(r => r.Concepte)
        .filter(Boolean)
    );

    fill(
      $('concept'),
      concepts.map(v => ({
        value: v,
        label: v
      }))
    );

    $('concept').disabled =
      concepts.length === 0;

    $('cross').disabled = true;

    if (concepts.length) {
      $('themeCount').hidden = false;
      $('themeCount').className = 'selection-count';
      $('themeCount').textContent = countMessage(
        concepts.length,
        'tema',
        'temes',
        "Tria'l",
        "Tria'n un"
      );
    } else {
      $('themeCount').hidden = false;
      $('themeCount').textContent = "Aquesta estadística no té temes disponibles.";
      $('themeCount').className = 'selection-count error';
    }

    setStep(
      2,
      concepts.length > 0
    );

  } catch (e) {
    status(e.message, 'error');

  } finally {
    setBusy(false);
    updateUrl();
  }
}

function unique(a) {
  return [...new Set(a)];
}

function countMessage(
  n,
  singular,
  plural,
  oneEnding,
  manyEnding
) {
  if (n === 1) {
    return `S'ha trobat 1 ${singular}. ${oneEnding}`;
  }

  return `S'han trobat ${n} ${plural}. ${manyEnding}`;
}

function deriveConcept(nodeLabel) {
  const n = String(nodeLabel ?? '');
  const p = n.indexOf('.');

  return p >= 0
    ? n.slice(0, p)
    : n;
}

function deriveCrossFromNode(nodeLabel) {
  const n =
    String(nodeLabel ?? '').trim();

  const start = n.indexOf('. ');

  if (start < 0) {
    return '';
  }

  const rest =
    n.slice(start + 2).trim();

  const end =
    rest.indexOf('. A');

  return (
    end >= 0
      ? rest.slice(0, end)
      : rest
  ).trim();
}

async function apiTablesForNode(nodeId) {
  const ds = await fetchJson(
    `${API}/${encodeURIComponent(state.selected.stat)}/${encodeURIComponent(nodeId)}?lang=ca`
  );

  return collectionItems(ds).map(
    x => ({
      value: String(x.id),
      label: String(x.label)
    })
  );
}

function deriveCross(
  nodeLabel,
  tableLabel,
  tableCount
) {
  return deriveCrossFromNode(nodeLabel);
}

async function mapLimit(
  items,
  limit,
  fn
) {
  const out = new Array(items.length);
  let next = 0;

  async function worker() {
    while (true) {
      const i = next++;

      if (i >= items.length) {
        return;
      }

      out[i] =
        await fn(items[i], i);
    }
  }

  await Promise.all(
    Array.from(
      {
        length: Math.min(
          limit,
          Math.max(1, items.length)
        )
      },
      worker
    )
  );

  return out;
}

async function buildCatalogForConcept(
  concept
) {
  const conceptNodes =
    state.nodes.filter(
      n => n.label === concept
    );

  const chunks =
    await mapLimit(
      conceptNodes,
      8,
      async node => ({
        node,
        tables:
          await apiTablesForNode(
            node.value
          )
      })
    );

  const rows = [];

  for (const chunk of chunks) {
    const count =
      chunk.tables.length;

    for (const table of chunk.tables) {
      rows.push({
        Estadística:
          state.selected.stat,
        Concepte:
          chunk.node.label,
        Encreuament:
          deriveCross(
            chunk.node.label,
            table.label,
            count
          ),
        Node:
          chunk.node.value,
        NomNode:
          chunk.node.label,
        Taula:
          table.value,
        NomTaula:
          table.label
      });
    }
  }

  state.fallbackCatalog = rows;

  return rows;
}

async function setSelectionCount(n, singular, plural, oneEnding, manyEnding, errorMessage = '') {
  const el = $('themeCount');
  if (!el) return;
  el.hidden = false;
  if (errorMessage) {
    el.textContent = errorMessage;
    el.className = 'selection-count error';
    return;
  }
  el.className = 'selection-count';
  el.textContent = countMessage(n, singular, plural, oneEnding, manyEnding);
}

async function updateCrossOptions() {
  const concept =
    $('concept').value;

  resetSelect('node');
  resetSelect('table');
  resetSelect('geo');

  state.selected.node = '';
  state.selected.table = '';
  state.selected.geo = '';
  state.selected.cross = '';

  state.metadata = null;
  state.filters.clear();

  $('filters').innerHTML = '';
  $('results').innerHTML = '';

  $('query').disabled = true;
  $('exportCsv').disabled = true;
  $('exportXlsx').disabled = true;
  $('addToCart').disabled = true;

  $('tableInfo').hidden = true;
  $('cellInfo').hidden = true;

  if (!concept) {
    resetSelect('cross');
    return;
  }

  const crosses =
    unique(
      state.fallbackCatalog
        .filter(
          r => r.Concepte === concept
        )
        .map(r => r.Encreuament)
        .filter(Boolean)
    );

  fill(
    $('cross'),
    crosses.map(v => ({
      value: v,
      label: v
    }))
  );

  $('cross').disabled =
    crosses.length === 0;

  if (!crosses.length) {
    state.selected.cross = '';
    $('cross').disabled = true;

    const rowsNoCross =
      state.fallbackCatalog.filter(
        r => r.Concepte === concept
      );

    const ids =
      unique(
        rowsNoCross
          .map(r => String(r.Node))
          .filter(Boolean)
      ).sort((a, b) =>
        a.localeCompare(
          b,
          'ca',
          { numeric: true }
        )
      );

    const nodeItems =
      ids.map(id => {
        const r =
          rowsNoCross.find(
            x => String(x.Node) === id
          );

        return {
          value: id,
          label:
            `${id} · ${r?.NomNode ?? id}`
        };
      });

    state.nodesFiltered =
      nodeItems;

    fill(
      $('node'),
      nodeItems
    );

    $('node').disabled =
      nodeItems.length === 0;

    setStep(
      3,
      nodeItems.length > 0
    );

    setSelectionCount(nodeItems.length, 'entrada', 'entrades', "Tria'n una", "Tria'n una", nodeItems.length ? '' : 'Aquest tema no té entrades disponibles.');

    if (
      nodeItems.length === 1
    ) {
      $('node').value =
        nodeItems[0].value;

      await onNodeChange();
    }

  } else {
    setSelectionCount(crosses.length, 'encreuament', 'encreuaments', "Tria'n un", "Tria'n un");

    if (crosses.length === 1) {
      $('cross').value =
        crosses[0];

      await loadNodesForSelection();
    }
  }

  updateUrl();
}

async function loadNodesForSelection() {
  const concept =
    $('concept').value;

  const cross =
    $('cross').value;

  state.selected.cross =
    cross;

  resetSelect('node');
  resetSelect('table');
  resetSelect('geo');

  state.selected.node = '';
  state.selected.table = '';
  state.selected.geo = '';

  const rows =
    state.fallbackCatalog.filter(
      r =>
        r.Concepte === concept &&
        r.Encreuament === cross
    );

  const ids =
    unique(
      rows
        .map(r => String(r.Node))
        .filter(Boolean)
    ).sort((a, b) =>
      a.localeCompare(
        b,
        'ca',
        { numeric: true }
      )
    );

  const nodeItems =
    ids.map(id => {
      const r =
        rows.find(
          x => String(x.Node) === id
        );

      return {
        value: id,
        label:
          `${id} · ${r?.NomNode ?? id}`
      };
    });

  state.nodesFiltered =
    nodeItems;

  fill(
    $('node'),
    nodeItems
  );

  $('node').disabled =
    nodeItems.length === 0;

  if (!nodeItems.length) {
    status(
      'No hi ha nodes per a aquesta combinació.',
      'error'
    );

  } else {
    setSelectionCount(nodeItems.length, 'entrada', 'entrades', "Tria'n una", "Tria'n una");

    if (
      nodeItems.length === 1
    ) {
      $('node').value =
        nodeItems[0].value;

      await onNodeChange();
    }
  }

  setStep(
    3,
    nodeItems.length > 0
  );

  updateUrl();
}

async function onNodeChange() {
  state.selected.node =
    $('node').value;

  state.selected.table = '';
  state.selected.geo = '';

  resetSelect('table');
  resetSelect('geo');

  $('tableInfo').hidden = true;
  $('filters').innerHTML = '';
  $('cellInfo').hidden = true;
  $('results').innerHTML = '';

  $('query').disabled = true;
  $('exportCsv').disabled = true;
  $('exportXlsx').disabled = true;
  $('addToCart').disabled = true;

  if (!state.selected.node) {
    return;
  }

  setBusy(true);
  status(
    'Carregant les taules del node…'
  );

  try {
    const apiTables =
      await apiTablesForNode(
        state.selected.node
      );

    const byId = new Map();

    for (const table of apiTables) {
      const id =
        String(table.value ?? '');

      if (!id) {
        continue;
      }

      byId.set(
        id,
        {
          value: id,
          label:
            String(
              table.label ||
              `Taula ${id}`
            )
        }
      );
    }

    state.tables =
      [...byId.values()];

    fill(
      $('table'),
      state.tables
    );

    $('table').disabled =
      state.tables.length === 0;

    setStep(
      3,
      state.tables.length > 0
    );

    setSelectionCount(state.tables.length, 'taula', 'taules', "Tria'n una", "Tria'n una", state.tables.length ? '' : 'No hi ha taules per a aquest node.');

    if (
      state.tables.length === 1
    ) {
      $('table').value =
        state.tables[0].value;

      await onTableChange();
    }

  } catch (e) {
    status(
      e.message,
      'error'
    );

  } finally {
    setBusy(false);
    updateUrl();
  }
}

async function onTableChange() {
  state.selected.table =
    $('table').value;

  state.selected.geo = '';

  resetSelect('geo');

  state.metadata = null;
  state.filters.clear();

  $('filters').innerHTML = '';
  $('cellInfo').hidden = true;
  $('results').innerHTML = '';

  $('query').disabled = true;
  $('exportCsv').disabled = true;
  $('exportXlsx').disabled = true;
  $('addToCart').disabled = true;

  if (!state.selected.table) {
    return;
  }

  setBusy(true);
  status(
    'Carregant geografies…'
  );

  try {
    const ds =
      await fetchJson(
        `${API}/${state.selected.stat}/${state.selected.node}/${state.selected.table}?lang=ca`
      );

    state.geos =
      collectionItems(ds).map(
        x => ({
          value: x.id,
          label:
            `${x.id} · ${x.label}`
        })
      );

    fill(
      $('geo'),
      state.geos
    );

    $('geo').disabled =
      state.geos.length === 0;

    setStep(
      4,
      state.geos.length > 0
    );

    setSelectionCount(state.geos.length, 'geografia', 'geografies', "Tria'n una", "Tria'n una", state.geos.length ? '' : 'No hi ha geografies per a aquesta taula.');

    if (
      state.geos.length === 1
    ) {
      $('geo').value =
        state.geos[0].value;

      await onGeoChange();
    }

  } catch (e) {
    status(
      e.message,
      'error'
    );

  } finally {
    setBusy(false);
    updateUrl();
  }
}

async function onGeoChange() {
  state.selected.geo =
    $('geo').value;

  state.metadata = null;
  state.filters.clear();

  $('filters').innerHTML = '';
  $('results').innerHTML = '';

  $('query').disabled = true;
  $('exportCsv').disabled = true;
  $('exportXlsx').disabled = true;
  $('addToCart').disabled = true;

  if (!state.selected.geo) {
    return;
  }

  setBusy(true);
  status(
    'Carregant les dimensions…'
  );

  try {
    state.metadata =
      await fetchJson(
        `${currentPath()}?lang=ca`
      );

    renderMetadata(
      state.metadata
    );

    $('tableInfo').hidden = false;

    $('tableInfo').innerHTML =
      `<strong>Taula triada:</strong> ${esc(state.metadata.label || '')}<span class="path">${esc(currentPath())}</span>`;

    $('query').disabled = false;

    setStep(4, true);

    status('');

  } catch (e) {
    status(
      e.message,
      'error'
    );

  } finally {
    setBusy(false);
    updateUrl();
  }
}

function collectionItems(ds) {
  if (ds?.class === 'collection') {
    const items =
      Array.isArray(ds.link?.item)
        ? ds.link.item
        : [];

    return items
      .map(item => {
        let id =
          item?.id ??
          item?.extension?.id ??
          '';

        if (!id && item?.href) {
          try {
            const u =
              new URL(
                item.href,
                API + '/'
              );

            const parts =
              u.pathname
                .split('/')
                .filter(Boolean);
            id =
              parts.at(-1) || '';

          } catch {
            const parts =
              String(item.href)
                .split('/')
                .filter(Boolean);

            id =
              parts.at(-1) || '';
          }
        }

        return {
          id: String(id),
          label:
            item?.label ??
            String(id)
        };
      })
      .filter(x => x.id);
  }

  if (ds?.class === 'dataset') {
    const ids =
      ds.id || [];

    if (!ids.length) {
      return [];
    }

    return jsonstatCategories(
      ds,
      ids[0]
    ).map(x => ({
      id: x.code,
      label: x.label
    }));
  }

  return [];
}

function jsonstatCategories(
  ds,
  id
) {
  const cat =
    ds.dimension?.[id]?.category ||
    {};

  const labels =
    cat.label &&
    typeof cat.label === 'object'
      ? cat.label
      : {};

  const result = [];

  /*
   * JSON-stat permet que category.index sigui:
   *
   *  - un array:
   *      ["01", "02", "03"]
   *
   *  - un objecte:
   *      {"01": 0, "02": 1, "03": 2}
   *
   * Guardem sempre la posició original en "index".
   */

  if (
    Array.isArray(cat.index)
  ) {
    cat.index.forEach(
      (code, index) => {
        const c =
          String(code);

        result.push({
          code: c,
          label:
            String(
              labels[c] ?? c
            ),
          index
        });
      }
    );

    return result;
  }

  if (
    cat.index &&
    typeof cat.index === 'object'
  ) {
    return Object.entries(
      cat.index
    )
      .map(
        ([code, index]) => ({
          code:
            String(code),
          label:
            String(
              labels[code] ?? code
            ),
          index:
            Number(index)
        })
      )
      .sort(
        (a, b) =>
          a.index - b.index
      );
  }

  /*
   * Dimensions amb una única categoria
   * poden no tenir "index".
   */

  const codes =
    Object.keys(labels);

  return codes.map(
    (code, index) => ({
      code:
        String(code),
      label:
        String(
          labels[code] ?? code
        ),
      index
    })
  );
}

function dimensions(ds) {
  return (
    ds.id || []
  ).map(id => {
    const d =
      ds.dimension?.[id] ||
      {};

    return {
      id,
      label:
        d.label || id,
      role:
        d.extension?.role ||
        d.role ||
        '',
      categories:
        jsonstatCategories(
          ds,
          id
        )
    };
  });
}

function capitalizeFirst(str) {
  return str
    ? str.charAt(0).toUpperCase() +
        str.slice(1)
    : str;
}


/* =====================================================
   ORDENACIÓ TERRITORIAL
   ===================================================== */

function isTemporalDimension(dim) {
  const id =
    String(dim?.id ?? '')
      .trim()
      .toUpperCase();

  const role =
    String(dim?.role ?? '')
      .trim()
      .toUpperCase();

  /*
   * Dimensions temporals habituals de l'API
   * (MONTH, YEAR, QUARTER, etc.). També admetem
   * TIME/PERIOD i rols temporals per cobrir
   * diferents taules de l'Idescat.
   */
  return (
    [
      'YEAR',
      'MONTH',
      'QUARTER',
      'SEMESTER',
      'BIMONTH',
      'WEEK',
      'DAY',
      'DATE',
      'TIME',
      'TIME_PERIOD',
      'PERIOD',
      'TEMPORALITY',
      'TEMPORAL'
    ].includes(id) ||
    id.startsWith('TIME_') ||
    id.endsWith('_TIME') ||
    role.includes('TIME') ||
    role.includes('TEMPOR')
  );
}

function sortCategories(categories, dim = null) {
  const sorted = [...categories].sort(
    (a, b) =>
      Number(a.index) -
      Number(b.index)
  );

  /*
   * En els selectors de dimensions temporals
   * volem mostrar el període més recent primer.
   * No modifiquem l'índex original de les categories:
   * només invertim l'ordre visual del selector.
   */
  return isTemporalDimension(dim)
    ? sorted.reverse()
    : sorted;
}

function temporalCategoryCode(c) {
  const v = c && c.code != null
    ? c.code
    : (c && c.id != null ? c.id : (c && c.label != null ? c.label : ''));
  return String(v ?? '').trim();
}

function temporalCodeRank(code) {
  const v = String(code ?? '').trim().toUpperCase();
  let m;
  if ((m = v.match(/^(\\d{4})$/))) return Number(m[1]) * 100000000;
  if ((m = v.match(/^(\\d{4})M(\\d{1,2})$/))) return Number(m[1]) * 100000000 + Number(m[2]) * 1000000;
  if ((m = v.match(/^(\\d{4})(?:Q|T)(\\d)$/))) return Number(m[1]) * 100000000 + Number(m[2]) * 10000000;
  if ((m = v.match(/^(\\d{4})S(\\d)$/))) return Number(m[1]) * 100000000 + Number(m[2]) * 10000000;
  if ((m = v.match(/^(\\d{4})B(\\d{1,2})$/))) return Number(m[1]) * 100000000 + Number(m[2]) * 1000000;
  if ((m = v.match(/^(\\d{4})W(\\d{1,2})$/))) return Number(m[1]) * 100000000 + Number(m[2]) * 1000000;
  if ((m = v.match(/^(\\d{4})D(\\d{1,3})$/))) return Number(m[1]) * 100000000 + Number(m[2]) * 1000000;
  if ((m = v.match(/^(\\d{4})-(\\d{2})(?:-(\\d{2}))?$/))) return Number(m[1]) * 100000000 + Number(m[2]) * 1000000 + Number(m[3] || 0);
  return null;
}

function temporalSortDescending() {
  return state.temporalOrder !== 'asc';
}

function sortRowsByJsonStatIndex(
  rows,
  dims
) {
  const ranks = new Map();
  for (const dim of dims) {
    const rank = new Map();
    for (const cat of (dim.categories ?? dim.cats ?? [])) rank.set(String(cat.code), Number(cat.index));
    ranks.set(dim.id, rank);
  }
  return [...rows].sort((a, b) => {
    for (const dim of dims) {
      const rank = ranks.get(dim.id);
      const ac = String(a[dim.id]?.code ?? ''), bc = String(b[dim.id]?.code ?? '');
      if (isTemporalDimension(dim)) {
        const ar = temporalCodeRank(ac), br = temporalCodeRank(bc);
        if (ar != null && br != null && ar !== br) return temporalSortDescending() ? br - ar : ar - br;
      }
      const ai = rank?.get(ac) ?? Number.MAX_SAFE_INTEGER, bi = rank?.get(bc) ?? Number.MAX_SAFE_INTEGER;
      if (ai !== bi) return ai - bi;
    }
    return 0;
  });
}

function renderTemporalOrderControl(ds) {
  const wrap = $('temporalOrderWrap'), sel = $('temporalOrder');
  if (!wrap || !sel) return;
  const hasTemporal = (ds?.id ?? []).some(id => isTemporalDimension({id, ...(ds.dimension?.[id] || {})}));
  wrap.hidden = !hasTemporal;
  if (hasTemporal) sel.value = state.temporalOrder;
}

function setTemporalOrder(value) {
  state.temporalOrder = value === 'asc' ? 'asc' : 'desc';
  if (state.lastData) {
    const p = state.pivot || {rows: [], columns: []};
    state.page = 1;
    renderResults(state.lastData);
    state.pivot = {rows: p.rows.slice(), columns: p.columns.slice()};
    renderPivotBuilder();
  }
}



/* =====================================================
   FILTRES
   ===================================================== */

/*
 * Detecta el patró de periodicitat d'una dimensió temporal
 * a partir dels codis de les seves categories.
 *
 * Exemples habituals de l'Idescat:
 *   2026M09 -> mensual
 *   2026Q3  -> trimestral
 *   2026S2  -> semestral
 *   2026B05 -> bimestral
 *   2026W42 -> setmanal
 *   2026D274 -> diària
 *
 * També admet dates ISO simplificades:
 *   2026-09
 *   2026-09-30
 */
function temporalPeriodicity(categories) {
  const codes =
    (categories || [])
      .map(c => String(c?.code ?? '').trim())
      .filter(Boolean);

  for (const code of codes) {
    if (/^\d{4}$/.test(code)) return 'year';
    if (/^\d{4}M\d{1,2}$/i.test(code)) return 'month';
    if (/^\d{4}Q\d{1}$/i.test(code)) return 'quarter';
    if (/^\d{4}S\d{1}$/i.test(code)) return 'semester';
    if (/^\d{4}B\d{1,2}$/i.test(code)) return 'bimonth';
    if (/^\d{4}W\d{1,2}$/i.test(code)) return 'week';
    if (/^\d{4}D\d{1,3}$/i.test(code)) return 'day';
    if (/^\d{4}-\d{2}-\d{2}$/.test(code)) return 'day';
    if (/^\d{4}-\d{2}$/.test(code)) return 'month';
  }

  return null;
}

/*
 * Retorna el codi del mateix període de l'any anterior.
 * No fa cap suposició sobre quants períodes hi ha:
 * simplement conserva el període intraanual i resta 1 a l'any.
 */
function previousYearPeriodCode(code) {
  const value =
    String(code ?? '').trim();

  if (/^\d{4}[MQSBDW]\d{1,3}$/i.test(value)) {
    return value.replace(
      /^(\d{4})/,
      (_, year) => String(Number(year) - 1)
    );
  }

  if (/^\d{4}-\d{2}(?:-\d{2})?$/.test(value)) {
    return value.replace(
      /^(\d{4})/,
      (_, year) => String(Number(year) - 1)
    );
  }

  return '';
}

/*
 * Retorna els codis seleccionables per a les accions
 * ràpides d'una dimensió temporal.
 *
 * Les categories ja arriben ordenades de més recent
 * a més antiga per sortCategories().
 */
function temporalQuickSelections(dim, categories) {
  if (!isTemporalDimension(dim)) {
    return null;
  }

  const periodicity =
    temporalPeriodicity(categories);

  if (!periodicity) {
    return null;
  }

  const codes =
    categories.map(
      c => String(c.code)
    );

  const latest =
    categories[0];

  const previous =
    categories[1] || null;

  const result = {
    periodicity,
    latest:
      latest
        ? [String(latest.code)]
        : [],
    previous:
      previous
        ? [String(previous.code)]
        : [],
    previousYear: []
  };

  /*
   * Les opcions "actual/anterior/mateix període
   * de l'any anterior" només tenen sentit per a
   * periodicitats inferiors a l'any.
   */
  if (periodicity !== 'year') {
    const target =
      previousYearPeriodCode(
        latest?.code
      );

    if (target) {
      const match =
        codes.find(
          code =>
            code === target
        );

      if (match) {
        result.previousYear = [
          match
        ];
      }
    }
  }

  return result;
}

function setFilterSelection(
  dim,
  categories,
  codes,
  list
) {
  const selected =
    new Set(
      (codes || []).map(
        code => String(code)
      )
    );

  state.filters.set(
    dim.id,
    selected
  );

  list
    .querySelectorAll('.option')
    .forEach(option => {
      updateOptionButton(
        option,
        selected.has(
          String(
            option.dataset.code
          )
        )
      );
    });

  updateCells();
}

function addTemporalQuickControls(
  toolbar,
  dim,
  categories,
  list
) {
  const quick =
    temporalQuickSelections(
      dim,
      categories
    );

  if (!quick) {
    return;
  }

  const lastRow =
    document.createElement('div');

  lastRow.className =
    'temporal-row';

  const lastText =
    document.createElement('span');

  lastText.textContent =
    'Tria els últims ';

  const lastInput =
    document.createElement('input');

  lastInput.type = 'number';
  lastInput.min = '1';
  lastInput.max =
    String(categories.length);
  lastInput.value =
    String(
      Math.min(3, categories.length)
    );
  lastInput.inputMode = 'numeric';
  lastInput.setAttribute(
    'aria-label',
    'Nombre d\'últims períodes'
  );

  const lastText2 =
    document.createElement('span');

  lastText2.textContent =
    ' períodes';

  const lastButton =
    document.createElement('button');

  lastButton.type = 'button';
  lastButton.className =
    'secondary';
  lastButton.textContent =
    'Selecciona';

  lastButton.addEventListener(
    'click',
    () => {
      let n =
        Number(lastInput.value);

      if (!Number.isFinite(n)) {
        n = 1;
      }

      n = Math.max(
        1,
        Math.min(
          categories.length,
          Math.trunc(n)
        )
      );

      lastInput.value =
        String(n);

      setFilterSelection(
        dim,
        categories,
        categories
          .slice(0, n)
          .map(c => c.code),
        list
      );
    }
  );

  lastInput.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        lastButton.click();
      }
    }
  );

  lastRow.append(
    lastText,
    lastInput,
    lastText2,
    lastButton
  );

  toolbar.append(lastRow);

  if (
    quick.periodicity !== 'year' &&
    (quick.previousYear || []).length
  ) {
    const relativeRow =
      document.createElement('div');

    relativeRow.className =
      'temporal-row';

  const relativeCodes = [
    ...(quick.latest || []),
    ...(quick.previous || []),
    ...(quick.previousYear || [])
  ];

  const uniqueRelativeCodes =
    [...new Set(relativeCodes)];

  const relativeButton =
    document.createElement('button');

  relativeButton.type = 'button';
  relativeButton.className =
    'secondary';
  relativeButton.textContent =
    'Últim període, període anterior i mateix període de l\'any anterior';
  relativeButton.title =
    'Selecciona l\'últim període, l\'anterior i el mateix període de l\'any anterior';

  relativeButton.disabled =
    uniqueRelativeCodes.length === 0;

  relativeButton.addEventListener(
    'click',
    () =>
      setFilterSelection(
        dim,
        categories,
        uniqueRelativeCodes,
        list
      )
  );

  relativeRow.append(
    relativeButton
  );

    toolbar.append(relativeRow);
  }
}

function renderMetadata(ds) {
  const dims =
    dimensions(ds);

  state.filters.clear();

  const box =
    $('filters');

  box.innerHTML = '';

  for (const d of dims) {
    const categories =
      sortCategories(
        d.categories,
        d
      );

    const defaultCodes =
      categories.map(
        x => x.code
      );

    state.filters.set(
      d.id,
      new Set(defaultCodes)
    );

    const section =
      document.createElement(
        'section'
      );

    section.className =
      'filter';

    section.dataset.dim =
      d.id;

    section.innerHTML =
      `<div class="filter-head"><div><h3>${esc(capitalizeFirst(d.label))}</h3><span class="role">${esc(d.role || '')}</span></div><span class="selected-count"></span></div>`;

    const toolbar =
      document.createElement(
        'div'
      );

    toolbar.className =
      'filter-tools';

    const hasMultipleCategories =
      categories.length > 1;

    const buttonsRow =
      document.createElement(
        'div'
      );

    buttonsRow.className =
      'filter-buttons';

    const all =
      document.createElement(
        'button'
      );

    all.className =
      'secondary';

    all.textContent =
      'Tots';

    const none =
      document.createElement(
        'button'
      );

    none.className =
      'secondary';

    none.textContent =
      'Cap';

    if (hasMultipleCategories) {
      buttonsRow.append(
        all,
        none
      );

      toolbar.append(
        buttonsRow
      );
    }

    const list =
      document.createElement(
        'div'
      );

    list.className =
      'options';

    for (
      const c of categories
    ) {
      const option =
        document.createElement(
          'button'
        );

      option.type =
        'button';

      option.className =
        'option selected';

      option.dataset.search =
        (
          c.code +
          ' ' +
          c.label
        ).toLocaleLowerCase();

      option.dataset.code =
        c.code;

      option.setAttribute(
        'aria-pressed',
        state.filters
          .get(d.id)
          .has(c.code)
          ? 'true'
          : 'false'
      );

      option.innerHTML =
        `<span class="option-label">${esc(c.label)}</span><small>${esc(c.code)}</small>`;

      option.addEventListener(
        'click',
        () => {
          if (!hasMultipleCategories) {
            return;
          }

          const s =
            state.filters.get(
              d.id
            );

          if (
            s.has(c.code)
          ) {
            s.delete(c.code);
          } else {
            s.add(c.code);
          }

          updateOptionButton(
            option,
            s.has(c.code)
          );

          updateCells();
        }
      );

      list.append(option);
    }

    if (hasMultipleCategories) {
      addTemporalQuickControls(
        toolbar,
        d,
        categories,
        list
      );
    }

    section.append(
      toolbar
    );

    section.append(list);
    box.append(section);

    all.addEventListener(
      'click',
      () => {
        if (!hasMultipleCategories) {
          return;
        }
        state.filters.set(
          d.id,
          new Set(
            categories.map(
              x => x.code
            )
          )
        );

        list
          .querySelectorAll(
            '.option'
          )
          .forEach(
            x =>
              updateOptionButton(
                x,
                true
              )
          );

        updateCells();
      }
    );

    none.addEventListener(
      'click',
      () => {
        if (!hasMultipleCategories) {
          return;
        }
        state.filters.set(
          d.id,
          new Set()
        );

        list
          .querySelectorAll(
            '.option'
          )
          .forEach(
            x =>
              updateOptionButton(
                x,
                false
              )
          );

        updateCells();
      }
    );
  }

  updateCells();
}

function updateOptionButton(
  option,
  selected
) {
  option.classList.toggle(
    'selected',
    selected
  );

  option.setAttribute(
    'aria-pressed',
    selected
      ? 'true'
      : 'false'
  );
}

function selectedFilters() {
  const q = {};

  const allDimensions =
    state.metadata
      ? dimensions(
          state.metadata
        )
      : [];

  const categoriesById =
    new Map(
      allDimensions.map(
        d => [
          d.id,
          d.categories
        ]
      )
    );

  for (
    const [id, set] of
    state.filters
  ) {
    const categories =
      categoriesById.get(id) ||
      [];

    if (set.size === 0) {
      continue;
    }

    if (
      categories.length > 0 &&
      set.size === categories.length
    ) {
      continue;
    }

    q[id] = [...set];
  }

  return q;
}

function cellCount() {
  let n = 1;

  for (
    const set of
    state.filters.values()
  ) {
    n *= set.size;
  }

  return n;
}

function updateCells() {
  const n =
    cellCount();

  const missing =
    [...state.filters.values()]
      .some(
        s => s.size === 0
      );

  const tooMany =
    n > MAX_CELLS;

  const bad =
    missing ||
    tooMany;

  $('cellInfo').hidden =
    false;

  const icon =
    bad
      ? '✕'
      : '✓';

  const message =
    missing
      ? 'Cal seleccionar valors a totes les dimensions.'
      : tooMany
        ? 'Cal filtrar la taula'
        : 'Es pot continuar.';

  $('cellInfo').innerHTML =
    '<span class="status-icon ' +
    (bad ? 'bad' : 'ok') +
    '" aria-hidden="true">' +
    icon +
    '</span> ' +
    '<strong>Nombre de cel·les de la taula filtrada:</strong> ' +
    n.toLocaleString('ca-ES') +
    ' · <span class="' +
    (bad ? 'bad' : 'ok') +
    '">' +
    message +
    '</span>';

  document
    .querySelectorAll(
      '.filter'
    )
    .forEach(f => {
      const n2 =
        state.filters
          .get(
            f.dataset.dim
          )
          ?.size || 0;

      f.querySelector(
        '.selected-count'
      ).textContent =
        `${n2.toLocaleString('ca-ES')} seleccionades`;
    });

  $('query').disabled =
    bad ||
    !state.metadata;
}

function buildParams() {
  const p =
    new URLSearchParams();

  for (
    const [k, v] of
    Object.entries(
      selectedFilters()
    )
  ) {
    p.set(
      k,
      v.join(',')
    );
  }

  p.set(
    'lang',
    'ca'
  );

  return p;
}


/* =====================================================
   CONSULTA
   ===================================================== */

async function runQuery() {
  const token =
    ++state.requestToken;

  state.viz = null;
  const oldVizChart = $('vizChart');
  if (oldVizChart) oldVizChart.innerHTML = '';
  const oldVizControls = $('vizControls');
  if (oldVizControls) oldVizControls.innerHTML = '';
  const oldVizStatus = $('vizStatus');
  if (oldVizStatus) oldVizStatus.textContent = '';
  const oldVizLegend = $('vizCmapLegend');
  if (oldVizLegend) oldVizLegend.remove();
  setResultTab('data');

  setBusy(true);

  $('query').disabled =
    true;

  status(
    'Consultant l’API…'
  );

  try {
    const params =
      buildParams();

    const base =
      currentPath() + '/data';

    const getUrl =
      base +
      '?' +
      params.toString();

    let ds;

    if (
      getUrl.length <= 2000
    ) {
      ds =
        await fetchJson(
          getUrl
        );
    } else {
      ds =
        await fetchJson(
          base,
          {
            method: 'POST',
            headers: {
              'Content-Type':
                'application/x-www-form-urlencoded'
            },
            body:
              params.toString()
          }
        );
    }

    if (
      token !== state.requestToken
    ) {
      return;
    }

    state.lastData =
      ds;

    state.lastQueryUrl =
      getUrl;

    state.page = 1;

    renderResults(ds);
    setResultTab('data');

    $('resultCount').textContent = `${(Array.isArray(ds.value) ? ds.value.length : Object.keys(ds.value || {}).length).toLocaleString('ca-ES')} valors retornats`;

    $('exportCsv').disabled =
      false;

    $('exportXlsx').disabled =
      false;
    $('addToCart').disabled = false;

    status('');

    updateUrl(true);

  } catch (e) {
    if (
      token === state.requestToken
    ) {
      $('results').innerHTML =
        `<div class="error">${esc(e.message)}</div>`;

      status(
        'Error',
        'error'
      );
    }

  } finally {
    setBusy(false);
    updateCells();
  }
}


function setResultTab(which){
  const dataB = $('tabData');
  const pivotB = $('tabPivot');
  const vizB = $('tabViz');
  const res = $('results');
  const piv = $('pivotBuilder');
  const viz = $('vizPanel');

  if (dataB) dataB.classList.toggle('active', which === 'data');
  if (pivotB) pivotB.classList.toggle('active', which === 'pivot');
  if (vizB) vizB.classList.toggle('active', which === 'viz');

  if (res) res.hidden = which !== 'data';
  if (piv) piv.hidden = which !== 'pivot';
  if (viz) viz.hidden = which !== 'viz';

  if (which === 'pivot') renderPivotBuilder();
  if (which === 'viz') renderVizPanel();
}

function vizTableTitle(){
  const ds = state.lastData || state.metadata;
  if (ds && ds.label) return String(ds.label);
  if (state.selected && state.selected.table) return String(state.selected.table);
  return 'Consulta';
}
function vizNorm(s){
 return String(s==null?"":s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
}

function vizCats(d){
 if(!d)return [];
 if(Array.isArray(d.categories)&&d.categories.length)return d.categories;
 if(Array.isArray(d.cats)&&d.cats.length)return d.cats;
 return [];
}
function vizDetectDims(ds){
 // dims() usa "categories"; resultRows() usa "cats" → unifiquem
 var dd=dims(ds).map(function(d){return Object.assign({},d,{categories:vizCats(d)})});
 var z=resultRows(ds),rows=z.rows||[];
 var timeDim=dd.find(function(d){return isTemporalDimension(d)})||null;
 var sexDim=dd.find(function(d){
  var id=vizNorm(d.id),lab=vizNorm(d.label);
  if(/^(sexe|sex|sexo)$/.test(id)||/(^|\b)(sexe|sex|sexo)(\b|$)/.test(lab))return true;
  return false;
 });
 if(!sexDim){
  sexDim=dd.find(function(d){
   var cats=vizCats(d);
   var hasM=cats.some(function(c){return vizFindSexCode({categories:[c]},"M")});
   var hasF=cats.some(function(c){return vizFindSexCode({categories:[c]},"F")});
   var hasT=cats.some(function(c){return vizFindSexCode({categories:[c]},"T")});
   return hasM&&(hasF||hasT);
  })||null;
 }
 if(sexDim)sexDim=Object.assign({},sexDim,{categories:vizCats(sexDim)});
 var geoDim=dd.find(function(d){
  if(timeDim&&d.id===timeDim.id)return false;
  if(sexDim&&d.id===sexDim.id)return false;
  var id=vizNorm(d.id),lab=vizNorm(d.label);
  if(/^(com|comarca|comarques|mun|municipi|municipio|prov|provincia|at|ambit)$/.test(id))return true;
  if(/comarca|municip|provinc|ambit|pla territorial/.test(lab))return true;
  return false;
 });
 if(!geoDim){
  geoDim=dd.find(function(d){
   if(timeDim&&d.id===timeDim.id)return false;
   if(sexDim&&d.id===sexDim.id)return false;
   var id=vizNorm(d.id),lab=vizNorm(d.label);
   if(/^(geo|territori|territorio|area)$/.test(id))return true;
   var n=vizCats(d).length;
   if(n>=3&&n<=1200)return true;
   return false;
  })||null;
 }
 if(geoDim)geoDim=Object.assign({},geoDim,{categories:vizCats(geoDim)});
 var geoLevel=vizGeoLevel(geoDim);
 return {dims:dd,rows:rows,timeDim:timeDim,sexDim:sexDim,geoDim:geoDim,geoLevel:geoLevel};
}

function vizIsExcludedGeo(label,code){
 var s=vizNorm(label);
 var c=String(code==null?"":code).trim().toUpperCase();
 if(c==="TOTAL"||c==="CAT")return true;
 if(/catalunya|cataluna/.test(s))return true;
 if(/no resident/.test(s)||c==="99")return true;
 return false;
}

/** Detecta nivell territorial de la dimensió geo. */
function vizGeoLevel(geoDim){
 if(!geoDim)return null;
 var id=vizNorm(geoDim.id),lab=vizNorm(geoDim.label);
 if(/^(mun|municipi|municipio)$/.test(id)||/municip/.test(lab))return "mun";
 if(/^(prov|provincia|province)$/.test(id)||/provinc/.test(lab))return "prov";
 if(/^(at|ambit|ambits)$/.test(id)||/ambit/.test(lab)||/pla territorial/.test(lab))return "at";
 if(/^(com|comarca|comarques)$/.test(id)||/comarca/.test(lab))return "com";
 var n=vizCats(geoDim).length;
 if(n>=800)return "mun";
 if(n>=40&&n<=55)return "com";
 if(n>=3&&n<=8)return "prov";
 if(n>=8&&n<=20)return "at";
 return "com";
}

function vizGeoId(level,code,label){
 var c=String(code==null?"":code).trim();
 if(level==="mun"){
  var digits=c.replace(/\D/g,"");
  if(digits.length===5)return digits; // Idescat a vegades 5
  if(digits.length===6)return digits;
  return digits||null;
 }
 if(level==="prov"){
  var m=c.match(/(\d{1,2})/);
  if(!m)return null;
  var n=Number(m[1]);
  if(n>=1&&n<=99)return (n<10?"0":"")+String(n);
  return null;
 }
 if(level==="at"){
  // codis d'àmbit: es conserven tal qual si són curts
  return c||null;
 }
 // comarca
 var m2=c.match(/(?:^|[^\d])(\d{1,2})(?:[^\d]|$)/);
 if(m2){
  var n2=Number(m2[1]);
  if(n2>=1&&n2<=49)return (n2<10?"0":"")+String(n2);
 }
 return null;
}
function vizComarcaId(code,label){return vizGeoId("com",code,label)}

function vizFindSexCode(sexDim,kind){
 if(!sexDim)return null;
 var cats=sexDim.categories||[];
 function hit(lab,code){
  lab=vizNorm(lab);
  code=String(code==null?"":code).trim();
  var cu=code.toUpperCase();
  if(kind==="M"){
   if(cu==="M"||cu==="H"||cu==="1"||cu==="SEX_M"||cu==="MALE")return true;
   if(/(^|\b)(homes|hombres|males|men|home|hombre|male)(\b|$)/.test(lab))return true;
   return false;
  }
  if(kind==="F"){
   if(cu==="F"||cu==="D"||cu==="2"||cu==="6"||cu==="SEX_F"||cu==="FEMALE")return true;
   if(/(^|\b)(dones|mujeres|females|women|dona|mujer|female)(\b|$)/.test(lab))return true;
   return false;
  }
  if(kind==="T"){
   if(cu==="T"||cu==="TOTAL"||cu==="0"||cu==="SEX_T"||cu==="TOT")return true;
   if(/(^|\b)(total|totals|ambos sexos|ambdos sexos|ambdos|ambos)(\b|$)/.test(lab))return true;
   return false;
  }
  return false;
 }
 for(var i=0;i<cats.length;i++){
  if(hit(cats[i].label,cats[i].code))return String(cats[i].code);
 }
 return null;
}

function vizLatestPeriod(timeDim,rows){
 if(!timeDim)return null;
 var best=null,bestRank=null;
 (rows||[]).forEach(function(r){
  var cell=r[timeDim.id];
  var code=temporalCategoryCode(cell);
  var rank=temporalCodeRank(code);
  if(rank==null)return;
  if(bestRank==null||rank>bestRank){bestRank=rank;best=cell}
 });
 if(best)return best;
 var cats=timeDim.categories||[];
 return cats.length?cats[cats.length-1]:null;
}

function vizAllPeriods(det){
 if(!det.timeDim)return [];
 var seen=new Map();
 (det.rows||[]).forEach(function(r){
  var cell=r[det.timeDim.id];
  if(!cell)return;
  var code=String(temporalCategoryCode(cell)||cell.code||"");
  if(!code||seen.has(code))return;
  var rank=temporalCodeRank(code);
  seen.set(code,{code:code,label:String(cell.label||code),rank:rank});
 });
 var list=Array.from(seen.values());
 list.sort(function(a,b){
  if(a.rank!=null&&b.rank!=null&&a.rank!==b.rank)return a.rank-b.rank;
  return String(a.code).localeCompare(String(b.code),"ca",{numeric:true});
 });
 return list;
}

/** Dimensions de mètrica: tot menys temps, geo i dimensions d'1 sola categoria (es fixen soles). */
function vizMetricDims(det){
 return (det.dims||[]).filter(function(d){
  if(det.timeDim&&d.id===det.timeDim.id)return false;
  if(det.geoDim&&d.id===det.geoDim.id)return false;
  var cats=vizCats(d);
  return cats.length>=2;
 });
}

function vizFixedDims(det){
 // dimensions amb una sola categoria → sempre aquelles
 var out=[];
 (det.dims||[]).forEach(function(d){
  if(det.timeDim&&d.id===det.timeDim.id)return;
  if(det.geoDim&&d.id===det.geoDim.id)return;
  var cats=vizCats(d);
  if(cats.length===1)out.push({id:d.id,label:d.label,code:String(cats[0].code),catLabel:String(cats[0].label||cats[0].code)});
 });
 return out;
}

function vizCatLabel(dim,code){
 var cats=vizCats(dim);
 var c=cats.find(function(x){return String(x.code)===String(code)});
 return c?String(c.label||c.code):String(code||"");
}

function vizFiltersComplete(filters,metricDims){
 if(!filters)return false;
 return metricDims.every(function(d){return filters[d.id]!=null&&String(filters[d.id])!==""});
}

function vizMetricTitle(metricDims,numFilters,denFilters,unit){
 function part(filters){
  return metricDims.map(function(d){
   return vizCatLabel(d,filters[d.id]);
  }).join(", ");
 }
 var num=part(numFilters);
 if(!denFilters)return num;
 var suffix=unit==="percent"?" (%)":(unit==="permil"?" (‰)":"");
 return num+" / "+part(denFilters)+suffix;
}

function vizDetectPercent(ds,det,fixedDims){
 // Taules amb concepte/unitat en %: no cal denominador
 var texts=[];
 if(ds&&ds.label)texts.push(String(ds.label));
 (fixedDims||[]).forEach(function(f){texts.push(String(f.catLabel||""),String(f.label||""))});
 (det&&det.dims||[]).forEach(function(d){
  if(vizNorm(d.id)==="concept"||/concepte|concept/.test(vizNorm(d.label))){
   vizCats(d).forEach(function(c){texts.push(String(c.label||""),String(c.code||""))});
  }
 });
 try{
  if(ds&&ds.dimension&&ds.dimension.unit&&ds.dimension.unit.label)texts.push(String(ds.dimension.unit.label));
 }catch(e){}
 var blob=texts.join(" | ");
 return /\(%\)|percent|per\s*cent/i.test(blob)||/%\s*$/m.test(blob);
}

function vizBuildComarcaShare(ds,opts){
 opts=opts||{};
 var det=vizDetectDims(ds);
 if(!det.geoDim)return {error:"No s'ha detectat una dimensió territorial (municipi/comarca/àmbit/província) a la taula."};
 var geoLevel=det.geoLevel||vizGeoLevel(det.geoDim)||"com";
 var metricDims=vizMetricDims(det);
 var fixedDims=vizFixedDims(det);
 if(!metricDims.length&&!fixedDims.length)return {error:"No s'han trobat dimensions de mètrica a la taula."};

 var periods=vizAllPeriods(det);
 var periodCode=opts.periodCode||null;
 var periodLabel="";
 if(det.timeDim){
  var period=null;
  if(periodCode)period=periods.find(function(p){return String(p.code)===String(periodCode)})||null;
  if(!period&&periods.length)period=periods[periods.length-1];
  if(!period){
   var cell=vizLatestPeriod(det.timeDim,det.rows);
   if(cell)period={code:String(temporalCategoryCode(cell)||cell.code||""),label:String(cell.label||"")};
  }
  if(period){periodCode=String(period.code);periodLabel=String(period.label||periodCode)}
 }

 var numFilters=opts.numFilters&&typeof opts.numFilters==="object"?Object.assign({},opts.numFilters):{};
 var denFilters=opts.denFilters&&typeof opts.denFilters==="object"?Object.assign({},opts.denFilters):null;
 var unit=opts.unit||"percent";
 var unitFactor=Number(opts.unitFactor);
 if(unit!=="units"&&unit!=="percent"&&unit!=="permil")unit="percent";
 if(unit==="units")unitFactor=1;
 else if(unit==="percent")unitFactor=100;
 else if(unit==="permil")unitFactor=1000;
 if(!Number.isFinite(unitFactor))unitFactor=100;
 var isPercent=false;
 var useDen=metricDims.length>0&&vizFiltersComplete(denFilters,metricDims);
 if(!useDen){unit="units";unitFactor=1;}

 // aplicar fixos
 fixedDims.forEach(function(f){
  numFilters[f.id]=f.code;
  if(useDen&&denFilters)denFilters[f.id]=f.code;
 });

 if(!metricDims.length){
  // només fixos → valor absolut d'aquesta cel·la
 }else if(!vizFiltersComplete(numFilters,metricDims)){
  return {
   needsMetric:true,
   periodLabel:periodLabel,
   periodCode:periodCode,
   periods:periods,
   metricDims:metricDims,
   fixedDims:fixedDims,
   numFilters:numFilters,
   denFilters:useDen?denFilters:null,
   useDen:useDen,
   metricTitle:"",
   unit:unit,
   unitFactor:unitFactor,
   unitSymbol:unit==="percent"?"%":(unit==="permil"?"‰":""),
   unitLabel:unit==="permil"?"Tant per mil (‰)":(unit==="units"?"Unitats":"Tant per cent (%)"),
   isPercent:false,
   mapData:[],rankData:[],data:[],
   geoDim:det.geoDim,geoLevel:geoLevel,
   supportsMap:geoLevel==="com"||geoLevel==="mun"||geoLevel==="prov"||geoLevel==="at",
   timeDim:det.timeDim,skipped:0,n:0
  };
 }

 function matchFilters(r,filters){
  return metricDims.every(function(d){
   var cell=r[d.id]||{};
   return String(cell.code)!=null&&String(cell.code)===String(filters[d.id]);
  })&&fixedDims.every(function(f){
   var cell=r[f.id]||{};
   return String(cell.code)===String(f.code);
  });
 }

 var acc={};
 det.rows.forEach(function(r){
  if(det.timeDim&&periodCode){
   var pc=String(temporalCategoryCode(r[det.timeDim.id])||"");
   if(pc!==periodCode)return;
  }
  var g=r[det.geoDim.id]||{};
  var gCode=String(g.code!=null?g.code:"");
  var gLab=String(g.label!=null?g.label:gCode);
  var isCat=/catalunya|cataluna/i.test(gLab)||String(gCode).toUpperCase()==="TOTAL"||String(gCode).toUpperCase()==="CAT";
  var isNoRes=/no resident/i.test(gLab)||String(gCode)==="99";
  if(isNoRes)return;
  var cid=isCat?"TOTAL":vizGeoId(geoLevel,gCode,gLab);
  if(!cid)return;
  var val=r.value;
  if(val==null||val==="")return;
  var n=Number(val);
  if(!Number.isFinite(n))return;
  if(!acc[cid])acc[cid]={id:cid,label:isCat?"Catalunya":gLab,num:null,den:null,isRef:isCat};
  if(matchFilters(r,numFilters))acc[cid].num=n;
  if(useDen&&matchFilters(r,denFilters))acc[cid].den=n;
 });

 var mapData=[],rankData=[],skipped=0;
 Object.keys(acc).forEach(function(id){
  var o=acc[id];
  var val=null;
  if(useDen){
   if(o.num==null||o.den==null||!o.den){skipped++;return}
   val=unitFactor*o.num/o.den;
  }else{
   if(o.num==null){skipped++;return}
   val=o.num;
  }
  var row={id:o.id,val:val,label:o.label,isRef:!!o.isRef};
  if(o.isRef)rankData.push(row);
  else{mapData.push(row);rankData.push(row)}
 });
 mapData.sort(function(a,b){return String(a.id).localeCompare(String(b.id),"ca",{numeric:true})});
 rankData.sort(function(a,b){return b.val-a.val});
 if(!mapData.length&&!rankData.length)return {error:"No s'han pogut calcular valors territorials amb la mètrica i el període seleccionats."};

 var metricTitle=metricDims.length
  ?vizMetricTitle(metricDims,numFilters,useDen?denFilters:null,unit)
  :fixedDims.map(function(f){return String(f.label||f.id)+": "+String(f.catLabel||f.code)}).join(", ");
 var supportsMap=geoLevel==="com"||geoLevel==="mun"||geoLevel==="prov"||geoLevel==="at";
 return {
  mapData:mapData,
  rankData:rankData,
  data:mapData,
  periodLabel:periodLabel,
  periodCode:periodCode,
  periods:periods,
  metricDims:metricDims,
  fixedDims:fixedDims,
  numFilters:numFilters,
  denFilters:useDen?denFilters:null,
  useDen:useDen,
  denCode:useDen?"1":null,
  unit:unit,
  unitFactor:unitFactor,
  unitSymbol:unit==="percent"?"%":(unit==="permil"?"‰":""),
  unitLabel:unit==="permil"?"Tant per mil (‰)":(unit==="units"?"Unitats":"Tant per cent (%)"),
  isPercent:false,
  metricTitle:metricTitle,
  geoDim:det.geoDim,
  geoLevel:geoLevel,
  supportsMap:supportsMap,
  timeDim:det.timeDim,
  skipped:skipped,
  n:mapData.length
 };
}

/** Dependències de gràfics no-mapa (rank, barres, línies…): jQuery + Flot. */
function ensureVisualChartDeps(){
 function patchSetup(){
  try{
   if(VisualJS.setup&&VisualJS.setup.lib&&VisualJS.setup.lib.jquery){
    var B=VISUAL_CDN;
    VisualJS.setup.lib.jquery.js=B+"lib/jquery.1.8.3.js";
    VisualJS.setup.lib.jquery.exists=function(){return typeof jQuery==="function"};
    if(VisualJS.setup.lib.jquery.flot){
     VisualJS.setup.lib.jquery.flot.js=B+"lib/jquery.flot.js";
     VisualJS.setup.lib.jquery.flot.exists=function(){return typeof jQuery==="function"&&typeof jQuery.plot==="function"};
    }
   }
  }catch(e){}
 }
 if(window.jQuery&&typeof jQuery.plot==="function"){
  patchSetup();
  return Promise.resolve();
 }
 return vizLoadScriptFallback("lib/jquery.1.8.3.js")
  .then(function(){return vizLoadScriptFallback("lib/jquery.flot.js")})
  .then(function(){
   patchSetup();
   if(!(window.jQuery&&typeof jQuery.plot==="function")){
    throw new Error("jQuery.plot no disponible després de carregar Flot");
   }
  });
}

var VISUAL_CDN="https://cdn.jsdelivr.net/gh/idescat/visual@master/";
var VISUAL_CDN_FALLBACK="https://raw.githubusercontent.com/idescat/visual/master/";
var visualLibPromise=null;
var VISUAL_MAP_FILES={
 com2025:"maps/cat2025com.js",
 com2023:"maps/cat2023com.js",
 com2015:"maps/cat2015com.js",
 com:"maps/cat2013com.js",
 mun:"maps/cat2013mun.js",
 prov:"maps/cat2013prov.js",
 at2025:"maps/cat2025at.js",
 at2023:"maps/cat2023at.js",
 at:"maps/cat2014at.js"
};

function vizLoadScript(src){
 return new Promise(function(resolve,reject){
  var existing=document.querySelector('script[data-viz-src="'+src+'"],script[src="'+src+'"]');
  var done=false,timer=null;
  function ok(){
   if(done)return; done=true;
   if(timer)clearTimeout(timer);
   resolve();
  }
  function fail(err){
   if(done)return; done=true;
   if(timer)clearTimeout(timer);
   reject(err);
  }
  if(existing){
   if(existing.getAttribute("data-loaded")==="1")return ok();
   existing.addEventListener("load",ok,{once:true});
   existing.addEventListener("error",function(){fail(new Error("No s'ha pogut carregar "+src))},{once:true});
  }else{
   var el=document.createElement("script");
   el.src=src;
   el.async=false;
   el.setAttribute("data-viz-src",src);
   el.onload=function(){el.setAttribute("data-loaded","1");ok()};
   el.onerror=function(){fail(new Error("No s'ha pogut carregar "+src))};
   document.head.appendChild(el);
  }
  timer=setTimeout(function(){fail(new Error("Temps excedit carregant "+src))},10000);
 });
}

function vizLoadScriptFallback(path){
 // path relatiu tipus maps/cat2025com.js o lib/d3.v3.js
 return vizLoadScript(VISUAL_CDN+path).catch(function(){
  return vizLoadScript(VISUAL_CDN_FALLBACK+path);
 });
}

/** Any del període a partir de etiqueta/codi Idescat (10/2026, 2026M10, 2026, …). */
function vizPeriodYear(periodLabel,periodCode){
 var s=String(periodLabel||"")+" "+String(periodCode||"");
 var m=s.match(/\b(20\d{2}|19\d{2})\b/);
 if(m)return Number(m[1]);
 m=String(periodCode||"").match(/^(19\d{2}|20\d{2})/);
 if(m)return Number(m[1]);
 return null;
}

/**
 * Tria el mapa de comarques segons visual.js.org:
 *  com2025 ≥2025 | com2023 2023–2024 | com2015 2015–2022 | com <2015
 */
function vizMapByForYear(year){
 if(year==null||!Number.isFinite(year))return "com2025";
 if(year>=2025)return "com2025";
 if(year>=2023)return "com2023";
 if(year>=2015)return "com2015";
 return "com";
}

function vizGetVisualJS(){
 try{
  if(typeof VisualJS!=="undefined"&&VisualJS)return VisualJS;
 }catch(e){}
 return window.VisualJS||null;
}
function vizMapReady(by){
 try{
  var V=vizGetVisualJS();
  var m=V&&V.map&&V.map[by];
  return !!(m&&m.area&&m.features&&m.features.length);
 }catch(e){return false}
}

function vizMapByForYearAt(year){
 if(year==null||!Number.isFinite(year))return "at2025";
 if(year>=2025)return "at2025";
 if(year>=2023)return "at2023";
 return "at";
}
function vizPreferredMapKeys(geoLevel,year){
 if(geoLevel==="mun")return ["mun"];
 if(geoLevel==="prov")return ["prov"];
 if(geoLevel==="at"){
  var preferred=vizMapByForYearAt(year);
  return [preferred,"at2025","at2023","at"];
 }
 var preferred=vizMapByForYear(year);
 return [preferred,"com2025","com2023","com2015","com"];
}

function vizResolveMapBy(year,geoLevel){
 geoLevel=geoLevel||"com";
 var order=vizPreferredMapKeys(geoLevel,year);
 for(var i=0;i<order.length;i++){
  if(vizMapReady(order[i]))return order[i];
 }
 return null;
}

function vizEnsureMapNamespace(){
 var V=vizGetVisualJS();
 if(!V){
  V={version:"1.4",show:true,old:false,fixed:null,width:500,bwidth:500,height:500,normal:500,scripts:[],map:{},container:{},pub:{},func:{}};
  window.VisualJS=V;
 }
 if(!V.map)V.map={};
}

function vizAliasAmbitMaps(){
 try{
  var V=vizGetVisualJS();
  if(V&&V.map){
   // cat2023at.js registra at23; la clau Visual/documentació és at2023
   if(V.map.at23&&!V.map.at2023)V.map.at2023=V.map.at23;
   if(V.map.at2023&&!V.map.at23)V.map.at23=V.map.at2023;
  }
 }catch(e){}
}
function vizLoadOneMap(key){
 if(vizMapReady(key))return Promise.resolve(key);
 var rel=VISUAL_MAP_FILES[key];
 if(!rel)return Promise.reject(new Error("Clau de mapa desconeguda: "+key));
 vizEnsureMapNamespace();
 return vizLoadScriptFallback(rel).then(function(){
  vizAliasAmbitMaps();
  var V=vizGetVisualJS();
  if(!vizMapReady(key)&&key==="at2023"&&V&&V.map&&V.map.at23){
   V.map.at2023=V.map.at23;
  }
  if(!vizMapReady(key)){
   throw new Error("Script "+rel+" carregat però VisualJS.map."+key+" no és vàlid");
  }
  return key;
 });
}

function ensureVisualLib(preferredBy){
 preferredBy=preferredBy||"com2025";
 if(typeof window.visual==="function"&&vizMapReady(preferredBy))return Promise.resolve();
 if(typeof window.visual==="function"&&vizResolveMapBy(2026,/^at/.test(preferredBy)?"at":(preferredBy==="mun"?"mun":(preferredBy==="prov"?"prov":"com"))))return Promise.resolve();
 if(visualLibPromise)return visualLibPromise;

 visualLibPromise=Promise.resolve()
  .then(function(){return vizLoadScriptFallback("lib/d3.v3.js")})
  .then(function(){return vizLoadScriptFallback("visual.js")})
  .then(function(){return vizLoadScriptFallback("visual.setup.js")})
  .then(function(){
   vizEnsureMapNamespace();
   return vizLoadScriptFallback("maps/visual.maps.js");
  })
  .then(function(){
   // Carrega només el mapa necessari i, si cal, els seus substituts.
   // Evitem carregar tots els mapes: alguns fitxers antics poden trigar o no respondre.
   var keys;
   if(/^at/.test(preferredBy)) keys=[preferredBy,"at2025","at2023","at"];
   else if(preferredBy==="mun") keys=["mun"];
   else if(preferredBy==="prov") keys=["prov"];
   else keys=[preferredBy,"com2025","com2023","com2015","com"];
   var loaded=[];
   function tryMap(i){
    if(i>=keys.length)return Promise.resolve(loaded);
    var k=keys[i];
    if(vizMapReady(k))return Promise.resolve(loaded);
    return vizLoadOneMap(k).then(function(){loaded.push(k);return loaded}).catch(function(err){
     console.warn(err);
     return tryMap(i+1);
    });
   }
   return tryMap(0);
  })
  .then(function(loaded){
   var V=vizGetVisualJS();
   if(typeof window.visual!=="function"&&V&&typeof V.load==="function"){
    window.visual=function(o){return V.load(o)};
   }
   if(typeof window.visual!=="function")throw new Error("Visual no ha quedat disponible (visual.js).");
   var geoCheck=/^at/.test(preferredBy)?"at":(preferredBy==="mun"?"mun":(preferredBy==="prov"?"prov":"com"));
   if(!vizResolveMapBy(2026,geoCheck)){
    var V=vizGetVisualJS();
    var have=V&&V.map?Object.keys(V.map).join(", "):"(cap)";
    throw new Error("Cap mapa disponible per a "+geoCheck+". Claus a VisualJS.map: "+have+". Carregats: "+(loaded&&loaded.length?loaded.join(", "):"cap")+".");
   }
  })
  .catch(function(e){visualLibPromise=null;throw e});
 return visualLibPromise;
}


async function renderVizPanel(){
 var panel=$("vizPanel"),status=$("vizStatus"),controls=$("vizControls");
 if(!panel)return;
 if(!state.lastData){
  if(status)status.textContent="Fes una consulta primer per visualitzar les dades.";
  if($("vizChart"))$("vizChart").innerHTML="";
  if(controls)controls.innerHTML="";
  return;
 }
 if(status)status.textContent="Carregant visualització…";
 var chartLoading=$("vizChart");
 if(chartLoading)chartLoading.innerHTML='<div class="empty viz-loading">Carregant visualització…</div>';
 if(!state.viz)state.viz={type:"cmap",palette:"blues",unit:"percent",unitFactor:100,useDen:true,numFilters:{},denFilters:{},mapIntervals:5,mapScale:"continuous"};

 function paletteBase(name){
  return ({blues:"#276DB3",greens:"#00B050",oranges:"#EC8C56",purples:"#D86DCD",reds:"#D20000"})[name]||"#276DB3";
 }
 function paletteHex(name){
  var target=paletteBase(name),out=[];
  // Cinc tonalitats de la mateixa paleta, des d'una tonalitat clara (no blanca)
  // fins al color definit. Així el mínim del mapa sempre té color.
  var light={
   blues:"#8FB9D8",
   oranges:"#E8AD88",
   greens:"#70CC9A",
   reds:"#E88989",
   purples:"#D59BD1"
  }[name]||"#A8C7DE";
  var a=hexToRgb(light),t=hexToRgb(target);
  for(var i=0;i<5;i++){
   var f=i/4;
   out.push(rgbHex(
    a.r+(t.r-a.r)*f,
    a.g+(t.g-a.g)*f,
    a.b+(t.b-a.b)*f
   ));
  }
  return out;
 }
 function paletteFill(name,t){
  var colors={
   blues:"#276DB3",
   oranges:"#EC8C56",
   greens:"#00B050",
   reds:"#D20000",
   purples:"#D86DCD"
  };
  return colors[name]||colors.blues;
 }
 /** Color de referència Catalunya: sempre contrast fort amb la paleta. */
 function hexToRgb(hex){
  var h=String(hex).replace("#","");
  return {r:parseInt(h.slice(0,2),16),g:parseInt(h.slice(2,4),16),b:parseInt(h.slice(4,6),16)};
 }
 function rgbHex(r,g,b){
  function h(x){var s=Math.max(0,Math.min(255,Math.round(x))).toString(16);return s.length<2?"0"+s:s}
  return "#"+h(r)+h(g)+h(b);
 }
 function paletteDiscrete(name,n){
  n=Math.max(2,Number(n)||5);
  var base=paletteHex(name),out=[];
  for(var i=0;i<n;i++){
   var t=n===1?0:i/(n-1);
   var p=t*(base.length-1),k=Math.min(base.length-2,Math.floor(p)),f=p-k;
   var a=hexToRgb(base[k]),b=hexToRgb(base[k+1]);
   out.push(rgbHex(a.r+(b.r-a.r)*f,a.g+(b.g-a.g)*f,a.b+(b.b-a.b)*f));
  }
  return out;
 }
 function cmapGrouped(builtObj,palette,n){
  var territoryCount=(builtObj.mapData||[]).length;
  n=Math.max(2,Math.min(Math.max(2,territoryCount),Number(n)||5));
  var vals=(builtObj.mapData||[]).map(function(d){return Number(d.val)}).filter(Number.isFinite).sort(function(a,b){return a-b});
  if(!vals.length)return null;
  var colors=paletteDiscrete(palette,n),labels=[],data=[],cuts=[];
  var dec=builtObj.unitFactor===1?2:1;
  if(vals[0]===vals[vals.length-1]){
   labels.push(Number(vals[0]).toLocaleString("ca-ES",{maximumFractionDigits:dec})+(builtObj.unitSymbol||""));
   data=(builtObj.mapData||[]).map(function(d){return{id:d.id,val:d.val,group:1}});
   return {data:data,grouped:{label:labels,color:colors.slice(0,1)},range:[vals[0],vals[vals.length-1]]};
  }
  // Quantils: cada interval conté (aproximadament) el mateix nombre d'elements.
  // Els talls es calculen per rangs de posició, no per amplitud numèrica.
  for(var i=0;i<n;i++){
   var start=Math.floor(i*vals.length/n);
   var end=Math.floor((i+1)*vals.length/n)-1;
   if(end<start)end=start;
   var lo=vals[start],hi=vals[end];
   labels.push(Number(lo).toLocaleString("ca-ES",{maximumFractionDigits:dec})+
              " – "+Number(hi).toLocaleString("ca-ES",{maximumFractionDigits:dec})+
              (builtObj.unitSymbol||""));
   cuts.push({lo:lo,hi:hi});
  }
  data=(builtObj.mapData||[]).map(function(d){
   var v=Number(d.val),g=0;
   while(g<n-1 && v>cuts[g].hi)g++;
   return {id:d.id,val:d.val,group:g+1};
  });
  return {data:data,grouped:{label:labels,color:colors},range:[vals[0],vals[vals.length-1]]};
 }
 function refBarColor(palette){
  // neutre fosc + el mapa/ranking el distingeixen per patró
  if(palette==="reds"||palette==="oranges")return "#0f172a";
  if(palette==="blues"||palette==="purples")return "#b45309";
  return "#9f1239";
 }

 function readControls(){
  var typeEl=$("vizType"),perEl=$("vizPeriod"),unitEl=$("vizUnit"),palEl=$("vizPalette");
  var numFilters={},denFilters={};
  var metricDims=(state.viz&&state.viz._metricDims)||[];
  metricDims.forEach(function(d){
   var n=$("vizNum_"+d.id),dn=$("vizDen_"+d.id);
   if(n&&n.value)numFilters[d.id]=n.value;
   if(dn&&dn.value)denFilters[d.id]=dn.value;
  });
  return {
   type:typeEl&&typeEl.value?typeEl.value:(state.viz.type||"cmap"),
   periodCode:perEl?perEl.value:state.viz.periodCode,
   palette:palEl&&palEl.value?palEl.value:(state.viz.palette||"blues"),
   unit:unitEl&&unitEl.value?unitEl.value:(state.viz.unit||"percent"),
   unitFactor:unitEl&&unitEl.value?(unitEl.value==="permil"?1000:(unitEl.value==="percent"?100:1)):(state.viz.unitFactor||100),
   useDen:metricDims.length>0,
   numFilters:numFilters,
   denFilters:denFilters,
   mapScale:$("vizMapScale")&&$("vizMapScale").value?$("vizMapScale").value:(state.viz.mapScale||"continuous"),
   mapIntervals:Number($("vizIntervals")&&$("vizIntervals").value)||Number(state.viz.mapIntervals)||5
  };
 }

 function buildOptsFromState(){
  var hasMetricInfo=Array.isArray(state.viz&&state.viz._metricDims);
  var hasMetric=hasMetricInfo?state.viz._metricDims.length>0:true;
  var unit=hasMetric?(state.viz&&state.viz.unit||"percent"):"units";
  var unitFactor=hasMetric?(unit==="permil"?1000:(unit==="percent"?100:1)):1;
  return {
   periodCode:state.viz.periodCode,
   numFilters:state.viz.numFilters||{},
   denFilters:state.viz.denFilters||{},
   useDen:hasMetricInfo?hasMetric:(state.viz.useDen!==false),
   unit:unit,
   unitFactor:unitFactor,
   mapScale:state.viz.mapScale||"continuous",
   mapIntervals:Number(state.viz.mapIntervals)||5
  };
 }

 if(status)status.textContent="Preparant dades per a la visualització…";
 await new Promise(function(resolve){setTimeout(resolve,0)});
 var built=vizBuildComarcaShare(state.lastData,buildOptsFromState());
 if(status)status.textContent="Dades preparades. Carregant mapa…";
 if(built.error){
  if(status)status.textContent=built.error;
  if($("vizChart"))$("vizChart").innerHTML="";
  if(controls)controls.innerHTML="";
  return;
 }
 state.viz.periodCode=built.periodCode;
 state.viz._metricDims=built.metricDims||[];
 state.viz.unit=built.unit||state.viz.unit||"percent";
 state.viz.unitFactor=built.unitFactor||1;
 state.viz.useDen=!!built.useDen;
 state.viz._isPercent=false;
 if(built.numFilters)state.viz.numFilters=built.numFilters;
 if(built.denFilters)state.viz.denFilters=built.denFilters;

 if(controls){
  var perOpts=(built.periods||[]).map(function(p){
   return '<option value="'+esc(p.code)+'"'+(String(p.code)===String(built.periodCode)?' selected':'')+'>'+esc(p.label)+'</option>';
  }).join("");
  var type=state.viz.type||"cmap";
  var pal=state.viz.palette||"blues";
  var mapScale=state.viz.mapScale||"continuous";
  var hasMetric=!!(built.metricDims&&built.metricDims.length);
  var unit=hasMetric?(state.viz.unit||"percent"):"units";
  var numBlock="",denBlock="";
  var denComplete=hasMetric&&vizFiltersComplete(state.viz.denFilters||{},built.metricDims||[]);
  var maxIntervals=Math.max(2,(built.mapData||[]).length);
  var currentIntervals=Math.max(2,Math.min(maxIntervals,Number(state.viz.mapIntervals)||5));
  (built.metricDims||[]).forEach(function(d){
   var cats=vizCats(d);
   var curN=(state.viz.numFilters&&state.viz.numFilters[d.id])||"";
   var curD=(state.viz.denFilters&&state.viz.denFilters[d.id])||"";
   var optsN='<option value="">(tria)</option>'+cats.map(function(c){
    var sel=String(c.code)===String(curN)?' selected':'';
    return '<option value="'+esc(String(c.code))+'"'+sel+'>'+esc(String(c.label||c.code))+'</option>';
   }).join("");
   var optsD='<option value="">(cap)</option>'+cats.map(function(c){
    var sel=String(c.code)===String(curD)?' selected':'';
    return '<option value="'+esc(String(c.code))+'"'+sel+'>'+esc(String(c.label||c.code))+'</option>';
   }).join("");
   numBlock+='<label>'+esc(d.label||d.id)+'<select id="vizNum_'+esc(d.id)+'">'+optsN+'</select></label>';
   denBlock+='<label>'+esc(d.label||d.id)+'<select id="vizDen_'+esc(d.id)+'">'+optsD+'</select></label>';
  });
  var typeOpts='';
   if(built.supportsMap!==false&&(built.geoLevel==="com"||built.geoLevel==="mun"||built.geoLevel==="prov"||built.geoLevel==="at"||built.supportsMap)){
    var mapLab={com:"Mapa de comarques",mun:"Mapa de municipis",prov:"Mapa de províncies",at:"Mapa d'àmbits"}[built.geoLevel||"com"]||"Mapa";
    typeOpts+='<option value="cmap"'+(type==="cmap"?' selected':'')+'>'+mapLab+'</option>';
   }
   typeOpts+='<option value="rank"'+(type==="rank"?' selected':'')+'>Ranking</option>';
   typeOpts+='<option value="bar"'+(type==="bar"?' selected':'')+'>Barres</option>';
   if((built.periods||[]).length>1){
    typeOpts+='<option value="line"'+(type==="line"?' selected':'')+'>Línies (evolució)</option>';
   }
   if(type==="cmap"&&typeOpts.indexOf('value="cmap"')<0)type="rank";
   controls.innerHTML=
   '<label>Tipus<select id="vizType">'+typeOpts+'</select></label>'+
   '<label>Període<select id="vizPeriod">'+perOpts+'</select></label>'+
   (hasMetric?'<div class="viz-metric-group"><span class="viz-metric-h">Numerador</span><div class="viz-metric-rows">'+numBlock+'</div></div>':'')+
   (hasMetric?'<div class="viz-metric-group"><span class="viz-metric-h">Denominador</span><div class="viz-metric-rows" id="vizDenRows">'+denBlock+'</div></div>':'')+
   (denComplete?'<label>Unitats<select id="vizUnit">'+
     '<option value="units"'+(unit==="units"?" selected":"")+ '>Unitats</option>'+
     '<option value="percent"'+(unit==="percent"?" selected":"")+ '>Tant per cent (%)</option>'+
     '<option value="permil"'+(unit==="permil"?" selected":"")+ '>Tant per mil (‰)</option>'+
   '</select></label>':'')+
   (type!=="line"?'<label>Paleta'+
     '<select id="vizPalette" aria-label="Paleta" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none">'+
       '<option value="blues"'+(pal==="blues"?' selected':'')+'>Blaus</option>'+
       '<option value="greens"'+(pal==="greens"?' selected':'')+'>Verds</option>'+
       '<option value="oranges"'+(pal==="oranges"?' selected':'')+'>Taronges</option>'+
       '<option value="purples"'+(pal==="purples"?' selected':'')+'>Liles</option>'+
       '<option value="reds"'+(pal==="reds"?' selected':'')+'>Vermells</option>'+
     '</select>'+
     '<span class="viz-palette-picker" style="position:relative;display:inline-block">'+
       '<button type="button" class="viz-palette-current" aria-label="Selecciona la paleta" title="'+esc(({blues:"Blaus",greens:"Verds",oranges:"Taronges",purples:"Liles",reds:"Vermells"})[pal]||"Blaus")+'" style="display:block;width:9rem;height:38px;box-sizing:border-box;padding:2px;border:1px solid #cbd5e1;border-radius:4px;background:#fff;cursor:pointer">'+
         '<span class="viz-palette-current-grad" style="display:block;width:100%;height:100%;border-radius:2px;background:linear-gradient(to right,'+paletteDiscrete(pal,5).join(",")+')"></span>'+
       '</button>'+
       '<span class="viz-palette-menu" style="display:none;position:absolute;z-index:20;top:calc(100% + 3px);left:0;width:9rem;padding:4px;background:#fff;border:1px solid #cbd5e1;border-radius:5px;box-shadow:0 4px 12px rgba(0,0,0,.15)">'+
         ["blues","greens","oranges","purples","reds"].map(function(k){return '<button type="button" data-palette="'+k+'" title="'+({blues:"Blaus",greens:"Verds",oranges:"Taronges",purples:"Liles",reds:"Vermells"})[k]+'" style="display:block;width:100%;height:28px;margin:2px 0;padding:2px;border:0;border-radius:3px;background:#fff;cursor:pointer"><span style="display:block;width:100%;height:100%;border-radius:2px;background:linear-gradient(to right,'+paletteDiscrete(k,5).join(",")+')"></span></button>';}).join("")+
       '</span>'+
     '</span></label>':"")+
   (type==="cmap"?'<label>Escala del mapa<select id="vizMapScale">' +
     '<option value="continuous"'+(mapScale==="continuous"?" selected":"")+ '>Degradat continu</option>' +
     '<option value="intervals"'+(mapScale==="intervals"?" selected":"")+ '>Quantils</option>' +
   '</select></label>' +
   (mapScale==="intervals"?'<label>Intervals del mapa<input id="vizIntervals" type="number" min="2" max="'+String(maxIntervals)+'" step="1" value="'+String(currentIntervals)+'"></label>':''):'')+
   '<button type="button" id="vizExport" class="secondary" style="width:9rem;height:38px;box-sizing:border-box">Desa imatge</button>';
 }

 function exportChartImage(){
  var root=$("vizChart");
  if(!root)return;
  var tableTitle=vizTableTitle();
  var metricTitle=(state.viz&&state.viz._lastMetricTitle)||"";
  var periodTitle=(state.viz&&state.viz._lastPeriodLabel)||"";
  var chartType=(state.viz&&state.viz.type)||"";
  
  function downloadSvg(svg,filename){
   svg.setAttribute("xmlns","http://www.w3.org/2000/svg");
   var origEls=svg.querySelectorAll("*");
   for(var i=0;i<origEls.length;i++){
    try{
     var cs=window.getComputedStyle(origEls[i]);
     if(cs.fill&&cs.fill!=="none")origEls[i].setAttribute("fill",cs.fill);
     if(cs.stroke&&cs.stroke!=="none")origEls[i].setAttribute("stroke",cs.stroke);
     if(cs.strokeWidth)origEls[i].setAttribute("stroke-width",cs.strokeWidth);
     if(cs.opacity&&cs.opacity!=="1")origEls[i].setAttribute("opacity",cs.opacity);
    }catch(e){}
   }
   var w=svg.viewBox&&svg.viewBox.baseVal&&svg.viewBox.baseVal.width?svg.viewBox.baseVal.width:(svg.clientWidth||960);
   var h=svg.viewBox&&svg.viewBox.baseVal&&svg.viewBox.baseVal.height?svg.viewBox.baseVal.height:(svg.clientHeight||600);
   function wrapTitleLines(text,maxChars){
    text=String(text||"").trim();
    if(!text)return [];
    if(text.length<=maxChars)return [text];
    var words=text.split(/\s+/),lines=[],cur="";
    words.forEach(function(word){
     if(!cur){cur=word;return}
     if((cur+" "+word).length<=maxChars)cur+=" "+word;
     else{lines.push(cur);cur=word}
    });
    if(cur)lines.push(cur);
    return lines;
   }
   var outW=Math.max(w,960),maxChars=Math.max(40,Math.floor(outW/8.2));
   var lines=[].concat(
    wrapTitleLines(tableTitle,maxChars),
    wrapTitleLines(metricTitle,maxChars),
    wrapTitleLines(periodTitle,maxChars)
   ).filter(Boolean);
   var lineH=16,titleH=14+lines.length*lineH+12;
   var gWrap=document.createElementNS("http://www.w3.org/2000/svg","g");
   while(svg.firstChild)gWrap.appendChild(svg.firstChild);
   gWrap.setAttribute("transform","translate(0,"+titleH+")");
   var bg=document.createElementNS("http://www.w3.org/2000/svg","rect");
   bg.setAttribute("x","0");bg.setAttribute("y","0");
   bg.setAttribute("width",String(outW));bg.setAttribute("height",String(h+titleH));
   bg.setAttribute("fill","#ffffff");
   svg.appendChild(bg);
   lines.forEach(function(line,li){
    var t=document.createElementNS("http://www.w3.org/2000/svg","text");
    t.setAttribute("x","12");t.setAttribute("y",String(18+li*lineH));
    t.setAttribute("fill","#0f172a");t.setAttribute("font-size","11px");
    t.setAttribute("font-family","Arial, Helvetica, sans-serif");
    t.setAttribute("font-weight",li===0?"600":"400");t.textContent=line;
    svg.appendChild(t);
   });
   svg.appendChild(gWrap);
   svg.setAttribute("viewBox","0 0 "+outW+" "+(h+titleH));
   svg.setAttribute("width",String(outW));svg.setAttribute("height",String(h+titleH));
   var ser=new XMLSerializer().serializeToString(svg);
   if(ser.indexOf("<?xml")!==0)ser='<?xml version="1.0" encoding="UTF-8"?>\\n'+ser;
   var blob=new Blob([ser],{type:"image/svg+xml;charset=utf-8"});
   var url=URL.createObjectURL(blob),a=document.createElement("a");
   a.href=url;a.download=filename;a.click();
   setTimeout(function(){URL.revokeObjectURL(url)},2000);
  }

  // Mapes i gràfics de línies ja són SVG.
  var svg=root.querySelector("svg");
  if(svg){
   var clone=svg.cloneNode(true);
   var mapName="mapa-comarques.svg";
   var geo=String((typeof built!=="undefined"&&built&&built.geoLevel)||"").toLowerCase();
   if(chartType==="cmap"){
    if(geo.indexOf("prov")>=0)mapName="mapa-provincies.svg";
    else if(geo.indexOf("mun")>=0)mapName="mapa-municipis.svg";
    else if(geo.indexOf("at")>=0||geo.indexOf("comarc")>=0)mapName="mapa-comarques.svg";
    downloadSvg(clone,mapName);
   }else if(chartType==="line"){
    downloadSvg(clone,"linies.svg");
   }else{
    downloadSvg(clone,"visualitzacio.svg");
   }
   return;
  }

  // Ranking i barres es construeixen com HTML; els exportem també a SVG.
  var rankRows=root.querySelectorAll(".viz-rank-row");
  var barCols=root.querySelectorAll(".viz-bar-col");
  if(chartType!=="rank"&&!chartType!=="bar"){
   alert("No hi ha res a exportar.");
   return;
  }
  var items=chartType==="bar"?barCols:rankRows;
  if(!items.length&&chartType==="bar"&&typeof built!=="undefined"&&built&&Array.isArray(built.rankData)&&built.rankData.length){
   var Wb=960,Hb=420,baseY=330,topY=headerH+20;
   var sb=document.createElementNS("http://www.w3.org/2000/svg","svg");
   sb.setAttribute("xmlns","http://www.w3.org/2000/svg");
   sb.setAttribute("viewBox","0 0 "+Wb+" "+Hb);
   sb.setAttribute("width",String(Wb));sb.setAttribute("height",String(Hb));
   var bgb=document.createElementNS("http://www.w3.org/2000/svg","rect");
   bgb.setAttribute("width",Wb);bgb.setAttribute("height",Hb);bgb.setAttribute("fill","#fff");sb.appendChild(bgb);
   var yy=22;
   [[tableTitle,"600 14px","#0f172a"],[metricTitle,"12px","#334155"],[periodTitle,"12px","#64748b"]].forEach(function(row){
    if(!row[0])return;
    var tt=document.createElementNS("http://www.w3.org/2000/svg","text");
    tt.setAttribute("x","16");tt.setAttribute("y",String(yy));tt.setAttribute("font-family","sans-serif");tt.setAttribute("font-size",row[1].slice(0,2));tt.setAttribute("font-weight",row[1].indexOf("600")>=0?"600":"400");tt.setAttribute("fill",row[2]);tt.textContent=row[0];sb.appendChild(tt);yy+=18;
   });
   var maxB=1;
   built.rankData.forEach(function(r){maxB=Math.max(maxB,Number(r.val)||0)});
   var scaleB=built.unitFactor===1000?1000:(built.unitFactor===100?100:maxB);
   var gapB=8,colWb=Math.max(22,Math.min(64,(Wb-32-gapB*(built.rankData.length-1))/Math.max(1,built.rankData.length)));
   built.rankData.forEach(function(r,idx){
    var ratio=Math.max(0,Math.min(1,Number(r.val)/scaleB));
    var bh=Math.max(2,Math.round((baseY-topY)*ratio));
    var x=16+idx*(colWb+gapB);
    var col=paletteFill((state.viz&&state.viz.palette)||"blues",ratio);
    var br=document.createElementNS("http://www.w3.org/2000/svg","rect");
    br.setAttribute("x",String(x));br.setAttribute("y",String(baseY-bh));br.setAttribute("width",String(colWb));br.setAttribute("height",String(bh));br.setAttribute("fill",col);sb.appendChild(br);
    var bv=document.createElementNS("http://www.w3.org/2000/svg","text");
    bv.setAttribute("x",String(x+colWb/2));bv.setAttribute("y",String(baseY-bh-6));bv.setAttribute("text-anchor","middle");bv.setAttribute("font-size","11");bv.setAttribute("font-family","sans-serif");bv.setAttribute("fill","#0f172a");bv.textContent=Number(r.val).toLocaleString("ca-ES",{maximumFractionDigits:1})+(built.unitSymbol||"");sb.appendChild(bv);
    var bl=document.createElementNS("http://www.w3.org/2000/svg","text");
    bl.setAttribute("x",String(x+colWb/2));bl.setAttribute("y",String(baseY+16));bl.setAttribute("text-anchor","middle");bl.setAttribute("font-size","10");bl.setAttribute("font-family","sans-serif");bl.setAttribute("fill","#334155");bl.textContent=String(r.label||r.id||"").slice(0,12);sb.appendChild(bl);
   });
   downloadSvg(sb,"barres.svg");
   return;
  }
  if(!items.length){alert("No hi ha res a exportar.");return}

  var W=960,rowH=30,headerH=24+([tableTitle,metricTitle,periodTitle].filter(Boolean).length)*18+16;
  var H=chartType==="bar"?headerH+360:headerH+items.length*rowH+20;
  var s=document.createElementNS("http://www.w3.org/2000/svg","svg");
  s.setAttribute("xmlns","http://www.w3.org/2000/svg");
  s.setAttribute("viewBox","0 0 "+W+" "+H);
  s.setAttribute("width",String(W));s.setAttribute("height",String(H));
  var bg=document.createElementNS("http://www.w3.org/2000/svg","rect");
  bg.setAttribute("width",W);bg.setAttribute("height",H);bg.setAttribute("fill","#fff");s.appendChild(bg);
  var y=22;
  [[tableTitle,"600 14px sans-serif","#0f172a"],[metricTitle,"12px sans-serif","#334155"],[periodTitle,"12px sans-serif","#64748b"]].forEach(function(row){
   if(!row[0])return;
   var t=document.createElementNS("http://www.w3.org/2000/svg","text");
   t.setAttribute("x","16");t.setAttribute("y",String(y));t.setAttribute("font-family","sans-serif");
   t.setAttribute("font-size",row[1].indexOf("14px")>=0?"14":"12");t.setAttribute("font-weight",row[1].indexOf("600")>=0?"600":"400");
   t.setAttribute("fill",row[2]);t.textContent=row[0];s.appendChild(t);y+=18;
  });
  if(chartType==="bar"){
   var baseY=H-78,chartTop=headerH+20,chartH=baseY-chartTop;
   var gap=8,colW=Math.max(22,Math.min(64,(W-32-gap*(items.length-1))/Math.max(1,items.length)));
   items.forEach(function(item,idx){
    var label=(item.querySelector(".viz-bar-lab")||{}).textContent||"";
    var value=(item.querySelector(".viz-bar-val")||{}).textContent||"";
    var bf=item.querySelector(".viz-bar-fill");
    var bh=bf&&bf.style.height?parseFloat(bf.style.height):0;
    var color=bf&&bf.style.background||"#2b527b";
    var bhPx=Math.max(2,Math.min(chartH,bh/220*chartH));
    var x=16+idx*(colW+gap);
    var bar=document.createElementNS("http://www.w3.org/2000/svg","rect");
    bar.setAttribute("x",String(x));bar.setAttribute("y",String(baseY-bhPx));bar.setAttribute("width",String(colW));bar.setAttribute("height",String(bhPx));bar.setAttribute("fill",color);s.appendChild(bar);
    var tv=document.createElementNS("http://www.w3.org/2000/svg","text");
    tv.setAttribute("x",String(x+colW/2));tv.setAttribute("y",String(baseY-bhPx-6));tv.setAttribute("text-anchor","middle");tv.setAttribute("font-size","11");tv.setAttribute("font-family","sans-serif");tv.setAttribute("fill","#0f172a");tv.textContent=value;s.appendChild(tv);
    var tl=document.createElementNS("http://www.w3.org/2000/svg","text");
    tl.setAttribute("x",String(x+colW/2));tl.setAttribute("y",String(baseY+16));tl.setAttribute("text-anchor","middle");tl.setAttribute("font-size","10");tl.setAttribute("font-family","sans-serif");tl.setAttribute("fill","#334155");tl.textContent=label.trim().slice(0,12);s.appendChild(tl);
   });
  }else{
   y=headerH;
   items.forEach(function(item){
    var label=(item.querySelector(".viz-rank-lab")||{}).textContent||"";
    var value=(item.querySelector(".viz-rank-val")||{}).textContent||"";
    var rb=item.querySelector(".viz-rank-bar");
    var pct=rb&&rb.style.width?parseFloat(rb.style.width):0;
    var color=rb&&rb.style.background||"#2b527b";
    var tl=document.createElementNS("http://www.w3.org/2000/svg","text");
    tl.setAttribute("x","16");tl.setAttribute("y",String(y));tl.setAttribute("font-size","12");tl.setAttribute("font-family","sans-serif");tl.setAttribute("fill","#0f172a");tl.textContent=label.trim().slice(0,42);s.appendChild(tl);
    var track=document.createElementNS("http://www.w3.org/2000/svg","rect");
    track.setAttribute("x","250");track.setAttribute("y",String(y-12));track.setAttribute("width","520");track.setAttribute("height","12");track.setAttribute("fill","#e2e8f0");s.appendChild(track);
    var fill=document.createElementNS("http://www.w3.org/2000/svg","rect");
    fill.setAttribute("x","250");fill.setAttribute("y",String(y-12));fill.setAttribute("width",String(520*pct/100));fill.setAttribute("height","12");fill.setAttribute("fill",color);s.appendChild(fill);
    var tv=document.createElementNS("http://www.w3.org/2000/svg","text");
    tv.setAttribute("x","920");tv.setAttribute("y",String(y));tv.setAttribute("text-anchor","end");tv.setAttribute("font-size","12");tv.setAttribute("font-family","sans-serif");tv.setAttribute("fill","#0f172a");tv.textContent=value;s.appendChild(tv);
    y+=rowH;
   });
  }
  downloadSvg(s,chartType==="bar"?"barres.svg":"ranking.svg");

 }

 function drawRankHtml(rows,title,palette,mode){
  mode=mode||"rank";
  var el=document.getElementById("vizChart");
  if(!el)throw new Error("Contenidor #vizChart introbable");
  var max=0;
  rows.forEach(function(r){if(r.val>max)max=r.val});
  if(!(max>0))max=1;
  // Ranking (i %): escala fixa 0–100. Valors absoluts al gràfic de barres: 0–max.
  var unitSymbol=built.unitSymbol||"";
  var scaleMax=built.unitFactor===1000?1000:(built.unitFactor===100?100:max);
  if(mode==="rank"&&built.unitFactor===1)scaleMax=max;
  if(scaleMax<=0)scaleMax=1;

  if(mode==="bar"){
   var h='<div class="viz-bar">';
   h+='<div class="viz-rank-title">'+esc(title)+'</div>';
   h+='<div class="viz-bar-chart">';
   rows.forEach(function(r){
    var ratio=Math.max(0,Math.min(1,r.val/scaleMax));
    var px=Math.max(2,Math.round(220*ratio));
    var col=paletteFill(palette,ratio);
    var unit=unitSymbol;
    var lab=String(r.label||r.id||"");
    if(lab.length>14)lab=lab.slice(0,13)+"…";
    h+='<div class="viz-bar-col'+(r.isRef?" viz-rank-ref":"")+'" title="'+esc(String(r.label||r.id))+': '+Number(r.val).toLocaleString("ca-ES",{maximumFractionDigits:1})+unit+'">';
    h+='<div class="viz-bar-val">'+Number(r.val).toLocaleString("ca-ES",{maximumFractionDigits:1})+unit+'</div>';
    h+='<div class="viz-bar-fillwrap"><div class="viz-bar-fill" style="height:'+px+'px;background:'+col+'"></div></div>';
    h+='<div class="viz-bar-lab">'+esc(lab)+'</div>';
    h+='</div>';
   });
   h+='</div><div class="viz-rank-foot">Catalunya com a referència (contrast) · escala 0–'+scaleMax.toLocaleString("ca-ES")+unitSymbol+'</div></div>';
   el.innerHTML=h;
   return;
  }

  var h='<div class="viz-rank">';
  h+='<div class="viz-rank-title">'+esc(title)+'</div>';
  h+='<div class="viz-rank-list">';
  rows.forEach(function(r,i){
   var ratio=Math.max(0,Math.min(1,Number(r.val)/scaleMax));
   var pct=100*ratio;
   var col=paletteFill(palette,ratio);
   h+='<div class="viz-rank-row'+(r.isRef?" viz-rank-ref":"")+'">';
   h+='<div class="viz-rank-lab"><span class="viz-rank-pos">'+(i+1)+'.</span> '+esc(r.label||r.id)+'</div>';
   h+='<div class="viz-rank-barwrap"><div class="viz-rank-bar" style="width:'+pct.toFixed(1)+'%;background:'+col+'"></div></div>';
   h+='<div class="viz-rank-val">'+Number(r.val).toLocaleString("ca-ES",{maximumFractionDigits:1,minimumFractionDigits:1})+unitSymbol+'</div>';
   h+='</div>';
  });
  h+='</div><div class="viz-rank-foot">Catalunya com a referència (barra de contrast) · escala 0–100</div>';
  el.innerHTML=h;
 }
function drawLineHtml(builtObj,palette){
  var el=document.getElementById("vizChart");
  if(!el)return;
  var periods=builtObj.periods||[];
  if(periods.length<2){el.innerHTML='<div class="empty">Calen almenys 2 períodes per al gràfic de línies.</div>';return}
  // sèries: Catalunya + fins a 6 unitats amb valor més alt a l'últim període
  var seriesIds=[];
  var lastCode=periods[periods.length-1].code;
  var lastBuilt=vizBuildComarcaShare(state.lastData,{
   periodCode:lastCode,
   numFilters:builtObj.numFilters,
   denFilters:builtObj.denFilters,
   useDen:true,
   unit:builtObj.unit,
   unitFactor:builtObj.unitFactor
  });
  if(lastBuilt&&lastBuilt.rankData){
   lastBuilt.rankData.forEach(function(r){
    if(r.isRef)seriesIds.push(r.id);
   });
   lastBuilt.rankData.filter(function(r){return !r.isRef}).slice(0,6).forEach(function(r){
    if(seriesIds.indexOf(r.id)<0)seriesIds.push(r.id);
   });
  }
  var colors=["#2b527b","#a52a2a","#008000","#ffbf00","#5959ff","#ff5959","#9acd32","#af8d26"];
  var series=seriesIds.map(function(id,idx){
   var label=id,points=[];
   periods.forEach(function(p){
    var b=vizBuildComarcaShare(state.lastData,{
     periodCode:p.code,
     numFilters:builtObj.numFilters,
     denFilters:builtObj.denFilters,
     useDen:builtObj.useDen,
     unit:builtObj.unit,
     unitFactor:builtObj.unitFactor
    });
    var row=(b.rankData||[]).find(function(r){return String(r.id)===String(id)});
    if(row){label=row.label;points.push({x:p.label,y:row.val,code:p.code})}
    else points.push({x:p.label,y:null,code:p.code});
   });
   return {id:id,label:label,color:colors[idx%colors.length],points:points};
  });
  var allY=[];
  series.forEach(function(s){s.points.forEach(function(p){if(p.y!=null)allY.push(p.y)})});
  var yMin=Math.min.apply(null,allY.length?allY:[0]);
  var yMax=Math.max.apply(null,allY.length?allY:[1]);
  if(yMin===yMax){yMin=yMin*0.9;yMax=yMax*1.1||1}
  var pad=0.05*(yMax-yMin);yMin-=pad;yMax+=pad;
  var W=900,H=420,ml=48,mr=16,mt=28,mb=56;
  var iw=W-ml-mr,ih=H-mt-mb;
  function xPos(i){return ml+(periods.length<=1?iw/2:i*iw/(periods.length-1))}
  function yPos(v){return mt+ih-(v-yMin)/(yMax-yMin)*ih}
  var svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="100%" height="'+H+'">';
  svg+='<rect width="'+W+'" height="'+H+'" fill="#fff"/>';
  svg+='<text x="'+ml+'" y="18" font-size="13" font-family="Arial, Helvetica, sans-serif" font-weight="600" fill="#0f172a">'+esc(builtObj.metricTitle||"")+'</text>';
  // grid
  for(var g=0;g<=4;g++){
   var gy=mt+ih*g/4;
   var gv=yMax-(yMax-yMin)*g/4;
   svg+='<line x1="'+ml+'" y1="'+gy+'" x2="'+(ml+iw)+'" y2="'+gy+'" stroke="#e2e8f0"/>';
   svg+='<text x="'+(ml-6)+'" y="'+(gy+4)+'" text-anchor="end" font-size="10" font-family="Arial, Helvetica, sans-serif" fill="#64748b">'+gv.toFixed(builtObj.useDen?1:0)+'</text>';
  }
  series.forEach(function(s){
   var d=[];
   s.points.forEach(function(p,i){
    if(p.y==null)return;
    d.push((d.length?"L":"M")+xPos(i).toFixed(1)+","+yPos(p.y).toFixed(1));
   });
   if(d.length)svg+='<path d="'+d.join(" ")+'" fill="none" stroke="'+s.color+'" stroke-width="2"/>';
   s.points.forEach(function(p,i){
    if(p.y==null)return;
    svg+='<circle cx="'+xPos(i).toFixed(1)+'" cy="'+yPos(p.y).toFixed(1)+'" r="3" fill="'+s.color+'"><title>'+esc(s.label+": "+p.x+" = "+p.y)+'</title></circle>';
   });
  });
  // x labels (max ~12)
  var step=Math.max(1,Math.ceil(periods.length/12));
  periods.forEach(function(p,i){
   if(i%step&&i!==periods.length-1)return;
   svg+='<text x="'+xPos(i).toFixed(1)+'" y="'+(H-20)+'" text-anchor="middle" font-size="9" font-family="Arial, Helvetica, sans-serif" fill="#64748b">'+esc(String(p.label))+'</text>';
  });
  // legend
  var lx=ml,ly=H-6;
  series.forEach(function(s,i){
   svg+='<rect x="'+lx+'" y="'+(ly-8)+'" width="10" height="10" fill="'+s.color+'"/>';
   svg+='<text x="'+(lx+14)+'" y="'+ly+'" font-size="10" font-family="Arial, Helvetica, sans-serif" fill="#334155">'+esc(s.label)+'</text>';
   lx+=14+Math.min(120,s.label.length*6)+12;
  });
  svg+='</svg>';
  el.innerHTML='<div class="viz-line">'+svg+'</div>';
 }

 function redraw(){
  var ctrl=readControls();
  state.viz.type=ctrl.type;
  state.viz.periodCode=ctrl.periodCode;
  state.viz.palette=ctrl.palette;
  state.viz.unit=ctrl.unit;
  state.viz.unitFactor=ctrl.unitFactor;
  state.viz.useDen=ctrl.useDen;
  state.viz.mapScale=ctrl.mapScale==="intervals"?"intervals":"continuous";
  var maxVizIntervals=Math.max(2,(built.mapData||[]).length);
  state.viz.mapIntervals=Math.max(2,Math.min(maxVizIntervals,Number(ctrl.mapIntervals)||5));
  state.viz.numFilters=ctrl.numFilters;
  state.viz.denFilters=ctrl.denFilters;

  built=vizBuildComarcaShare(state.lastData,{
   periodCode:ctrl.periodCode,
   numFilters:ctrl.numFilters,
   denFilters:ctrl.denFilters,
   useDen:ctrl.useDen,
   unit:ctrl.unit,
   unitFactor:ctrl.unitFactor
  });
  state.viz._isPercent=!!built.isPercent;
  if(built.error){if(status)status.textContent=built.error;return}
  if(built.needsMetric){
   if(status)status.textContent=built.needDen
    ?"Completa les categories del denominador (o desactiva'l)."
    :"Tria les categories del numerador"+((built.metricDims&&built.metricDims.length>1)?" (totes les variables)":"")+".";
   var ch0=$("vizChart");if(ch0)ch0.innerHTML="";
   return;
  }
  var chart=$("vizChart");
  if(!chart){chart=document.createElement("div");chart.id="vizChart";panel.appendChild(chart)}
  var fresh=document.createElement("div");
  fresh.id="vizChart";fresh.className="visual";
  fresh.style.minHeight="520px";fresh.style.width="100%";
  if(chart.parentNode)chart.parentNode.replaceChild(fresh,chart);
  var oldLegend=$("vizCmapLegend");
  if(oldLegend)oldLegend.remove();
  var legendHost=document.createElement("div");
  legendHost.id="vizCmapLegend";
  legendHost.style.cssText="display:block;width:100%;";
  if(fresh.parentNode)fresh.parentNode.insertBefore(legendHost,fresh.nextSibling);

  state.viz._lastMetricTitle=built.metricTitle;
  state.viz._lastPeriodLabel=built.periodLabel;
  state.viz._lastUnitLabel=built.unitLabel||"";
  if(status){
   status.textContent=built.metricTitle+" · "+built.periodLabel+" · "+(built.unitLabel||"")+
    (built.skipped?" · "+built.skipped+" sense dades":"")+
    (ctrl.type==="cmap"?" · mapa "+(vizResolveMapBy(vizPeriodYear(built.periodLabel,built.periodCode),built.geoLevel)||built.geoLevel):"");
  }

  if(ctrl.type==="rank"||ctrl.type==="bar"){
   drawRankHtml(built.rankData,built.metricTitle+" · "+built.periodLabel,ctrl.palette,ctrl.type);
   return;
  }
  if(ctrl.type==="line"){
   drawLineHtml(built,ctrl.palette);
   return;
  }

  if(!built.supportsMap){
   if(status)status.textContent="Aquest nivell territorial ("+(built.geoLevel||"?")+") no té mapa coroplètic; usa ranking, barres o línies.";
   return;
  }
  var year=vizPeriodYear(built.periodLabel,built.periodCode);
  var mapBy=vizResolveMapBy(year,built.geoLevel);
  if(!mapBy){if(status)status.textContent="Error: mapa no disponible ("+(built.geoLevel||"com")+", any "+(year!=null?year:"?")+").";return}
  try{
   var mapFile=VISUAL_MAP_FILES[mapBy]||VISUAL_MAP_FILES.com;
   // Evita que Visual 1.4 falli si el setup carregat no inclou canvas.range.
   if(window.VisualJS&&VisualJS.setup){
    VisualJS.setup.canvas=VisualJS.setup.canvas||{};
    VisualJS.setup.canvas.range=VisualJS.setup.canvas.range||{cmap:0.05,rank:1.02,pyram:1.02};
   }
   if(VisualJS.setup&&VisualJS.setup.map){
    if(!VisualJS.setup.map[mapBy])VisualJS.setup.map[mapBy]={js:VISUAL_CDN+mapFile};
    VisualJS.setup.map[mapBy].js=VISUAL_CDN+mapFile;
    VisualJS.setup.map[mapBy].exists=function(){return vizMapReady(mapBy)};
   }
   if(VisualJS.setup&&VisualJS.setup.lib&&VisualJS.setup.lib.d3){
    VisualJS.setup.lib.d3.js=VISUAL_CDN+"lib/d3.v3.js";
    VisualJS.setup.lib.d3.exists=function(){return typeof d3==="object"};
   }
   if(VisualJS.setup&&VisualJS.setup.lib&&VisualJS.setup.lib.maps){
    VisualJS.setup.lib.maps.js=VISUAL_CDN+"maps/visual.maps.js";
    VisualJS.setup.lib.maps.exists=function(){return typeof VisualJS.func==="object"&&typeof VisualJS.func.colors==="function"};
   }
   if(VisualJS.setup&&VisualJS.setup.colors&&VisualJS.setup.colors.map){
    VisualJS.setup.colors.map.base=paletteBase(ctrl.palette);
   }
  }catch(e){}

  var groupedCmap=ctrl.mapScale==="intervals"?cmapGrouped(built,ctrl.palette,state.viz.mapIntervals||5):null;
  // Fem una còpia dels colors abans de cridar VisualJS: la llibreria pot modificar el payload.
  var legendColors=groupedCmap&&groupedCmap.grouped&&Array.isArray(groupedCmap.grouped.color)?groupedCmap.grouped.color.slice():[];
  function drawCmapLegend(){
   var root=$("vizCmapLegend");
   if(!root)return;
   root.innerHTML="";
   var box=document.createElement("div");
   box.className="viz-cmap-legend";
   box.style.cssText="margin:8px 12px 12px;font:12px Arial,sans-serif;color:#334155;";
   if(groupedCmap){
    var title=document.createElement("div");
    title.textContent="Intervals";
    title.style.cssText="font-weight:600;margin-bottom:5px;";
    box.appendChild(title);
    var row=document.createElement("div");
    row.style.cssText="display:flex;flex-wrap:wrap;gap:8px 14px;";
    groupedCmap.grouped.label.forEach(function(label,i){
     var item=document.createElement("span");
     item.style.cssText="display:inline-flex;align-items:center;gap:5px;";
     var sw=document.createElementNS("http://www.w3.org/2000/svg","svg");
     sw.setAttribute("width","18");sw.setAttribute("height","18");
     sw.setAttribute("viewBox","0 0 18 18");
     sw.style.cssText="display:block;width:18px;height:18px;flex:0 0 18px;";
     var rect=document.createElementNS("http://www.w3.org/2000/svg","rect");
     rect.setAttribute("x","1");rect.setAttribute("y","1");rect.setAttribute("width","16");rect.setAttribute("height","16");
     rect.setAttribute("fill",String(legendColors[i]||"#cccccc"));
     rect.setAttribute("stroke","#555");rect.setAttribute("stroke-width","1");
     sw.appendChild(rect);
     item.appendChild(sw);
     var tx=document.createElement("span");
     tx.textContent=label;
     item.appendChild(tx);
     row.appendChild(item);
    });
    box.appendChild(row);
   }else{
    var vals=(built.mapData||[]).map(function(d){return Number(d.val)}).filter(Number.isFinite);
    if(!vals.length)return;
    var min=Math.min.apply(null,vals),max=Math.max.apply(null,vals);
    var title=document.createElement("div");
    title.textContent="Escala";
    title.style.cssText="font-weight:600;margin-bottom:5px;";
    box.appendChild(title);
    var grad=document.createElement("div");
    grad.style.cssText="height:14px;width:min(520px,70vw);border:1px solid #ccc;background:linear-gradient(to right,"+paletteDiscrete(ctrl.palette,5).join(",")+");";
    box.appendChild(grad);
    var labels=document.createElement("div");
    labels.style.cssText="display:flex;justify-content:space-between;width:min(520px,70vw);";
    var a=document.createElement("span"),b=document.createElement("span");
    a.textContent=Number(min).toLocaleString("ca-ES",{maximumFractionDigits:built.unitFactor===1?2:1})+(built.unitSymbol||"");
    b.textContent=Number(max).toLocaleString("ca-ES",{maximumFractionDigits:built.unitFactor===1?2:1})+(built.unitSymbol||"");
    labels.appendChild(a);labels.appendChild(b);box.appendChild(labels);
   }
   root.appendChild(box);
  }
  var payload={
   id:"vizChart",lang:"ca",
   title:built.metricTitle,
   geo:"Catalunya",
   time:String(built.periodLabel||""),
   footer:[vizTableTitle(),"Idescat Visual"],
   dec:built.unitFactor===1?2:1,
   unit:{symbol:built.unitSymbol||"",position:"end"},
   legend:false,type:"cmap",by:mapBy,fixed:[920,720],
   data:built.mapData.map(function(d){return{id:d.id,val:d.val}})
  };
  if(groupedCmap){payload.data=groupedCmap.data;payload.grouped=groupedCmap.grouped;payload.range=groupedCmap.range;}
  payload.callback=function(){drawCmapLegend()};
  setTimeout(function(){drawCmapLegend()},100);
  setTimeout(function(){drawCmapLegend()},500);
  try{
   // VisualJS 1.4 genera per defecte un degradat que parteix d'una lluminositat
   // del 97%, fet que deixa el primer color gairebé blanc. Per als mapes
   // continus li proporcionem explícitament tota l'escala de colors.
   if(window.VisualJS&&typeof VisualJS.func.colors==="function"){
    if(!VisualJS.__tpOriginalColors)VisualJS.__tpOriginalColors=VisualJS.func.colors;
    VisualJS.func.colors=function(cHexa,rang,atribut,clas,custcolors,id){
     if(Array.isArray(custcolors)&&custcolors.length){
      return VisualJS.__tpOriginalColors(cHexa,rang,atribut,clas,custcolors,id);
     }
     var n=Math.max(2,Number(rang)+1);
     var hexes=paletteDiscrete(ctrl.palette,n);
     VisualJS.__tpOriginalColors(cHexa,rang,atribut,clas,hexes,id);
     return hexes.map(function(h){
      var m=String(h).replace("#","");
      return {
       r:parseInt(m.slice(0,2),16),
       g:parseInt(m.slice(2,4),16),
       b:parseInt(m.slice(4,6),16)
      };
     });
    };
   }
   if(window.VisualJS&&VisualJS.container)delete VisualJS.container.vizChart;
   if(window.VisualJS)VisualJS.show=true;
   if(typeof visual==="function")visual(payload);
   else if(window.VisualJS&&typeof VisualJS.load==="function")VisualJS.load(payload);
   else throw new Error("Visual no disponible");
  }catch(e){
   if(status)status.textContent="Error en dibuixar: "+(e&&e.message?e.message:String(e));
   console.error(e,payload);
  }

 }

 function bindControls(){
  var typeEl=$("vizType");
  if(typeEl)typeEl.onchange=function(){
   state.viz.type=typeEl.value;
   renderVizPanel();
  };
  ["vizPeriod","vizUnit"].forEach(function(id){
   var el=$(id);if(el)el.onchange=function(){redraw()};
  });
  var paletteEl=$("vizPalette");
  if(paletteEl){
   paletteEl.onchange=function(){redraw()};
   var picker=paletteEl.parentNode&&paletteEl.parentNode.querySelector(".viz-palette-picker");
   if(picker){
    var current=picker.querySelector(".viz-palette-current");
    var menu=picker.querySelector(".viz-palette-menu");
    if(current&&menu){
     current.onclick=function(e){
      e.preventDefault();
      menu.style.display=menu.style.display==="block"?"none":"block";
     };
     [].slice.call(menu.querySelectorAll("[data-palette]")).forEach(function(btn){
      btn.onclick=function(e){
       e.preventDefault();
       paletteEl.value=btn.getAttribute("data-palette");
       var pk=paletteEl.value;
       var grad=picker.querySelector(".viz-palette-current-grad");
       var cur=picker.querySelector(".viz-palette-current");
       if(grad)grad.style.background="linear-gradient(to right,"+paletteDiscrete(pk,5).join(",")+")";
       if(cur)cur.title=({blues:"Blaus",greens:"Verds",oranges:"Taronges",purples:"Liles",reds:"Vermells"})[pk]||"Blaus";
       menu.style.display="none";
       redraw();
      };
     });
    }
   }
  }
  var intervalsEl=$("vizIntervals");
  if(intervalsEl){
   var applyIntervals=function(){
    var max=Number(intervalsEl.max)||Number.MAX_SAFE_INTEGER;
    var n=Number(intervalsEl.value);
    if(!Number.isFinite(n))n=5;
    n=Math.max(2,Math.min(max,Math.trunc(n)));
    intervalsEl.value=String(n);
    state.viz.mapIntervals=n;
    redraw();
   };
   intervalsEl.onchange=applyIntervals;
   intervalsEl.oninput=function(){
    var max=Number(intervalsEl.max)||Number.MAX_SAFE_INTEGER;
    var n=Number(intervalsEl.value);
    if(Number.isFinite(n)){
     n=Math.max(2,Math.min(max,Math.trunc(n)));
     state.viz.mapIntervals=n;
    }
   };
  }
  var mapScaleEl=$("vizMapScale");
  if(mapScaleEl)mapScaleEl.onchange=function(){
   // El control d'Intervals només existeix en mode «Quantils».
   // Cal reconstruir el panell perquè aparegui/desaparegui.
   state.viz.mapScale=mapScaleEl.value==="intervals"?"intervals":"continuous";
   var iv=$("vizIntervals");
   if(iv){
    var n=Number(iv.value);
    if(Number.isFinite(n))state.viz.mapIntervals=Math.trunc(n);
   }
   renderVizPanel();
  };
  (built.metricDims||[]).forEach(function(d){
   var n=$("vizNum_"+d.id),dn=$("vizDen_"+d.id);
   if(n)n.onchange=function(){redraw()};
   if(dn)dn.onchange=function(){
    // El desplegable d'Unitats depèn que el denominador estigui complet.
    // Per tant, quan canvia el denominador cal reconstruir els controls.
    var ctrl=readControls();
    state.viz.numFilters=ctrl.numFilters;
    state.viz.denFilters=ctrl.denFilters;
    state.viz.useDen=ctrl.useDen;
    state.viz.unit=ctrl.unit;
    state.viz.unitFactor=ctrl.unitFactor;
    state.viz.mapScale=ctrl.mapScale;
    state.viz.mapIntervals=ctrl.mapIntervals;
    renderVizPanel();
   };
  });
  var exp=$("vizExport");if(exp)exp.onclick=function(){exportChartImage()};
 }

 try{
  var yPref=vizPeriodYear(built.periodLabel,built.periodCode);
  var preferredMap=built.geoLevel==="at"?vizMapByForYearAt(yPref):vizMapByForYear(yPref);
  await Promise.race([
   ensureVisualLib(preferredMap),
   new Promise(function(_,reject){
    setTimeout(function(){reject(new Error("Temps excedit carregant Visual d'Idescat."))},15000);
   })
  ]);
  var resolvedMap=vizResolveMapBy(yPref,built.geoLevel);
  if(!resolvedMap)throw new Error("Mapa no disponible per a "+(built.geoLevel||"com")+" ("+(yPref!=null?yPref:"any desconegut")+").");
 }catch(e){
  if(status)status.textContent="No s'ha pogut carregar Visual (Idescat): "+(e&&e.message?e.message:e);
  return;
 }
 bindControls();
 redraw();
}


/* =====================================================
   RESULTATS
   ===================================================== */

function resultRows(ds) {
  const ids =
    ds.id || [];

  const sizes =
    ds.size || [];

  const dims =
    ids.map(id => ({
      id,
      label:
        ds.dimension[id]?.label ||
        id,
      cats:
        jsonstatCategories(
          ds,
          id
        )
    }));

  /*
   * JSON-stat pot representar "value" com:
   *   [12, 15, 20, ...] o com un objecte sparse:
   *   {"0": 12, "1": 15, "7": 20}
   * Normalitzem els dos casos.
   */

  const values =
    ds.value ?? [];

  function getValue(flat) {
    if (
      Array.isArray(values)
    ) {
      return values[flat];
    }

    if (
      values &&
      typeof values === 'object'
    ) {
      return values[String(flat)];
    }

    return undefined;
  }

  /*
   * Nombre total de cel·les.
   *
   * No podem utilitzar values.length perquè
   * en un JSON-stat sparse pot ser un objecte.
   */

  const totalCells =
    sizes.reduce(
      (a, b) => a * b,
      1
    );

  const rows = [];

  /*
   * Important:
   *
   * Recorrem totes les posicions del producte
   * cartesià definit per "size", no només les
   * posicions que tinguin un valor explícit.
   *
   * Això conserva també les cel·les amb valor null.
   */

  for (
    let flat = 0;
    flat < totalCells;
    flat++
  ) {
    let rem = flat;

    const row = {};

    for (
      let j = ids.length - 1;
      j >= 0;
      j--
    ) {
      const size =
        Number(
          sizes[j] || 0
        );

      if (!size) {
        continue;
      }

      const idx =
        rem % size;

      rem =
        Math.floor(
          rem / size
        );

      const cats =
        dims[j].cats;

      /*
       * Busquem la categoria per la seva
       * posició JSON-stat original.
       *
       * Això és important quan category.index
       * no coincideix simplement amb la posició
       * de l'array resultant.
       */

      const c =
        cats.find(
          x => x.index === idx
        );

      row[ids[j]] = {
        code:
          c?.code ?? '',
        label:
          c?.label ?? ''
      };
    }

    row.value =
      getValue(flat);

    rows.push(row);
  }
              
  return {
    ids,
    dims,
    rows:
      sortRowsByJsonStatIndex(
        rows,
        dims
      )
  };
}

function renderResults(ds) {
  const {
    ids,
    dims,
    rows
  } = resultRows(ds);

  renderTemporalOrderControl(ds);

  state.pivot.rows = [];
  state.pivot.columns = [];

  const start =
    (state.page - 1) *
    state.pageSize;

  const end =
    Math.min(
      start + state.pageSize,
      rows.length
    );

  const pageRows =
    rows.slice(
      start,
      end
    );

  const headers =
    dims
      .flatMap(
        d => [
          `${d.id}_Codi`,
          `${d.id}_Etiqueta`
        ]
      )
      .concat('Valor');

  let html =
    `<div class="result-meta">${rows.length.toLocaleString('ca-ES')} files · mostrant ${rows.length ? start + 1 : 0}–${end}</div><div class="table-wrap"><table class="data-table"><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>`;

  for (
    const row of pageRows
  ) {
    html += '<tr>';

    for (
      const d of dims
    ) {
      html +=
        `<td>${esc(row[d.id].code)}</td><td>${esc(row[d.id].label)}</td>`;
    }

    const v =
      row.value;

    html +=
      `<td class="num">${v === null || v === undefined ? '' : esc(formatValue(v, valueDecimals(ds, row)))}</td>`;

    html += '</tr>';
  }

  html +=
    '</tbody></table></div>';

  const pages =
    Math.max(
      1,
      Math.ceil(
        rows.length /
        state.pageSize
      )
    );

  html +=
    `<div class="pager"><button class="secondary" id="prevPage" ${state.page <= 1 ? 'disabled' : ''}>◀</button>
    <span>Pàgina ${state.page} / ${pages}</span>
    <button class="secondary" id="nextPage" ${state.page >= pages ? 'disabled' : ''}>▶</button>
    <select id="pageSize"><option ${state.pageSize === 50 ? 'selected' : ''}>50</option><option ${state.pageSize === 100 ? 'selected' : ''}>100</option><option ${state.pageSize === 250 ? 'selected' : ''}>250</option></select></div>`;

  $('results').innerHTML =
    html;

  $('prevPage').onclick =
    () => {
      state.page--;
      renderResults(ds);
    };

  $('nextPage').onclick =
    () => {
      state.page++;
      renderResults(ds);
    };

  $('pageSize').onchange =
    e => {
      state.pageSize =
        +e.target.value;

      state.page = 1;

      renderResults(ds);
    };

  renderPivotBuilder();
}

function valueDecimals(ds, row) {
  /*
   * Idescat pot exposar la precisió JSON-stat a "unit"
   * en diferents nivells de la resposta. No assumim que
   * sempre sigui ds.unit.
   */
  const candidates = [];

  function collect(value, seen = new Set()) {
    if (
      !value ||
      typeof value !== 'object' ||
      seen.has(value)
    ) {
      return;
    }

    seen.add(value);

    if (Array.isArray(value)) {
      for (const item of value) {
        collect(item, seen);
      }
      return;
    }

    for (const [key, val] of Object.entries(value)) {
      if (
        String(key).toLowerCase() === 'unit' &&
        val &&
        typeof val === 'object'
      ) {
        candidates.push(val);
      }

      collect(val, seen);
    }
  }

  collect(ds);

  /*
   * Extreu totes les precisions decimals que trobem
   * dins de les definicions de unitat.
   */
  const decimalDefinitions = [];

  for (const unit of candidates) {
    const entries =
      Array.isArray(unit)
        ? unit.map((metadata, index) => [
            String(index),
            metadata
          ])
        : Object.entries(unit);

    for (const [code, metadata] of entries) {
      const decimals =
        Number(metadata?.decimals);

      if (
        Number.isInteger(decimals) &&
        decimals >= 0
      ) {
        decimalDefinitions.push({
          code: String(code),
          decimals
        });
      }
    }
  }

  if (!decimalDefinitions.length) {
    return null;
  }

  /*
   * Si la unitat forma part de les dimensions de la fila,
   * prioritzem la definició que coincideix amb el seu codi.
   */
  for (const definition of decimalDefinitions) {
    if (
      Object.values(row || {}).some(
        x =>
          x &&
          typeof x === 'object' &&
          String(x.code) === definition.code
      )
    ) {
      return definition.decimals;
    }
  }

  /*
   * En el cas habitual d'una única unitat, aquesta precisió
   * és aplicable a totes les cel·les de la resposta.
   */
  const uniqueDecimals =
    [...new Set(
      decimalDefinitions.map(
        x => x.decimals
      )
    )];

  if (uniqueDecimals.length === 1) {
    return uniqueDecimals[0];
  }

  return null;
}

function formatValue(v, decimals = null) {
  if (
    v === null ||
    v === undefined ||
    v === ''
  ) {
    return v;
  }

  /*
   * JSON-stat normalment retorna números, però acceptem
   * també valors numèrics en forma de text.
   */
  const number =
    typeof v === 'number'
      ? v
      : (
          typeof v === 'string' &&
          v.trim() !== '' &&
          Number.isFinite(Number(v))
        )
        ? Number(v)
        : null;

  if (number === null || !Number.isFinite(number)) {
    return v;
  }

  return number.toLocaleString(
    'ca-ES',
    {
      maximumFractionDigits:
        decimals === null ? 20 : decimals,
      minimumFractionDigits:
        decimals === null ? 0 : decimals
    }
  );
}


/* =====================================================
   CONSTRUCTOR DE TAULES
   ===================================================== */

function findIndicatorLabels(obj) {
  const found = [];

  function walk(value, seen) {
    if (!value || typeof value !== 'object' || seen.has(value)) {
      return;
    }

    seen.add(value);

    if (Array.isArray(value)) {
      for (const item of value) {
        walk(item, seen);
      }
      return;
    }

    for (const [key, val] of Object.entries(value)) {
      const normalizedKey =
        String(key).replace(/[^a-z0-9]/gi, '').toLowerCase();

      if (
        normalizedKey === 'indicatoretiqueta' &&
        val !== null &&
        val !== undefined &&
        String(val).trim()
      ) {
        found.push(String(val).trim());
      }

      /*
       * En algunes respostes d'Idescat, INDICATOR_Etiqueta
       * pot estar dins de "metric" o d'una altra branca
       * de les metadades, no necessàriament dins de
       * dimension.metric.category.label.
       */
      walk(val, seen);
    }
  }

  walk(obj, new Set());

  return [...new Set(found)];
}

function pivotTableTitle() {
  const base =
    state.metadata?.label || '';

  const labels = [];

  /*
   * A les taules que tenen indicador, Idescat pot
   * retornar-lo com una dimensió especial de primer
   * nivell:
   *
   *   "INDICATOR": {
   *     "category": {
   *       "index": ["POP_Y_GE10"],
   *       "label": {
   *         "POP_Y_GE10": "població de 10 anys o més"
   *       }
   *     }
   *   }
   *
   * No forma part de ds.id, per tant no es pot
   * recuperar amb dimensions() ni amb resultRows().
   * El busquem explícitament a metadata i a les dades.
   */
  for (const ds of [
    state.metadata,
    state.lastData
  ].filter(Boolean)) {
    const indicator =
      ds?.INDICATOR ??
      ds?.dimension?.INDICATOR ??
      ds?.extension?.INDICATOR;

    const category =
      indicator?.category;

    if (!category) {
      continue;
    }

    const index =
      Array.isArray(category.index)
        ? category.index
        : category.index &&
          typeof category.index === 'object'
          ? Object.keys(category.index).sort(
              (a, b) =>
                Number(category.index[a]) -
                Number(category.index[b])
            )
          : [];

    const labelMap =
      category.label &&
      typeof category.label === 'object'
        ? category.label
        : {};

    for (const code of index) {
      const label =
        labelMap[String(code)];

      if (
        label !== undefined &&
        label !== null &&
        String(label).trim()
      ) {
        labels.push(
          String(label).trim()
        );
      }
    }
  }

  const indicators =
    [...new Set(labels)];

  if (!indicators.length) {
    return base;
  }

  return (
    base.trim() +
    '. ' +
    indicators
      .map(label => capitalizeFirst(label).trim())
      .join('. ')
  );
}
function pivotDimensionLabel(dim) {
  return capitalizeFirst(
    dim?.label || dim?.id || ''
  );
}

function pivotDimensionById(dims, id) {
  return dims.find(d => d.id === id);
}

function isConceptDimension(dim) {
  return String(dim?.label || '').trim().toLowerCase() === 'concepte';
}

function isSingleValueDimension(dim) {
  const categories =
    dim?.categories ??
    dim?.cats;
  return (
    Array.isArray(categories) &&
    categories.length === 1
  );
}

function pivotAvailableDimensions(dims) {
  const used = new Set([
    ...state.pivot.rows,
    ...state.pivot.columns
  ]);

  return dims.filter(
    d =>
      !isSingleValueDimension(d) &&
      !used.has(d.id)
  );
}

function pivotMoveDimension(id, target) {
  state.pivot.rows =
    state.pivot.rows.filter(
      x => x !== id
    );

  state.pivot.columns =
    state.pivot.columns.filter(
      x => x !== id
    );

  if (target === 'rows') {
    state.pivot.rows.push(id);
  }

  if (target === 'columns') {
    state.pivot.columns.push(id);
  }

  renderPivotBuilder();
}

function pivotRemoveDimension(id) {
  state.pivot.rows =
    state.pivot.rows.filter(
      x => x !== id
    );

  state.pivot.columns =
    state.pivot.columns.filter(
      x => x !== id
    );

  renderPivotBuilder();
}

function pivotDragStart(event, id) {
  event.dataTransfer.setData(
    'text/plain',
    id
  );

  event.dataTransfer.effectAllowed =
    'move';
}

function pivotAllowDrop(event) {
  event.preventDefault();
  event.dataTransfer.dropEffect =
    'move';
}

function pivotDrop(event, target) {
  event.preventDefault();

  const id =
    event.dataTransfer.getData(
      'text/plain'
    );

  if (!id) return;

  pivotMoveDimension(
    id,
    target
  );
}

function pivotDropOnItem(
  event,
  target,
  targetId
) {
  event.preventDefault();
  event.stopPropagation();

  const id =
    event.dataTransfer.getData(
      'text/plain'
    );

  if (
    !id ||
    id === targetId
  ) {
    return;
  }

  state.pivot.rows =
    state.pivot.rows.filter(
      x => x !== id
    );

  state.pivot.columns =
    state.pivot.columns.filter(
      x => x !== id
    );

  const targetList =
    target === 'rows'
      ? state.pivot.rows
      : state.pivot.columns;

  const index =
    targetList.indexOf(
      targetId
    );

  targetList.splice(
    index < 0
      ? targetList.length
      : index,
    0,
    id
  );

  renderPivotBuilder();
}

function pivotZoneHtml(
  title,
  zone,
  ids,
  dims
) {
  const items =
    ids
      .map(id => {
        const dim =
          pivotDimensionById(
            dims,
            id
          );

        return `
          <div
            class="pivot-dimension"
            draggable="true"
            data-pivot-id="${esc(id)}"
            ondragstart="pivotDragStart(event,'${esc(id)}')"
            ondragover="pivotAllowDrop(event)"
            ondrop="pivotDropOnItem(event,'${zone}','${esc(id)}')"
          >
            <span class="pivot-drag">☷</span>
            <span>${esc(
              pivotDimensionLabel(dim)
            )}</span>
            <button
              type="button"
              class="pivot-remove"
              onclick="pivotRemoveDimension('${esc(id)}')"
              title="Treure"
            >×</button>
          </div>
        `;
      })
      .join('');

  return `
    <div class="pivot-zone">
      <div class="pivot-zone-title">
        ${esc(title)}
      </div>

      <div
        class="pivot-dropzone ${ids.length ? 'has-items' : ''}"
        data-pivot-zone="${zone}"
        ondragover="pivotAllowDrop(event)"
        ondrop="pivotDrop(event,'${zone}')"
      >
        ${
          items ||
          `<span class="pivot-placeholder">
            Arrossega variables aquí
          </span>`
        }
      </div>
    </div>
  `;
}

function renderPivotBuilder() {
  const builder =
    $('pivotBuilder');

  if (!state.lastData) {
    builder.innerHTML =
      '<div class="empty">Primer fes una consulta.</div>';

    return;
  }

  const {
    dims,
    rows
  } =
    resultRows(
      state.lastData
    );

  /*
   * CONCEPT és una dimensió com qualsevol altra quan
   * forma part de ds.id. Això és especialment important
   * quan category.index conté més d'un concepte: no podem
   * descartar-la perquè això faria que els valors dels
   * diferents conceptes es col·lapsessin en una mateixa
   * cel·la del constructor.
   *
   * Les dimensions d'una sola categoria continuen sense
   * ser variables pivotables.
   */
  const pivotDims =
    dims.filter(
      d => !isSingleValueDimension(d)
    );

  const assignablePivotDims =
    pivotDims;

  const effectivePivotDims =
    assignablePivotDims;

  const available =
    pivotAvailableDimensions(
      pivotDims
    );

  const availableHtml =
    available.length
      ? available
          .map(
            d => `
              <div
                class="pivot-dimension available"
                draggable="true"
                data-pivot-id="${esc(d.id)}"
                ondragstart="pivotDragStart(event,'${esc(d.id)}')"
              >
                <span class="pivot-drag">☷</span>
                <span>${esc(
                  pivotDimensionLabel(d)
                )}</span>
              </div>
            `
          )
          .join('')
      : `
          <span class="pivot-placeholder">
            Totes les variables estan assignades.
          </span>
        `;

  const rowsValid =
    state.pivot.rows.length > 0;

  const columnsValid =
    state.pivot.columns.length > 0;

  /*
   * Amb una sola variable pivotable no cal exigir
   * que hi hagi variables als dos eixos. L'altre eix
   * representa implícitament un únic valor.
   */
  const onePivotDimension =
    effectivePivotDims.length === 1;

  const axesValid =
    onePivotDimension
      ? rowsValid || columnsValid
      : rowsValid && columnsValid;

  const assignedPivotDims =
    new Set([
      ...state.pivot.rows,
      ...state.pivot.columns
    ]);

  const allAssigned =
    assignedPivotDims.size ===
      effectivePivotDims.length &&
    effectivePivotDims.every(
      d => assignedPivotDims.has(d.id)
    );

  builder.innerHTML = `
    <div class="pivot-intro">
      <strong>Constructor de taula</strong>
      <span>
        Arrossega cada variable a Files o Columnes.
        Pots canviar-ne l'ordre.
      </span>
    </div>

    <div class="pivot-layout">

      <div class="pivot-panel">
        <div class="pivot-panel-title">
          Variables disponibles
        </div>

        <div class="pivot-available">
          ${availableHtml}
        </div>
      </div>

      <div class="pivot-panel">
        ${pivotZoneHtml(
          'Files',
          'rows',
          state.pivot.rows,
          dims
        )}
      </div>

      <div class="pivot-panel">
        ${pivotZoneHtml(
          'Columnes',
          'columns',
          state.pivot.columns,
          dims
        )}
      </div>

    </div>

    <div class="pivot-actions">

      <button
        id="pivotBuild"
        class="primary"
        ${
          allAssigned &&
          axesValid
            ? ''
            : 'disabled'
        }
      >
        Genera la taula
      </button>

      <button
        id="pivotReset"
        class="secondary"
      >
        Restableix
      </button>

      <span class="pivot-help">
        ${
          !allAssigned
            ? 'Assigna totes les variables a Files o Columnes.'
            : !axesValid
            ? onePivotDimension
              ? 'Mou la variable a Files o a Columnes.'
              : 'Cal tenir almenys una variable a Files i una a Columnes.'
            : onePivotDimension
            ? 'Configuració correcta. L’altre eix tindrà un únic valor.'
            : 'Configuració correcta.'
        }
      </span>

    </div>

    <div id="pivotResult"></div>
  `;

  $('pivotBuild').onclick =
    () => renderPivotTable();

  $('pivotReset').onclick =
    () => {
      state.pivot.rows = [];
      state.pivot.columns = [];

      renderPivotBuilder();
    };
}

function pivotKey(
  row,
  ids
) {
  return ids
    .map(
      id =>
        row[id]?.code ?? ''
    )
    .join('¦');
}

function pivotLabel(
  row,
  ids
) {
  return ids
    .map(
      id =>
        capitalizeFirst(
          row[id]?.label ?? ''
        )
    )
    .join(' · ');
}

/*
 * Retorna les combinacions existents
 * per a un conjunt de dimensions.
 *
 * La diferència respecte de la versió anterior
 * és que ara també ordenem les categories segons
 * l'ordre propi de cada dimensió.
 *
 * Això és important perquè les capçaleres
 * jeràrquiques quedin agrupades correctament.
 */
function pivotCombinationMap(
  rows,
  ids,
  dimsOverride = null
) {
  const map =
    new Map();

  for (
    const row of rows
  ) {
    const key =
      pivotKey(
        row,
        ids
      );

    if (!map.has(key)) {
      map.set(
        key,
        {
          key,
          label:
            pivotLabel(
              row,
              ids
            ),
          row
        }
      );
    }
  }

  const dims =
    dimsOverride ||
    resultRows(
      state.lastData
    ).dims;

  const result =
    [...map.values()];

  /*
   * Preparem la posició de cada categoria
   * dins de cada dimensió.
   */
  const ranks =
    new Map();

  for (
    const id of ids
  ) {
    const dim =
      pivotDimensionById(
        dims,
        id
      );

    if (!dim) continue;

    const categories =
      (dim.categories ?? dim.cats ?? []).slice().sort((a, b) => {
        if (isTemporalDimension(dim)) {
          const ar = temporalCodeRank(a.code), br = temporalCodeRank(b.code);
          if (ar != null && br != null && ar !== br) return temporalSortDescending() ? br - ar : ar - br;
        }
        return Number(a.index) - Number(b.index);
      });

    const rank =
      new Map();

    categories.forEach(
      (cat, index) => {
        rank.set(
          String(cat.code),
          index
        );
      }
    );

    ranks.set(
      id,
      rank
    );
  }

  return result.sort(
    (a, b) => {
      for (
        const id of ids
      ) {
        const ac =
          String(
            a.row[id]?.code ?? ''
          );

        const bc =
          String(
            b.row[id]?.code ?? ''
          );

        const rank =
          ranks.get(id);

        const ar =
          rank?.has(ac)
            ? rank.get(ac)
            : Number.MAX_SAFE_INTEGER;

        const br =
          rank?.has(bc)
            ? rank.get(bc)
            : Number.MAX_SAFE_INTEGER;

        if (ar !== br) {
          return ar - br;
        }

        if (ac !== bc) {
          return ac.localeCompare(
            bc,
            'ca',
            {
              numeric: true
            }
          );
        }
      }

      return 0;
    }
  );
}

/*
 * Calcula quantes columnes consecutives
 * ocupa cada categoria d'una dimensió.
 *
 * Exemple:
 *
 * Sexe:
 *   Home  -> 3
 *   Dona  -> 3
 *   Total -> 3
 *
 * si la dimensió següent té 3 categories.
 */
function pivotColumnGroups(
  combinations,
  ids,
  level
) {
  const groups = [];

  if (
    !combinations.length ||
    level >= ids.length
  ) {
    return groups;
  }

  let start = 0;

  while (
    start <
    combinations.length
  ) {
    const code =
      String(
        combinations[start].row[
          ids[level]
        ]?.code ?? ''
      );

    let end =
      start + 1;

    while (
      end <
      combinations.length &&
      String(
        combinations[end].row[
          ids[level]
        ]?.code ?? ''
      ) === code
    ) {
      end++;
    }

    groups.push({
      code,
      label:
        capitalizeFirst(
          combinations[start].row[
            ids[level]
          ]?.label ?? ''
        ),
      start,
      span:
        end - start
    });

    start = end;
  }

  return groups;
}

function buildPivotColumnHeaderHtml(
  rowIds,
  columnIds,
  rowCombinations,
  columnCombinations,
  dims
) {
  let html = '';

  if (!columnIds.length) {
    html += '<tr>';

    for (const id of rowIds) {
      html += '<th class="pivot-row-header">' +
        esc(
          pivotDimensionLabel(
            pivotDimensionById(
              dims,
              id
            )
          )
        ) +
        '</th>';
    }

    html += '<th class="pivot-value-header">Valor</th>';
    html += '</tr>';

    return html;
  }

  for (
    let level = 0;
    level < columnIds.length;
    level++
  ) {
    html += '<tr>';

    if (level === 0) {
      for (
        const id of rowIds
      ) {
        html += `
          <th
            class="pivot-row-header"
            rowspan="${columnIds.length}"
          >
            ${esc(
              pivotDimensionLabel(
                pivotDimensionById(
                  dims,
                  id
                )
              )
            )}
          </th>
        `;
      }
    }

    const groups =
      pivotColumnGroups(
        columnCombinations,
        columnIds,
        level
      );

    for (
      const group of groups
    ) {
      html += `
        <th
          class="pivot-value-header pivot-header-level-${level}"
          colspan="${group.span}"
        >
          ${esc(group.label)}
        </th>
      `;
    }

    html += '</tr>';
  }

  return html;
}

/*
 * Calcula el rowspan d'una categoria
 * de les files.
 *
 * Exemple:
 *
 * Home
 *   Espanyola
 *   Estrangera
 *   Total
 *
 * "Home" tindrà rowspan="3".
 */
function pivotRowSpan(
  combinations,
  ids,
  rowIndex,
  level
) {
  if (
    !ids.length ||
    level >= ids.length
  ) {
    return 1;
  }

  const current =
    combinations[rowIndex];

  const code =
    String(
      current?.row[
        ids[level]
      ]?.code ?? ''
    );

  /*
   * Només agrupem les files que tenen
   * els mateixos valors en tots els nivells
   * anteriors.
   */
  function samePrefix(index) {
    for (
      let i = 0;
      i <= level;
      i++
    ) {
      const a =
        String(
          combinations[index]?.row[
            ids[i]
          ]?.code ?? ''
        );

      const b =
        String(
          current?.row[
            ids[i]
          ]?.code ?? ''
        );

      if (a !== b) {
        return false;
      }
    }

    return true;
  }

  /*
   * Si no és el primer element del grup,
   * aquest <td> no s'ha de generar.
   */
  if (
    rowIndex > 0 &&
    samePrefix(rowIndex - 1)
  ) {
    return 0;
  }

  let span = 1;

  while (
    rowIndex + span <
      combinations.length &&
    samePrefix(
      rowIndex + span
    )
  ) {
    span++;
  }

  return span;
}

/*
 * Genera les cel·les jeràrquiques de Files
 * per a una fila concreta.
 */
function buildPivotRowHeaderHtml(
  combinations,
  rowIds,
  rowIndex
) {
  let html = '';

  for (
    let level = 0;
    level < rowIds.length;
    level++
  ) {
    const span =
      pivotRowSpan(
        combinations,
        rowIds,
        rowIndex,
        level
      );

    if (span === 0) {
      continue;
    }

    const id =
      rowIds[level];

    const label =
      capitalizeFirst(
        combinations[rowIndex]
          ?.row[id]
          ?.label ?? ''
      );

    html += `
      <td
        class="pivot-label pivot-row-header pivot-row-level-${level}"
        rowspan="${span}"
      >
        ${esc(label)}
      </td>
    `;
  }

  return html;
}


function selectedSingleCategoryLabels() {
  /*
   * IMPORTANT:
   * state.lastData és la resposta ja filtrada de l'API.
   * Per saber si una dimensió tenia realment diverses
   * categories possibles, consultem state.metadata.
   */
  const dims =
    dimensions(
      state.metadata || {}
    );

  return dims
    .filter(
      d =>
        !isConceptDimension(d)
    )
    .map(d => {
      const categories =
        d.categories ?? [];

      const selected =
        state.filters.get(d.id);

      /*
       * Només mostrem dimensions que tenien diverses
       * categories possibles i de les quals l'usuari
       * n'ha seleccionat exactament una.
       */
      if (
        categories.length <= 1 ||
        !(selected instanceof Set) ||
        selected.size !== 1
      ) {
        return null;
      }

      const code =
        [...selected][0];

      const category =
        categories.find(
          c =>
            String(c.code) ===
            String(code)
        );

      return capitalizeFirst(
        category?.label ??
        String(code)
      );
    })
    .filter(Boolean);
}

/*
 * Retorna l'etiqueta del CONCEPTE de la resposta.
 *
 * El concepte és una dimensió especial que no participa
 * en la construcció de la taula dinàmica, però la seva
 * categoria descriu què mesura la taula (p. ex.
 * "Durada mitjana diària per persona (minuts)").
 */
function pivotConceptLabel(dims) {
  /*
   * Idescat pot retornar el CONCEPT com una
   * metadada especial de primer nivell, fora de
   * ds.id / ds.dimension.
   *
   * Exemple:
   *
   * "CONCEPT": {
   *   "category": {
   *     "index": ["TIME_SP"],
   *     "label": {
   *       "TIME_SP":
   *         "durada mitjana diària per persona (minuts)"
   *     }
   *   },
   *   "label": "concepte"
   * }
   *
   * Aquesta és la mateixa etiqueta que apareix
   * a la pestanya Dades com CONCEPT_Etiqueta.
   */

  for (const ds of [
    state.metadata,
    state.lastData
  ].filter(Boolean)) {
    const concept =
      ds?.CONCEPT ??
      ds?.concept ??
      ds?.dimension?.CONCEPT ??
      ds?.extension?.CONCEPT;

    const category =
      concept?.category;

    if (!category) {
      continue;
    }

    const index =
      Array.isArray(category.index)
        ? category.index
        : category.index &&
          typeof category.index === 'object'
          ? Object.keys(category.index).sort(
              (a, b) =>
                Number(category.index[a]) -
                Number(category.index[b])
            )
          : [];

    const labelMap =
      category.label &&
      typeof category.label === 'object'
        ? category.label
        : {};

    const labels = index
      .map(code => labelMap[String(code)])
      .filter(
        label =>
          label !== undefined &&
          label !== null &&
          String(label).trim()
      )
      .map(label => capitalizeFirst(String(label).trim()));

    if (labels.length) {
      /*
       * Si CONCEPT té diverses categories i encara no
       * participa com a dimensió JSON-stat, no en mostrem
       * només la primera: totes formen part de la definició
       * de la resposta.
       */
      return [...new Set(labels)].join('. ');
    }
  }

  /*
   * Compatibilitat amb respostes en què CONCEPT sí
   * que forma part de les dimensions JSON-stat.
   */
  const conceptDim =
    dims.find(
      d => isConceptDimension(d)
    );

  if (!conceptDim) {
    return '';
  }

  const categories =
    conceptDim.categories ?? [];

  if (categories.length !== 1) {
    return '';
  }

  return capitalizeFirst(
    categories[0]?.label ??
    categories[0]?.code ??
    ''
  ).trim();
}

/*
 * Indica si l'usuari ha seleccionat més d'una categoria
 * en alguna variable que no sigui el CONCEPTE.
 */
function hasMultipleSelectedCategories() {
  const dims =
    dimensions(
      state.metadata || {}
    );

  return dims.some(d => {
    if (isConceptDimension(d)) {
      return false;
    }

    const selected =
      state.filters.get(d.id);

    return (
      selected instanceof Set &&
      selected.size > 1
    );
  });
}

function renderPivotTable() {
  const result =
    $('pivotResult');

  if (!state.lastData) {
    return;
  }

  const {
    dims,
    rows
  } =
    resultRows(
      state.lastData
    );

  /*
   * CONCEPT també és una dimensió pivotable quan té
   * diverses categories. Excloure-la aquí faria que
   * múltiples conceptes acabessin sobrescrivint-se
   * en el mateix mapa de valors.
   */
  const pivotDims =
    dims.filter(
      d =>
        !isSingleValueDimension(d)
    );

  const effectivePivotDims =
    pivotDims;

  const rowIds =
    state.pivot.rows;

  const columnIds =
    state.pivot.columns;

  if (
    !rowIds.length &&
    !columnIds.length
  ) {
    result.innerHTML =
      '<div class="error">Cal assignar almenys una variable a Files o Columnes.</div>';

    return;
  }

  const allIds =
    [
      ...rowIds,
      ...columnIds
    ];

  if (
    allIds.length !==
    new Set(allIds).size
  ) {
    result.innerHTML =
      '<div class="error">Una variable només pot aparèixer una vegada.</div>';

    return;
  }

  if (
    allIds.length !==
    effectivePivotDims.length
  ) {
    result.innerHTML =
      '<div class="error">No totes les dimensions estan assignades.</div>';

    return;
  }

  const rowCombinations =
    pivotCombinationMap(
      rows,
      rowIds,
      dims
    );

  const columnCombinations =
    pivotCombinationMap(
      rows,
      columnIds,
      dims
    );

  /*
   * Mapa de valors:
   *
   * fila × columna
   */
  const values =
    new Map();

  const valueDecimalsMap =
    new Map();

  for (
    const row of rows
  ) {
    const rKey =
      pivotKey(
        row,
        rowIds
      );
    const cKey =
      pivotKey(
        row,
        columnIds
      );

    const key =
      `${rKey}§${cKey}`;

    values.set(
      key,
      row.value
    );

    valueDecimalsMap.set(
      key,
      valueDecimals(state.lastData, row)
    );
  }

  /*
   * Construïm les diverses files de
   * capçalera de Columnes.
   */
  const columnHeaders =
    buildPivotColumnHeaderHtml(
      rowIds,
      columnIds,
      rowCombinations,
      columnCombinations,
      dims
    );

  const singleCategoryLabels =
    selectedSingleCategoryLabels();

  const showConceptSubtitle =
    hasMultipleSelectedCategories();

  const conceptLabel =
    showConceptSubtitle
      ? pivotConceptLabel(dims)
      : '';

  let html = `
    <div class="pivot-table-title">
      ${esc(
        pivotTableTitle()
      )}
    </div>

    ${
      singleCategoryLabels.length
        ? `<div class="pivot-table-subtitle">${esc(singleCategoryLabels.join('. '))}</div>`
        : ''
    }

    ${
      conceptLabel
        ? `<div class="pivot-table-subtitle">${esc(conceptLabel)}</div>`
        : ''
    }

    <div class="pivot-result-meta">
      ${rowCombinations.length.toLocaleString('ca-ES')}
      files ·
      ${columnCombinations.length.toLocaleString('ca-ES')}
      columnes
    </div>

    <div class="table-wrap pivot-table-wrap">

      <table class="data-table pivot-table">

        <thead>
          ${columnHeaders}
        </thead>

        <tbody>
  `;

  /*
   * Construïm les files.
   *
   * Les etiquetes de les dimensions de Files
   * s'agrupen mitjançant rowspan.
   */
  for (
    let rIndex = 0;
    rIndex <
    rowCombinations.length;
    rIndex++
  ) {
    const r =
      rowCombinations[rIndex];

    html += '<tr>';

    html +=
      buildPivotRowHeaderHtml(
        rowCombinations,
        rowIds,
        rIndex
      );

    for (
      const c of
      columnCombinations
    ) {
      const cell =
        values.get(
          `${r.key}§${c.key}`
        );

      const value = cell;

      html += `
        <td class="num pivot-cell">
          ${
            value === null ||
            value === undefined
              ? ''
              : esc(
                  formatValue(
                    value,
                    valueDecimalsMap.get(
                      `${r.key}§${c.key}`
                    ) ?? null
                  )
                )
          }
        </td>
      `;
    }

    html += '</tr>';
  }

  html += `
        </tbody>

      </table>

    </div>
  `;

  result.innerHTML = html;
}


/* =====================================================
   EXPORTACIÓ
   ===================================================== */

function exportInfo() {
  const tableName =
    state.metadata?.label ||
    $('tableInfo')
      .querySelector(
        'strong'
      )
      ?.nextSibling
      ?.textContent
      ?.trim() ||
    `Taula ${state.selected.table}`;

  const queryUrl =
    state.lastQueryUrl ||
    (
      currentPath() +
      '/data?' +
      buildParams().toString()
    );

  const now =
    new Date();

  const pad =
    n =>
      String(n).padStart(
        2,
        '0'
      );

  const exportDate =
    `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

  const statOption =
    $('stat')?.selectedOptions?.[0];
  
  const statLabel =
    statOption?.textContent
      ?.trim() ||
    state.selected.stat;

  const statName =
    statLabel.includes('·')
      ? statLabel.slice(
          statLabel.indexOf('·') + 1
        ).trim()
      : statLabel;
  
  return {
    tableName,
    queryUrl,
    exportDate,
    source:
      `Font: Idescat. ${statName}`
  };
}


/* =====================================================
   CISTELLA DE CONSULTES
   ===================================================== */

function buildRawCartData() {
  if (!state.lastData) {
    return null;
  }

  const {dims, rows} =
    resultRows(state.lastData);

  const {
    tableName,
    queryUrl,
    exportDate,
    source
  } = exportInfo();

  const headers =
    dims
      .flatMap(d => [
        `${d.id}_Codi`,
        `${d.id}_Etiqueta`
      ])
      .concat('Valor');

  const out = [
    [tableName],
    [source],
    [`URL: ${queryUrl}`],
    [`Data de consulta: ${exportDate}`],
    [],
    headers
  ];

  for (const r of rows) {
    out.push(
      dims
        .flatMap(d => [
          r[d.id].code,
          r[d.id].label
        ])
        .concat(r.value ?? '')
    );
  }

  return out;
}

function pivotVariantSignature() {
  return JSON.stringify({
    rows: [...state.pivot.rows],
    columns: [...state.pivot.columns]
  });
}

function pivotVariantName(baseName) {
  const dims = dimensions(state.lastData || {});
  const labelFor = id =>
    pivotDimensionLabel(dims.find(d => d.id === id));

  const rows = state.pivot.rows.map(labelFor);
  const columns = state.pivot.columns.map(labelFor);
  const parts = [];

  if (rows.length) parts.push(`Files: ${rows.join(' · ')}`);
  if (columns.length) parts.push(`Columnes: ${columns.join(' · ')}`);

  return parts.length
    ? `${baseName} · ${parts.join(' · ')}`
    : baseName;
}

function addToCart() {
  if (!state.lastData) return;

  const info = exportInfo();
  const singleCategoryLabels = selectedSingleCategoryLabels();
  const baseName =
    pivotTableTitle() ||
    info.tableName ||
    `Taula ${state.selected.table}`;

  const name = singleCategoryLabels.length
    ? `${baseName}. ${singleCategoryLabels.join('. ')}`
    : baseName;

  const rawOut = buildRawCartData();
  if (!rawOut) return;

  if (rawOut[0]) rawOut[0][0] = name;

  const pivotOut = buildPivotExportData();
  const queryUrl = info.queryUrl;
  const signature = pivotOut ? pivotVariantSignature() : null;

  const existing = state.cart.find(
    item => item.queryUrl === queryUrl
  );

  if (existing) {
    if (!signature) {
      status('Aquesta consulta ja és a la cistella.');
      return;
    }

    if (!Array.isArray(existing.variants)) {
      existing.variants = existing.pivotOut
        ? [{
            signature: existing.pivotSignature || '',
            name: existing.name,
            pivotOut: existing.pivotOut
          }]
        : [];
    }

    if (existing.variants.some(v => v.signature === signature)) {
      status('Aquesta variant de la taula ja és a la cistella.');
      return;
    }

    existing.variants.push({
      signature,
      name: pivotVariantName(name),
      pivotOut
    });

    renderCart();
    status('');
    animateCartAdd();
    return;
  }

  const item = {
    id: state.nextCartId++,
    name,
    tableName: info.tableName,
    stat: state.selected.stat,
    table: state.selected.table,
    geo: state.selected.geo,
    geoLabel:
      state.geos.find(
        geo => String(geo.value) === String(state.selected.geo)
      )?.label || state.selected.geo,
    queryUrl,
    exportDate: info.exportDate,
    source: info.source,
    rowCount: Math.max(0, rawOut.length - 6),
    rawOut,
    pivotOut,
    pivotSignature: signature,
    variants: pivotOut
      ? [{
          signature,
          name: pivotVariantName(name),
          pivotOut
        }]
      : []
  };

  state.cart.push(item);
  renderCart();
  status('');
  animateCartAdd();
}

function animateCartAdd() {
  const source = $('addToCart');
  const target = $('cartToggle');

  if (!source || !target) return;

  const icon = document.createElement('img');
  icon.src = 'https://cdn-icons-png.flaticon.com/128/7603/7603985.png';
  icon.alt = '';
  icon.className = 'cart-flight';

  const sourceRect = source.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();

  const startX = sourceRect.left + sourceRect.width / 2;
  const startY = sourceRect.top + sourceRect.height / 2;
  const endX = targetRect.left + targetRect.width / 2;
  const endY = targetRect.top + targetRect.height / 2;

  icon.style.left = `${startX}px`;
  icon.style.top = `${startY}px`;
  document.body.appendChild(icon);

  requestAnimationFrame(() => {
    icon.style.transform =
      `translate(${endX - startX}px, ${endY - startY}px) scale(.35)`;
    icon.style.opacity = '0';
  });

  setTimeout(() => icon.remove(), 1600);
}

function removeFromCart(id) {
  state.cart =
    state.cart.filter(item => item.id !== id);

  renderCart();
}

function clearCart() {
  state.cart = [];
  renderCart();
}

function toggleCart() {
  const panel = $('cartPanel');

  panel.hidden = false;

  $('cartToggle').setAttribute(
    'aria-expanded',
    'true'
  );

  panel.scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
}

function renderCart() {
  const count = state.cart.length;

  $('cartCount').textContent = String(count);
  $('cartClear').disabled = count === 0;
  $('cartExport').disabled = count === 0;
  $('cartExport').textContent = `Exporta Excel (${count})`;

  if (!count) {
    $('cartItems').innerHTML =
      '<div class="cart-empty">La cistella és buida. Afegeix-hi una consulta després de construir-ne la taula.</div>';
    return;
  }

  $('cartItems').innerHTML =
    state.cart.map(item => {
      const variantCount = Array.isArray(item.variants)
        ? item.variants.length
        : (item.pivotOut ? 1 : 0);

      return `
        <div class="cart-item">
          <div class="cart-item-info">
            <strong>${esc(item.name)}</strong>
            <span>${item.rowCount.toLocaleString('ca-ES')} registres · Taula ${esc(item.table)} · Geografia ${esc(item.geo)} · ${variantCount} ${variantCount === 1 ? 'variant de taula' : 'variants de taula'}</span>
          </div>
          <button type="button" class="secondary cart-remove" data-cart-id="${item.id}" aria-label="Eliminar ${esc(item.name)}">Elimina</button>
        </div>
      `;
    }).join('');

  $('cartItems').querySelectorAll('.cart-remove').forEach(button => {
    button.addEventListener('click', () => {
      removeFromCart(Number(button.dataset.cartId));
    });
  });
}

function uniqueSheetName(base, usedNames) {
  const cleaned =
    String(base || 'Full')
      .split('')
      .map(char => ':\\/?*[]'.includes(char) ? ' ' : char)
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || 'Full';

  let name = cleaned;
  let suffix = 2;

  while (usedNames.has(name.toLowerCase())) {
    const ending = ` (${suffix++})`;
    name =
      cleaned.slice(0, 31 - ending.length) +
      ending;
  }

  usedNames.add(name.toLowerCase());
  return name;
}

async function exportCartXLSX() {
  if (!state.cart.length) {
    return;
  }

  if (typeof XLSX === 'undefined') {
    status(
      "No s'ha pogut carregar el mòdul d'exportació XLSX.",
      'error'
    );
    return;
  }

  const wb = XLSX.utils.book_new();
  const usedNames = new Set();
  const indexRows = [
    ['ÍNDEX DE CONSULTES'],
    [],
    [
      'Núm.',
      'Consulta',
      'Taula',
      'Geografia',
      'Data de consulta',
      'Registres',
      'Dades',
      'Taula construïda'
    ]
  ];

  state.cart.forEach((item, index) => {
    const number = index + 1;
    let dataSheetName = '';

    if (Array.isArray(item.rawOut) && item.rawOut.length) {
      const ws = XLSX.utils.aoa_to_sheet(item.rawOut);
      const headerRow = 5;
      const header = item.rawOut[headerRow] || [];
      const lastRow = item.rawOut.length - 1;
      if (lastRow > headerRow && header.length) {
        ws['!autofilter'] = { ref: XLSX.utils.encode_range({
          s: { r: headerRow, c: 0 },
          e: { r: lastRow, c: header.length - 1 }
        })};
      }
      ws['!merges'] = [];
      if (ws.A1) ws.A1.s = { font: { bold: true } };

      dataSheetName = uniqueSheetName(`Dades ${number} ${item.name}`, usedNames);
      XLSX.utils.book_append_sheet(wb, ws, dataSheetName);
    }

    const variants = Array.isArray(item.variants)
      ? item.variants
      : (item.pivotOut ? [{ signature: item.pivotSignature || '', name: item.name, pivotOut: item.pivotOut }] : []);

    const variantSheetNames = [];

    variants.forEach((variant, variantIndex) => {
      if (!Array.isArray(variant.pivotOut) || !variant.pivotOut.length) return;

      const ws = XLSX.utils.aoa_to_sheet(variant.pivotOut);
      const sourceRow = variant.pivotOut.findIndex(row =>
        Array.isArray(row) &&
        String(row[0] ?? '').trim() === String(item.source ?? '').trim()
      );
      const headerRow = sourceRow >= 0 ? sourceRow + 2 : -1;
      const header = variant.pivotOut[headerRow] || [];
      const lastRow = variant.pivotOut.length - 1;

      if (headerRow >= 0 && lastRow > headerRow && header.length) {
        ws['!autofilter'] = { ref: XLSX.utils.encode_range({
          s: { r: headerRow, c: 0 },
          e: { r: lastRow, c: header.length - 1 }
        })};
      }
      ws['!merges'] = [];
      if (ws.A1) ws.A1.s = { font: { bold: true } };

      const sheetName = uniqueSheetName(
        `Taula ${number} ${variantIndex + 1} ${variant.name || item.name}`,
        usedNames
      );
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
      variantSheetNames.push(sheetName);
    });

    const firstIndexRow = [
      number,
      item.name || '',
      item.tableName || '',
      item.geoLabel || item.geo || '',
      item.exportDate || '',
      item.rowCount || 0,
      dataSheetName ? 'Obre' : '—',
      '—'
    ];

    if (dataSheetName) {
      firstIndexRow[6] = {
        t: 's', v: 'Obre',
        l: { Target: `#'${dataSheetName.replace(/'/g, "''")}'!A1` }
      };
    }

    if (variantSheetNames.length) {
      firstIndexRow[7] = {
        t: 's',
        v: variantSheetNames.length === 1 ? 'Obre' : 'Obre (variant 1)',
        l: {
          Target: `#'${variantSheetNames[0].replace(/'/g, "''")}'!A1`
        }
      };
    }

    indexRows.push(firstIndexRow);

    for (let variantIndex = 1; variantIndex < variantSheetNames.length; variantIndex++) {
      indexRows.push([
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        {
          t: 's',
          v: `Obre (variant ${variantIndex + 1})`,
          l: {
            Target: `#'${variantSheetNames[variantIndex].replace(/'/g, "''")}'!A1`
          }
        }
      ]);
    }
  });

  if (!wb.SheetNames.length) {
    status("La cistella no conté dades exportables.", 'error');
    return;
  }

  const indexWs = XLSX.utils.aoa_to_sheet(indexRows);
  const lastIndexRow = indexRows.length - 1;
  const lastIndexCol = indexRows[2].length - 1;

  indexWs['!autofilter'] = {
    ref: XLSX.utils.encode_range({
      s: { r: 2, c: 0 },
      e: { r: lastIndexRow, c: lastIndexCol }
    })
  };
  indexWs['!cols'] = [
    { wch: 7 },
    { wch: 38 },
    { wch: 32 },
    { wch: 14 },
    { wch: 22 },
    { wch: 12 },
    { wch: 14 },
    { wch: 20 }
  ];
  indexWs['!merges'] = [];

  if (indexWs.A1) {
    indexWs.A1.s = {
      font: { bold: true, sz: 14 }
    };
  }

  for (let col = 0; col <= lastIndexCol; col++) {
    const cell = XLSX.utils.encode_cell({ r: 2, c: col });
    if (indexWs[cell]) {
      indexWs[cell].s = {
        font: { bold: true },
        fill: { fgColor: { rgb: 'D9EAF7' } }
      };
    }
  }

  XLSX.utils.book_append_sheet(wb, indexWs, 'Índex');
  wb.SheetNames.unshift(wb.SheetNames.pop());

  const now = new Date();
  const pad = value => String(value).padStart(2, '0');
  const date =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time =
    `${pad(now.getHours())}${pad(now.getMinutes())}`;

  const defaultFileName =
    `idescat_cistella_${date}_${time}.xlsx`;

  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: defaultFileName,
        types: [
          {
            description: 'Excel',
            accept: {
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx']
            }
          }
        ]
      });

      const buffer = XLSX.write(wb, {
        bookType: 'xlsx',
        type: 'array'
      });

      const writable = await handle.createWritable();
      await writable.write(buffer);
      await writable.close();

      status(
        `S'ha desat l'Excel amb ${state.cart.length} consultes i ${wb.SheetNames.length} fulls.`,
        'ok'
      );

      return;

    } catch (e) {
      if (e?.name === 'AbortError') {
        status('Exportació cancel·lada.');
        return;
      }

      status(
        `No s'ha pogut desar l'Excel: ${e.message}`,
        'error'
      );

      return;
    }
  }

  XLSX.writeFile(wb, defaultFileName);

  status(
    `S'ha generat l'Excel amb ${state.cart.length} consultes i ${wb.SheetNames.length} fulls.`,
    'ok'
  );
}

function formatCsvValue(value) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return '';
  }

  if (
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    return value
      .toLocaleString(
        'ca-ES',
        {
          useGrouping: false,
          maximumFractionDigits: 20
        }
      );
  }

  return String(value);
}
function exportCSV() {
  if (!state.lastData) {
    return;
  }

  const {
    dims,
    rows
  } =
    resultRows(
      state.lastData
    );

  const headers =
    dims
      .flatMap(
        d => [
          `${d.id}_Codi`,
          `${d.id}_Etiqueta`
        ]
      )
      .concat('Valor');

  const {
    tableName,
    queryUrl,
    exportDate,
    source
  } = exportInfo();

  const out = [
    [tableName],
    [source],
    [`URL: ${queryUrl}`],
    [`Data de consulta: ${exportDate}`],
    [],
    headers
  ];

  for (
    const r of rows
  ) {
    out.push(
      dims
        .flatMap(
          d => [
            r[d.id].code,
            r[d.id].label
          ]
        )
        .concat(
          formatCsvValue(r.value)
        )
    );
  }

  const csv =
    '\ufeff' +
    out
      .map(
        row =>
          row
            .map(
              v =>
                '"' +
                String(
                  v ?? ''
                ).replace(
                  /"/g,
                  '""'
                ) +
                '"'
            )
            .join(';')
      )
      .join('\r\n');

  const blob =
    new Blob(
      [csv],
      {
        type:
          'text/csv;charset=utf-8'
      }
    );

  const url =
    URL.createObjectURL(
      blob
    );

  const a =
    document.createElement(
      'a'
    );

  a.href = url;

  a.download =
    `idescat_${state.selected.stat}_${state.selected.table}_${state.selected.geo}.csv`;

  a.click();

  URL.revokeObjectURL(
    url
  );
}

function buildPivotExportData() {
  if (!state.lastData) {
    return null;
  }

  const {
    dims,
    rows
  } =
    resultRows(
      state.lastData
    );

  /*
   * CONCEPT és pivotable quan és una dimensió amb
   * diverses categories. Mantinguem la mateixa regla
   * que al constructor visual perquè l'exportació no
   * perdi els diferents conceptes.
   */
  const effectivePivotDims =
    dims.filter(
      d => !isSingleValueDimension(d)
    );

  const rowIds =
    state.pivot.rows;

  const columnIds =
    state.pivot.columns;

  if (
    !rowIds.length &&
    !columnIds.length
  ) {
    return null;
  }

  const allIds =
    [
      ...rowIds,
      ...columnIds
    ];

  if (
    allIds.length !==
      effectivePivotDims.length ||
    allIds.length !==
      new Set(allIds).size
  ) {
    return null;
  }

  const rowCombinations =
    pivotCombinationMap(
      rows,
      rowIds,
      dims
    );

  const columnCombinations =
    pivotCombinationMap(
      rows,
      columnIds,
      dims
    );

  const values =
    new Map();

  for (
    const row of rows
  ) {
    const rKey =
      pivotKey(
        row,
        rowIds
      );

    const cKey =
      pivotKey(
        row,
        columnIds
      );

    values.set(
      `${rKey}§${cKey}`,
      row.value
    );
  }

  const {source} =
    exportInfo();

  const singleCategoryLabels =
    selectedSingleCategoryLabels();

  const showConceptSubtitle =
    hasMultipleSelectedCategories();

  const conceptLabel =
    showConceptSubtitle
      ? pivotConceptLabel(dims)
      : '';

  const out = [];

  out.push([
    pivotTableTitle()
  ]);

  out.push(
    singleCategoryLabels.length
      ? [singleCategoryLabels.join('. ')]
      : []
  );

  if (conceptLabel) {
    out.push([conceptLabel]);
  }

  out.push([source]);
  out.push([]);

  const header = [];

  for (
    const id of rowIds
  ) {
    header.push(
      pivotDimensionLabel(
        pivotDimensionById(
          dims,
          id
        )
      )
    );
  }

  if (columnIds.length) {
    for (
      const c of columnCombinations
    ) {
      header.push(
        c.label
      );
    }
  } else {
    header.push('Valor');
  }

  out.push(header);

  for (
    const r of rowCombinations
  ) {
    const rowOut = [];

    for (
      const id of rowIds
    ) {
      rowOut.push(
        r.row[id]?.label ?? ''
      );
    }

    for (
      const c of columnCombinations
    ) {
      const value =
        values.get(
          `${r.key}§${c.key}`
        );

      rowOut.push(
        value === null ||
        value === undefined
          ? ''
          : value
      );
    }

    out.push(rowOut);
  }

  return out;
}

function exportXLSX() {
  if (!state.lastData) {
    return;
  }

  if (
    typeof XLSX === 'undefined'
  ) {
    status(
      "No s'ha pogut carregar el mòdul d'exportació XLSX.",
      'error'
    );

    return;
  }

  const {
    dims,
    rows
  } =
    resultRows(
      state.lastData
    );

  const headers =
    dims
      .flatMap(
        d => [
          `${d.id}_Codi`,
          `${d.id}_Etiqueta`
        ]
      )
      .concat('Valor');

  const {
    tableName,
    queryUrl,
    exportDate,
    source
  } =
    exportInfo();

  /* ---------- Full Dades ---------- */

  const out = [
    [tableName],
    [source],
    [`URL: ${queryUrl}`],
    [`Data de consulta: ${exportDate}`],
    [],
    headers
  ];

  for (
    const r of rows
  ) {
    out.push(
      dims
        .flatMap(
          d => [
            r[d.id].code,
            r[d.id].label
          ]
        )
        .concat(
          r.value ?? ''
        )
    );
  }

  const ws =
    XLSX.utils.aoa_to_sheet(
      out
    );

  ws['!autofilter'] = {
    ref:
      XLSX.utils.encode_range({
        s: {
          r: 5,
          c: 0
        },
        e: {
          r:
            out.length - 1,
          c:
            headers.length - 1
        }
      })
  };

  ws['!merges'] = [];

  if (ws['A1']) {
    ws['A1'].s = {
      font: {
        bold: true
      }
    };
  }

  /* ---------- Llibre ---------- */

  const wb =
    XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    wb,
    ws,
    'Dades'
  );

  /* ---------- Full Taula construïda ---------- */

  const pivotOut =
    buildPivotExportData();

  if (pivotOut) {
    const pivotWs =
      XLSX.utils.aoa_to_sheet(
        pivotOut
      );

    const pivotHeaderRow =
      pivotOut.findIndex(
        (row, index) =>
          index > 0 &&
          Array.isArray(row) &&
          String(row[0] ?? '').trim() ===
            String(source).trim()
      ) + 2;

    const sourceRow =
    pivotOut.findIndex(
      row =>
        Array.isArray(row) &&
        String(row[0] ?? '').trim() ===
          String(source).trim()
    );
  
  const headerRow =
    sourceRow >= 0
      ? sourceRow + 2
      : 4;

    const width =
      pivotOut[headerRow]?.length ||
      1;

    const mergeRows = [
      0,
      1,
      ...(pivotHeaderRow > 4 ? [2] : []),
      ...(pivotHeaderRow > 4 ? [3] : [2])
    ];

    pivotWs['!merges'] = [];

    if (
      pivotOut.length >
      headerRow
    ) {
      pivotWs['!autofilter'] = {
        ref:
          XLSX.utils.encode_range({
            s: {
              r: headerRow,
              c: 0
            },
            e: {
              r:
                pivotOut.length - 1,
              c:
                width - 1
            }
          })
      };
    }

    if (
      pivotWs['A1']
    ) {
      pivotWs['A1'].s = {
        font: {
          bold: true
        }
      };
    }

    XLSX.utils.book_append_sheet(
      wb,
      pivotWs,
      'Taula construïda'
    );
  }

  XLSX.writeFile(
    wb,
    `idescat_${state.selected.stat}_${state.selected.table}_${state.selected.geo}.xlsx`
  );
}


/* =====================================================
   URL
   ===================================================== */

function updateUrl(
  withFilters = false
) {
  const p =
    new URLSearchParams();

  for (
    const [k, v] of
    Object.entries(
      state.selected
    )
  ) {
    if (v) {
      p.set(k, v);
    }
  }

  if (withFilters) {
    for (
      const [k, v] of
      Object.entries(
        selectedFilters()
      )
    ) {
      p.set(
        k,
        v.join(',')
      );
    }
  }

  history.replaceState(
    null,
    '',
    '?' + p.toString()
  );
}


/* =====================================================
   EVENTS
   ===================================================== */

function bind() {
  $('stat').onchange =
    onStatChange;

  $('node').onchange =
    onNodeChange;

  $('table').onchange =
    onTableChange;

  $('geo').onchange =
    onGeoChange;

  $('concept').onchange =
    async () => {
      state.selected.concept =
        $('concept').value;

      state.selected.cross =
        '';

      resetBelow(
        'concept'
      );

      if (
        state.selected.concept
      ) {
        await updateCrossOptions();
      }
    };

  $('cross').onchange =
    async () => {
      state.selected.cross =
        $('cross').value;

      resetBelow(
        'cross'
      );

      if (
        state.selected.concept
      ) {
        await loadNodesForSelection();
      }
    };

  $('query').onclick =
    runQuery;

  $('temporalOrder').onchange =
    e => setTemporalOrder(e.target.value);

  $('exportCsv').onclick =
    exportCSV;

  $('exportXlsx').onclick =
    exportXLSX;

  $('addToCart').onclick =
    addToCart;

  $('cartToggle').onclick =
    toggleCart;

  $('cartClear').onclick =
    clearCart;

  $('cartExport').onclick =
    exportCartXLSX;

  $('tabData').onclick = () => setResultTab('data');

  $('tabViz').onclick =
    () => {
      setResultTab('viz');
    };

  $('tabPivot').onclick = () => setResultTab('pivot');

  $('clear').onclick =
    () => {
      state.filters.clear();

      state.lastData =
        null;

      state.pivot.rows =
        [];

      state.pivot.columns =
        [];

      $('results').innerHTML =
        '';

      $('pivotBuilder').innerHTML =
        '';

      $('exportCsv').disabled =
        true;

      $('exportXlsx').disabled =
        true;

      $('addToCart').disabled =
        true;

      if (
        state.metadata
      ) {
        renderMetadata(
          state.metadata
        );
      }
    };
}


/* =====================================================
   INICI
   ===================================================== */

(async function init() {
  bind();

  try {
    await loadStats();
  } catch (e) {
    status(
      e.message,
      'error'
    );
  }
})();
