import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { claveCron } from '@/lib/claveCron'
import { POST as sincronizar } from '../kame/route'

// Sincronización nocturna (la dispara Vercel Cron, ver vercel.json): Kame (libro diario del mes actual y el anterior),
// BUK (remuneraciones de los mismos meses) y cuentas por cobrar. Cada trabajo corre en paralelo y el resultado queda en fin_sync_log.
export const maxDuration = 300

const mesesSantiago = () => {
  const hoy = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Santiago' }))
  const f = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  return [f(hoy), f(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1))]
}
const rango = (mes: string) => { const [y, m] = mes.split('-').map(Number); const ult = new Date(y, m, 0).getDate(); return { desde: `${mes}-01`, hasta: `${mes}-${String(ult).padStart(2, '0')}` } }

export async function GET(req: NextRequest) {
  // Vercel Cron llama con este agente; el trabajo solo lee de Kame/BUK y guarda en la base, no expone datos.
  if (!/vercel-cron/i.test(req.headers.get('user-agent') || '')) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 })
  // Llama directo a la función de servidor (sin pasar por internet, así la protección de despliegues de Vercel no interfiere).
  const llamar = async (cuerpo: Record<string, unknown>) => {
    const r = await sincronizar(new NextRequest('http://interno/api/finanzas/kame', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-key': claveCron() }, body: JSON.stringify(cuerpo) }))
    const txt = await r.text(); let j: any = {}; try { j = JSON.parse(txt) } catch { /* respuesta no JSON */ }
    if (!r.ok || j.error) throw new Error(`HTTP ${r.status}: ` + (typeof j.error === 'string' ? j.error : JSON.stringify(j.error ?? txt).slice(0, 250))); return j
  }
  const libro = async (mes: string) => {
    const { desde, hasta } = rango(mes); let guardadas = 0
    for (let page = 1; page <= 15; page++) { const j = await llamar({ accion: 'sync_pagina', desde, hasta, page }); guardadas += j.guardadas || 0; if (!j.hayMas) break }
    return { mes, guardadas }
  }
  // Se anota el inicio de inmediato: si la función se corta por tiempo, el registro queda como «no terminó» en vez de desaparecer.
  const { data: fila } = await supabaseAdmin.from('fin_sync_log').insert({ ok: false, detalle: { estado: 'en curso' } }).select('id').single()
  const [actual, anterior] = mesesSantiago()
  const trabajos: [string, () => Promise<any>][] = [
    [`kame ${actual}`, () => libro(actual)], [`kame ${anterior}`, () => libro(anterior)],
    [`buk ${actual}`, () => llamar({ accion: 'buk_sync_mes', mes: actual })], [`buk ${anterior}`, () => llamar({ accion: 'buk_sync_mes', mes: anterior })],
  ]
  // Cuentas por cobrar y por pagar son consultas pesadas en Kame («Execution Timeout Expired» si coinciden con otras): van una tras otra, después del resto.
  const pesados: [string, () => Promise<any>][] = [['por cobrar', () => llamar({ accion: 'cxc_sync' })], ['por pagar', () => llamar({ accion: 'cxp_sync' })]]
  const correr = async ([n, f]: [string, () => Promise<any>]) => {
    try { return { trabajo: n, ok: true, ...(await f()) } } catch (e: any) {
      const msg = String(e.message || e)
      // Un mes recién iniciado aún no tiene liquidaciones en BUK: es normal, no es un error.
      if (n.startsWith('buk') && /HTTP 404/.test(msg)) return { trabajo: n, ok: true, nota: 'BUK aún no tiene liquidaciones de este mes (se omite)' }
      return { trabajo: n, ok: false, error: msg.slice(0, 200) }
    }
  }
  // Segunda pasada (más tarde en el día): solo repite las cuentas por cobrar/pagar que fallaron en la pasada de la madrugada.
  const reintento = req.nextUrl.searchParams.get('reintento') === '1'
  let res: any[] = []
  if (reintento) {
    const { data: previo } = await supabaseAdmin.from('fin_sync_log').select('detalle').neq('id', fila?.id ?? -1).order('id', { ascending: false }).limit(1).maybeSingle()
    const hechos = new Set<string>(((previo?.detalle as any)?.resultados || []).filter((r: any) => r.ok).map((r: any) => r.trabajo))
    const fallaron = new Set<string>(pesados.map(([n]) => n).filter(n => !hechos.has(n)))   // los que fallaron o ni alcanzaron a correr
    if (!fallaron.size) { if (fila) await supabaseAdmin.from('fin_sync_log').delete().eq('id', fila.id); return NextResponse.json({ ok: true, nota: 'Nada que reintentar' }) }
    for (const t of pesados.filter(([n]) => fallaron.has(n))) res.push(await correr(t))
  } else {
    const inicio = Date.now()
    const guardarAvance = async () => { if (fila) await supabaseAdmin.from('fin_sync_log').update({ detalle: { estado: 'en curso', resultados: res } }).eq('id', fila.id) }
    res = await Promise.all(trabajos.map(correr)); await guardarAvance()
    for (const t of pesados) {
      let r = await correr(t)
      // Kame a veces responde con timeout o error interno de forma pasajera: un segundo intento tras una pausa (solo si queda tiempo antes del límite de la función).
      if (!r.ok && Date.now() - inicio < 150_000) { await new Promise(x => setTimeout(x, 20_000)); const r2 = await correr(t); if (r2.ok) r = r2 }
      res.push(r); await guardarAvance()
    }
  }
  const ok = res.every(r => r.ok)
  if (fila) await supabaseAdmin.from('fin_sync_log').update({ ok, ejecutado_en: new Date().toISOString(), detalle: { resultados: res } }).eq('id', fila.id)
  else await supabaseAdmin.from('fin_sync_log').insert({ ok, detalle: { resultados: res } })
  return NextResponse.json({ ok, resultados: res })
}
