// Estado de la próxima mantención de un vehículo o máquina.
// Se toma, por separado, la mantención más reciente que tenga «próxima por km/horas» y la más reciente que tenga «próxima fecha».
// Alarma: «pronto» cuando faltan ≤ 1.000 km (o ≤ 50 horas) o ≤ 30 días; «vencida» cuando ya se pasó.

export type NivelMant = 'vencida' | 'pronto' | 'ok'
export type EstadoMant = {
  nivel: NivelMant
  proximaLectura: number | null      // km u horas en que toca
  faltan: number | null              // km u horas restantes (negativo = pasado)
  proximaFecha: string | null        // yyyy-mm-dd
  dias: number | null                // días restantes (negativo = pasado)
  unidad: string                     // 'km' | 'horas'
  texto: string
}

const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
export const fechaCorta = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}-${m}-${y}` }

export function estadoMantencion(vehiculo: { lectura_actual: any, tipo_medicion?: string | null }, mantenciones: any[]): EstadoMant | null {
  const unidad = vehiculo.tipo_medicion === 'horas' ? 'horas' : 'km'
  const orden = [...mantenciones].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.created_at || '').localeCompare(String(a.created_at || '')))
  const mk = orden.find(m => m.proxima_km != null && m.proxima_km !== '')
  const mf = orden.find(m => m.proxima_fecha)
  if (!mk && !mf) return null
  const actual = Number(vehiculo.lectura_actual) || 0
  const proximaLectura = mk ? Number(mk.proxima_km) : null
  const faltan = proximaLectura != null ? proximaLectura - actual : null
  const proximaFecha: string | null = mf ? String(mf.proxima_fecha).slice(0, 10) : null
  const hoy = ymd(new Date())
  const dias = proximaFecha ? Math.round((new Date(proximaFecha + 'T00:00:00Z').getTime() - new Date(hoy + 'T00:00:00Z').getTime()) / 86400000) : null
  const umbral = unidad === 'horas' ? 50 : 1000
  const vencida = (faltan != null && faltan <= 0) || (dias != null && dias < 0)
  const pronto = (faltan != null && faltan <= umbral) || (dias != null && dias <= 30)
  const nivel: NivelMant = vencida ? 'vencida' : pronto ? 'pronto' : 'ok'
  const partes: string[] = []
  if (faltan != null) partes.push(faltan <= 0 ? `pasada por ${Math.abs(faltan).toLocaleString('es-CL')} ${unidad}` : `faltan ${faltan.toLocaleString('es-CL')} ${unidad}`)
  if (dias != null) partes.push(dias < 0 ? `fecha pasada hace ${-dias} d` : dias === 0 ? 'toca hoy' : `en ${dias} d`)
  return { nivel, proximaLectura, faltan, proximaFecha, dias, unidad, texto: partes.join(' · ') }
}

export const COLOR_NIVEL: Record<NivelMant, { fondo: string, texto: string, etiqueta: string }> = {
  vencida: { fondo: '#fce8e6', texto: '#c5221f', etiqueta: 'Mantención vencida' },
  pronto: { fondo: '#fef7e0', texto: '#986a00', etiqueta: 'Mantención próxima' },
  ok: { fondo: '#e6f4ea', texto: '#137333', etiqueta: 'Mantención al día' },
}
