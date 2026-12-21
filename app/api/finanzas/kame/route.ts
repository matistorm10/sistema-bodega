import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

// Conexión con la API de Kame (solo administradores).
// Las credenciales viven únicamente en variables de entorno del servidor: KAME_CLIENT_ID y KAME_CLIENT_SECRET.
import { claveCron } from '@/lib/claveCron'
export const maxDuration = 60
// Ninguna llamada a Kame/BUK puede quedarse colgada: pasados 45 s se corta y cuenta como error (así se reintenta y queda anotado).
const fetch = (url: string, init: RequestInit = {}) => globalThis.fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(45_000) })
const BASE = 'https://api.kameone.cl'
let cache: { token: string, vence: number } | null = null

async function obtenerToken(): Promise<string> {
  if (cache && cache.vence > Date.now() + 60_000) return cache.token
  const id = process.env.KAME_CLIENT_ID, secret = process.env.KAME_CLIENT_SECRET
  if (!id || !secret) throw new Error('Faltan las variables KAME_CLIENT_ID y KAME_CLIENT_SECRET en Vercel.')
  const r = await fetch(`${BASE}/oauth/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: id, client_secret: secret, audience: `${BASE}/api`, grant_type: 'client_credentials' }),
  })
  const j: any = await r.json().catch(() => ({}))
  if (!r.ok || !j.access_token) throw new Error(`Kame no entregó token (HTTP ${r.status}): ${j.error_description || j.error || JSON.stringify(j).slice(0, 200)}`)
  cache = { token: j.access_token, vence: Date.now() + (j.expires_in || 3600) * 1000 }
  return cache.token
}

export async function POST(req: NextRequest) {
  try {
    const b = await req.json()
    // Llamadas internas de la sincronización nocturna: se autentican con una clave derivada del servidor (no hay secretos nuevos) y solo pueden usar estas acciones.
    const clave = req.headers.get('x-cron-key')
    const esCron = !!clave && clave === claveCron() && ['sync_pagina', 'buk_sync_mes', 'cxc_sync', 'cxp_sync'].includes(String(b.accion))
    if (!esCron) {
      const jwt = (req.headers.get('authorization') || '').replace('Bearer ', '')
      if (!jwt) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })
      const { data: { user }, error: eAuth } = await supabaseAdmin.auth.getUser(jwt)
      if (eAuth || !user) return NextResponse.json({ error: 'Sesión inválida.' }, { status: 401 })
      const { data: perfil } = await supabaseAdmin.from('usuarios').select('rol').eq('auth_id', user.id).single()
      if (perfil?.rol !== 'admin' && perfil?.rol !== 'gerente_general') return NextResponse.json({ error: 'Solo administradores y gerencia general.' }, { status: 403 })
    }
    if (b.accion === 'token') {
      const t = await obtenerToken()
      return NextResponse.json({ ok: true, mensaje: `Token obtenido correctamente (${t.length} caracteres).` })
    }
    if (b.accion === 'llamar') {
      const ruta = String(b.ruta || '')
      if (!ruta.startsWith('/') || ruta.includes('..') || ruta.includes('//')) return NextResponse.json({ error: 'Ruta inválida (debe empezar con /).' }, { status: 400 })
      const metodo = b.metodo === 'POST' ? 'POST' : 'GET'
      const qs = b.query ? '?' + new URLSearchParams(b.query as Record<string, string>).toString() : ''
      const t = await obtenerToken()
      const r = await fetch(`${BASE}${ruta}${qs}`, {
        method: metodo,
        headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: metodo === 'POST' ? JSON.stringify(b.cuerpo || {}) : undefined,
      })
      const texto = await r.text()
      return NextResponse.json({ ok: r.ok, status: r.status, tipo: r.headers.get('content-type'), largo: texto.length, respuesta: texto.slice(0, 20000) })
    }
    if (b.accion === 'descubrir') {
      const t = await obtenerToken()
      const lim = (x: any, def: string[]) => (Array.isArray(x) && x.length ? x : def).map(String).filter(v => /^[A-Za-z0-9_/]*$/.test(v)).slice(0, 40)
      const prefijos = lim(b.prefijos, ['/api/Contabilidad'])
      const nombres = lim(b.nombres, ['getInformeCompras'])
      const rutas = prefijos.flatMap(p => nombres.map(n => `${p}/${n}`)).slice(0, 160)
      const out: { ruta: string, status: number }[] = []
      for (let i = 0; i < rutas.length; i += 10) {
        const res = await Promise.all(rutas.slice(i, i + 10).map(async ruta => {
          try { const r = await fetch(`${BASE}${ruta}`, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } }); return { ruta, status: r.status } }
          catch { return { ruta, status: 0 } }
        }))
        out.push(...res)
      }
      return NextResponse.json({ ok: true, probadas: out.length, distintas: out.filter(x => x.status !== 404) })
    }
    if (b.accion === 'resumen_diario') {
      const t = await obtenerToken()
      const d = String(b.desde || '2026-10-01'), h = String(b.hasta || '2026-10-31')
      const r = await fetch(`${BASE}/api/Contabilidad/getLibroDiario?${new URLSearchParams({ fechaDesde: d, fechaHasta: h })}`, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } })
      const j: any = await r.json().catch(() => null)
      const items: any[] = j?.items || []
      if (!items.length) return NextResponse.json({ ok: false, status: r.status, resumen: 'Sin items. Respuesta: ' + JSON.stringify(j).slice(0, 500) })
      const campos = Object.keys(items[0])
      const claves = campos.filter(c => /unidad|centro|costo|ceco|proyecto|glosa|rut|documento|folio/i.test(c))
      const distintos: Record<string, any> = {}
      claves.forEach(c => { const v = [...new Set(items.map(x => x[c]))]; distintos[c] = { cantidad: v.length, ejemplos: v.slice(0, 8) } })
      const tipos: Record<string, number> = {}; items.forEach(x => { tipos[x.TipoComprobante] = (tipos[x.TipoComprobante] || 0) + 1 })
      const gastos = items.filter(x => /^[5-6]/.test(String(x.Cuenta))).slice(0, 6)
      return NextResponse.json({ ok: true, status: r.status, resumen: JSON.stringify({ totalLineas: items.length, campos, tiposComprobante: tipos, camposClave: distintos, ejemploPrimeraLinea: items[0], ejemplosGasto: gastos }, null, 2) })
    }
    if (b.accion === 'buk_descubrir' || b.accion === 'buk_llamar') {
      // BUK: token en BUK_API_TOKEN (header auth_token). Solo se devuelve la ESTRUCTURA de los datos, no los valores.
      const tk = process.env.BUK_API_TOKEN; const dom = process.env.BUK_DOMINIO || 'indeli.buk.cl'
      if (!tk) return NextResponse.json({ error: 'Falta la variable BUK_API_TOKEN en Vercel (y hacer Redeploy).' }, { status: 400 })
      const pedir = async (ruta: string) => fetch(`https://${dom}${ruta}`, { headers: { auth_token: tk, Accept: 'application/json' } })
      const forma = (v: any, d = 0): any => Array.isArray(v) ? [`lista de ${v.length}`, v.length && d < 7 ? forma(v[0], d + 1) : null] : (v && typeof v === 'object') ? (d >= 7 ? '{…}' : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, forma(x, d + 1)]))) : (v === null ? 'null' : typeof v)
      if (b.accion === 'buk_llamar') {
        const ruta = String(b.ruta || ''); if (!ruta.startsWith('/api/') || ruta.includes('..')) return NextResponse.json({ error: 'La ruta debe empezar con /api/' }, { status: 400 })
        const r = await pedir(ruta); const txt = await r.text(); let j: any = null; try { j = JSON.parse(txt) } catch {}
        return NextResponse.json({ ok: r.ok, status: r.status, largo: txt.length, estructura: j ? JSON.stringify(forma(j), null, 2).slice(0, 12000) : txt.slice(0, 300) })
      }
      const rutas = ['/api/v1/chile/employees', '/api/v1/chile/employees/active', '/api/v1/chile/payroll_detail/month?date=01-10-2026', '/api/v1/chile/payroll_detail/month', '/api/v1/chile/payroll_detail', '/api/v1/chile/payrolls', '/api/v1/chile/payroll/month?date=01-10-2026', '/api/v1/chile/accounting/payroll?date=01-10-2026', '/api/v1/chile/accounting', '/api/v1/chile/accounting_integration', '/api/v1/chile/cost_centers', '/api/v1/chile/organization/cost_centers', '/api/v1/chile/organization/areas', '/api/v1/chile/organization/company', '/api/v1/chile/jobs', '/api/v1/chile/companies', '/api/v1/chile/payroll_detail/month/export?date=01-10-2026', '/api/v1/chile/liquidations?date=01-10-2026', '/api/v1/chile/employees/payroll_detail']
      const out = await Promise.all(rutas.map(async ruta => { try { const r = await pedir(ruta); return { ruta, status: r.status } } catch { return { ruta, status: 0 } } }))
      return NextResponse.json({ ok: true, probadas: out.length, distintas: out.filter(x => x.status !== 404) })
    }
    if (b.accion === 'buk_sync_mes') {
      // Trae un mes completo de BUK y REEMPLAZA ese período en fin_remuneraciones (haberes + aportes patronales; centro vigente en el mes).
      const tk = process.env.BUK_API_TOKEN; const dom = process.env.BUK_DOMINIO || 'indeli.buk.cl'
      if (!tk) return NextResponse.json({ error: 'Falta la variable BUK_API_TOKEN en Vercel.' }, { status: 400 })
      const mes = String(b.mes || '')
      if (!/^\d{4}-\d{2}$/.test(mes)) return NextResponse.json({ error: 'Mes inválido (AAAA-MM).' }, { status: 400 })
      const pedir = async (ruta: string) => { const r = await fetch(`https://${dom}${ruta}`, { headers: { auth_token: tk, Accept: 'application/json' } }); if (!r.ok) throw new Error(`BUK HTTP ${r.status} en ${ruta.split('?')[0]}`); return r.json() as Promise<any> }
      const todas = async (ruta: string) => {
        const sep = ruta.includes('?') ? '&' : '?'
        const p1 = await pedir(ruta); const total = Number(p1?.pagination?.total_pages) || 1
        let datos: any[] = [...(p1.data || [])]
        const resto = Array.from({ length: Math.max(0, total - 1) }, (_, i) => i + 2)
        for (let i = 0; i < resto.length; i += 4) {
          const res = await Promise.all(resto.slice(i, i + 4).map(p => pedir(`${ruta}${sep}page=${p}`)))
          res.forEach(x => { datos = datos.concat(x.data || []) })
        }
        return datos
      }
      const [y, m] = mes.split('-')
      const [liqs, empsAct, empsIna] = await Promise.all([todas(`/api/v1/chile/payroll_detail/month?date=01-${m}-${y}`), todas('/api/v1/chile/employees'), todas('/api/v1/chile/employees?status=inactivo').catch(() => [] as any[])])
      // Fichas ya terminadas (otros centros de costo): pueden no venir en la lista por defecto.
      const idsAct = new Set(empsAct.map((e: any) => String(e.id)))
      const emps = [...empsAct, ...empsIna.filter((e: any) => !idsAct.has(String(e.id)))]
      if (!liqs.length) return NextResponse.json({ error: `BUK no tiene liquidaciones para ${mes}; no se modificó nada.` }, { status: 404 })
      const ini = `${y}-${m}-01`, fin = `${y}-${m}-${String(new Date(Number(y), Number(m), 0).getDate()).padStart(2, '0')}`
      // Cada persona puede tener varias fichas (una por centro de costo / contrato). Se guardan TODAS para
      // poder asignar cada liquidación a la ficha que la generó, no a la ficha actual de la persona.
      const fichas = new Map<string, { nombre: string, jobs: any[] }>()
      // En BUK cada ficha es un "employee" distinto (employee_id) de la misma persona (person_id): la liquidación trae employee_id.
      const porEmpleadoId = new Map<string, { nombre: string, jobs: any[] }>()
      emps.forEach(e => {
        const js: any[] = [...(Array.isArray(e.jobs) ? e.jobs : []), e.current_job].filter(Boolean)
        const vistos = new Set<string>(); const unicos = js.filter(j => { const k = String(j.id ?? j.start_date + '|' + j.cost_center); if (vistos.has(k)) return false; vistos.add(k); return true })
        const reg = { nombre: String(e.full_name || ''), jobs: unicos }
        fichas.set(String(e.rut || ''), reg)
        if (e.id !== undefined && e.id !== null) porEmpleadoId.set(String(e.id), reg)
      })
      const vigentes = (jobs: any[]) => jobs.filter(j => String(j.start_date || '0000') <= fin && (!j.end_date || String(j.end_date) >= ini)).sort((a, c) => String(c.start_date).localeCompare(String(a.start_date)))
      const cuenta = { porFichaEmpleado: 0, porFicha: 0, porCentroEnLiq: 0, porFecha: 0, actual: 0, empleadoIdNoEncontrado: 0 }
      // ¿Trae la liquidación misma la ficha (job_id) o el centro de costo? Se busca en cualquier campo que contenga "job" / "cost_center".
      const idFichaLiq = (x: any): string | null => { for (const [k, v] of Object.entries(x)) { if (/job/i.test(k)) { const id = (v && typeof v === 'object') ? (v as any).id : v; if (id !== null && id !== undefined && id !== '' && typeof id !== 'object') return String(id) } } return null }
      const centroEnLiq = (x: any): string => { for (const [k, v] of Object.entries(x)) { if (/cost_?cent|cecos|centro/i.test(k)) { const t = (v && typeof v === 'object') ? ((v as any).name || (v as any).nombre) : v; if (typeof t === 'string' && t.trim()) return t.trim() } } return '' }
      const norm = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()
      const { data: us } = await supabaseAdmin.from('fin_unidades').select('id,nombre')
      const { data: al } = await supabaseAdmin.from('fin_alias_centro').select('centro_texto,unidad_id')
      const mapa = new Map<string, string>((us || []).map(u => [norm(u.nombre), u.id as string]))
      ;(al || []).forEach(a => { if (a.unidad_id) mapa.set(norm(a.centro_texto), a.unidad_id) })
      const sinMapa = new Set<string>()
      const filas = liqs.map(x => {
        const fEmp = x.employee_id !== undefined && x.employee_id !== null ? porEmpleadoId.get(String(x.employee_id)) : undefined
        if (!fEmp) cuenta.empleadoIdNoEncontrado++
        const f = fEmp || fichas.get(String(x.rut || ''))
        const haberes = Number(x.income_gross) || 0
        const aporte = (x.lines_settlement || []).filter((l: any) => l.type === 'aporte').reduce((a: number, l: any) => a + (Number(l.amount) || 0), 0)
        const jobs = f?.jobs || []
        const idLiq = idFichaLiq(x)
        let job: any = idLiq ? jobs.find(j => String(j.id) === idLiq) : undefined
        let centro = ''
        if (fEmp && !job) { job = vigentes(jobs)[0] || jobs[jobs.length - 1]; cuenta.porFichaEmpleado++; centro = String(job?.cost_center || '').trim() }
        else if (job) { cuenta.porFicha++; centro = String(job.cost_center || '').trim() }
        else if (centroEnLiq(x)) { cuenta.porCentroEnLiq++; centro = centroEnLiq(x) }
        else { job = vigentes(jobs)[0]; if (job) cuenta.porFecha++; else { job = jobs[jobs.length - 1]; cuenta.actual++ } centro = String(job?.cost_center || '').trim() }
        const cargo = String(job?.role?.name || '')
        const unidad_id = centro ? (mapa.get(norm(centro)) || null) : null
        if (!unidad_id) sinMapa.add(centro || '(sin centro)')
        return { periodo: mes, rut: String(x.rut || ''), nombre: f?.nombre || null, cargo: cargo || null, centro_texto: centro || null, unidad_id, haberes, aporte_patronal: aporte, costo_empresa: haberes + aporte, abierta: x.closed === false }
      })
      // Diagnóstico (sin montos): estructura de la persona con más liquidaciones en el mes, para verificar cómo identifica BUK la ficha de cada liquidación.
      try {
        const cont = new Map<string, number>(); liqs.forEach(x => cont.set(String(x.rut || ''), (cont.get(String(x.rut || '')) || 0) + 1))
        const rutMulti = [...cont.entries()].sort((a, c) => c[1] - a[1])[0]?.[0] || ''
        const lq = liqs.filter(x => String(x.rut || '') === rutMulti)
        const e = emps.find(e => String(e.rut || '') === rutMulti)
        const claves = (o: any) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, (/job|cost|cent|^id$|_id$|date|period|closed|type/i.test(k) && (typeof v !== 'object' || v === null)) ? v : (Array.isArray(v) ? `lista(${v.length})` : typeof v)]))
        await supabaseAdmin.from('fin_diag').insert({ tipo: 'buk_fichas', detalle: { mes, asignadasPor: cuenta, liquidaciones: lq.map(claves), empleadoClaves: Object.keys(e || {}), jobs: (e?.jobs || []).map((j: any) => claves(j)), current_job: claves(e?.current_job) } })
      } catch {}
      const omitidas = filas.filter(f => !f.unidad_id).length
      // Por cada centro de BUK sin unidad: cuántas personas y cuánto costo empresa se están dejando fuera
      const detalleSinUnidad: Record<string, { personas: number, costo_empresa: number }> = {}
      filas.filter(f => !f.unidad_id).forEach(f => { const k = f.centro_texto || '(sin centro)'; const o = detalleSinUnidad[k] || (detalleSinUnidad[k] = { personas: 0, costo_empresa: 0 }); o.personas++; o.costo_empresa += Math.round(f.costo_empresa) })
      const filasOk = filas.filter(f => f.unidad_id)
      const { error: eDel } = await supabaseAdmin.from('fin_remuneraciones').delete().eq('periodo', mes)
      if (eDel) return NextResponse.json({ error: 'No se pudo limpiar el período: ' + eDel.message }, { status: 500 })
      for (let i = 0; i < filasOk.length; i += 300) {
        const { error } = await supabaseAdmin.from('fin_remuneraciones').insert(filasOk.slice(i, i + 300))
        if (error) return NextResponse.json({ error: 'No se pudo guardar: ' + error.message }, { status: 500 })
      }
      const tot = filasOk.reduce((a, f) => ({ h: a.h + f.haberes, ap: a.ap + f.aporte_patronal, c: a.c + f.costo_empresa }), { h: 0, ap: 0, c: 0 })
      return NextResponse.json({ ok: true, mes, personas: filasOk.length, omitidas, haberes: Math.round(tot.h), aporte_patronal: Math.round(tot.ap), costo_empresa: Math.round(tot.c), abiertas: liqs.filter(x => x.closed === false).length, centrosSinUnidad: [...sinMapa], detalleSinUnidad, asignadasPor: cuenta, camposLiquidacion: Object.keys(liqs[0] || {}) })
    }
    if (b.accion === 'buk_conciliar') {
      // Trae TODAS las páginas de un mes de BUK y lo compara con la planilla guardada. Solo devuelve totales (sin datos personales).
      const tk = process.env.BUK_API_TOKEN; const dom = process.env.BUK_DOMINIO || 'indeli.buk.cl'
      if (!tk) return NextResponse.json({ error: 'Falta la variable BUK_API_TOKEN en Vercel.' }, { status: 400 })
      const mes = String(b.mes || '')
      if (!/^\d{4}-\d{2}$/.test(mes)) return NextResponse.json({ error: 'Mes inválido (AAAA-MM).' }, { status: 400 })
      const pedir = async (ruta: string) => { const r = await fetch(`https://${dom}${ruta}`, { headers: { auth_token: tk, Accept: 'application/json' } }); if (!r.ok) throw new Error(`BUK HTTP ${r.status} en ${ruta.split('?')[0]}`); return r.json() as Promise<any> }
      const todas = async (ruta: string) => {
        const sep = ruta.includes('?') ? '&' : '?'
        const p1 = await pedir(ruta); const total = Number(p1?.pagination?.total_pages) || 1
        let datos: any[] = [...(p1.data || [])]
        const resto = Array.from({ length: Math.max(0, total - 1) }, (_, i) => i + 2)
        for (let i = 0; i < resto.length; i += 4) {
          const res = await Promise.all(resto.slice(i, i + 4).map(p => pedir(`${ruta}${sep}page=${p}`)))
          res.forEach(x => { datos = datos.concat(x.data || []) })
        }
        return { datos, total }
      }
      const [y, m] = mes.split('-')
      const [liq, emp] = await Promise.all([todas(`/api/v1/chile/payroll_detail/month?date=01-${m}-${y}`), todas('/api/v1/chile/employees')])
      const liqs = liq.datos
      const suma = (k: string) => Math.round(liqs.reduce((a, x) => a + (Number(x[k]) || 0), 0))
      const conceptos: Record<string, { n: number, monto: number }> = {}
      liqs.forEach(x => (x.lines_settlement || []).forEach((l: any) => {
        const k = `${l.type} | ${l.income_type ?? '-'} | ${l.name} | ${l.taxable ? 'trib' : 'no trib'} | ${l.imponible ? 'imp' : 'no imp'}`
        const c = conceptos[k] || (conceptos[k] = { n: 0, monto: 0 }); c.n++; c.monto += Number(l.amount) || 0
      }))
      const porConcepto = Object.entries(conceptos).map(([k, v]) => ({ concepto: k, personas: v.n, monto: Math.round(v.monto) })).sort((a, b) => Math.abs(b.monto) - Math.abs(a.monto))
      const centroDe = new Map<string, string>(); const centros: Record<string, number> = {}
      // Centro vigente EN ese mes (historial de cargos), no el actual de la ficha
      const ini = `${y}-${m}-01`, fin = `${y}-${m}-${String(new Date(Number(y), Number(m), 0).getDate()).padStart(2, '0')}`
      emp.datos.forEach(e => {
        const js: any[] = (Array.isArray(e.jobs) && e.jobs.length ? e.jobs : [e.current_job]).filter(Boolean)
        const vig = js.filter(j => String(j.start_date || '0000') <= fin && (!j.end_date || String(j.end_date) >= ini)).sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)))
        const j = vig[0] || e.current_job
        centroDe.set(String(e.rut || ''), String(j?.cost_center || '(vacío)'))
      })
      const porCentro: Record<string, { personas: number, ingreso: number }> = {}; let sinFicha = 0
      liqs.forEach(x => { const c = centroDe.get(String(x.rut || '')); if (!c) sinFicha++; const k = c || '(sin ficha)'; const o = porCentro[k] || (porCentro[k] = { personas: 0, ingreso: 0 }); o.personas++; o.ingreso += Number(x.income_gross) || 0 })
      void centros
      const { data: pl } = await supabaseAdmin.from('fin_remuneraciones').select('haberes,aporte_patronal,costo_empresa,rut,centro_texto').eq('periodo', mes)
      const plCentro: Record<string, { personas: number, haberes: number }> = {}
      ;(pl || []).forEach((x: any) => { const k = x.centro_texto || '(vacío)'; const o = plCentro[k] || (plCentro[k] = { personas: 0, haberes: 0 }); o.personas++; o.haberes += Number(x.haberes || 0) })
      const normC = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, '').trim()
      const bukPorCentro: Record<string, number> = {}; Object.entries(porCentro).forEach(([k, v]) => { bukPorCentro[normC(k)] = (bukPorCentro[normC(k)] || 0) + v.ingreso })
      const compCentros = Object.entries(plCentro).map(([k, v]) => ({ centro: k, planilla: Math.round(v.haberes), bukPorFecha: Math.round(bukPorCentro[normC(k)] || 0), diferencia: Math.round((bukPorCentro[normC(k)] || 0) - v.haberes) })).sort((a, b) => b.planilla - a.planilla)
      const plan = (pl || []).reduce((a, x: any) => ({ n: a.n + 1, haberes: a.haberes + Number(x.haberes || 0), aporte: a.aporte + Number(x.aporte_patronal || 0), costo: a.costo + Number(x.costo_empresa || 0) }), { n: 0, haberes: 0, aporte: 0, costo: 0 })
      const { data: alias } = await supabaseAdmin.from('fin_alias_centro').select('*')
      return NextResponse.json({ ok: true, resumen: JSON.stringify({
        mes, paginasLiquidaciones: liq.total, liquidaciones: liqs.length, fichasEmpleados: emp.datos.length, liquidacionesSinFicha: sinFicha,
        buk: { income_gross: suma('income_gross'), income_net: suma('income_net'), imponible_afp: suma('income_afp'), total_income_taxable: suma('total_income_taxable'), total_income_notaxable: suma('total_income_notaxable') },
        planilla: { filas: plan.n, haberes: Math.round(plan.haberes), aporte_patronal: Math.round(plan.aporte), costo_empresa: Math.round(plan.costo) },
        porCentroBUK: Object.entries(porCentro).map(([c, v]) => ({ centro: c, personas: v.personas, ingreso: Math.round(v.ingreso) })).sort((a, b) => b.ingreso - a.ingreso),
        comparacionPorCentro: compCentros,
        aliasGuardados: (alias || []).length,
        conceptos: porConcepto,
      }, null, 2).slice(0, 20000) })
    }
    if (b.accion === 'cxc_resumen') {
      // Diagnóstico: resume getCuentaxCobrar por cuenta y tipo de documento (sin datos personales), para ver dónde están las facturas de clientes.
      const desde = String(b.desde || '2023-01-01'), hasta = String(b.hasta || '2028-12-31')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return NextResponse.json({ error: 'Fechas inválidas.' }, { status: 400 })
      const ep = b.endpoint === 'getCuentaxPagar' ? 'getCuentaxPagar' : 'getCuentaxCobrar'   // el mismo diagnóstico sirve para probar las cuentas por pagar
      const t = await obtenerToken()
      const todas: any[] = []; const paginas: string[] = []; let extra: any = null
      const t0 = Date.now(); let cortado = false
      for (let page = 1; page <= 80; page++) {
        if (Date.now() - t0 > 40_000) { cortado = true; break }
        const r = await fetch(`${BASE}/api/Contabilidad/${ep}?${new URLSearchParams({ fechaVencimientoDesde: desde, fechaVencimientoHasta: hasta, page: String(page), per_page: '1000' })}`, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } })
        if (r.status === 404) return NextResponse.json({ error: `Kame no tiene el endpoint ${ep} (404).` }, { status: 502 })
        const j: any = await r.json().catch(() => null)
        if (!r.ok || !j || j.Estado === 'Error') return NextResponse.json({ error: 'Kame respondió con error: ' + JSON.stringify(j).slice(0, 300) }, { status: 502 })
        const it: any[] = j.items || []
        if (page === 1) extra = Object.fromEntries(Object.entries(j).filter(([k]) => k !== 'items'))
        const firma = it.length ? `${it[0].Cuenta}|${it[0].Rut}|${it[0].FolioDocumento}|${it[0].Fecha}` : 'vacia'
        if (paginas.includes(firma) && firma !== 'vacia') break   // la API ignoró la paginación y repite la misma página
        paginas.push(firma); todas.push(...it)
        if (it.length < (Number(j.per_page) || 100)) break
      }
      const por = new Map<string, any>()
      todas.forEach(x => {
        const k = `${x.Cuenta} · ${x.NombreCuenta}`; const o = por.get(k) || { filas: 0, total: 0, cobrado: 0, saldo: 0, conSaldo: 0, documentos: {} as Record<string, number> }
        o.filas++; o.total += Number(x.Total) || 0; o.cobrado += Number(x.TotalCP) || 0; o.saldo += Number(x.Saldo) || 0; if (Math.abs(Number(x.Saldo) || 0) > 0.5) o.conSaldo++
        o.documentos[x.Documento] = (o.documentos[x.Documento] || 0) + 1; por.set(k, o)
      })
      const cuentas = Object.fromEntries([...por.entries()].sort())
      const clientes = todas.filter(x => /FACTURA/i.test(String(x.Documento)) && !/^1\.01\.01/.test(String(x.Cuenta)))
      const muestra = clientes.slice(0, 3).map(x => ({ Cuenta: x.Cuenta, Documento: x.Documento, Folio: x.FolioDocumento, Fecha: x.Fecha, Venc: x.FechaVencimiento, Total: x.Total, TotalCP: x.TotalCP, Saldo: x.Saldo, camposExtra: Object.keys(x).join(',') }))
      const txt = JSON.stringify({ filasTotales: todas.length, paginasLeidas: paginas.length, cortadoPorTiempo: cortado, otrosCamposDeLaRespuesta: extra, cuentas, muestraFacturas: muestra }, null, 2)
      return NextResponse.json({ ok: true, status: 200, tipo: 'resumen', largo: txt.length, respuesta: txt })
    }
    if (b.accion === 'cxc_sync') {
      // Trae las cuentas por cobrar de Kame (1.01.05.x: deudores por venta y factoring), agrupa por documento y guarda el estado de cobro.
      const desde = '2025-01-01', hasta = '2028-12-31'   // ventana acotada: con 2023 la consulta a Kame se pasaba del tiempo
      const t = await obtenerToken(); const t0 = Date.now()
      const items: any[] = []; let page = 1, fin = false, cortado = false
      while (!fin && page <= 120) {
        if (Date.now() - t0 > 48_000) { cortado = true; break }
        const lote = await Promise.all([0, 1, 2, 3, 4].map(async i => {
          // Kame a veces responde «Execution Timeout Expired»: se reintenta la página hasta 3 veces.
          let ultimo = ''
          for (let intento = 1; intento <= 3; intento++) {
            const r = await fetch(`${BASE}/api/Contabilidad/getCuentaxCobrar?${new URLSearchParams({ fechaVencimientoDesde: desde, fechaVencimientoHasta: hasta, page: String(page + i), per_page: '100' })}`, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } })
            const j: any = await r.json().catch(() => null)
            if (r.ok && j && j.Estado !== 'Error') return (j.items || []) as any[]
            ultimo = JSON.stringify(j).slice(0, 300)
            if (intento < 3) await new Promise(res => setTimeout(res, 4000))
          }
          throw new Error('Kame respondió con error: ' + ultimo)
        }))
        lote.forEach(l => items.push(...l)); if (lote.some(l => l.length < 100)) fin = true; page += 5
      }
      if (cortado) return NextResponse.json({ error: 'Kame tardó demasiado; no se guardó nada. Vuelve a intentar.' }, { status: 504 })
      const norm = (x: any) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim()
      const rutN = (x: any) => String(x || '').replace(/\./g, '').toUpperCase().trim()
      const ymd = (x: any) => x ? String(x).slice(0, 10) : null
      const por = new Map<string, any>()
      items.filter(x => String(x.Cuenta).startsWith('1.01.05')).forEach(x => {
        const doc = norm(x.Documento); const folio = Math.round(Number(x.FolioDocumento) || 0); const rut = rutN(x.Rut)
        const k = `${rut}|${doc}|${folio}`
        const o = por.get(k) || { clave: k, rut, razon: x.RznSocial || null, documento: doc, folio, fecha: null as string | null, vence: null as string | null, total: 0, cobrado: 0, en_factoring: false, ultimo_cobro: null as string | null }
        o.total += Number(x.Total) || 0; o.cobrado += Number(x.TotalCP) || 0
        if (String(x.Cuenta).startsWith('1.01.05.03')) o.en_factoring = true
        const f = ymd(x.Fecha), v = ymd(x.FechaVencimiento)
        if (f && (!o.fecha || f < o.fecha)) o.fecha = f
        if (Number(x.Total) > 0 && v && (!o.vence || v > o.vence)) o.vence = v
        if (Number(x.TotalCP) > 0 && v && (!o.ultimo_cobro || v > o.ultimo_cobro)) o.ultimo_cobro = v
        por.set(k, o)
      })
      const filas = [...por.values()].map(o => ({ ...o, saldo: Math.round((o.total - o.cobrado) * 100) / 100, sincronizado_en: new Date().toISOString() }))
      const { error: eDel } = await supabaseAdmin.from('fin_cxc').delete().neq('clave', '')
      if (eDel) return NextResponse.json({ error: 'No se pudo limpiar: ' + eDel.message }, { status: 500 })
      for (let i = 0; i < filas.length; i += 500) { const { error } = await supabaseAdmin.from('fin_cxc').insert(filas.slice(i, i + 500)); if (error) return NextResponse.json({ error: 'No se pudo guardar: ' + error.message }, { status: 500 }) }
      const pend = filas.filter(f => Math.abs(f.saldo) > 0.5)
      const txt = JSON.stringify({ filasLeidas: items.length, paginas: page - 1, documentos: filas.length, conSaldo: pend.length, saldoPorCobrar: Math.round(pend.reduce((t, f) => t + f.saldo, 0)), enFactoring: filas.filter(f => f.en_factoring).length }, null, 2)
      return NextResponse.json({ ok: true, status: 200, tipo: 'resumen', largo: txt.length, respuesta: txt })
    }
    if (b.accion === 'cxp_sync') {
      // Trae las cuentas por pagar a proveedores de Kame (getCuentaxPagar), agrupa por documento y guarda saldo y vencimiento.
      const desde = /^\d{4}-\d{2}-\d{2}$/.test(String(b.desde || '')) ? String(b.desde) : '2025-01-01', hasta = '2028-12-31'
      const t = await obtenerToken(); const t0 = Date.now()
      const items: any[] = []; let page = 1, fin = false, cortado = false
      while (!fin && page <= 200) {
        if (Date.now() - t0 > 48_000) { cortado = true; break }
        const lote = await Promise.all([0, 1, 2, 3, 4].map(async i => {
          let ultimo = ''
          for (let intento = 1; intento <= 3; intento++) {
            const r = await fetch(`${BASE}/api/Contabilidad/getCuentaxPagar?${new URLSearchParams({ fechaVencimientoDesde: desde, fechaVencimientoHasta: hasta, page: String(page + i), per_page: '100' })}`, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } })
            const j: any = await r.json().catch(() => null)
            if (r.ok && j && j.Estado !== 'Error') return (j.items || []) as any[]
            ultimo = JSON.stringify(j).slice(0, 300)
            if (intento < 3) await new Promise(res => setTimeout(res, 4000))
          }
          throw new Error('Kame respondió con error: ' + ultimo)
        }))
        lote.forEach(l => items.push(...l)); if (lote.some(l => l.length < 100)) fin = true; page += 5
      }
      if (cortado) return NextResponse.json({ error: 'Kame tardó demasiado; no se guardó nada. Vuelve a intentar.' }, { status: 504 })
      const norm = (x: any) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim()
      const rutN = (x: any) => String(x || '').replace(/\./g, '').toUpperCase().trim()
      const ymd = (x: any) => x ? String(x).slice(0, 10) : null
      const por = new Map<string, any>()
      items.filter(x => String(x.Cuenta).startsWith('2.01')).forEach(x => {
        const doc = norm(x.Documento); const folio = Math.round(Number(x.FolioDocumento) || 0); const rut = rutN(x.Rut)
        const k = `${rut}|${doc}|${folio}`
        const o = por.get(k) || { clave: k, rut, razon: x.RznSocial || null, documento: doc, folio, fecha: null as string | null, vence: null as string | null, total: 0, pagado: 0, ultimo_pago: null as string | null, condicion: x.CondicionVenta || null, direccion: [x.Direccion, x.MultiDirNombre].filter(Boolean).join(' · ') || null }
        o.total += Number(x.Total) || 0; o.pagado += Number(x.TotalCP) || 0
        const f = ymd(x.Fecha), v = ymd(x.FechaVencimiento)
        if (f && (!o.fecha || f < o.fecha)) o.fecha = f
        if (Number(x.Total) > 0 && v && (!o.vence || v > o.vence)) o.vence = v
        if (Number(x.TotalCP) > 0 && v && (!o.ultimo_pago || v > o.ultimo_pago)) o.ultimo_pago = v
        por.set(k, o)
      })
      // Documentos que Gerencia dejó fuera de la lista real (historia): no se vuelven a cargar.
      const ocultas = new Set<string>()
      for (let desdeFila = 0; ; desdeFila += 1000) { const { data: oc } = await supabaseAdmin.from('fin_cxp_ocultas').select('clave').order('clave').range(desdeFila, desdeFila + 999); (oc || []).forEach((x: any) => ocultas.add(x.clave)); if (!oc || oc.length < 1000) break }
      const filas = [...por.values()].map(o => ({ ...o, saldo: Math.round((o.total - o.pagado) * 100) / 100, sincronizado_en: new Date().toISOString() })).filter(o => Math.abs(o.saldo) > 0.5 && !ocultas.has(o.clave))
      const { error: eDel } = await supabaseAdmin.from('fin_cxp').delete().neq('clave', '')
      if (eDel) return NextResponse.json({ error: 'No se pudo limpiar: ' + eDel.message }, { status: 500 })
      for (let i = 0; i < filas.length; i += 500) { const { error } = await supabaseAdmin.from('fin_cxp').insert(filas.slice(i, i + 500)); if (error) return NextResponse.json({ error: 'No se pudo guardar: ' + error.message }, { status: 500 }) }
      const porPagar = filas.filter(f => f.saldo > 0)
      const txt = JSON.stringify({ desde, filasLeidas: items.length, paginas: page - 1, documentosConSaldo: filas.length, porPagar: porPagar.length, totalPorPagar: Math.round(porPagar.reduce((t, f) => t + f.saldo, 0)), saldosAFavor: filas.length - porPagar.length }, null, 2)
      return NextResponse.json({ ok: true, status: 200, tipo: 'resumen', largo: txt.length, respuesta: txt })
    }
    if (b.accion === 'sync_pagina') {
      // Trae UNA página (1000 líneas) del Libro Diario y guarda las cuentas de ingresos (3.x) y egresos (4.x).
      const desde = String(b.desde || ''), hasta = String(b.hasta || ''), page = Math.max(1, Number(b.page) || 1)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return NextResponse.json({ error: 'Fechas inválidas.' }, { status: 400 })
      const t = await obtenerToken()
      // Kame a veces responde "Connection Timeout Expired" (falla momentánea de su lado): se reintenta hasta 3 veces.
      let r: Response | null = null, j: any = null
      for (let intento = 1; intento <= 3; intento++) {
        r = await fetch(`${BASE}/api/Contabilidad/getLibroDiario?${new URLSearchParams({ fechaDesde: desde, fechaHasta: hasta, page: String(page), per_page: '1000' })}`, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } })
        j = await r.json().catch(() => null)
        if (r.ok && j && j.Estado !== 'Error') break
        if (intento < 3) await new Promise(res => setTimeout(res, 4000))
      }
      if (!r || !r.ok || !j || j.Estado === 'Error') return NextResponse.json({ error: 'Kame respondió con error: ' + JSON.stringify(j).slice(0, 300) }, { status: 502 })
      const items: any[] = j.items || []
      if (page === 1) {
        const { error } = await supabaseAdmin.from('fin_asientos').delete().gte('fecha', desde).lte('fecha', hasta)
        if (error) return NextResponse.json({ error: 'No se pudo limpiar el rango: ' + error.message }, { status: 500 })
      }
      const utiles = items.filter(x => /^[34]\./.test(String(x.Cuenta)))
      const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()
      // Solo se guardan las unidades registradas en el sistema (no se crean nuevas). Las líneas de otras unidades se descartan.
      const { data: us } = await supabaseAdmin.from('fin_unidades').select('id,nombre')
      const { data: als } = await supabaseAdmin.from('fin_alias_centro').select('centro_texto,unidad_id')
      const mapa = new Map((us || []).map(u => [norm(u.nombre), u.id as string]))
      ;(als || []).forEach(a => { if (a.unidad_id) mapa.set(norm(a.centro_texto), a.unidad_id) })
      const faltan: string[] = []
      const descartadas = new Set<string>()
      const filas = utiles.filter(x => { const u = String(x.UnidadNegocio || '').trim(); if (u && !mapa.has(norm(u))) { descartadas.add(u); return false } return true }).map(x => {
        // El comentario trae el documento: "Factura Electrónica #21053 Ficha 76.340.983-K PROVEEDOR"
        const m = String(x.Comentario || '').match(/^(.*?)\s*#\s*(\d+)\s*,?\s*ficha\s+([0-9.]+-[0-9kK])\s*(.*)$/i)
        const u = String(x.UnidadNegocio || '').trim()
        return {
          kame_id: Math.round(Number(x.Id)), fecha: String(x.Fecha).slice(0, 10), tipo_comprobante: x.TipoComprobante || null, folio_comprobante: x.Folio ?? null,
          cuenta: String(x.Cuenta), nombre_cuenta: x.NombreCuenta || null, debe: Number(x.Debe) || 0, haber: Number(x.Haber) || 0,
          comentario: x.Comentario || null, comentario_det: x.ComentarioDet || null, unidad_texto: u || null, unidad_id: u ? (mapa.get(norm(u)) || null) : null,
          doc_tipo: m ? norm(m[1]) : null, doc_folio: m ? m[2] : null, doc_rut: m ? m[3].replace(/\./g, '').toUpperCase() : null, doc_nombre: m ? m[4].trim() : null,
          sincronizado_en: new Date().toISOString(),
        }
      })
      for (let i = 0; i < filas.length; i += 500) {
        const { error } = await supabaseAdmin.from('fin_asientos').upsert(filas.slice(i, i + 500), { onConflict: 'kame_id' })
        if (error) return NextResponse.json({ error: 'No se pudo guardar: ' + error.message }, { status: 500 })
      }
      return NextResponse.json({ ok: true, lineas: items.length, guardadas: filas.length, hayMas: items.length >= 1000, unidadesNuevas: faltan.length, descartadas: descartadas.size, descartadasNombres: [...descartadas] })
    }
    if (b.accion === 'paginar') {
      const t = await obtenerToken()
      const base = { fechaDesde: String(b.desde || '2026-10-01'), fechaHasta: String(b.hasta || '2026-10-31') }
      const pedir = async (extra: Record<string, string>) => {
        const r = await fetch(`${BASE}/api/Contabilidad/getLibroDiario?${new URLSearchParams({ ...base, ...extra })}`, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } })
        const j: any = await r.json().catch(() => null)
        return { status: r.status, j, items: (j?.items || []) as any[] }
      }
      const b0 = await pedir({})
      const otros = Object.fromEntries(Object.entries(b0.j || {}).filter(([k]) => k !== 'items'))
      const id0 = b0.items[0]?.Id, idN = b0.items[b0.items.length - 1]?.Id
      const variantes: Record<string, string>[] = [
        { pagina: '2' }, { page: '2' }, { nroPagina: '2' }, { numeroPagina: '2' }, { pageNumber: '2' }, { skip: '1000' }, { offset: '1000' },
        { pagina: '2', registrosPorPagina: '1000' }, { pagina: '2', tamanoPagina: '1000' }, { page: '2', pageSize: '1000' }, { desde: '1000' }, { start: '1000' },
      ]
      const pruebas: any[] = []
      for (const v of variantes) {
        const r = await pedir(v)
        pruebas.push({ parametros: JSON.stringify(v), status: r.status, lineas: r.items.length, primerId: r.items[0]?.Id, distinto: r.items[0]?.Id !== id0, msg: r.items.length ? '' : JSON.stringify(r.j).slice(0, 200) })
      }
      const gastos = b0.items.filter(x => /^4\./.test(String(x.Cuenta))).slice(0, 5)
      const ingresos = b0.items.filter(x => /^3\./.test(String(x.Cuenta))).slice(0, 3)
      const porUnidad: Record<string, number> = {}; b0.items.filter(x => /^4\./.test(String(x.Cuenta))).forEach(x => { porUnidad[x.UnidadNegocio || '(vacía)'] = (porUnidad[x.UnidadNegocio || '(vacía)'] || 0) + x.Debe - x.Haber })
      const fechas = b0.items.map(x => String(x.Fecha).slice(0, 10)).sort()
      return NextResponse.json({ ok: true, resumen: JSON.stringify({ otrosCamposRespuesta: otros, lineas: b0.items.length, primerId: id0, ultimoId: idN, fechaMin: fechas[0], fechaMax: fechas[fechas.length - 1], pruebas, ejemplosCuenta4: gastos, ejemplosCuenta3: ingresos, costos4PorUnidad_enEstaPagina: porUnidad }, null, 2) })
    }
    if (b.accion === 'parametros') {
      const ruta = String(b.ruta || ''); if (!ruta.startsWith('/') || ruta.includes('..')) return NextResponse.json({ error: 'Ruta inválida.' }, { status: 400 })
      const t = await obtenerToken()
      const d = String(b.desde || '2026-10-01'), h = String(b.hasta || '2026-10-31')
      const pares: [string, string][] = [['fechaDesde', 'fechaHasta'], ['fechaInicio', 'fechaFin'], ['fechaInicial', 'fechaFinal'], ['desde', 'hasta'], ['fecha_desde', 'fecha_hasta'], ['FechaDesde', 'FechaHasta'], ['fechaIni', 'fechaFin'], ['fechaEmisionDesde', 'fechaEmisionHasta'], ['fechaContableDesde', 'fechaContableHasta'], ['fechaVencimientoDesde', 'fechaVencimientoHasta']]
      const out: any[] = []
      for (const [a1, a2] of pares) {
        const r = await fetch(`${BASE}${ruta}?${new URLSearchParams({ [a1]: d, [a2]: h })}`, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } })
        const txt = await r.text()
        let estado = ''; try { estado = JSON.parse(txt).Estado || '' } catch {}
        const msg = txt.includes('SqlDateTime') ? 'sigue faltando fecha' : txt.slice(0, 250)
        out.push({ parametros: `${a1} / ${a2}`, status: r.status, estado, largo: txt.length, msg })
        if (r.ok && !txt.includes('SqlDateTime') && estado !== 'Error') break
      }
      return NextResponse.json({ ok: true, intentos: out })
    }
    return NextResponse.json({ error: 'Acción desconocida.' }, { status: 400 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || String(e) }, { status: 500 })
  }
}
