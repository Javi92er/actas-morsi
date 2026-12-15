// Asunto y texto del correo. Este archivo se usa en dos lugares y debe ser idéntico en ambos:
// web\correo.js (lo que la app muestra antes de enviar) y servidor\Correo.gs (lo que Google envía).
// probar.py avisa si quedan distintos.
function armarCorreo(d) {
  var asunto = 'Acta ' + (d.numero || 'sin N°') + ' · ' + d.movimiento + ' · ' + d.ppu + ' · ' + d.cliente;
  var l = ['Estimados:', '', 'Adjuntamos el acta de entrega y devolución de equipo con su registro fotográfico.', ''];
  function dato(k, v) { if (v) l.push(k + ': ' + v); }
  dato('Movimiento', d.movimiento);
  dato('Equipo', d.equipo);
  dato('Patente', d.ppu);
  dato('Faena', d.faena);
  dato('Fecha y hora', d.fecha);
  dato('Odómetro', d.km && d.km + ' km');
  dato('Horómetro motor', d.horometro && d.horometro + ' h');
  dato('Horómetro grúa / PTO', d.horometroGrua && d.horometroGrua + ' h');
  dato('Fotos incluidas', String(d.fotos));
  if (d.sinFirma) {
    l.push('', 'El acta quedó sin la firma de quien ' + d.sinFirma + ' el equipo. Les pedimos responder este correo con su conformidad o sus observaciones.');
  }
  l.push('', 'Saludos,', 'Moreira Servicios Industriales SpA');
  return { asunto: asunto.replace(/[\r\n]+/g, ' ').slice(0, 200), texto: l.join('\n') };
}
