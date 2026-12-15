import * as F from './formato.js';
import { generarPdf, MAX_PDF } from './pdf.js';

const CORREO_MORSI = 'jponce@morsi.cl';
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const SERVICIO = window.CONFIG.SERVICIO || (LOCAL ? './servicio' : '');

/* ---------- almacenamiento en el teléfono ---------- */
const bd = new Promise((ok, mal) => {
  const r = indexedDB.open('checklist-morsi', 1);
  r.onupgradeneeded = () => ['actas', 'fotos', 'pdfs'].forEach(s => r.result.createObjectStore(s));
  r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
});
async function op(almacen, modo, fn) {
  const t = (await bd).transaction(almacen, modo), q = fn(t.objectStore(almacen));
  return new Promise((ok, mal) => { t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => mal(t.error || new Error('No se pudo guardar')); });
}
const leer = (s, k) => op(s, 'readonly', o => o.get(k));
const poner = (s, k, v) => op(s, 'readwrite', o => o.put(v, k));
const borrar = (s, k) => op(s, 'readwrite', o => o.delete(k));
const todas = () => op('actas', 'readonly', o => o.getAll());
const pref = (k, v) => v === undefined ? JSON.parse(localStorage.getItem('morsi_' + k) || 'null') : localStorage.setItem('morsi_' + k, JSON.stringify(v));

/* ---------- utilidades de pantalla ---------- */
const $ = s => document.querySelector(s);
function h(tag, at = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...hijos.flat(9).filter(x => x != null && x !== false));
  return e;
}
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
let tAviso;
function aviso(t) { const e = $('#aviso'); e.textContent = t; e.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => { e.hidden = true; }, 4500); }
/** Cuadro de diálogo. Devuelve el valor del botón, o null si se cierra. */
function dialogo(titulo, cuerpo, botones) {
  return new Promise(ok => {
    const d = h('dialog', { 'aria-label': titulo }, h('h2', {}, titulo), cuerpo,
      h('div', { class: 'fila-botones' }, botones.map(([t, v, c]) => h('button', { type: 'button', class: c || 'sec', onclick: () => { const r = typeof v === 'function' ? v() : v; if (r !== undefined) { d.close(); fin(r); } } }, t))));
    const fin = r => { d.remove(); ok(r); };
    d.addEventListener('cancel', () => fin(null));
    document.body.append(d); d.showModal();
  });
}
const ahora = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const esCorreo = s => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(s);
const correos = s => [...new Set((s || '').split(/[\s,;]+/).filter(Boolean).map(x => x.toLowerCase()))];
function rutValido(r) {
  const m = (r || '').replace(/[.\s]/g, '').toUpperCase().match(/^(\d{6,9})-?([\dK])$/);
  if (!m) return false;
  let s = 0, k = 2;
  for (const c of [...m[1]].reverse()) { s += c * k; k = k === 7 ? 2 : k + 1; }
  return '0123456789K0'[11 - s % 11] === m[2];
}

/* ---------- acta ---------- */
let A = null;       // acta abierta
let tGuardar, guardando = Promise.resolve();
// Lo firmado, sin campos vacíos y en orden fijo: abrir un paso no altera la huella, cambiar un dato sí.
const orden = v => v && typeof v === 'object' ? Object.keys(v).sort().map(k => [k, orden(v[k])]).filter(([, x]) => x !== '' && x != null && x !== false && !(Array.isArray(x) && !x.length)) : v;
const contenido = a => JSON.stringify(orden([a.numero, a.mov, a.d, a.doc, a.acc, a.insp, a.neu, a.danos, a.sinDanos, a.fotos.map(f => [f.id, f.slot]), a.omit]));
function huella(s) { let x = 5381n; for (const c of s) x = (x * 33n ^ BigInt(c.codePointAt(0))) & 0xffffffffffffffffn; return x.toString(36); }

function nueva() {
  const u = pref('usuario') || {};
  return { id: id(), estado: 'borrador', creada: Date.now(), numero: '', mov: '', d: { fecha: ahora() }, doc: {}, acc: {}, insp: {},
    neu: { ejes: ['', '', '', ''], v: {}, obs: {} }, danos: [], sinDanos: false, fotos: [], omit: {},
    firmas: { entrega: {}, recibe: {} }, correo: '', usuario: u };
}
function cambio() { clearTimeout(tGuardar); tGuardar = setTimeout(guardar, 300); }
function guardar() {
  clearTimeout(tGuardar); tGuardar = null;
  if (!A) return guardando;
  A.modificada = Date.now();
  const copia = structuredClone(A);
  guardando = guardando.catch(() => {}).then(() => poner('actas', copia.id, copia));
  guardando.catch(() => aviso('No se pudo guardar en el teléfono. Revisa si queda espacio libre.'));
  return guardando;
}
/** Cambia campos de un acta, esté abierta o no, y la guarda. */
async function actualizar(idActa, cambios) {
  if (A?.id === idActa) { Object.assign(A, cambios); return guardar(); }
  const a = await leer('actas', idActa);
  if (a) { Object.assign(a, cambios); await poner('actas', idActa, a); }
}

/** Lo que falta en cada paso. grave = impide finalizar. */
function pendientes(a) {
  const p = [], mas = (paso, t, grave = false) => p.push({ paso, t, grave }), d = a.d, dev = F.movimiento(a)?.cod === 'DEV';
  if (!a.mov) mas('mov', 'Elegir el tipo de movimiento', true);
  if (!d.cliente) mas('mov', 'Escribir el cliente o proveedor', true);
  if (!d.faena) mas('mov', 'Faena y lugar exacto sin completar');
  if (!d.fecha) mas('mov', 'Escribir la fecha y hora', true);
  if (d.rut && !rutValido(d.rut)) mas('mov', 'El RUT del cliente o proveedor no es válido');
  if (!a.numero) mas('mov', 'N° de acta sin asignar (correlativo del registro F-O4-02)');
  if (dev && !d.actaAsociada) mas('mov', 'Sin N° del acta de entrega para comparar');
  if (a.mov === 'Reemplazo' && !d.reemplaza) mas('mov', 'Sin PPU del equipo que se reemplaza');
  if (!d.ppu) mas('eq', 'Escribir la patente', true);
  else if (!/^([A-Z]{4}\d{2}|[A-Z]{2}\d{4})$/.test(d.ppu)) mas('eq', `La patente ${d.ppu} no tiene un formato habitual`);
  if (!d.tipo) mas('eq', 'Elegir el tipo de equipo', true);
  if (!d.modelo) mas('eq', 'Marca y modelo sin completar');
  if (!d.km && !d.horometro) mas('lec', 'Escribir odómetro u horómetro', true);
  else if (!d.km) mas('lec', 'Odómetro sin lectura'); else if (!d.horometro) mas('lec', 'Horómetro motor sin lectura');
  if (d.tipo === 'Camión grúa' && !d.horometroGrua) mas('lec', 'Horómetro grúa / PTO sin lectura');
  if (!d.combustible) mas('lec', 'Nivel de combustible sin marcar');
  const sd = F.DOCUMENTOS.filter((_, i) => !a.doc[i]?.v).length, sa = F.ACCESORIOS.filter((_, i) => !a.acc[i]?.v).length;
  if (sd) mas('doc', `${sd} documento${sd > 1 ? 's' : ''} sin responder`);
  const hoy = F.fechaISO(), venc = F.DOCUMENTOS.filter((_, i) => a.doc[i]?.v === 'Sí' && a.doc[i].vence && a.doc[i].vence < hoy);
  if (venc.length) mas('doc', `Vencidos: ${venc.join(', ')}`);
  if (sa) mas('acc', `${sa} elemento${sa > 1 ? 's' : ''} sin responder`);
  let si = 0, so = 0;
  F.INSPECCION.forEach((g, gi) => { if (!g.tipo || g.tipo === d.tipo) g.items.forEach((_, i) => { const x = a.insp[`${gi}_${i}`]; if (!x?.v) si++; else if ('RM'.includes(x.v) && !x.obs) so++; }); });
  if (si) mas('insp', `${si} ítem${si > 1 ? 's' : ''} sin responder`);
  if (so) mas('insp', `${so} ítem${so > 1 ? 's' : ''} regular o malo sin observación`);
  let nm = 0, nr = 0;
  a.neu.ejes.forEach((t, i) => F.ruedas(t).forEach(k => { nr++; if (!a.neu.v[`${i + 1}${k}`]?.mm) nm++; }));
  if (!nr) mas('neu', 'Ejes sin definir'); else if (nm) mas('neu', `${nm} neumático${nm > 1 ? 's' : ''} sin profundidad`);
  if (!a.danos.length && !a.sinDanos) mas('dan', 'Registrar los daños o marcar que no hay');
  a.danos.forEach((x, i) => { if (!x.desc) mas('dan', `Daño ${i + 1} sin descripción`); });
  const sf = F.fotosRequeridas(a).filter(s => !a.fotos.some(f => f.slot === s.k)), ff = sf.filter(s => !a.omit[s.k]), fo = sf.filter(s => a.omit[s.k]);
  if (ff.length) mas('fot', ff.length > 1 ? `Faltan ${ff.length} fotos: ${ff.map(s => s.n).join(', ')}` : `Falta la foto: ${ff[0].n}`);
  if (fo.length) mas('fot', `Omitidas con motivo: ${fo.map(s => s.n).join(', ')}`);
  for (const [l, t] of [['entrega', 'quien entrega'], ['recibe', 'quien recibe']]) {
    const f = a.firmas[l], propia = F.movimiento(a)?.morsi === l;
    if (!f.img) mas('fir', propia ? `Falta la firma de MORSI (${t})` : `Sin firma de ${t}${f.motivo ? ': ' + f.motivo : ''}`, propia);
    if (f.img && !f.nombre) mas('fir', `Escribir el nombre de ${t}`, true);
    if (f.rut && !rutValido(f.rut)) mas('fir', `El RUT de ${t} no es válido`);
  }
  return p;
}

const datosCorreo = a => {
  const otra = F.movimiento(a)?.morsi === 'entrega' ? 'recibe' : 'entrega';
  return { numero: a.numero, movimiento: a.mov, cliente: a.d.cliente, ppu: a.d.ppu, equipo: a.d.modelo || a.d.tipo, faena: a.d.faena, fecha: F.fechaHora(a.d.fecha),
    km: F.numero(a.d.km), horometro: F.numero(a.d.horometro), horometroGrua: F.numero(a.d.horometroGrua), fotos: F.fotosNumeradas(a).length, sinFirma: a.firmas[otra].img ? '' : otra };
};

/* ---------- catálogo de clientes y equipos (llega desde Google, queda en el teléfono) ---------- */
function catalogo() {
  const c = pref('catalogo') || { clientes: [], equipos: [] }, propios = pref('equipos') || {};
  const eq = new Map(c.equipos.map(e => [e.ppu, e]));
  for (const [k, e] of Object.entries(propios)) eq.set(k, { ...eq.get(k), ...e });
  return { clientes: c.clientes, equipos: [...eq.values()] };
}
const CAMPOS_EQ = ['ppu', 'tipo', 'tipoOtro', 'modelo', 'anio', 'color', 'vin', 'motor', 'grua', 'gruaSerie', 'traccion'];
function recordarEquipo(a) {
  const m = pref('equipos') || {};
  m[a.d.ppu] = { ...Object.fromEntries(CAMPOS_EQ.filter(k => a.d[k]).map(k => [k, a.d[k]])), ejes: a.neu.ejes };
  pref('equipos', m);
}

/* ---------- envío ---------- */
async function llamar(datos, espera = 60000) {
  if (!SERVICIO) throw Object.assign(new Error('La app todavía no tiene configurado el servicio de correo.'), { fijo: true });
  const c = new AbortController(), t = setTimeout(() => c.abort(), espera);
  try {
    // text/plain evita la consulta previa CORS, que Google Apps Script no responde.
    const r = await fetch(SERVICIO, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ clave: pref('clave'), ...datos }), signal: c.signal });
    let j; try { j = JSON.parse(await r.text()); } catch { throw Object.assign(new Error('El servicio de correo respondió algo inesperado. Hay que revisar su publicación en Google.'), { fijo: true }); }
    if (!j.ok) throw Object.assign(new Error(j.error || 'El servicio rechazó la solicitud.'), { fijo: true });
    return j;
  } catch (e) { throw e.fijo ? e : new Error('Sin conexión con el servicio de correo.'); } finally { clearTimeout(t); }
}
const aBase64 = b => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => mal(r.error); r.readAsDataURL(b); });

let enviando = false;
async function enviarPendientes() {
  if (enviando) return;
  enviando = true;
  try {
    for (const a of (await todas()).filter(x => x.estado === 'pendiente').sort((x, y) => x.finalizada - y.finalizada)) {
      const pdf = await leer('pdfs', a.id);
      if (!pdf) { await actualizar(a.id, { error: 'No se encontró el PDF guardado.' }); continue; }
      $('#app').dataset.enviando = a.id; pintarEstado();
      try {
        await llamar({ accion: 'enviar', id: a.envioId, para: a.para, archivo: a.archivo, datos: datosCorreo(a), pdf: await aBase64(pdf) }, 300000);
        await actualizar(a.id, { estado: 'enviada', enviadaEl: Date.now(), error: '' });
        aviso(`Acta ${a.d.ppu} enviada`);
      } catch (e) {
        await actualizar(a.id, { error: e.message });
        if (!e.fijo) break; // sin señal: no insistir con las demás
      }
    }
  } finally { enviando = false; delete $('#app').dataset.enviando; pintarEstado(); }
}
function pintarEstado() { const r = ruta(); if (!r.id || (A?.id === r.id && A.estado !== 'borrador')) pintar(); }
setInterval(() => { if (!document.hidden) enviarPendientes(); }, 45000);
addEventListener('online', enviarPendientes);
document.addEventListener('visibilitychange', () => { if (document.hidden) { guardar(); } else enviarPendientes(); });
addEventListener('pagehide', () => guardar());

/* ---------- componentes de formulario ---------- */
let nCampo = 0;
function campo(obj, k, etiqueta, o = {}) {
  const i = `c${++nCampo}`, cerrada = A && A.estado !== 'borrador';
  const e = h(o.area ? 'textarea' : 'input', { id: i, type: o.area ? null : o.tipo || 'text', inputmode: o.teclado, list: o.lista, placeholder: o.ejemplo, autocomplete: o.auto || 'off',
    autocapitalize: o.mayus ? 'characters' : o.teclado === 'email' ? 'none' : null, rows: o.area ? 2 : null, disabled: (cerrada && !o.libre) || o.bloqueado, value: obj[k] || '',
    oninput: () => { let v = e.value; if (o.filtro) { const f = o.filtro(v); if (f !== v) { const p = e.selectionStart; e.value = v = f; try { e.setSelectionRange(p, p); } catch { /* tipo sin selección */ } } }
      obj[k] = v.trim() === '' ? '' : v; if (!o.libre) cambio(); o.alCambiar?.(v); },
    onchange: () => { if (o.filtro === decimal) { obj[k] = e.value = F.numero(e.value); cambio(); } } });
  return h('div', { class: 'campo' + (o.clase ? ' ' + o.clase : '') }, h('label', { for: i }, etiqueta), e, o.nota && h('p', { class: 'nota' }, o.nota));
}
/** Botones de opción. Tocar la opción marcada la desmarca. */
function opciones(obj, k, lista, etiqueta, alCambiar, clase = '') {
  const cerrada = A && A.estado !== 'borrador';
  const g = h('div', { class: 'opciones ' + clase, role: 'group', 'aria-label': etiqueta }, lista.map(x => {
    const [v, t, largo] = Array.isArray(x) ? [x[0], x[0], x[1]] : [x, x, null];
    return h('button', { type: 'button', 'data-v': v, 'aria-pressed': String(obj[k] === v), 'aria-label': largo ? `${t}, ${largo}` : null, disabled: cerrada, onclick: () => {
      obj[k] = obj[k] === v ? '' : v; cambio();
      g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === obj[k])));
      alCambiar?.(obj[k]);
    } }, t);
  }));
  return g;
}
const grupo = (etiqueta, g) => h('div', { class: 'campo' }, h('span', { class: 'rotulo' }, etiqueta), g);
const decimal = v => v.replace(/[^\d.,]/g, '');
const rutFmt = v => v.toUpperCase().replace(/[^\dK.-]/g, '');
const sub = (o, k) => o[k] ??= {};

/* ---------- pasos ---------- */
const PASOS = {
  mov: ['Movimiento', a => {
    const cl = catalogo().clientes, extra = h('div');
    const pintaExtra = () => extra.replaceChildren(...[
      F.movimiento(a)?.cod === 'DEV' && campo(a.d, 'actaAsociada', 'N° del acta de entrega asociada', { ejemplo: 'AE-2026-001', mayus: true, nota: 'Es el acta con que se comparan las mermas.' }),
      a.mov === 'Reemplazo' && campo(a.d, 'reemplaza', 'Patente del equipo que se reemplaza', { mayus: true, filtro: ppuFmt, nota: 'El equipo que sale lleva su propia acta de devolución.' })].filter(Boolean));
    pintaExtra();
    const rut = campo(a.d, 'rut', 'RUT', { filtro: rutFmt });
    return [
      grupo('Tipo de movimiento', opciones(a, 'mov', F.MOVIMIENTOS.map(m => m.n), 'Tipo de movimiento', pintaExtra, 'lista')), extra,
      h('datalist', { id: 'l-clientes' }, cl.map(c => h('option', { value: c.nombre }))),
      campo(a.d, 'cliente', 'Cliente o proveedor', { lista: 'l-clientes', alCambiar: v => { const c = cl.find(x => x.nombre === v); a.d.alias = c?.alias || ''; if (c?.rut) { a.d.rut = c.rut; rut.querySelector('input').value = c.rut; } } }), rut,
      campo(a.d, 'faena', 'Faena y lugar exacto'), campo(a.d, 'fecha', 'Fecha y hora', { tipo: 'datetime-local' }),
      campo(a, 'numero', 'N° de acta', { ejemplo: 'AE-2026-001', mayus: true, nota: 'Correlativo que asigna Javier en el registro F-O4-02.' }),
      campo(a.d, 'oc', 'OC del cliente N°'), campo(a.d, 'cot', 'Cotización N°'), campo(a.d, 'gd', 'Guía de despacho N°'), campo(a.d, 'cobro', 'Inicio o término de cobro', { tipo: 'date' })];
  }],
  eq: ['Equipo', a => {
    const eqs = catalogo().equipos, d = a.d;
    const tr = { t: F.TRACCIONES.includes(d.traccion) ? d.traccion : d.traccion ? 'Otra' : '' };
    const ejes = () => { const n = F.ejesPorDefecto(d.tipo, d.traccion); if (n.some(Boolean) && !Object.keys(a.neu.v).length) a.neu.ejes = n; };
    return [
      h('datalist', { id: 'l-equipos' }, eqs.map(e => h('option', { value: e.ppu }, [e.tipo, e.modelo].filter(Boolean).join(' · ')))),
      campo(d, 'ppu', 'Patente (PPU)', { lista: 'l-equipos', mayus: true, clase: 'grande', filtro: ppuFmt, ejemplo: 'ABCD12', alCambiar: v => {
        const e = eqs.find(x => x.ppu === v); if (!e) return;
        for (const k of CAMPOS_EQ) d[k] = e[k] || '';
        ejes(); if (e.ejes?.some(Boolean) && !Object.keys(a.neu.v).length) a.neu.ejes = [...e.ejes];
        cambio(); pintar(); aviso(`Datos de ${v} cargados. Compruébalos con el equipo.`);
      } }),
      grupo('Tipo', opciones(d, 'tipo', F.TIPOS, 'Tipo de equipo', () => { ejes(); pintar(); })),
      d.tipo === 'Otro' && campo(d, 'tipoOtro', 'Qué equipo es', { ejemplo: 'Camión tolva' }),
      campo(d, 'modelo', 'Marca y modelo'), h('div', { class: 'dos' }, campo(d, 'anio', 'Año', { teclado: 'numeric' }), campo(d, 'color', 'Color')),
      campo(d, 'vin', 'N° de chasis (VIN)', { mayus: true }), campo(d, 'motor', 'N° de motor', { mayus: true }),
      d.tipo === 'Camión grúa' && [campo(d, 'grua', 'Grúa: marca y modelo'), campo(d, 'gruaSerie', 'Grúa: N° de serie', { mayus: true })],
      grupo('Tracción', opciones(tr, 't', [...F.TRACCIONES, 'Otra'], 'Tracción', v => { d.traccion = v === 'Otra' ? '' : v; ejes(); cambio(); pintarTr(); })), trOtra(),
      grupo('Propietario', opciones(d, 'propietario', ['MOSI', 'Tercero'], 'Propietario', () => pintar())),
      d.propietario === 'Tercero' && campo(d, 'tercero', 'Nombre del propietario', { nota: 'Se imprime en el acta que recibe el cliente. Puedes dejarlo en blanco.' })];
    function trOtra() { return h('div', { id: 'tr-otra' }, tr.t === 'Otra' && campo(d, 'traccion', 'Otra tracción')); }
    function pintarTr() { $('#tr-otra').replaceWith(trOtra()); }
  }],
  lec: ['Lecturas', a => {
    const f = a.fotos.filter(x => x.slot === 'tablero');
    return [
      h('div', { class: 'tablero' }, f.map(x => h('button', { type: 'button', class: 'foto-ancha', 'aria-label': 'Ver foto del tablero', onclick: () => verFoto(x) }, h('img', { src: x.mini, alt: 'Foto del tablero' }))),
        a.estado === 'borrador' && h('button', { type: 'button', class: 'sec', onclick: () => ir(a.id, 'camara', 'tablero', 'lec') }, f.length ? 'Agregar otra foto del tablero' : 'Fotografiar el tablero')),
      h('p', { class: 'nota' }, 'Toca la foto para ampliarla y copia los números desde ella.'),
      campo(a.d, 'km', 'Odómetro (km)', { teclado: 'decimal', clase: 'grande', filtro: decimal }), campo(a.d, 'horometro', 'Horómetro motor (h)', { teclado: 'decimal', clase: 'grande', filtro: decimal }),
      campo(a.d, 'horometroGrua', 'Horómetro grúa / PTO (h)', { teclado: 'decimal', clase: 'grande', filtro: decimal }),
      grupo('Nivel de combustible', opciones(a.d, 'combustible', F.NIVELES, 'Nivel de combustible')), grupo('Nivel de AdBlue, si aplica', opciones(a.d, 'adblue', F.NIVELES, 'Nivel de AdBlue'))];
  }],
  doc: ['Documentos', a => F.DOCUMENTOS.map((t, i) => {
    const x = sub(a.doc, i), v = h('div'), pv = () => v.replaceChildren(...(x.v === 'Sí' ? [campo(x, 'vence', 'Vence', { tipo: 'date' })] : [])); pv();
    return h('div', { class: 'item' }, h('div', { class: 'item-cab' }, h('span', {}, t), opciones(x, 'v', ['Sí', 'No'], t, pv)), v);
  })],
  acc: ['Accesorios', a => [...F.ACCESORIOS, null].map((t, i) => {
    const x = sub(a.acc, i);
    return h('div', { class: 'item' }, t ? h('div', { class: 'item-cab' }, h('span', {}, t), opciones(x, 'v', ['Sí', 'No'], t)) : [campo(x, 'nombre', 'Otro elemento'), opciones(x, 'v', ['Sí', 'No'], 'Otro elemento')],
      h('div', { class: 'cant-obs' }, campo(x, 'cant', 'Cantidad', { teclado: 'numeric' }), campo(x, 'obs', 'Observación')));
  })],
  insp: ['Inspección', a => [h('p', { class: 'nota' }, 'B bueno, R regular, M malo, N/A no aplica.'),
    !a.d.tipo && h('p', { class: 'alerta' }, 'Elige primero el tipo de equipo: de eso dependen los ítems de grúa y minibús.'),
    F.INSPECCION.map((g, gi) => (!g.tipo || g.tipo === a.d.tipo) && [h('h3', {}, g.g), g.items.map((t, i) => {
      const x = sub(a.insp, `${gi}_${i}`), o = h('div'), po = () => o.replaceChildren(...(x.v || x.obs ? [campo(x, 'obs', 'RM'.includes(x.v || '-') ? 'Qué tiene' : 'Observación')] : [])); po();
      return h('div', { class: 'item' }, h('p', { class: 'item-t' }, t), opciones(x, 'v', F.ESTADOS, t, po, 'estado'), o);
    })])]],
  neu: ['Neumáticos', a => [h('p', { class: 'nota' }, 'Profundidad de banda en mm. Marca «Dañado» si tiene cortes o daños.'),
    F.EJES.map((e, i) => {
      const t = { v: a.neu.ejes[i] === 'S' ? 'Simple' : a.neu.ejes[i] === 'D' ? 'Doble' : 'No tiene' };
      return h('fieldset', { class: 'eje' }, h('legend', {}, e), opciones(t, 'v', ['Simple', 'Doble', 'No tiene'], `Ruedas del ${e}`, v => { a.neu.ejes[i] = v === 'Simple' ? 'S' : v === 'Doble' ? 'D' : ''; cambio(); pintar(); }),
        a.neu.ejes[i] && h('div', { class: 'ruedas' }, F.ruedas(a.neu.ejes[i]).map(k => rueda(a, `${i + 1}${k}`, a.neu.ejes[i] === 'S' ? (k[0] === 'I' ? 'Izquierda' : 'Derecha') : F.POSICIONES.find(p => p[0] === k)[1]))),
        a.neu.ejes[i] && campo(a.neu.obs, i, 'Marca u observación'));
    }), h('fieldset', { class: 'eje' }, h('legend', {}, 'Repuesto'), h('div', { class: 'ruedas' }, rueda(a, 'REP', 'Repuesto')), campo(a.neu.obs, 4, 'Marca u observación'))]],
  dan: ['Daños', a => [h('p', { class: 'nota' }, 'Describe todo daño visible, aunque sea menor. Lo que no quede aquí al firmar se entiende inexistente.'),
    a.danos.map((x, i) => h('fieldset', { class: 'eje' }, h('legend', {}, `Daño ${i + 1}`), campo(x, 'zona', 'Zona del equipo'), campo(x, 'desc', 'Descripción', { area: true }),
      h('div', { class: 'minis' }, a.fotos.filter(f => f.slot === 'dano_' + x.id).map(f => h('button', { type: 'button', 'aria-label': `Ver foto del daño ${i + 1}`, onclick: () => verFoto(f) }, h('img', { src: f.mini, alt: '' })))),
      a.estado === 'borrador' && h('div', { class: 'fila-botones' }, h('button', { type: 'button', class: 'sec', onclick: () => ir(a.id, 'camara', 'dano_' + x.id, 'dan') }, 'Fotografiar daño'),
        h('button', { type: 'button', class: 'quitar', onclick: async () => {
          if (await dialogo('Quitar daño', h('p', {}, `Se borran el daño ${i + 1} y sus fotos.`), [['Conservar', false], ['Quitar', true, 'peligro']])) {
            for (const f of a.fotos.filter(f => f.slot === 'dano_' + x.id)) await quitarFoto(f.id);
            a.danos.splice(i, 1); cambio(); pintar(); } } }, 'Quitar')))),
    a.estado === 'borrador' && h('button', { type: 'button', class: 'sec ancho', onclick: () => { a.danos.push({ id: id(), zona: '', desc: '' }); a.sinDanos = false; cambio(); pintar(); } }, 'Agregar daño'),
    !a.danos.length && h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.sinDanos, disabled: a.estado !== 'borrador', onchange: e => { a.sinDanos = e.target.checked; cambio(); } }), 'Revisé el equipo y no tiene daños visibles')]],
  fot: ['Fotos', a => {
    const req = F.fotosRequeridas(a), ok = s => a.fotos.filter(f => f.slot === s.k), falta = req.filter(s => !ok(s).length && !a.omit[s.k]), om = req.filter(s => !ok(s).length && a.omit[s.k]).length;
    return [h('p', { class: falta.length ? 'alerta' : 'bien' }, falta.length ? `Faltan ${falta.length} de ${req.length} fotos.` : om ? `No falta ninguna foto por tomar. Hay ${om} omitida${om > 1 ? 's' : ''} con motivo.` : `Están las ${req.length} fotos requeridas.`),
      !a.d.tipo && h('p', { class: 'nota' }, 'Con el tipo de equipo y sus ejes definidos aparecen las fotos de grúa y de cada neumático.'),
      falta.length > 0 && a.estado === 'borrador' && h('button', { type: 'button', class: 'pri ancho', onclick: () => ir(a.id, 'camara', falta[0].k, 'fot') }, req.length === falta.length ? 'Empezar las fotos' : 'Seguir con las que faltan'),
      h('ul', { class: 'fotos' }, req.map(s => h('li', {}, h('div', { class: 'foto-cab' }, h('strong', {}, s.n), h('span', { class: ok(s).length ? 'ok' : a.omit[s.k] ? 'gris' : 'falta' }, ok(s).length ? (ok(s).length > 1 ? `${ok(s).length} fotos` : 'Lista') : a.omit[s.k] ? `No tomada: ${a.omit[s.k]}` : 'Falta')),
        h('div', { class: 'minis' }, ok(s).map(f => h('button', { type: 'button', 'aria-label': `Ver foto ${s.n}`, onclick: () => verFoto(f) }, h('img', { src: f.mini, alt: '' }))),
          a.estado === 'borrador' && h('button', { type: 'button', class: 'mas', 'aria-label': `${ok(s).length ? 'Agregar otra foto' : 'Tomar foto'}: ${s.n}`, onclick: () => ir(a.id, 'camara', s.k, 'fot') }, ok(s).length ? '+' : 'Tomar')))))];
  }],
  fir: ['Firmas', a => {
    const m = F.movimiento(a);
    if (!m) return h('p', { class: 'alerta' }, 'Elige primero el tipo de movimiento.');
    let borradas = false;
    if (a.estado === 'borrador') { const hh = huella(contenido(a)); for (const f of Object.values(a.firmas)) if (f.img && f.huella !== hh) { f.img = ''; f.huella = ''; borradas = true; } }
    if (borradas) cambio();
    return [h('p', { class: 'declaracion' }, F.DECLARACION), borradas && h('p', { class: 'alerta' }, 'El acta cambió después de firmada, así que las firmas se borraron. Hay que firmar de nuevo.'),
      [['entrega', 'Entrega'], ['recibe', 'Recibe']].map(([l, t]) => {
        const f = a.firmas[l], propia = m.morsi === l, u = pref('usuario') || {}, b = { bloqueado: !!f.img }; // tras firmar no se cambia la identidad
        if (a.estado === 'borrador') { if (propia) { f.empresa ||= F.EMPRESA; f.nombre ??= u.nombre; f.rut ??= u.rut; f.cargo ??= u.cargo; } else f.empresa ??= a.d.cliente; }
        return h('fieldset', { class: 'eje' }, h('legend', {}, `${t}${propia ? ' (MORSI)' : ''}`), campo(f, 'empresa', 'Empresa', b), campo(f, 'cargo', 'Cargo', b), campo(f, 'nombre', 'Nombre', b), campo(f, 'rut', 'RUT', { ...b, filtro: rutFmt }),
          panelFirma(a, f, t), !propia && !f.img && campo(f, 'motivo', 'Si no firma ahora, motivo', { nota: 'El correo le pedirá responder con su conformidad.' }));
      }),
      campo(a, 'correo', m.parte === 'cliente' ? 'Correo del cliente' : 'Correo del proveedor', { teclado: 'email', nota: `Recibe la copia en PDF. Puedes poner varios separados por coma. Siempre va copia a ${CORREO_MORSI}.` })];
  }],
  rev: ['Revisar y enviar', vistaRevisar],
};
const ppuFmt = v => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
function rueda(a, k, t) {
  const x = sub(a.neu.v, k);
  return h('div', { class: 'rueda' }, campo(x, 'mm', `${t} (mm)`, { teclado: 'decimal', filtro: decimal }),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: x.dano, disabled: a.estado !== 'borrador', onchange: e => { x.dano = e.target.checked; cambio(); } }), 'Dañado'));
}

/* ---------- firma ---------- */
function panelFirma(a, f, quien) {
  const caja = h('div', { class: 'firma' });
  const listo = () => caja.replaceChildren(h('img', { src: f.img, alt: `Firma de ${f.nombre || quien}` }), h('p', { class: 'nota' }, `Firmado el ${F.fechaHora(f.fecha)}`),
    a.estado === 'borrador' ? h('button', { type: 'button', class: 'sec', onclick: () => { f.img = ''; f.huella = ''; cambio(); pintar(); } }, 'Firmar de nuevo') : '');
  if (f.img) { listo(); return caja; }
  if (a.estado !== 'borrador') { caja.append(h('p', { class: 'nota' }, `Sin firma${f.motivo ? ': ' + f.motivo : ''}`)); return caja; }
  const c = h('canvas', { 'aria-label': `Recuadro para la firma: ${quien}` }), g = c.getContext('2d');
  let trazo = 0, ult = null, preparado = false;
  const prep = () => { const r = c.getBoundingClientRect(); if (!r.width) return; const k = Math.max(2, devicePixelRatio || 1); c.width = r.width * k; c.height = r.height * k; g.scale(k, k);
    g.fillStyle = '#fff'; g.fillRect(0, 0, r.width, r.height); g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#14264a'; trazo = 0; preparado = true; };
  requestAnimationFrame(() => { if (!preparado) prep(); });
  const pos = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener('pointerdown', e => { e.preventDefault(); if (!preparado) prep(); try { c.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ } ult = pos(e); });
  c.addEventListener('pointermove', e => { if (!ult) return; for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = pos(ev); g.beginPath(); g.moveTo(...ult); g.lineTo(...p); g.stroke(); trazo += Math.hypot(p[0] - ult[0], p[1] - ult[1]); ult = p; } });
  for (const ev of ['pointerup', 'pointercancel']) c.addEventListener(ev, () => { ult = null; });
  caja.append(c, h('div', { class: 'fila-botones' }, h('button', { type: 'button', class: 'sec', onclick: prep }, 'Limpiar'), h('button', { type: 'button', class: 'pri', onclick: () => {
    if (trazo < 40) return aviso('Firma dentro del recuadro antes de aceptar.');
    if (!f.nombre) return aviso('Escribe primero el nombre de quien firma.');
    Object.assign(f, { img: c.toDataURL('image/jpeg', .9), fecha: ahora(), huella: huella(contenido(a)), motivo: '' }); cambio(); pintar();
  } }, 'Aceptar firma')));
  return caja;
}

/* ---------- fotos ---------- */
async function guardarFoto(a, slot, blob, reemplaza) {
  const im = new Image(), u = URL.createObjectURL(blob); im.src = u;
  try { await im.decode(); } finally { URL.revokeObjectURL(u); }
  const dib = (lado, q, tipo) => { const k = Math.min(1, lado / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = im.naturalWidth * k; c.height = im.naturalHeight * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return tipo ? c.toDataURL('image/jpeg', q) : new Promise(ok => c.toBlob(ok, 'image/jpeg', q)); };
  const f = { id: id(), slot, hora: new Date().toISOString(), mini: dib(260, .6, 1) };
  const grande = await dib(1920, .88); // hasta 1920 px en el teléfono; el PDF usa hasta 1600
  if (!grande) throw new Error('El teléfono no pudo procesar la foto.');
  await poner('fotos', f.id, grande);
  if (reemplaza) await quitarFoto(reemplaza);
  a.fotos.push(f); delete a.omit[slot];
  await guardar();
  return f;
}
async function quitarFoto(idf) { A.fotos = A.fotos.filter(f => f.id !== idf); await guardar(); await borrar('fotos', idf); }
async function verFoto(f) {
  const b = await leer('fotos', f.id);
  if (!b) return aviso('Esa foto ya no está en el teléfono.');
  const u = URL.createObjectURL(b), s = F.fotosRequeridas(A).find(x => x.k === f.slot), r = ruta();
  const x = await dialogo(s?.n || 'Foto', h('div', { class: 'visor' }, h('img', { src: u, alt: s?.n || '' }), h('p', { class: 'nota' }, F.fechaHora(f.hora))),
    A.estado === 'borrador' ? [['Cerrar', 'c'], ['Borrar', 'b', 'quitar'], ['Repetir', 'r', 'pri']] : [['Cerrar', 'c']]);
  URL.revokeObjectURL(u);
  if (x === 'b') { await quitarFoto(f.id); pintar(); }
  if (x === 'r') { repetir = f.id; ir(A.id, 'camara', f.slot, r.paso); }
}

let flujo = null, repetir = null;
function apagarCamara() { flujo?.getTracks().forEach(t => t.stop()); flujo = null; }
async function encender() {
  if (flujo?.getVideoTracks()[0]?.readyState === 'live') return flujo;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('sin cámara');
  return flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
}
const MARCOS = { circulo: '<circle cx="50" cy="50" r="38"/>', placa: '<rect x="14" y="32" width="72" height="36" rx="3"/>',
  esquinas: '<path d="M6 22V6H22M78 6H94V22M94 78V94H78M22 94H6V78"/>' };

async function vistaCamara(slot, volver) {
  const a = A, req = F.fotosRequeridas(a), i = req.findIndex(s => s.k === slot), s = req[i];
  if (!s || a.estado !== 'borrador') return ir(a.id, volver || 'fot');
  const rep = repetir; repetir = null;
  const salir = () => { apagarCamara(); ir(a.id, volver || 'fot'); };
  const tomada = k => a.fotos.some(f => f.slot === k);
  const otra = k => { const n = req.length; for (let j = 1; j < n; j++) { const x = req[(i + j) % n]; if (!tomada(x.k) && !a.omit[x.k] && x.k !== k) return x; } return null; };
  const seguir = () => { // en el recorrido de fotos pasa a la que falta; desde otro paso, vuelve a él
    const p = volver === 'fot' ? otra(s.k) : null;
    if (p) ir(a.id, 'camara', p.k, volver); else { if (volver === 'fot') aviso('No quedan fotos por tomar.'); salir(); }
  };
  const hechas = req.filter(x => tomada(x.k)).length;
  const video = h('video', { playsinline: true, muted: true, autoplay: true }); video.muted = true;
  const marco = h('div', { class: 'marco', 'aria-hidden': 'true' }); marco.innerHTML = `<svg viewBox="0 0 100 100" ${s.forma ? '' : 'preserveAspectRatio="none"'}>${MARCOS[s.forma || 'esquinas']}</svg>`;
  const disparo = h('button', { type: 'button', class: 'disparo', 'aria-label': `Tomar foto: ${s.n}`, disabled: true });
  const visor = h('div', { class: 'cam-visor' }, video, marco), pie = h('div', { class: 'cam-pie' });
  const archivo = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: () => { if (archivo.files[0]) revisar(archivo.files[0]); archivo.value = ''; } });
  const luz = h('button', { type: 'button', class: 'cam-b', hidden: true, 'aria-pressed': 'false', onclick: async () => { const on = luz.getAttribute('aria-pressed') !== 'true'; try { await flujo.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); luz.setAttribute('aria-pressed', String(on)); } catch { luz.hidden = true; } } }, 'Luz');
  const botones = () => pie.replaceChildren(h('button', { type: 'button', class: 'cam-b', onclick: omitir }, 'No se puede'), disparo, luz.hidden ? h('span', { class: 'cam-b vacio' }) : luz);
  const cam = h('section', { class: 'camara', 'aria-label': `Cámara: ${s.n}` },
    h('header', { class: 'cam-cab' }, h('button', { type: 'button', class: 'cam-b', onclick: salir }, 'Cerrar'), h('span', {}, `${hechas} de ${req.length} listas`)),
    visor, h('div', { class: 'cam-guia', role: 'status' }, h('p', { class: 'cam-n' }, s.n), h('p', {}, s.pista)), pie, archivo);
  $('#app').replaceChildren(cam); botones(); $('#aviso').hidden = true;
  const encuadra = () => { const k = Math.min(visor.clientWidth / (video.videoWidth || 1), visor.clientHeight / (video.videoHeight || 1)); if (video.videoWidth) { marco.style.width = video.videoWidth * k + 'px'; marco.style.height = video.videoHeight * k + 'px'; } };
  video.addEventListener('resize', encuadra); new ResizeObserver(encuadra).observe(visor);

  async function omitir() {
    const o = { m: a.omit[s.k] || '' };
    const r = await dialogo('¿Por qué no se puede tomar?', campo(o, 'm', `Motivo: ${s.n}`, { libre: true, nota: 'Queda escrito en el acta.' }), [['Volver', false], ['Omitir foto', () => o.m.trim() ? true : (aviso('Escribe el motivo.'), undefined), 'pri']]);
    if (r) { a.omit[s.k] = o.m.trim(); await guardar(); seguir(); }
  }
  async function revisar(blob) {
    const u = URL.createObjectURL(blob);
    video.pause(); marco.hidden = true;
    const im = h('img', { src: u, alt: `Foto tomada: ${s.n}`, class: 'cam-foto' }); visor.append(im);
    const cerrar = () => { im.remove(); URL.revokeObjectURL(u); marco.hidden = false; video.play().catch(() => {}); botones(); };
    const usar = async mas => {
      pie.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try { await guardarFoto(a, s.k, blob, rep); } catch (e) { aviso(e.message.includes('quota') ? 'No queda espacio en el teléfono.' : `No se guardó la foto: ${e.message}`); return cerrar(); }
      URL.revokeObjectURL(u);
      if (mas) vistaCamara(slot, volver); else seguir();
    };
    pie.replaceChildren(h('button', { type: 'button', class: 'cam-b', onclick: cerrar }, 'Repetir'), h('button', { type: 'button', class: 'cam-usar', onclick: () => usar(false) }, 'Usar foto'), h('button', { type: 'button', class: 'cam-b', onclick: () => usar(true) }, 'Usar y tomar otra'));
  }
  disparo.addEventListener('click', async () => {
    disparo.disabled = true;
    const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .92));
    disparo.disabled = false;
    if (b) revisar(b); else aviso('No se pudo tomar la foto. Inténtalo otra vez.');
  });
  try {
    const st = await encender();
    if (!cam.isConnected) { if (ruta().paso !== 'camara') apagarCamara(); return; }
    const lista = () => { if (video.videoWidth && cam.isConnected) { disparo.disabled = false; encuadra(); } };
    for (const ev of ['loadedmetadata', 'loadeddata', 'canplay', 'playing', 'timeupdate']) video.addEventListener(ev, lista);
    video.srcObject = st; video.play().catch(() => {}); // sin esperar: en algunos teléfonos play() tarda o no responde
    const t = st.getVideoTracks()[0]; luz.hidden = !t.getCapabilities?.().torch; botones();
    t.onended = () => { if (cam.isConnected) vistaCamara(slot, volver); };
    lista();
  } catch (e) {
    if (!cam.isConnected) return;
    const negado = e.name === 'NotAllowedError';
    visor.replaceChildren(h('div', { class: 'cam-error' }, h('p', {}, negado ? 'La app no tiene permiso para usar la cámara. Actívalo en los ajustes del navegador, o usa la cámara del teléfono.' : 'No se pudo abrir la cámara dentro de la app. Usa la cámara del teléfono.'),
      h('button', { type: 'button', class: 'pri', onclick: () => archivo.click() }, `Abrir cámara: ${s.n}`)));
  }
}
document.addEventListener('visibilitychange', () => { if (ruta().paso !== 'camara') return; if (document.hidden) apagarCamara(); else pintar(); });

/* ---------- revisar, finalizar y enviar ---------- */
function vistaRevisar(a) {
  const c = armarCorreo(datosCorreo(a)), p = pendientes(a), graves = p.filter(x => x.grave), leves = p.filter(x => !x.grave);
  const lista = (xs, cl) => h('ul', { class: 'pend ' + cl }, xs.map(x => h('li', {}, h('button', { type: 'button', onclick: () => ir(a.id, x.paso) }, h('strong', {}, PASOS[x.paso][0]), ' ', x.t))));
  const ver = h('button', { type: 'button', class: 'sec ancho', onclick: () => abrirPdf(a, ver) }, a.estado === 'borrador' ? 'Ver borrador del PDF' : 'Abrir o compartir el PDF');
  if (a.estado === 'borrador') return [
    graves.length > 0 && [h('h3', {}, 'Falta para poder enviar'), lista(graves, 'grave')], leves.length > 0 && [h('h3', {}, 'Conviene completar'), lista(leves, 'leve')],
    !p.length && h('p', { class: 'bien' }, 'El acta está completa.'), ver,
    h('button', { type: 'button', class: 'pri ancho', disabled: graves.length > 0, onclick: () => finalizar(a, leves) }, 'Finalizar y enviar')];
  const env = $('#app').dataset.enviando === a.id;
  return [h('p', { class: a.estado === 'enviada' ? 'bien' : 'alerta', role: 'status' }, a.estado === 'enviada' ? `Enviada el ${F.fechaHora(a.enviadaEl)} a ${[...a.para, CORREO_MORSI].join(', ')}.`
    : env ? 'Enviando. Mantén la app abierta.' : `Pendiente de envío a ${[...a.para, CORREO_MORSI].join(', ')}. Se envía sola al volver la señal, con la app abierta.`),
    a.error && a.estado === 'pendiente' && !env && h('p', { class: 'nota' }, `Último intento: ${a.error}`),
    a.estado === 'pendiente' && h('button', { type: 'button', class: 'pri ancho', disabled: env, onclick: enviarPendientes }, 'Enviar ahora'), ver,
    h('button', { type: 'button', class: 'sec ancho', disabled: env, onclick: () => cambiarDestino(a) }, a.estado === 'enviada' ? 'Enviar otra copia' : 'Corregir destinatarios'),
    h('h3', {}, c.asunto), h('p', { class: 'nota' }, `Adjunto: ${a.archivo} (${(a.peso / 1e6).toFixed(1).replace('.', ',')} MB)`), h('p', { class: 'nota' }, 'El acta está cerrada y ya no se puede modificar. Puedes recorrer sus pasos para consultarla.')];
}
function resumenCorreo(a, para) {
  const c = armarCorreo(datosCorreo(a));
  return h('dl', { class: 'correo' }, h('dt', {}, 'Para'), h('dd', {}, para.join(', ') || CORREO_MORSI), para.length > 0 && [h('dt', {}, 'Copia'), h('dd', {}, CORREO_MORSI)],
    h('dt', {}, 'Asunto'), h('dd', {}, c.asunto), h('dt', {}, 'Texto'), h('dd', { class: 'texto' }, c.texto), h('dt', {}, 'Adjunto'), h('dd', {}, a.archivo || F.nombrePdf(a)));
}
function revisaDestino(s) {
  const l = correos(s).filter(x => x !== CORREO_MORSI), mal = l.filter(x => !esCorreo(x));
  if (mal.length) { aviso(`Correo mal escrito: ${mal.join(', ')}`); return null; }
  if (l.length > 5) { aviso('El máximo es 5 correos, además de la copia a MORSI.'); return null; }
  return l;
}
async function finalizar(a, leves) {
  const hh = huella(contenido(a));
  if (Object.values(a.firmas).some(f => f.img && f.huella !== hh)) return ir(a.id, 'fir');
  const para = revisaDestino(a.correo); if (!para) return;
  const r = await dialogo('Confirma el envío', h('div', {}, leves.length > 0 && h('p', { class: 'alerta' }, `Quedan ${leves.length} puntos sin completar. Después de enviar, el acta no se puede modificar.`),
    !para.length && h('p', { class: 'alerta' }, 'No escribiste el correo de la otra parte: la copia llegará solo a MORSI.'), resumenCorreo(a, para)), [['Volver', false], ['Enviar ahora', true, 'pri']]);
  if (!r) return;
  const pr = h('p', { role: 'status' }, 'Preparando el PDF…'), esp = h('dialog', { 'aria-label': 'Preparando' }, pr); esp.addEventListener('cancel', e => e.preventDefault()); document.body.append(esp); esp.showModal();
  try {
    const pdf = await generarPdf(a, k => leer('fotos', k), { avance: (n, t) => { pr.textContent = `Preparando el PDF: foto ${n} de ${t}`; } });
    if (pdf.size > MAX_PDF) throw new Error('El PDF quedó demasiado grande para el correo. Borra fotos repetidas e inténtalo de nuevo.');
    await poner('pdfs', a.id, pdf);
    Object.assign(a, { estado: 'pendiente', finalizada: Date.now(), para, archivo: F.nombrePdf(a), peso: pdf.size, envioId: a.id + '-1', envios: 1, error: '' });
    await guardar(); recordarEquipo(a);
  } catch (e) { aviso(`No se pudo preparar el acta: ${e.message}`); return; } finally { esp.close(); esp.remove(); }
  pintar(); enviarPendientes();
}
async function cambiarDestino(a) {
  const o = { c: a.estado === 'pendiente' ? a.para.join(', ') : '' };
  const r = await dialogo(a.estado === 'enviada' ? 'Enviar otra copia' : 'Corregir destinatarios', h('div', {}, campo(o, 'c', 'Correos, separados por coma', { teclado: 'email', libre: true }), h('p', { class: 'nota' }, `Va el mismo PDF, con copia a ${CORREO_MORSI}.`)), [['Volver', false], ['Continuar', () => revisaDestino(o.c) || undefined, 'pri']]);
  if (!r) return;
  if (!await dialogo('Confirma el envío', resumenCorreo(a, r), [['Volver', false], ['Enviar ahora', true, 'pri']])) return;
  const n = (a.envios || 1) + 1; // envío nuevo: otro identificador, para que el servidor no lo tome por repetido
  Object.assign(a, { estado: 'pendiente', para: r, envios: n, envioId: `${a.id}-${n}`, error: '' }); await guardar(); pintar(); enviarPendientes();
}
async function abrirPdf(a, boton) {
  const t = boton.textContent; boton.disabled = true; boton.textContent = 'Preparando el PDF…';
  try {
    const b = a.estado === 'borrador' ? await generarPdf(a, k => leer('fotos', k), { borrador: true }) : await leer('pdfs', a.id);
    if (!b) throw new Error('no está en el teléfono');
    const nombre = a.archivo || 'BORRADOR_' + F.nombrePdf(a), arch = new File([b], nombre, { type: 'application/pdf' }), u = URL.createObjectURL(b);
    await dialogo('PDF listo', h('p', {}, `${nombre} · ${(b.size / 1e6).toFixed(1).replace('.', ',')} MB`), [['Cerrar', 'c'],
      navigator.canShare?.({ files: [arch] }) && ['Compartir', () => { navigator.share({ files: [arch], title: nombre }).catch(() => {}); return undefined; }],
      ['Abrir', () => { const l = h('a', { href: u, target: '_blank', rel: 'noopener' }); document.body.append(l); l.click(); l.remove(); return undefined; }, 'pri']].filter(Boolean));
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  } catch (e) { aviso(`No se pudo abrir el PDF: ${e.message}`); } finally { boton.disabled = false; boton.textContent = t; }
}

/* ---------- pantallas ---------- */
const ruta = () => { const [, x, paso, slot, volver] = location.hash.split('/'); return x === 'ajustes' ? { ajustes: true } : { id: x, paso, slot, volver }; };
function ir(...p) { const n = '#/' + p.filter(Boolean).join('/'); if (location.hash === n) pintar(); else if (ruta().paso === 'camara') location.replace(n); else location.hash = n; }

async function vistaLista() {
  A = null;
  const as = (await todas()).sort((x, y) => (y.modificada || y.creada) - (x.modificada || x.creada)), est = { borrador: 'Borrador', pendiente: 'Pendiente de envío', enviada: 'Enviada' };
  return [h('header', { class: 'cab' }, h('img', { src: 'logo.jpg', alt: 'MORSI', class: 'logo' }), h('h1', {}, 'Actas de equipos'), h('button', { type: 'button', class: 'sec chico', onclick: () => ir('ajustes') }, 'Ajustes')),
    h('main', {}, LOCAL && !window.CONFIG.SERVICIO && h('p', { class: 'alerta' }, 'Modo de prueba: las actas se guardan en este computador y no se envía ningún correo.'),
      h('button', { type: 'button', class: 'pri ancho', onclick: async () => { const a = nueva(); await poner('actas', a.id, a); ir(a.id, 'mov'); } }, 'Nueva acta'),
      !as.length && h('p', { class: 'vacio-txt' }, 'Aquí aparecerán las actas de entrega y devolución que hagas en este teléfono.'),
      h('ul', { class: 'actas' }, as.map(a => h('li', {}, h('button', { type: 'button', class: 'acta', onclick: () => ir(a.id, a.estado === 'borrador' ? 'mov' : 'rev') },
        h('strong', {}, a.d.ppu || 'Sin patente'), h('span', { class: 'e-' + a.estado }, $('#app').dataset.enviando === a.id ? 'Enviando' : est[a.estado]), h('span', { class: 'det' }, [a.mov || 'Sin movimiento', a.d.cliente, F.fechaHora(a.d.fecha)].filter(Boolean).join(' · '))),
        h('button', { type: 'button', class: 'quitar chico', 'aria-label': `Borrar el acta ${a.d.ppu || 'sin patente'}`, onclick: () => eliminar(a) }, 'Borrar')))))];
}
async function eliminar(a) {
  if (enviando && a.estado === 'pendiente') return aviso('Espera a que termine el envío.');
  if (!await dialogo('Borrar acta', h('p', {}, `${a.estado === 'enviada' ? 'La copia enviada por correo se conserva.' : 'Esta acta todavía no se ha enviado.'} Se borran del teléfono el acta y sus ${a.fotos.length} fotos, y no se pueden recuperar.`), [['Conservar', false], ['Borrar', true, 'peligro']])) return;
  for (const f of a.fotos) await borrar('fotos', f.id);
  await borrar('pdfs', a.id); await borrar('actas', a.id); pintar();
}
function vistaAjustes() {
  A = null;
  const u = pref('usuario') || {}, o = { clave: pref('clave') || '' };
  const g = h('button', { type: 'submit', class: 'pri ancho' }, 'Guardar y comprobar');
  return [h('header', { class: 'cab' }, pref('clave') && h('button', { type: 'button', class: 'sec chico', onclick: () => ir() }, 'Volver'), h('h1', {}, 'Ajustes de este teléfono')),
    h('main', {}, h('form', { onsubmit: async e => {
      e.preventDefault(); if (!u.nombre || !o.clave) return aviso('Escribe tu nombre y la clave.');
      pref('usuario', u); g.disabled = true; g.textContent = 'Comprobando…'; const antes = pref('clave'); pref('clave', o.clave.trim());
      try { const r = await llamar({ accion: 'catalogo' }); pref('catalogo', r.catalogo); aviso('Clave correcta. Teléfono listo para usar sin señal.'); ir(); enviarPendientes(); }
      catch (x) { pref('clave', antes); aviso(x.message); g.disabled = false; g.textContent = 'Guardar y comprobar'; }
    } }, h('p', { class: 'nota' }, 'Tus datos se escriben solos en la firma de MORSI. La clave se pide una sola vez y necesita señal.'),
      campo(u, 'nombre', 'Tu nombre', { libre: true, auto: 'name' }), campo(u, 'rut', 'Tu RUT', { libre: true, filtro: rutFmt }), campo(u, 'cargo', 'Tu cargo', { libre: true }), campo(o, 'clave', 'Clave de la empresa', { libre: true, tipo: 'password' }), g))];
}
function vistaActa(a, paso) {
  const ks = Object.keys(PASOS), i = ks.indexOf(paso), p = pendientes(a), [t, f] = PASOS[paso];
  const nav = h('nav', { class: 'pasos', 'aria-label': 'Pasos del acta' }, ks.map(k => { const g = p.filter(x => x.paso === k), n = k === 'rev' ? '' : g.length ? '' : 'listo';
    return h('button', { type: 'button', class: n, 'aria-current': k === paso ? 'step' : null, 'aria-label': PASOS[k][0] + (n ? ', completo' : ''), onclick: () => ir(a.id, k) }, PASOS[k][0]); }));
  requestAnimationFrame(() => { const x = nav.querySelector('[aria-current]'); if (x) nav.scrollLeft = x.offsetLeft - nav.clientWidth / 2 + x.offsetWidth / 2; });
  return [h('header', { class: 'cab' }, h('button', { type: 'button', class: 'sec chico', onclick: () => ir() }, 'Actas'), h('p', { class: 'titulo' }, h('strong', {}, a.d.ppu || 'Acta nueva'), h('span', {}, a.mov || ''))), nav,
    h('main', { class: 'paso-' + paso }, h('h1', {}, t), a.estado !== 'borrador' && paso !== 'rev' && h('p', { class: 'nota' }, 'Acta cerrada, solo lectura.'), f(a)),
    h('footer', { class: 'pie' }, i > 0 && h('button', { type: 'button', class: 'sec', onclick: () => ir(a.id, ks[i - 1]) }, 'Anterior'), i < ks.length - 1 && h('button', { type: 'button', class: 'pri', onclick: () => ir(a.id, ks[i + 1]) }, `Seguir: ${PASOS[ks[i + 1]][0]}`))];
}
let turno = 0, anterior = '';
async function pintar() {
  const n = ++turno, r = ruta();
  if (r.paso !== 'camara') apagarCamara();
  if (tGuardar) await guardar();
  if (!pref('clave') && !r.ajustes) { location.replace('#/ajustes'); return; }
  let v;
  if (r.ajustes) v = vistaAjustes();
  else if (!r.id) v = await vistaLista();
  else {
    if (A?.id !== r.id) { const a = await leer('actas', r.id); if (n !== turno) return; A = a; }
    if (!A) { ir(); return; }
    if (r.paso === 'camara') { anterior = location.hash; return vistaCamara(r.slot, r.volver); }
    v = vistaActa(A, PASOS[r.paso] ? r.paso : 'mov');
  }
  if (n !== turno) return;
  const y = scrollY;
  $('#app').replaceChildren(...v.flat(9).filter(Boolean));
  scrollTo(0, anterior === location.hash ? y : 0); anterior = location.hash;
}
addEventListener('hashchange', pintar);
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
pintar().then(enviarPendientes);
