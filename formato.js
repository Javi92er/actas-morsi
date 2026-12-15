// Contenido del acta F-O4-01 Rev. 0 (28-09-2026). Los ítems se copiaron del Word vigente en
// MOSI\00 Procesos\O4 Entrega. Si cambia el formato en Word, se cambia aquí y se sube la revisión.
export const CODIGO = 'F-O4-01';
export const REVISION = '0 · 28-09-2026';
export const TITULO = 'ACTA DE ENTREGA Y DEVOLUCIÓN DE EQUIPO';
export const EMPRESA = 'Moreira Servicios Industriales SpA';
export const RUT_EMPRESA = '77.298.312-3';

// cod: código del nombre de archivo según P-O4 (ENT o DEV). morsi: lado en que firma MORSI.
export const MOVIMIENTOS = [
  { n: 'Entrega a cliente', cod: 'ENT', morsi: 'entrega', parte: 'cliente' },
  { n: 'Devolución de cliente', cod: 'DEV', morsi: 'recibe', parte: 'cliente' },
  { n: 'Reemplazo', cod: 'ENT', morsi: 'entrega', parte: 'cliente' },
  { n: 'Recepción de proveedor', cod: 'ENT', morsi: 'recibe', parte: 'proveedor' },
  { n: 'Devolución a proveedor', cod: 'DEV', morsi: 'entrega', parte: 'proveedor' },
];
export const TIPOS = ['Camión grúa', 'Minibús', 'Camioneta', 'Otro'];
export const TRACCIONES = ['4x2', '4x4', '6x4', '8x4'];
export const NIVELES = ['R', '¼', '½', '¾', 'Lleno'];

export const DOCUMENTOS = [
  'Padrón / primera inscripción', 'Permiso de circulación', 'Revisión técnica', 'SOAP', 'Póliza de seguro', 'Certificado GPS',
  'Certificado de gancho', 'Certificado de prueba de carga', 'Cert. mantención / operatividad', 'Tabla de carga en cabina',
  'Manual de operación en español', 'Certificado del extintor',
];
export const ACCESORIOS = [
  'Extintor 10 kg con soporte', 'Conos con patente (4)', 'Cuñas de poliuretano (2)', 'Triángulos reflectantes (3)', 'Botiquín',
  'Gata y llave de rueda', 'Rueda de repuesto', 'Radio control de la grúa', 'Eslingas / estrobos', 'Grilletes', 'Llaves del vehículo',
];
export const ESTADOS = [['B', 'Bueno'], ['R', 'Regular'], ['M', 'Malo'], ['N/A', 'No aplica']];
export const INSPECCION = [
  { g: 'General', tipo: null, items: [
    'Cabina e interior: asientos, cinturones, tablero', 'Parabrisas, vidrios y espejos', 'Carrocería, pintura y parachoques',
    'Luces, balizas y alarma de retroceso', 'Tablero sin testigos de falla encendidos', 'Frenos y freno de estacionamiento',
    'Sin fugas de aceite, refrigerante o combustible', 'Aire acondicionado y calefacción'] },
  { g: 'Grúa (solo camión grúa)', tipo: 'Camión grúa', items: [
    'Estructura, brazos y extensiones sin fisuras', 'Cilindros y vástagos', 'Mangueras y conexiones hidráulicas',
    'Estabilizadores y placas de apoyo', 'Gancho y pestillo de seguridad', 'Limitador de carga (LMI) y paradas de emergencia',
    'Mandos manuales y radio control'] },
  { g: 'Minibús (solo transporte de personal)', tipo: 'Minibús', items: [
    'Asientos, cinturones y pasillo', 'Puertas, ventanas y salidas de emergencia'] },
];
export const EJES = ['Eje 1 (dirección)', 'Eje 2', 'Eje 3', 'Eje 4'];
export const POSICIONES = [['IE', 'Izq. exterior'], ['II', 'Izq. interior'], ['DI', 'Der. interior'], ['DE', 'Der. exterior']];

export const DECLARACION = 'Las partes declaran que el equipo se entrega o devuelve en el estado descrito en esta acta y en el registro '
  + 'fotográfico asociado, que forman un solo documento. Esta acta es la base de comparación para la devolución del equipo. Las diferencias '
  + 'que se constaten al término del arriendo, distintas del desgaste normal de uso, se tratarán según las condiciones de la cotización y de '
  + 'la orden de compra. Las observaciones no registradas en esta acta al momento de la firma se entienden inexistentes.';

export const movimiento = a => MOVIMIENTOS.find(m => m.n === a.mov);
export const gruposInspeccion = a => INSPECCION.filter(g => !g.tipo || g.tipo === a.d.tipo);

/** Ruedas de cada eje según su tipo: S simple (una por lado), D doble, '' sin eje. */
export const ruedas = t => t === 'D' ? ['IE', 'II', 'DI', 'DE'] : t === 'S' ? ['IE', 'DE'] : [];

/** Ejes habituales según tipo y tracción. Quien llena el acta puede corregirlos. */
export function ejesPorDefecto(tipo, traccion) {
  if (tipo === 'Camioneta') return ['S', 'S', '', ''];
  if (traccion === '8x4') return ['S', 'S', 'D', 'D'];
  if (traccion === '6x4') return ['S', 'D', 'D', ''];
  if (traccion === '4x2' || traccion === '4x4') return ['S', 'D', '', ''];
  return ['', '', '', ''];
}

/** Fotos mínimas de la sección 6, en el orden del formato. `pista` dice cómo encuadrar. */
export function fotosRequeridas(a) {
  const f = [
    { k: 'frontal', n: 'Frontal', pista: 'Equipo completo de frente, con la patente legible.' },
    { k: 'trasera', n: 'Trasera', pista: 'Equipo completo por detrás, con la patente legible.' },
    { k: 'lat_izq', n: 'Lateral izquierdo', pista: 'Lado del conductor. Gira el teléfono para que entre completo.' },
    { k: 'lat_der', n: 'Lateral derecho', pista: 'Lado del acompañante. Gira el teléfono para que entre completo.' },
    { k: 'tablero', n: 'Tablero con km y horómetro', pista: 'Con contacto puesto. Deben leerse los números.' },
    { k: 'cabina', n: 'Cabina interior', pista: 'Asientos, volante y piso, desde la puerta abierta.' },
  ];
  a.neu.ejes.forEach((t, i) => ruedas(t).forEach(p => {
    const simple = t === 'S';
    const lado = p[0] === 'I' ? 'izquierda' : 'derecha';
    f.push({ k: `neu_${i + 1}${p}`, n: `Neumático eje ${i + 1}, ${lado}${simple ? '' : p[1] === 'E' ? ' exterior' : ' interior'}`,
      pista: 'Banda de rodado y costado de este neumático.', forma: 'circulo' });
  }));
  if (a.acc[6]?.v !== 'No') f.push({ k: 'neu_rep', n: 'Neumático de repuesto', pista: 'Banda de rodado y costado.', forma: 'circulo' });
  if (a.d.tipo === 'Camión grúa') f.push(
    { k: 'grua', n: 'Grúa plegada', pista: 'Grúa completa en posición de traslado.' },
    { k: 'grua_placa', n: 'Placa de serie de la grúa', pista: 'Acércate hasta leer el número de serie.', forma: 'placa' },
    { k: 'estab', n: 'Estabilizadores', pista: 'Ambos lados. Puedes tomar más de una foto.' });
  a.danos.forEach((x, i) => f.push({ k: `dano_${x.id}`, n: `Daño ${i + 1}${x.zona ? ': ' + x.zona : ''}`, dano: true,
    pista: x.desc || 'Acércate al daño y deja una referencia de su ubicación.' }));
  return f;
}

/** Fotos tomadas, numeradas en el orden de la sección 6. */
export function fotosNumeradas(a) {
  const out = [];
  for (const s of fotosRequeridas(a)) for (const f of a.fotos.filter(x => x.slot === s.k)) out.push({ ...f, slotNombre: s.n, num: out.length + 1 });
  return out;
}

const dos = n => String(n).padStart(2, '0');
export const fechaHora = v => { if (!v) return ''; const d = new Date(v); return isNaN(d) ? '' : `${dos(d.getDate())}-${dos(d.getMonth() + 1)}-${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}`; };
export const fechaCorta = v => v ? v.split('-').reverse().join('-') : '';
export const fechaISO = v => { const d = v ? new Date(v) : new Date(); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; };

/** Lectura como se escribe en Chile: 123.456 y 123456 son lo mismo; 2010.5 y 2010,5 también. */
export function numero(v) {
  let s = String(v || '').replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return '';
  s = /^\d{1,3}(\.\d{3})+(,\d*)?$/.test(s) ? s.replace(/\./g, '') : /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s) && /\.|,.*,/.test(s) ? s.replace(/,/g, '').replace('.', ',') : s.replace(/\./g, ',');
  const i = s.lastIndexOf(','), ent = (i < 0 ? s : s.slice(0, i)).replace(/,/g, '').replace(/^0+(?=\d)/, '') || '0', dec = i < 0 ? '' : s.slice(i + 1);
  return ent.replace(/\B(?=(\d{3})+$)/g, '.') + (dec ? ',' + dec : '');
}

const limpio = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9-]+/g, ' ').trim().replace(/ /g, '-');
/** AE-2026-001_COX_RTZT47_ENT_2026-03-23.pdf (P-O4, sección 6). */
export const nombrePdf = a => [limpio(a.numero) || 'AE-sin-numero', limpio(a.d.alias || a.d.cliente).toUpperCase().slice(0, 30) || 'CLIENTE', a.d.ppu || 'PPU',
  movimiento(a)?.cod || 'ENT', fechaISO(a.d.fecha)].join('_') + '.pdf';
/** RTZT47_ENT_20260323_01.jpg (P-O4, sección 6). */
export const nombreFoto = (a, num) => `${a.d.ppu || 'PPU'}_${movimiento(a)?.cod || 'ENT'}_${fechaISO(a.d.fecha).replace(/-/g, '')}_${dos(num)}.jpg`;
