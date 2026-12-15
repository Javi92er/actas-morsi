// Genera el PDF del acta en el propio teléfono, sin librerías ni internet. Replica el formato F-O4-01.
import * as F from './formato.js';

// Anchos de Helvetica y Helvetica-Bold (caracteres 32 a 255, WinAnsi), en milésimas.
const ANCHO = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,0,556,1000,222,556,333,1000,556,556,333,1000,667,333,1000,1000,611,1000,1000,222,222,333,333,350,556,1000,333,1000,500,333,944,1000,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const ANCHO_B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,0,556,1000,278,556,500,1000,556,556,333,1000,667,333,1000,1000,611,1000,1000,278,278,500,500,350,556,1000,333,1000,556,333,944,1000,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
const CP1252 = '€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8dŽ\x8f\x90‘’“”•–—˜™š›œ\x9džŸ';
const NO = '☐', SI = '☒';
const INK = [28, 40, 48], MUTED = [91, 105, 115], BORDE = [138, 153, 163], BANDA = [220, 230, 236], ETIQ = [241, 244, 246], ROJO = [178, 59, 46];

function byte(c) {
  const n = c.codePointAt(0);
  if ((n >= 32 && n < 127) || (n >= 160 && n < 256)) return n;
  const i = CP1252.indexOf(c);
  return i >= 0 && c.length === 1 ? 128 + i : c === NO || c === SI ? 0 : 63;
}
const prepara = s => [...String(s ?? '').normalize('NFC').replace(/\p{Extended_Pictographic}|️|‍/gu, m => m === NO || m === SI ? m : '').replace(/\t/g, ' ')];
const anchoTexto = (s, size, b) => { let w = 0; for (const c of s) { const n = byte(c); w += n ? (b ? ANCHO_B : ANCHO)[n - 32] : 900; } return w * size / 1000; };

function partir(texto, size, b, max) {
  const out = [];
  for (const linea of prepara(texto).join('').split('\n')) {
    let act = '';
    for (let pal of linea.split(' ')) {
      const prueba = act ? act + ' ' + pal : pal;
      if (anchoTexto(prueba, size, b) <= max) { act = prueba; continue; }
      if (act) out.push(act);
      while (anchoTexto(pal, size, b) > max) {
        let n = 1;
        while (n < pal.length && anchoTexto(pal.slice(0, n + 1), size, b) <= max) n++;
        out.push(pal.slice(0, n)); pal = pal.slice(n);
      }
      act = pal;
    }
    out.push(act);
  }
  return out;
}

const PW = 612, PH = 792, MX = 42.5, MY = 34, PIE = 38, W = PW - 2 * MX;

class Pdf {
  constructor(pie) { this.pag = []; this.img = []; this.pie = pie; this.nueva(); }
  nueva() { this.c = []; this.usa = new Set(); this.pag.push({ c: this.c, usa: this.usa }); this.y = MY; }
  cabe(h) { if (this.y + h > PH - PIE) { this.nueva(); return false; } return true; }
  rect(x, y, w, h, fondo, borde) {
    const r = `${x.toFixed(2)} ${(PH - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`;
    if (fondo) this.c.push(`${rgb(fondo)} rg ${r} f`);
    if (borde) this.c.push(`0.5 w ${rgb(borde)} RG ${r} S`);
  }
  texto(x, y, s, size, b, color = INK) { // y = línea base desde arriba
    let buf = '', x0 = x;
    const vacia = () => { if (buf) this.c.push(`BT /F${b ? 2 : 1} ${size} Tf ${rgb(color)} rg ${x0.toFixed(2)} ${(PH - y).toFixed(2)} Td <${buf}> Tj ET`); buf = ''; };
    for (const c of s) {
      const n = byte(c);
      if (n) { buf += n.toString(16).padStart(2, '0'); x += (b ? ANCHO_B : ANCHO)[n - 32] * size / 1000; continue; }
      vacia();
      const l = size * 0.72, yy = y - size * 0.68;
      this.rect(x + size * 0.06, yy, l, l, null, INK);
      if (c === SI) { const a = x + size * 0.06, k = v => (PH - v).toFixed(2);
        this.c.push(`1.1 w ${rgb(INK)} RG ${(a + 1.2).toFixed(2)} ${k(yy + 1.2)} m ${(a + l - 1.2).toFixed(2)} ${k(yy + l - 1.2)} l ${(a + l - 1.2).toFixed(2)} ${k(yy + 1.2)} m ${(a + 1.2).toFixed(2)} ${k(yy + l - 1.2)} l S`); }
      x += size * 0.9; x0 = x;
    }
    vacia();
  }
  imagen(img, x, y, w, h) {
    let i = this.img.indexOf(img);
    if (i < 0) i = this.img.push(img) - 1;
    this.usa.add(i);
    const k = Math.min(w / img.w, h / img.h), iw = img.w * k, ih = img.h * k;
    this.c.push(`q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${(x + (w - iw) / 2).toFixed(2)} ${(PH - y - (h + ih) / 2).toFixed(2)} cm /I${i} Do Q`);
  }
  /** Fila de tabla. Celda: {w, t, b, f (fondo), s (tamaño), al, color, img}. w en proporción del ancho útil. */
  fila(celdas, min = 13.4, junto = 0) {
    const tot = celdas.reduce((s, c) => s + c.w, 0);
    let alto = min;
    for (const c of celdas) {
      c.px = c.w / tot * W; c.s ??= 8;
      c.l = c.t == null || c.t === '' ? [] : partir(c.t, c.s, c.b, c.px - 7);
      alto = Math.max(alto, c.l.length * c.s * 1.2 + 3.8);
    }
    this.cabe(alto + junto);
    let x = MX;
    for (const c of celdas) {
      this.rect(x, this.y, c.px, alto, c.f, BORDE);
      if (c.img) this.imagen(c.img, x + 3, this.y + 2, c.px - 6, alto - 4);
      let ty = this.y + (alto - c.l.length * c.s * 1.2) / 2 + c.s * 0.93;
      for (const l of c.l) { this.texto(c.al === 'c' ? x + (c.px - anchoTexto(l, c.s, c.b)) / 2 : x + 3.5, ty, l, c.s, c.b, c.color); ty += c.s * 1.2; }
      x += c.px;
    }
    this.y += alto;
  }
  seccion(t, junto = 34) { this.y += 4; this.fila([{ w: 1, t, b: true, f: BANDA, s: 9.5 }], 16, junto); }
  blob() {
    const enc = new TextEncoder(), partes = [], pos = []; let n = 0;
    const add = p => { const b = typeof p === 'string' ? enc.encode(p) : p; partes.push(b); n += b.length; };
    const obj = (i, ...p) => { pos[i] = n; add(`${i} 0 obj\n`); p.forEach(add); add('\nendobj\n'); };
    add('%PDF-1.4\n%'); add(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 10]));
    const I0 = 5, P0 = I0 + this.img.length, np = this.pag.length;
    obj(1, '<</Type/Catalog/Pages 2 0 R>>');
    obj(2, `<</Type/Pages/Count ${np}/Kids[${this.pag.map((_, i) => `${P0 + i * 2} 0 R`).join(' ')}]>>`);
    obj(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
    obj(4, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
    this.img.forEach((m, i) => obj(I0 + i, `<</Type/XObject/Subtype/Image/Width ${m.w}/Height ${m.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${m.bytes.length}>>\nstream\n`, m.bytes, '\nendstream'));
    this.pag.forEach((p, i) => {
      this.c = p.c;
      this.texto(MX, PH - 26, `${this.pie}   ·   Página ${i + 1} de ${np}`, 7.5, false, MUTED);
      const s = p.c.join('\n');
      obj(P0 + i * 2, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW} ${PH}]/Contents ${P0 + i * 2 + 1} 0 R/Resources<</Font<</F1 3 0 R/F2 4 0 R>>/XObject<<${[...p.usa].map(k => `/I${k} ${I0 + k} 0 R`).join('')}>>>>>>`);
      obj(P0 + i * 2 + 1, `<</Length ${s.length}>>\nstream\n${s}\nendstream`);
    });
    const x = n, tot = P0 + np * 2;
    add(`xref\n0 ${tot}\n0000000000 65535 f \n${Array.from({ length: tot - 1 }, (_, i) => String(pos[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}`);
    add(`trailer\n<</Size ${tot}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
    return new Blob(partes, { type: 'application/pdf' });
  }
}
const rgb = c => c.map(v => (v / 255).toFixed(3)).join(' ');

/** Foto -> JPEG que cabe en `tope` bytes, bajando calidad y luego tamaño. */
const NIVELES = [[1600, .82], [1600, .7], [1400, .62], [1200, .55], [1000, .5], [800, .45]];
export async function comprimir(blob, tope) {
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image(); im.src = url; await im.decode();
    let r;
    for (const [lado, q] of NIVELES) {
      const k = Math.min(1, lado / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
      if (!b) throw new Error('El teléfono no pudo procesar una foto. Cierra otras aplicaciones e inténtalo de nuevo.');
      r = { w: c.width, h: c.height, bytes: new Uint8Array(await b.arrayBuffer()) };
      c.width = c.height = 0; // libera memoria en iPhone
      if (r.bytes.length <= tope) break;
    }
    return r;
  } finally { URL.revokeObjectURL(url); }
}

// Gmail admite 25 MB contando la codificación del adjunto (+37 %): 15 MB de fotos dejan margen.
export const MAX_FOTOS = 15e6, MAX_PDF = 17.5e6;

const fijo = t => t.replace(/ /g, '\u00a0'); // no separar la casilla de su texto
const marca = (op, v) => op.map(o => fijo(`${o === v ? SI : NO} ${o}`)).join('   ');
const num = v => v || '';

/** leerFoto(id) -> Blob. avance(hechas, total) informa el progreso. */
export async function generarPdf(a, leerFoto, { borrador = false, avance = () => {} } = {}) {
  const d = a.d, mov = F.movimiento(a), fotos = F.fotosNumeradas(a), req = F.fotosRequeridas(a);
  const p = new Pdf(`${F.CODIGO} Acta de entrega y devolución de equipo · Rev. 0 · ${a.numero || 'sin N°'} · ${d.ppu || 'sin PPU'}`);
  const logo = await comprimir(await (await fetch('logo.jpg')).blob(), 1e6);
  const et = (t, w) => ({ w, t, b: true, f: ETIQ, s: 8 }), va = (t, w) => ({ w, t, s: 8.5 });

  if (borrador) { p.texto(MX, p.y + 6, 'BORRADOR: acta sin finalizar', 10, true, ROJO); p.y += 14; }
  const y0 = p.y;
  p.fila([{ w: 3.2, img: logo }, { w: 10.19 }, { w: 5.2, s: 8, t: `Código: ${F.CODIGO}\nRevisión: ${F.REVISION}\nN° de acta: ${a.numero || 'sin asignar'}` }], 60);
  const cx = MX + 3.2 / 18.59 * W, cw = 10.19 / 18.59 * W;
  let ty = y0 + 20;
  for (const l of partir(F.TITULO, 13, true, cw - 10)) { p.texto(cx + (cw - anchoTexto(l, 13, true)) / 2, ty, l, 13, true); ty += 15; }
  const sub = `${F.EMPRESA} · RUT ${F.RUT_EMPRESA}`;
  p.texto(cx + (cw - anchoTexto(sub, 8, false)) / 2, ty, sub, 8, false, MUTED);

  p.y += 4;
  p.fila([et('Tipo de movimiento', 3.4), { w: 15.19, s: 7.6, t: marca(F.MOVIMIENTOS.map(m => m.n), a.mov) }]);

  p.seccion('1. Datos del movimiento');
  const par = (k1, v1, k2, v2) => p.fila([et(k1, 3.4), va(v1, 5.9), et(k2, 4), va(v2, 5.29)], 17);
  par('Cliente / proveedor', d.cliente, 'RUT', d.rut);
  par('Faena y lugar exacto', d.faena, 'Fecha y hora', F.fechaHora(d.fecha));
  par('OC del cliente N°', d.oc, 'Cotización N°', d.cot);
  par('Guía de despacho N°', d.gd, 'Acta de entrega asociada (si es devolución)', d.actaAsociada);
  par('Inicio / término de cobro', F.fechaCorta(d.cobro), 'Reemplaza al equipo PPU', d.reemplaza);

  p.seccion('2. Identificación del equipo');
  const par2 = (k1, v1, k2, v2) => p.fila([et(k1, 3.4), va(v1, 5), et(k2, 2.7), va(v2, 7.49)], 17);
  par2('Patente (PPU)', d.ppu, 'Tipo', marca(F.TIPOS, d.tipo) + (d.tipo === 'Otro' && d.tipoOtro ? ': ' + d.tipoOtro : ''));
  par2('Marca y modelo', d.modelo, 'Año / color', [d.anio, d.color].filter(Boolean).join(' / '));
  par2('N° de chasis (VIN)', d.vin, 'N° de motor', d.motor);
  par2('Grúa: marca y modelo', d.grua, 'Grúa: N° de serie', d.gruaSerie);
  par2('Propietario', `${d.propietario === 'MOSI' ? SI : NO} MOSI   ${d.propietario === 'Tercero' ? SI : NO} Tercero${d.tercero ? ': ' + d.tercero : ''}`,
    'Tracción', marca(F.TRACCIONES, d.traccion) + (d.traccion && !F.TRACCIONES.includes(d.traccion) ? `   ${SI} ${d.traccion}` : ''));

  p.seccion('3. Lecturas al momento de la entrega o devolución', 45);
  const L = [3.3, 3.3, 3.3, 4.4, 4.29];
  p.fila(['Odómetro (km)', 'Horómetro motor (h)', 'Horómetro grúa / PTO (h)', 'Nivel de combustible', 'Nivel de AdBlue (si aplica)'].map((t, i) => et(t, L[i])), 15, 20);
  p.fila([{ w: L[0], t: F.numero(d.km), b: true, s: 10 }, { w: L[1], t: F.numero(d.horometro), b: true, s: 10 }, { w: L[2], t: F.numero(d.horometroGrua), b: true, s: 10 },
    { w: L[3], s: 7.6, t: F.NIVELES.map(n => `${n === d.combustible ? SI : NO} ${n}`).join('  ') }, { w: L[4], s: 7.6, t: F.NIVELES.map(n => `${n === d.adblue ? SI : NO} ${n}`).join('  ') }], 20);

  const sn = (v, w) => [{ w, t: v === 'Sí' ? SI : NO, al: 'c', s: 8.5 }, { w, t: v === 'No' ? SI : NO, al: 'c', s: 8.5 }];
  p.seccion('4. Documentación a bordo');
  const cabDoc = [et('Documento', 4.4), { ...et('Sí', .9), al: 'c' }, { ...et('No', .9), al: 'c' }, et('Vence', 3.095)];
  p.fila([...cabDoc, ...cabDoc.map(c => ({ ...c }))], 14, 15);
  for (let i = 0; i < 6; i++) p.fila([i, i + 6].flatMap(k => { const x = a.doc[k] || {}; return [{ w: 4.4, t: F.DOCUMENTOS[k] }, ...sn(x.v, .9), { w: 3.095, t: x.v === 'Sí' ? F.fechaCorta(x.vence) : '' }]; }));

  p.seccion('5. Elementos de seguridad y accesorios');
  const cabAcc = [et('Elemento', 4), et('Cant.', 1.1), { ...et('Sí', .85), al: 'c' }, { ...et('No', .85), al: 'c' }, et('Obs.', 2.495)];
  p.fila([...cabAcc, ...cabAcc.map(c => ({ ...c }))], 14, 15);
  for (let i = 0; i < 6; i++) p.fila([i, i + 6].flatMap(k => { const x = a.acc[k] || {};
    return [{ w: 4, t: F.ACCESORIOS[k] ?? `Otro: ${x.nombre || ''}` }, { w: 1.1, t: num(x.cant), al: 'c' }, ...sn(x.v, .85), { w: 2.495, t: num(x.obs), s: 7.5 }]; }));

  p.seccion('6. Registro fotográfico mínimo (forma parte de esta acta)');
  const listo = ks => ks.length > 0 && ks.every(s => a.fotos.some(f => f.slot === s.k));
  const por = f => req.filter(f), bl = [
    ['Frontal', por(s => s.k === 'frontal')], ['Trasera', por(s => s.k === 'trasera')], ['Lateral izquierdo', por(s => s.k === 'lat_izq')],
    ['Lateral derecho', por(s => s.k === 'lat_der')], ['Tablero con km y horómetro', por(s => s.k === 'tablero')], ['Cabina interior', por(s => s.k === 'cabina')],
    ['Cada neumático', por(s => s.k.startsWith('neu_'))], ['Grúa plegada y placa de serie', por(s => s.k === 'grua' || s.k === 'grua_placa')],
    ['Estabilizadores', por(s => s.k === 'estab')], ['Cada daño de la sección 9', por(s => s.dano)]];
  const faltan = req.filter(s => !a.fotos.some(f => f.slot === s.k));
  p.fila([{ w: 1, s: 8, t: bl.map(([n, ks]) => fijo(`${listo(ks) ? SI : NO} ${n}`)).join('   ')
    + `\nTotal de fotos: ${fotos.length}. Van al final de esta acta con su número, nombre de archivo y hora.`
    + (faltan.length ? `\nFotos no tomadas: ${faltan.map(s => s.n + (a.omit[s.k] ? ` (${a.omit[s.k]})` : '')).join('; ')}.` : '') }]);

  p.seccion('7. Inspección visual y funcional   (B = bueno · R = regular · M = malo · N/A = no aplica)', 50);
  const I = [7.6, .9, .9, .9, 1.1, 7.19];
  p.fila(['Ítem', 'B', 'R', 'M', 'N/A', 'Observación'].map((t, i) => ({ ...et(t, I[i]), al: i && i < 5 ? 'c' : undefined })), 14, 30);
  F.INSPECCION.forEach((g, gi) => {
    const aplica = !g.tipo || g.tipo === d.tipo;
    p.fila([{ w: 1, t: g.g, b: true, color: MUTED }], 14, 15);
    g.items.forEach((t, i) => { const x = aplica ? a.insp[`${gi}_${i}`] || {} : { v: d.tipo ? 'N/A' : '' };
      p.fila([{ w: I[0], t }, ...F.ESTADOS.map(([e], j) => ({ w: I[j + 1], t: x.v === e ? SI : NO, al: 'c', s: 8.5 })), { w: I[5], t: num(x.obs), s: 7.5 }]); });
  });

  p.seccion('8. Neumáticos: profundidad de banda en mm (* = con cortes o daños)', 50);
  const N = [3.2, 2.6, 2.6, 2.6, 2.6, 4.99];
  p.fila(['Eje', ...F.POSICIONES.map(x => x[1]), 'Marca / observación'].map((t, i) => et(t, N[i])), 14, 15);
  F.EJES.forEach((e, i) => p.fila([{ w: N[0], t: e }, ...F.POSICIONES.map(([k], j) => { const x = a.neu.v[`${i + 1}${k}`] || {}, hay = F.ruedas(a.neu.ejes[i]).includes(k);
    return { w: N[j + 1], t: hay ? F.numero(x.mm) + (x.dano ? ' *' : '') : '—', color: hay ? INK : MUTED }; }), { w: N[5], t: num(a.neu.obs[i]), s: 7.5 }]));
  const rep = a.neu.v.REP || {};
  p.fila([{ w: N[0], t: 'Repuesto' }, { w: N[1] + N[2] + N[3] + N[4], t: F.numero(rep.mm) + (rep.dano ? ' *' : '') }, { w: N[5], t: num(a.neu.obs[4]), s: 7.5 }]);

  p.seccion('9. Daños y observaciones existentes (describir todo daño visible, aunque sea menor)');
  const D = [1, 4.2, 10.4, 2.99];
  p.fila(['N°', 'Zona del equipo', 'Descripción del daño u observación', 'Foto N°'].map((t, i) => et(t, D[i])), 14, 15);
  if (!a.danos.length) p.fila([{ w: 1, t: a.sinDanos ? 'Sin daños visibles según quien llenó el acta.' : 'Sin registros.' }]);
  a.danos.forEach((x, i) => p.fila([{ w: D[0], t: String(i + 1), al: 'c' }, { w: D[1], t: num(x.zona) }, { w: D[2], t: num(x.desc) },
    { w: D[3], t: fotos.filter(f => f.slot === `dano_${x.id}`).map(f => f.num).join(', ') || 'Sin foto' }]));

  p.seccion('10. Declaración', 205); // la declaración y las firmas van en la misma hoja
  p.fila([{ w: 1, t: F.DECLARACION, s: 8 }]);
  p.y += 4;
  const e = a.firmas.entrega, r = a.firmas.recibe, dosCol = (k, f, h, j) => p.fila([et(k, 3), { w: 6.295, ...f(e) }, et(k, 3), { w: 6.295, ...f(r) }], h, j);
  p.fila([{ w: 1, t: 'ENTREGA', b: true, f: ETIQ, s: 9 }, { w: 1, t: 'RECIBE', b: true, f: ETIQ, s: 9 }], 15, 130);
  dosCol('Empresa y cargo', x => ({ t: [x.empresa, x.cargo].filter(Boolean).join(' · ') }), 17);
  dosCol('Nombre y RUT', x => ({ t: [x.nombre, x.rut].filter(Boolean).join(' · ') }), 17);
  dosCol('Fecha y hora', x => ({ t: F.fechaHora(x.fecha) }), 17);
  const img = async f => f.img ? comprimir(await (await fetch(f.img)).blob(), 1e6) : null;
  const ie = await img(e), ir = await img(r);
  p.fila([et('Firma', 3), { w: 6.295, img: ie, t: ie ? null : `Sin firma${e.motivo ? ': ' + e.motivo : ''}` }, et('Firma', 3), { w: 6.295, img: ir, t: ir ? null : `Sin firma${r.motivo ? ': ' + r.motivo : ''}` }], 62);

  if (fotos.length) {
    const tope = Math.floor(MAX_FOTOS / fotos.length), cw2 = (W - 8) / 2, ih = 178, fh = ih + 30;
    p.nueva();
    p.seccion(`Registro fotográfico · ${a.numero || 'sin N°'} · ${d.ppu || ''} · ${mov?.n || ''}`, 0);
    p.y += 6;
    for (let i = 0; i < fotos.length; i++) {
      const f = fotos[i], col = i % 2;
      if (!col) p.cabe(fh);
      const b = await leerFoto(f.id);
      if (!b) throw new Error(`No se encontró en el teléfono la foto ${f.num} (${f.slotNombre}). Vuelve a tomarla.`);
      const x = MX + col * (cw2 + 8);
      p.rect(x, p.y, cw2, ih, ETIQ, BORDE);
      p.imagen(await comprimir(b, tope), x + 1, p.y + 1, cw2 - 2, ih - 2);
      p.texto(x + 1, p.y + ih + 10, partir(`${f.num}. ${f.slotNombre}`, 8.5, true, cw2 - 2)[0], 8.5, true);
      p.texto(x + 1, p.y + ih + 20, `${F.nombreFoto(a, f.num)} · ${F.fechaHora(f.hora)}`, 7.5, false, MUTED);
      if (col || i === fotos.length - 1) p.y += fh;
      avance(i + 1, fotos.length);
    }
  }
  return p.blob();
}
