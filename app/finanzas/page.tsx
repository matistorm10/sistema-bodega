'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { fondoPagina } from '@/lib/theme'
import { useUsuarioActual } from '@/lib/useUsuarioActual'
import { traerTodo } from '@/lib/operaciones'
import { generarExcelPagos, descargarBlob, type ItemPago } from '@/lib/excelPagos'
import { generarExcelPorPagar } from '@/lib/excelPorPagar'

const AZUL = '#1B4F9C'
const miles = (d: string) => d.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const $ = (n: number) => { const r = Math.round(n || 0); return (r < 0 ? '-' : '') + miles(String(Math.abs(r))) }
// Campo de monto: muestra puntos de miles mientras se escribe y guarda solo dígitos (con - opcional)
function MontoInput({ value, onChange, style, placeholder }: { value: string, onChange: (v: string) => void, style?: React.CSSProperties, placeholder?: string }) {
  const mostrar = (v: string) => { const neg = v.startsWith('-'); const d = v.replace(/\D/g, ''); return (neg ? '-' : '') + (d ? miles(String(Number(d))) : '') }
  return <input type="text" inputMode="decimal" value={mostrar(value)} placeholder={placeholder} onChange={e => { const t = e.target.value; const neg = t.trim().startsWith('-'); const d = t.replace(/\D/g, ''); onChange((neg ? '-' : '') + (d ? String(Number(d)) : '')) }} style={style} />
}
const card: React.CSSProperties = { background: '#fff', borderRadius: 16, padding: '16px 20px', boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 8px 24px rgba(16,24,40,0.06)', marginBottom: 16 }
const inp: React.CSSProperties = { padding: '8px 10px', border: '1px solid #d0d5dd', borderRadius: 8, fontSize: 13, fontFamily: 'inherit' }
const btn = (primario = true, off = false): React.CSSProperties => ({ padding: '8px 14px', borderRadius: 8, border: primario ? 'none' : '1px solid #d0d5dd', background: off ? '#c7ced9' : primario ? AZUL : '#fff', color: primario ? '#fff' : '#344054', fontSize: 13, cursor: off ? 'default' : 'pointer', fontFamily: 'inherit' })
const th: React.CSSProperties = { textAlign: 'left', fontSize: 11, color: '#667085', fontWeight: 600, padding: '6px 8px', borderBottom: '1px solid #eaecf0', whiteSpace: 'nowrap' }
const td: React.CSSProperties = { fontSize: 13, padding: '6px 8px', borderBottom: '1px solid #f2f4f7' }
const der: React.CSSProperties = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }

type Unidad = { id: string, nombre: string, grupo: string | null, activa: boolean, monto_contrato_base: number, presupuesto_desde?: string | null, presupuesto_hasta?: string | null }
type Pestana = 'unidades' | 'presupuesto' | 'ingresos' | 'resultado' | 'kame' | 'matriz' | 'porpagar' | 'porcobrar'

export default function Finanzas() {
  const { usuario, cargando } = useUsuarioActual()
  const esAdmin = usuario?.rol === 'admin' || usuario?.rol === 'gerente_general' // administradores y dueños (Matías y Felipe Storm)
  const [tab, setTab] = useState<Pestana>('resultado')
  const [unidades, setUnidades] = useState<Unidad[]>([])
  const [proyecto, setProyectoSel] = useState('')
  const setProyecto = (id: string) => { setProyectoSel(id); try { localStorage.setItem('fin_proyecto', id) } catch {} }
  useEffect(() => { try { setProyectoSel(localStorage.getItem('fin_proyecto') || '') } catch {} }, [])
  const cargarUnidades = useCallback(async () => {
    const { data } = await supabase.from('fin_unidades').select('*').order('nombre')
    setUnidades((data || []) as Unidad[])
  }, [])
  useEffect(() => { if (esAdmin) cargarUnidades() }, [esAdmin, cargarUnidades])

  const cab = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, background: '#fff', borderRadius: 16, padding: '14px 20px', boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 8px 24px rgba(16,24,40,0.06)' }}>
      <Link href="/" style={{ fontSize: 13, color: AZUL, textDecoration: 'none' }}>← Inicio</Link>
      <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>Finanzas · Control de costos</h1>
    </div>
  )
  if (cargando) return <main style={fondoPagina}><div style={{ padding: '1.5rem' }}><p style={{ fontSize: 13, color: '#999' }}>Cargando...</p></div></main>
  if (!esAdmin) return <main style={fondoPagina}><div style={{ padding: '1.5rem', maxWidth: 600, margin: '0 auto', fontFamily: 'system-ui,sans-serif' }}>{cab}<div style={card}><p style={{ fontSize: 14 }}>Este módulo está en desarrollo y solo está habilitado para administradores.</p></div></div></main>

  const esMatriz = (u: Unidad) => /casa\s*matriz/i.test(u.nombre)
  const matriz = unidades.find(esMatriz)
  const activas = unidades.filter(u => u.activa && !esMatriz(u))
  const proyectoId = activas.some(u => u.id === proyecto) ? proyecto : ''
  const tabsProy: [Pestana, string][] = [['resultado', 'Resultado'], ['ingresos', 'Ingresos'], ['presupuesto', 'Presupuesto'], ['porcobrar', 'Por cobrar'], ['porpagar', 'Por pagar']]
  const tabsConf: [Pestana, string][] = [['unidades', 'Unidades y catálogo'], ['kame', 'Conexión Kame']]
  return (
    <main style={fondoPagina}>
      <div style={{ padding: '1.5rem', fontFamily: 'system-ui,sans-serif', maxWidth: 1100, margin: '0 auto' }}>
        {cab}
        {tab !== 'matriz' && tab !== 'unidades' && tab !== 'kame' && tab !== 'porpagar' && <div style={{ ...card, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Centro de costo</span>
          <select value={proyectoId} onChange={e => setProyecto(e.target.value)} style={{ ...inp, minWidth: 340, fontWeight: 600 }}><option value="">Todos los proyectos (resumen)</option>{activas.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select>
          <span style={{ fontSize: 12, color: '#667085' }}>Lo que elijas aquí se usa en Resultado, Ingresos, Presupuesto y Por cobrar.</span>
        </div>}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {tabsProy.map(([k, l]) => <button key={k} onClick={() => setTab(k)} style={{ ...btn(tab === k), fontWeight: tab === k ? 600 : 400 }}>{l}</button>)}
            {matriz && <button onClick={() => setTab('matriz')} style={{ ...btn(tab === 'matriz'), fontWeight: tab === 'matriz' ? 600 : 400, marginLeft: 8 }}>🏢 Casa Matriz</button>}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', background: '#fff', border: '1px solid #eaecf0', borderRadius: 12, padding: '4px 8px' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#475467' }}>⚙ Configuración</span>
            {tabsConf.map(([k, l]) => <button key={k} onClick={() => setTab(k)} style={{ ...btn(tab === k), fontWeight: tab === k ? 600 : 400 }}>{l}</button>)}
          </div>
        </div>
        {tab === 'unidades' && <Unidades unidades={unidades} recargar={cargarUnidades} />}
        {tab === 'presupuesto' && <Presupuesto unidades={activas} uid={proyectoId} recargar={cargarUnidades} />}
        {tab === 'ingresos' && <Ingresos unidades={activas} uid={proyectoId} />}
        {tab === 'porcobrar' && <PorCobrar unidades={activas} uid={proyectoId} />}
        {tab === 'porpagar' && <PorPagar unidades={unidades} />}
        {tab === 'kame' && <ConexionKame />}
        {tab === 'matriz' && matriz && <CasaMatriz unidad={matriz} />}
        {tab === 'resultado' && <Resultado unidades={activas} proyecto={proyectoId} setProyecto={setProyecto} />}
      </div>
    </main>
  )
}

// ───────────────────────── Por pagar (facturas de proveedores pendientes, con vencimiento) ─────────────────────────
function PorPagar({ unidades }: { unidades: Unidad[] }) {
  type Doc = { clave: string, rut: string, razon: string | null, documento: string, folio: number, fecha: string | null, vence: string | null, saldo: number, total: number, pagado: number, sincronizado_en: string, direccion?: string | null, condicion?: string | null }
  type Lote = { id: string, numero: number, creado_en: string, cerrado_en: string | null, estado: string, creado_por: string | null, total: number, n: number, nota: string | null, items: ItemPago[] }
  const [docs, setDocs] = useState<Doc[]>([]); const [cargando, setCargando] = useState(true)
  const [asientos, setAsientos] = useState<any[]>([]); const [ficha, setFicha] = useState<Record<string, { plazo_dias: number | null, condiciones: string | null, cupo: number | null }>>({})
  const [notas, setNotas] = useState<Record<string, string>>({}); const [lotes, setLotes] = useState<Lote[]>([])
  const [busca, setBusca] = useState(''); const [proyecto, setProyecto] = useState(''); const [banda, setBanda] = useState<'todas' | 'vencido' | 'semana' | 'mes' | 'mas' | 'sin'>('todas')
  const [vista, setVista] = useState<'facturas' | 'proveedores'>('facturas'); const [hasta, setHasta] = useState(''); const [tramo, setTramo] = useState(''); const [mesBarra, setMesBarra] = useState(''); const [paretoDim, setParetoDim] = useState<'prov' | 'centro'>('prov'); const [paretoSel, setParetoSel] = useState('')
  const [ocultarEnviadas, setOcultarEnviadas] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set()); const [abierto, setAbierto] = useState<string | null>(null)
  const [loteId, setLoteId] = useState<string | null>(null); const [destino, setDestino] = useState('')
  const [modal, setModal] = useState<'resumen' | 'lotes' | null>(null); const [rutFicha, setRutFicha] = useState<string | null>(null)
  const [notaLote, setNotaLote] = useState(''); const [correo, setCorreo] = useState(''); const [guardando, setGuardando] = useState(false); const [msg, setMsg] = useState('')
  const [fCupo, setFCupo] = useState(''); const [fPlazo, setFPlazo] = useState(''); const [fCond, setFCond] = useState(''); const [fNota, setFNota] = useState(''); const [fMsg, setFMsg] = useState('')

  const cargar = useCallback(async () => {
    setCargando(true)
    const [d, a, f, n, l] = await Promise.all([
      traerTodo('fin_cxp', '*', 'clave'),
      traerTodo('fin_asientos', 'kame_id,doc_rut,doc_folio,unidad_id,unidad_texto,cuenta,nombre_cuenta,debe,haber,fecha,doc_nombre', 'kame_id'),
      supabase.from('fin_proveedor_ficha').select('rut,plazo_dias,condiciones,cupo_credito'),
      supabase.from('fin_proveedor_notas').select('clave,nota'),
      supabase.from('fin_pago_lotes').select('*').order('creado_en', { ascending: false }).limit(60),
    ])
    setDocs(d as Doc[]); setAsientos(a)
    setFicha(Object.fromEntries((f.data || []).map((x: any) => [x.rut, { plazo_dias: x.plazo_dias, condiciones: x.condiciones, cupo: x.cupo_credito != null ? Number(x.cupo_credito) : null }])))
    setNotas(Object.fromEntries((n.data || []).map((x: any) => [x.clave, x.nota])))
    setLotes((l.data || []) as Lote[]); setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  // La selección se recuerda en este navegador para ir armándola durante el día
  useEffect(() => { try { const g = localStorage.getItem('cxp_sel_v1'); if (g) setSel(new Set(JSON.parse(g))); const c = localStorage.getItem('cxp_correo_angela'); if (c) setCorreo(c) } catch {} }, [])
  useEffect(() => { try { localStorage.setItem('cxp_sel_v1', JSON.stringify([...sel])) } catch {} }, [sel])
  useEffect(() => { try { localStorage.setItem('cxp_correo_angela', correo) } catch {} }, [correo])

  const nombresU = useMemo(() => new Map(unidades.map(u => [u.id, u.nombre])), [unidades])
  const proy = useMemo(() => { const m: Record<string, Set<string>> = {}
    asientos.forEach((x: any) => { if (!x.doc_rut || !x.doc_folio) return; const n = (x.unidad_id && nombresU.get(x.unidad_id)) || x.unidad_texto; if (!n) return; const k = `${x.doc_rut}|${x.doc_folio}`; (m[k] = m[k] || new Set()).add(n) })
    return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, [...v].join(' / ')])) as Record<string, string> }, [asientos, nombresU])
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
  const sumaDias = (iso: string, n: number) => { const x = new Date(iso + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
  // Vencimiento efectivo: si el proveedor tiene plazo de crédito, es emisión + plazo; si no, el que trae Kame
  const venceDe = (d: Doc) => { const p = ficha[d.rut]?.plazo_dias; return p != null && d.fecha ? sumaDias(d.fecha, p) : d.vence }
  const dias = (v: string | null) => v ? Math.round((new Date(v + 'T00:00:00Z').getTime() - new Date(hoy + 'T00:00:00Z').getTime()) / 86400000) : null
  const bandaDe = (v: string | null) => { const d = dias(v); return d === null ? 'sin' : d < 0 ? 'vencido' : d <= 7 ? 'semana' : d <= 30 ? 'mes' : 'mas' }
  const tramoDe = (v: string | null) => { const d = dias(v); return d === null ? 'sin' : d < 0 ? 'vm:' + String(v).slice(0, 7) : d >= 56 ? 'mas' : 'w' + Math.floor(d / 7) }   // lo vencido se separa por mes de vencimiento
  // Barras por mes: Vencido, los 6 meses desde el actual, «más adelante» y sin vencimiento
  const mesesBarra = useMemo(() => Array.from({ length: 6 }, (_, i) => { const x = new Date(hoy + 'T00:00:00Z'); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + i); return x.toISOString().slice(0, 7) }), [hoy])
  const tramoMesDe = (v: string | null) => { if (!v) return 'sin'; if (dias(v)! < 0) return 'vm:' + v.slice(0, 7); const m = v.slice(0, 7); return mesesBarra.includes(m) ? 'm:' + m : 'mas' }
  const clavePareto = (d: Doc) => paretoDim === 'prov' ? d.rut : (proyDe(d) || 'Sin centro de costo')
  const nombreMesCorto = (m: string) => { const [y, mm] = m.split('-').map(Number); return ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][mm - 1] + ' ' + y }
  const proyDe = (d: Doc) => proy[`${d.rut}|${d.folio}`] || ''
  const nombreProv = (d: Doc) => d.razon || d.rut
  const enLote = useMemo(() => { const m = new Map<string, Lote>(); [...lotes].reverse().forEach(l => (l.items || []).forEach(i => m.set(i.clave, l))); return m }, [lotes])
  const pendientes = docs.filter(d => d.saldo > 0.5)
  const aFavor = docs.filter(d => d.saldo < -0.5)
  const q = busca.trim().toLowerCase()
  const base = pendientes.filter(d => (!q || `${d.razon || ''} ${d.rut} ${d.folio} ${notas[d.rut] || ''}`.toLowerCase().includes(q)) && (!proyecto || proyDe(d).includes(proyecto)) && (!ocultarEnviadas || !enLote.has(d.clave)))
  const suma = (l: Doc[]) => l.reduce((t, d) => t + d.saldo, 0)
  // Meses con facturas vencidas (del más antiguo al más reciente, sin saltarse ninguno): una barra roja por mes
  const mesesVenc = (() => { const ms = base.map(d => venceDe(d)).filter((v): v is string => !!v && dias(v)! < 0).map(v => v.slice(0, 7)).sort(); if (!ms.length) return [] as string[]; const out: string[] = []; let [y, m] = ms[0].split('-').map(Number); for (;;) { const k = `${y}-${String(m).padStart(2, '0')}`; out.push(k); if (k >= ms[ms.length - 1]) break; m++; if (m > 12) { m = 1; y++ } } return out })()
  const porBanda = (b: string) => base.filter(d => bandaDe(venceDe(d)) === b)
  const lista = base.filter(d => (banda === 'todas' || bandaDe(venceDe(d)) === banda) && (!tramo || tramoDe(venceDe(d)) === tramo) && (!mesBarra || tramoMesDe(venceDe(d)) === mesBarra) && (!paretoSel || clavePareto(d) === paretoSel) && (!hasta || (venceDe(d) || '9999') <= hasta)).sort((a, b) => (venceDe(a) || '9999').localeCompare(venceDe(b) || '9999') || b.saldo - a.saldo)
  const provs = useMemo(() => { const m = new Map<string, { rut: string, razon: string, docs: Doc[] }>(); lista.forEach(d => { const o = m.get(d.rut) || { rut: d.rut, razon: nombreProv(d), docs: [] }; o.docs.push(d); m.set(d.rut, o) }); return [...m.values()].sort((a, b) => suma(b.docs) - suma(a.docs)) }, [lista]) // eslint-disable-line react-hooks/exhaustive-deps
  const porClave = useMemo(() => new Map(pendientes.map(d => [d.clave, d])), [docs]) // eslint-disable-line react-hooks/exhaustive-deps
  const seleccionadas = [...sel].map(c => porClave.get(c)).filter((d): d is Doc => !!d)
  const selTotal = suma(seleccionadas)
  const alternar = (c: string) => setSel(p => { const n = new Set(p); n.has(c) ? n.delete(c) : n.add(c); return n })
  const ult = docs.reduce((m, d) => d.sincronizado_en > m ? d.sincronizado_en : m, '')
  const nombresProy = [...new Set(Object.values(proy).flatMap(v => v.split(' / ')))].sort()
  const fecha = (v: string | null) => v ? v.split('-').reverse().join('-') : '—'
  const estado = (v: string | null) => { const d = dias(v); if (d === null) return <span style={{ color: '#667085' }}>sin vencimiento</span>; if (d < 0) return <span style={{ color: '#b42318', fontWeight: 600 }}>vencida hace {-d} d</span>; if (d === 0) return <span style={{ color: '#b54708', fontWeight: 600 }}>vence hoy</span>; return <span style={{ color: d <= 7 ? '#b54708' : '#667085' }}>en {d} d</span> }
  const bandas: [typeof banda, string, string][] = [['vencido', 'Vencido', '#b42318'], ['semana', 'Vence en 7 días', '#b54708'], ['mes', 'Entre 8 y 30 días', '#344054'], ['mas', 'Más adelante', '#344054'], ['sin', 'Sin vencimiento', '#667085']]

  const descargarExcel = async () => {
    const etSemana = (k: string, i: number) => k.startsWith('vm:') ? `Vencido · ${nombreMesCorto(k.slice(3))}` : k === 'mas' ? 'Más de 8 semanas' : k === 'sin' ? 'Sin vencimiento' : `Semana ${fecha(sumaDias(hoy, i * 7))} al ${fecha(sumaDias(hoy, i * 7 + 6))}`
    const clavesS = [...mesesVenc.map(m => 'vm:' + m), ...Array.from({ length: 8 }, (_, i) => 'w' + i), 'mas', 'sin']
    const semanas = clavesS.map((k, i) => { const l = base.filter(d => tramoDe(venceDe(d)) === k); return { etiqueta: etSemana(k, i - mesesVenc.length), monto: suma(l), n: l.length } })
    const clavesM = [...mesesVenc.map(m => 'vm:' + m), ...mesesBarra.map(m => 'm:' + m), 'mas', 'sin']
    const meses = clavesM.map(k => { const l = base.filter(d => tramoMesDe(venceDe(d)) === k); return { etiqueta: k.startsWith('vm:') ? `Vencido · ${nombreMesCorto(k.slice(3))}` : k === 'mas' ? 'Más adelante' : k === 'sin' ? 'Sin vencimiento' : nombreMesCorto(k.slice(2)), monto: suma(l), n: l.length } })
    const filas = base.map(d => { const v = venceDe(d); const n = dias(v); const l = enLote.get(d.clave); return { vence: v, estado: n === null ? 'sin vencimiento' : n < 0 ? `vencida hace ${-n} d` : n === 0 ? 'vence hoy' : `en ${n} d`, proveedor: nombreProv(d), rut: d.rut, documento: d.documento.toLowerCase(), folio: d.folio, centro: proyDe(d) || 'Sin centro de costo', emision: d.fecha, total: d.total, pagado: d.pagado, saldo: d.saldo, lote: l ? `Lote ${l.numero} (${l.estado})` : '' } })
    const { blob, nombre } = await generarExcelPorPagar(filas, semanas, meses, { fecha: hoy, filtro: [proyecto && `Centro de costo: ${proyecto}`, q && `Búsqueda: ${busca}`, ocultarEnviadas && 'Sin las ya enviadas a pago'].filter(Boolean).join(' · ') || undefined })
    descargarBlob(blob, nombre)
  }

  // ── Lote de pago ──
  const itemDe = (d: Doc): ItemPago => ({ clave: d.clave, rut: d.rut, proveedor: nombreProv(d), documento: d.documento.toLowerCase(), folio: d.folio, emision: d.fecha, vence: venceDe(d), monto: d.saldo, centro: proyDe(d) || 'Sin centro de costo' })
  const itemsSel = seleccionadas.map(itemDe)
  const porCentroSel = useMemo(() => { const m = new Map<string, ItemPago[]>(); itemsSel.forEach(i => m.set(i.centro, [...(m.get(i.centro) || []), i])); return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])) }, [sel, docs, ficha, proy]) // eslint-disable-line react-hooks/exhaustive-deps
  const textoCorreo = (items: ItemPago[], numero: number | null, nota: string) => {
    const m = new Map<string, { n: number, t: number }>(); items.forEach(i => { const o = m.get(i.centro) || { n: 0, t: 0 }; o.n++; o.t += i.monto; m.set(i.centro, o) })
    const tot = items.reduce((t, i) => t + i.monto, 0)
    return `Hola Angela,\n\nEstas son las facturas aprobadas para pago${numero ? ` (lote N° ${numero})` : ''}: ${items.length} facturas por $${$(tot)}.\n\n` + [...m.entries()].map(([c, o]) => `• ${c}: ${o.n} facturas · $${$(o.t)}`).join('\n') + `\n\n${nota ? nota + '\n\n' : ''}El detalle va en el Excel adjunto. Cuando estén pagadas, por favor regístralas en Kame.\n\nGracias.`
  }
  const abrirCorreo = (items: ItemPago[], numero: number | null, nota: string) => {
    const asunto = `Facturas aprobadas para pago${numero ? ` · lote ${numero}` : ''} · ${fecha(hoy)}`
    window.location.href = `mailto:${encodeURIComponent(correo.trim())}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(textoCorreo(items, numero, nota))}`
  }
  const totalDe = (it: ItemPago[]) => Math.round(it.reduce((t, i) => t + i.monto, 0))
  const nombreUsuario = async () => (await supabase.auth.getUser()).data.user?.email || null
  // Guarda lo seleccionado como lote nuevo: borrador (se puede seguir editando) o cerrado (se descarga el Excel)
  const crearLote = async (cerrar: boolean) => {
    if (itemsSel.length === 0) return
    setGuardando(true); setMsg('')
    const { data, error } = await supabase.from('fin_pago_lotes').insert({ creado_por: await nombreUsuario(), estado: cerrar ? 'enviado' : 'borrador', cerrado_en: cerrar ? new Date().toISOString() : null, total: totalDe(itemsSel), n: itemsSel.length, nota: notaLote.trim() || null, items: itemsSel }).select('*').single()
    if (error || !data) { setGuardando(false); setMsg('No se pudo guardar el lote: ' + (error?.message || '')); return }
    if (cerrar) { const { blob, nombre } = await generarExcelPagos(itemsSel, { numero: data.numero, fecha: hoy, nota: notaLote.trim() || null }); descargarBlob(blob, nombre) }
    setSel(new Set()); setNotaLote(''); setGuardando(false); setModal('lotes')
    setMsg(cerrar ? `Lote N° ${data.numero} cerrado: ${data.n} facturas por $${$(data.total)}. Se descargó el Excel; ahora puedes preparar el correo para Angela.` : `Borrador N° ${data.numero} guardado (${data.n} facturas · $${$(data.total)}). Puedes seguir agregando o quitando facturas y cerrarlo cuando Finanzas esté listo.`)
    cargar()
  }
  const agregarABorrador = async () => {
    const l = lotes.find(x => x.id === destino); if (!l || itemsSel.length === 0) return
    const ya = new Set((l.items || []).map(i => i.clave)); const items = [...(l.items || []), ...itemsSel.filter(i => !ya.has(i.clave))]
    setGuardando(true)
    const { error } = await supabase.from('fin_pago_lotes').update({ items, n: items.length, total: totalDe(items) }).eq('id', l.id)
    setGuardando(false); if (error) { setMsg('No se pudo agregar: ' + error.message); return }
    setSel(new Set()); setDestino(''); setModal('lotes'); setMsg(`Se agregaron las facturas al borrador N° ${l.numero} (ahora ${items.length} facturas · $${$(totalDe(items))}).`); cargar()
  }
  const guardarLote = async (l: Lote, parche: Partial<Lote>) => {
    const items = (parche.items ?? l.items) || []
    const { error } = await supabase.from('fin_pago_lotes').update({ ...parche, items, n: items.length, total: totalDe(items) }).eq('id', l.id)
    if (error) { setMsg('No se pudo guardar: ' + error.message); return false }
    await cargar(); return true
  }
  const quitarDeLote = (l: Lote, clave: string) => guardarLote(l, { items: (l.items || []).filter(i => i.clave !== clave) })
  const sumarSeleccion = async (l: Lote) => { const ya = new Set((l.items || []).map(i => i.clave)); const nuevos = itemsSel.filter(i => !ya.has(i.clave)); if (nuevos.length === 0) { setMsg('No hay facturas nuevas seleccionadas para agregar.'); return }; if (await guardarLote(l, { items: [...(l.items || []), ...nuevos] })) { setSel(new Set()); setMsg(`Se agregaron ${nuevos.length} facturas.`) } }
  const cerrarBorrador = async (l: Lote) => {
    // Se actualizan montos con lo último de Kame; las facturas que ya se pagaron salen del lote
    const vigentes = (l.items || []).map(i => porClave.get(i.clave)).filter((d): d is Doc => !!d).map(itemDe)
    const quedaron = (l.items || []).length - vigentes.length
    if (vigentes.length === 0) { setMsg('Todas las facturas de este lote ya figuran pagadas en Kame; no hay nada que cerrar.'); return }
    const { error } = await supabase.from('fin_pago_lotes').update({ estado: 'enviado', cerrado_en: new Date().toISOString(), items: vigentes, n: vigentes.length, total: totalDe(vigentes) }).eq('id', l.id)
    if (error) { setMsg('No se pudo cerrar: ' + error.message); return }
    const { blob, nombre } = await generarExcelPagos(vigentes, { numero: l.numero, fecha: hoy, nota: l.nota }); descargarBlob(blob, nombre)
    setLoteId(null); setModal('lotes'); setMsg(`Lote N° ${l.numero} cerrado (${vigentes.length} facturas · $${$(totalDe(vigentes))}). Se descargó el Excel.${quedaron > 0 ? ` ${quedaron} factura(s) ya pagadas en Kame salieron del lote.` : ''}`); cargar()
  }
  const reabrir = async (l: Lote) => { if (!confirm(`¿Reabrir el lote N° ${l.numero} como borrador? Podrás editarlo y volver a cerrarlo.`)) return; if (await guardarLote(l, { estado: 'borrador', cerrado_en: null })) setMsg(`El lote N° ${l.numero} volvió a borrador.`) }
  const eliminarLote = async (l: Lote) => {
    if (!confirm(`¿Eliminar el lote N° ${l.numero} (${l.n} facturas · $${$(l.total)})? Las facturas seguirán en la lista de por pagar; solo se borra el lote.`)) return
    const { error } = await supabase.from('fin_pago_lotes').delete().eq('id', l.id)
    if (error) { setMsg('No se pudo eliminar: ' + error.message); return }
    setLoteId(null); setMsg(`Lote N° ${l.numero} eliminado.`); cargar()
  }
  const reDescargar = async (l: Lote) => { const { blob, nombre } = await generarExcelPagos(l.items, { numero: l.numero, fecha: (l.cerrado_en || l.creado_en).slice(0, 10), nota: l.nota }); descargarBlob(blob, nombre) }
  const pendientesDeLote = (l: Lote) => (l.items || []).filter(i => porClave.has(i.clave)).length

  // ── Ficha del proveedor ──
  const abrirFicha = (rut: string) => { setRutFicha(rut); setFPlazo(ficha[rut]?.plazo_dias != null ? String(ficha[rut].plazo_dias) : ''); setFCupo(ficha[rut]?.cupo != null ? String(Math.round(ficha[rut].cupo!)) : ''); setFCond(ficha[rut]?.condiciones || ''); setFNota(notas[rut] || ''); setFMsg('') }
  const guardarFicha = async () => {
    if (!rutFicha) return
    const nombre = docs.find(d => d.rut === rutFicha)?.razon || rutFicha
    const plazo = fPlazo.trim() === '' ? null : Math.max(0, Math.min(365, Math.round(Number(fPlazo))))
    if (plazo !== null && Number.isNaN(plazo)) { setFMsg('El plazo debe ser un número de días.'); return }
    const e1 = (await supabase.from('fin_proveedor_ficha').upsert({ rut: rutFicha, plazo_dias: plazo, condiciones: fCond.trim() || null, cupo_credito: fCupo.trim() === '' ? null : Number(fCupo), actualizado_en: new Date().toISOString() })).error
    const e2 = (fNota.trim() ? await supabase.from('fin_proveedor_notas').upsert({ clave: rutFicha, proveedor: nombre, nota: fNota.trim(), actualizado_en: new Date().toISOString() }) : await supabase.from('fin_proveedor_notas').delete().eq('clave', rutFicha)).error
    if (e1 || e2) { setFMsg('No se pudo guardar: ' + (e1?.message || e2?.message)); return }
    setFicha(p => ({ ...p, [rutFicha]: { plazo_dias: plazo, condiciones: fCond.trim() || null, cupo: fCupo.trim() === '' ? null : Number(fCupo) } })); setNotas(p => { const n = { ...p }; if (fNota.trim()) n[rutFicha] = fNota.trim(); else delete n[rutFicha]; return n })
    setFMsg('Guardado ✓')
  }
  const fichaDatos = useMemo(() => {
    if (!rutFicha) return null
    const ls = asientos.filter((a: any) => a.doc_rut === rutFicha)
    const porCuenta = new Map<string, { n: number, t: number }>(); const centros = new Set<string>(); const folios = new Set<string>(); let ini = '', fin = '', total = 0
    ls.forEach((a: any) => { const m = Number(a.debe || 0) - Number(a.haber || 0); const k = a.nombre_cuenta || a.cuenta; const o = porCuenta.get(k) || { n: 0, t: 0 }; o.n++; o.t += m; porCuenta.set(k, o); total += m
      const c = (a.unidad_id && nombresU.get(a.unidad_id)) || a.unidad_texto; if (c) centros.add(c); if (a.doc_folio) folios.add(a.doc_folio); if (a.fecha) { if (!ini || a.fecha < ini) ini = a.fecha; if (!fin || a.fecha > fin) fin = a.fecha } })
    const pend = docs.filter(d => d.rut === rutFicha && d.saldo > 0.5)
    const aFavorProv = -docs.filter(d => d.rut === rutFicha && d.saldo < -0.5).reduce((t, d) => t + d.saldo, 0)
    const ref = docs.find(d => d.rut === rutFicha)
    return { cuentas: [...porCuenta.entries()].sort((a, b) => b[1].t - a[1].t), centros: [...centros].sort(), documentos: folios.size, total, ini, fin, pend, razon: ref?.razon || ls[0]?.doc_nombre || rutFicha, aFavorProv, direccion: ref?.direccion || null, condicionKame: ref?.condicion || null }
  }, [rutFicha, asientos, docs, nombresU, ficha])

  const Prov = ({ d }: { d: Doc }) => <span onClick={e => { e.stopPropagation(); abrirFicha(d.rut) }} title="Ver ficha del proveedor" style={{ cursor: 'pointer', color: AZUL, textDecoration: 'underline dotted' }}>{nombreProv(d)}</span>
  const fila = (d: Doc, conProv: boolean) => { const l = enLote.get(d.clave); const v = venceDe(d); const plazo = ficha[d.rut]?.plazo_dias
    return (
    <tr key={d.clave} style={{ background: sel.has(d.clave) ? '#eff8ff' : undefined }}>
      <td style={td}><input type="checkbox" checked={sel.has(d.clave)} onChange={() => alternar(d.clave)} /></td>
      <td style={td}>{fecha(v)}{plazo != null && <span title={`Vencimiento calculado: emisión + ${plazo} días (condición del proveedor)`} style={{ marginLeft: 6, fontSize: 10, background: '#f0f4ff', color: AZUL, borderRadius: 10, padding: '1px 6px' }}>{plazo} d</span>}</td><td style={td}>{estado(v)}</td>
      {conProv && <td style={td}><Prov d={d} /></td>}
      <td style={td}>{d.documento.toLowerCase()} {d.folio}{l && <span title={`Incluida en el lote N° ${l.numero} (${l.estado === 'borrador' ? 'borrador' : 'cerrado'})`} style={{ marginLeft: 6, fontSize: 10, background: l.estado === 'borrador' ? '#fef7e0' : '#e6f4ea', color: l.estado === 'borrador' ? '#986a00' : '#137333', borderRadius: 10, padding: '1px 6px' }}>{l.estado === 'borrador' ? 'borrador' : 'en pago'} · lote {l.numero}</span>}</td>
      <td style={{ ...td, color: '#667085' }}>{proyDe(d) || '—'}</td>
      <td style={{ ...td, color: '#667085' }}>{fecha(d.fecha)}</td>
      <td style={der}>{d.pagado > 0.5 ? <span style={{ color: '#667085', fontSize: 11 }}>abonado {$(d.pagado)} · </span> : null}<b>{$(d.saldo)}</b></td>
    </tr>) }
  const veSel = base.filter(d => sel.has(d.clave)).length
  const seleccionarVisibles = () => setSel(p => { const n = new Set(p); lista.forEach(d => n.add(d.clave)); return n })
  const modalBase: React.CSSProperties = { position: 'fixed', inset: 0, background: 'rgba(16,24,40,0.45)', zIndex: 50, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '4vh 12px', overflowY: 'auto' }
  const modalCaja: React.CSSProperties = { background: '#fff', borderRadius: 16, padding: '18px 22px', width: 'min(980px, 100%)', boxShadow: '0 20px 60px rgba(16,24,40,0.3)' }

  return (
    <div>
      <div style={card}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'stretch' }}>
          <div style={{ flex: '1 1 160px', borderRadius: 12, padding: '10px 14px', background: banda === 'todas' ? '#eff8ff' : '#f9fafb', cursor: 'pointer', border: '1px solid #eaecf0' }} onClick={() => setBanda('todas')}>
            <div style={{ fontSize: 12, color: '#667085' }}>Total por pagar</div><div style={{ fontSize: 20, fontWeight: 700 }}>${$(suma(base))}</div><div style={{ fontSize: 11, color: '#667085' }}>{base.length} facturas</div>
          </div>
          {bandas.map(([k, l, c]) => <div key={k} onClick={() => setBanda(banda === k ? 'todas' : k)} style={{ flex: '1 1 150px', borderRadius: 12, padding: '10px 14px', background: banda === k ? '#eff8ff' : '#f9fafb', cursor: 'pointer', border: '1px solid #eaecf0' }}>
            <div style={{ fontSize: 12, color: '#667085' }}>{l}</div><div style={{ fontSize: 18, fontWeight: 700, color: c }}>${$(suma(porBanda(k)))}</div><div style={{ fontSize: 11, color: '#667085' }}>{porBanda(k).length} facturas</div>
          </div>)}
        </div>
        <div style={{ fontSize: 11, color: '#667085', marginTop: 8 }}>{cargando ? 'Cargando…' : ult ? `Datos de Kame al ${new Date(ult).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}. Se actualizan cada madrugada.` : 'Aún no hay datos: en Conexión Kame → Avanzado, aprieta «Sincronizar cuentas por pagar».'}{aFavor.length > 0 && ` · ${aFavor.length} documentos con saldo a favor (${$(-suma(aFavor))}) no se cuentan.`}</div>
      </div>
      {base.length > 0 && (() => {
        const suma1 = (k: string) => suma(base.filter(d => tramoDe(venceDe(d)) === k))
        const cuenta1 = (k: string) => base.filter(d => tramoDe(venceDe(d)) === k).length
        const ini = new Date(hoy + 'T00:00:00Z')
        const fmtD = (n: number) => { const x = new Date(ini.getTime() + n * 86400000); return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}` }
        const barras = [...mesesVenc.map(m => ({ k: 'vm:' + m, et: nombreMesCorto(m), c: '#b42318' })), ...Array.from({ length: 8 }, (_, i) => ({ k: 'w' + i, et: `${fmtD(i * 7)}–${fmtD(i * 7 + 6)}`, c: i === 0 ? '#b54708' : AZUL })), { k: 'mas', et: '+8 sem.', c: '#667085' }, { k: 'sin', et: 'Sin venc.', c: '#98a2b3' }].map(b => ({ ...b, v: suma1(b.k), n: cuenta1(b.k) }))
        const max = Math.max(...barras.map(b => b.v), 1); const W = 1040, H = 190, base0 = 150, bw = W / barras.length
        const corto = (n: number) => n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1).replace('.', ',')} M` : n >= 1e3 ? `$${Math.round(n / 1e3)} mil` : `$${Math.round(n)}`
        return (
          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>Cuánto hay que pagar, semana a semana</div>
            <div style={{ fontSize: 12, color: '#667085', marginBottom: 6 }}>Toca una barra para ver solo esas facturas. Las barras rojas son lo ya vencido, un mes por barra (según el mes en que venció); las demás son una semana cada una, desde hoy.</div>
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Monto por pagar por semana de vencimiento">
              <line x1="0" x2={W} y1={base0} y2={base0} stroke="#eaecf0" />
              {barras.map((b, i) => { const h = b.v > 0 ? Math.max(3, (b.v / max) * (base0 - 26)) : 0; const x = i * bw + bw * 0.16; const w = bw * 0.68; const act = tramo === b.k
                return (
                  <g key={b.k} onClick={() => { setMesBarra(''); setTramo(act ? '' : b.k) }} style={{ cursor: b.v > 0 ? 'pointer' : 'default' }} opacity={tramo && !act ? 0.35 : 1}>
                    <title>{`${b.et}: $${$(b.v)} · ${b.n} facturas`}</title>
                    <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" />
                    {h > 0 && <rect x={x} y={base0 - h} width={w} height={h} rx={4} fill={b.c} />}
                    {b.v > 0 && <text x={x + w / 2} y={base0 - h - 6} textAnchor="middle" fontSize="12" fontWeight="600" fill="#344054">{corto(b.v)}</text>}
                    <text x={x + w / 2} y={base0 + 16} textAnchor="middle" fontSize={barras.length > 13 ? 9 : 11} fill={act ? '#101828' : '#667085'} fontWeight={act ? 700 : 400}>{b.et}</text>
                    <text x={x + w / 2} y={base0 + 31} textAnchor="middle" fontSize="10" fill="#98a2b3">{b.n > 0 ? `${b.n} fact.` : ''}</text>
                  </g>) })}
            </svg>
            {tramo && <button style={{ ...btn(false), marginTop: 4 }} onClick={() => setTramo('')}>Quitar filtro del gráfico</button>}
          </div>)
      })()}
      {base.length > 0 && (() => {
        const m = new Map<string, { k: string, n: string, v: number, c: number }>()
        base.forEach(d => { const k = clavePareto(d); const o = m.get(k) || { k, n: paretoDim === 'prov' ? nombreProv(d) : k, v: 0, c: 0 }; o.v += d.saldo; o.c++; m.set(k, o) })
        const arr = [...m.values()].sort((a, b) => b.v - a.v); const total = arr.reduce((t, x) => t + x.v, 0) || 1
        const TOP = 12; const top = arr.slice(0, TOP); const resto = arr.slice(TOP)
        const barras = [...top, ...(resto.length ? [{ k: '__otros', n: `Otros (${resto.length})`, v: resto.reduce((t, x) => t + x.v, 0), c: resto.reduce((t, x) => t + x.c, 0) }] : [])]
        let acum = 0; const conAcum = barras.map(b => { acum += b.v; return { ...b, pct: acum / total * 100 } })
        let ac = 0; const n80 = arr.findIndex(x => { ac += x.v; return ac / total >= 0.8 }) + 1
        const max = Math.max(...barras.map(b => b.v), 1); const W = 1040, H = 300, ml = 80, mr = 44, top0 = 24, base0 = 210; const area = W - ml - mr; const bw = area / conAcum.length
        const corto = (n: number) => n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1).replace('.', ',')} M` : n >= 1e3 ? `$${Math.round(n / 1e3)} mil` : `$${Math.round(n)}`
        const yP = (pct: number) => base0 - (pct / 100) * (base0 - top0)
        const recorte = (t: string) => t.length > 18 ? t.slice(0, 17) + '…' : t
        const puntos = conAcum.map((b, i) => `${ml + i * bw + bw / 2},${yP(b.pct)}`).join(' ')
        return (
          <div style={card}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 2 }}>
              <div style={{ fontSize: 14, fontWeight: 600, marginRight: 8 }}>Pareto: dónde se concentra lo que hay que pagar</div>
              <button style={btn(paretoDim === 'prov')} onClick={() => { setParetoDim('prov'); setParetoSel('') }}>Por proveedor</button>
              <button style={btn(paretoDim === 'centro')} onClick={() => { setParetoDim('centro'); setParetoSel('') }}>Por centro de costo</button>
            </div>
            <div style={{ fontSize: 12, color: '#667085', marginBottom: 6 }}><b>{n80} de {arr.length}</b> {paretoDim === 'prov' ? 'proveedores' : 'centros de costo'} concentran el 80% de ${$(total)}. Las barras son el saldo por pagar (de mayor a menor) y la línea es el porcentaje acumulado. Toca una barra para ver solo esas facturas.</div>
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Diagrama de Pareto de saldo por pagar">
              <line x1={ml} x2={W - mr} y1={base0} y2={base0} stroke="#eaecf0" />
              <line x1={ml} x2={W - mr} y1={yP(80)} y2={yP(80)} stroke="#f79009" strokeDasharray="5 4" />
              <text x={W - mr + 4} y={yP(80) + 4} fontSize="10" fill="#b54708">80%</text><text x={W - mr + 4} y={yP(100) + 4} fontSize="10" fill="#98a2b3">100%</text><text x={W - mr + 4} y={yP(0) + 4} fontSize="10" fill="#98a2b3">0%</text>
              {conAcum.map((b, i) => { const h = Math.max(2, (b.v / max) * (base0 - top0 - 14)); const x = ml + i * bw + bw * 0.14; const w = bw * 0.72; const act = paretoSel === b.k; const otros = b.k === '__otros'
                return (
                  <g key={b.k} onClick={() => { if (!otros) setParetoSel(act ? '' : b.k) }} style={{ cursor: otros ? 'default' : 'pointer' }} opacity={paretoSel && !act ? 0.35 : 1}>
                    <title>{`${b.n}: $${$(b.v)} · ${b.c} facturas · acumulado ${b.pct.toFixed(0)}%`}</title>
                    <rect x={ml + i * bw} y={0} width={bw} height={H} fill="transparent" />
                    <rect x={x} y={base0 - h} width={w} height={h} rx={4} fill={otros ? '#98a2b3' : b.pct - (b.v / total * 100) < 80 ? AZUL : '#7a9fd6'} />
                    <text x={x + w / 2} y={base0 - h - 5} textAnchor="middle" fontSize="11" fontWeight="600" fill="#344054">{corto(b.v)}</text>
                    <text transform={`translate(${x + w / 2 + 4},${base0 + 12}) rotate(-35)`} textAnchor="end" fontSize="11" fill={act ? '#101828' : '#667085'} fontWeight={act ? 700 : 400}>{recorte(b.n)}</text>
                  </g>) })}
              <polyline points={puntos} fill="none" stroke="#d92d20" strokeWidth="2" />
              {conAcum.map((b, i) => <circle key={'p' + b.k} cx={ml + i * bw + bw / 2} cy={yP(b.pct)} r="3.5" fill="#d92d20"><title>{`Acumulado ${b.pct.toFixed(1)}%`}</title></circle>)}
              {conAcum.map((b, i) => <text key={'t' + b.k} x={ml + i * bw + bw / 2} y={yP(b.pct) - 8} textAnchor="middle" fontSize="10" fill="#b42318">{Math.round(b.pct)}%</text>)}
            </svg>
            {paretoSel && <button style={{ ...btn(false), marginTop: 4 }} onClick={() => setParetoSel('')}>Quitar filtro del gráfico</button>}
          </div>)
      })()}
      <div style={{ ...card, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar proveedor, RUT o folio" style={{ ...inp, width: 240 }} />
        <select value={proyecto} onChange={e => setProyecto(e.target.value)} style={inp}><option value="">Todos los centros de costo</option>{nombresProy.map(n => <option key={n} value={n}>{n}</option>)}</select>
        <label style={{ fontSize: 12 }}>Vence hasta <FechaInput value={hasta} onChange={setHasta} style={inp} /></label>
        {hasta && <button style={btn(false)} onClick={() => setHasta('')}>Quitar fecha</button>}
        <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={ocultarEnviadas} onChange={e => setOcultarEnviadas(e.target.checked)} /> Ocultar las ya enviadas a pago</label>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button style={btn(false)} onClick={descargarExcel} title="Descarga todas las facturas por pagar (según búsqueda y centro de costo) con resumen por semana y por mes" disabled={base.length === 0}>⬇ Descargar Excel</button>
          <button style={btn(false)} onClick={() => { setMsg(''); setModal('lotes') }}>Lotes enviados ({lotes.length})</button>
          <button style={btn(vista === 'facturas')} onClick={() => setVista('facturas')}>Por factura</button>
          <button style={btn(vista === 'proveedores')} onClick={() => setVista('proveedores')}>Por proveedor</button>
        </div>
      </div>
      <div style={{ ...card, background: sel.size > 0 ? '#eff8ff' : '#fff', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', position: 'sticky', top: 8, zIndex: 2 }}>
        <b>{seleccionadas.length > 0 ? `Para pagar: ${seleccionadas.length} facturas · $${$(selTotal)}` : 'Selecciona las facturas que quieres pagar'}</b>
        <button style={btn(false)} onClick={seleccionarVisibles}>Seleccionar las {lista.length} que se ven</button>
        {seleccionadas.length > 0 && <>
          <button style={btn(true)} onClick={() => { setMsg(''); setModal('resumen') }}>Ver resumen y cerrar lote</button>
          <button style={btn(false)} onClick={() => setSel(new Set())}>Limpiar</button>
          {veSel < seleccionadas.length && <span style={{ fontSize: 11, color: '#667085' }}>({seleccionadas.length - veSel} seleccionadas no se ven con los filtros actuales)</span>}
        </>}
      </div>
      <div style={{ ...card, overflowX: 'auto' }}>
        {vista === 'facturas' ? (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th} /><th style={th}>Vence</th><th style={th}>Estado</th><th style={th}>Proveedor</th><th style={th}>Documento</th><th style={th}>Centro de costo</th><th style={th}>Emitida</th><th style={{ ...th, textAlign: 'right' }}>Saldo por pagar</th></tr></thead>
            <tbody>{lista.map(d => fila(d, true))}</tbody>
          </table>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Proveedor</th><th style={th}>Facturas</th><th style={th}>Próximo vencimiento</th><th style={{ ...th, textAlign: 'right' }}>Saldo por pagar</th></tr></thead>
            <tbody>{provs.map(p => { const ab = abierto === p.rut; const prox = p.docs.reduce((m: string | null, d) => { const v = venceDe(d); return !v ? m : (!m || v < m ? v : m) }, null)
              return [
                <tr key={p.rut} onClick={() => setAbierto(ab ? null : p.rut)} style={{ cursor: 'pointer', background: ab ? '#f9fafb' : undefined }}>
                  <td style={td}><b>{ab ? '▾' : '▸'} </b><b><Prov d={p.docs[0]} /></b> <span style={{ color: '#98a2b3', fontSize: 11 }}>{p.rut}</span>{notas[p.rut] && <span style={{ color: '#667085', fontSize: 11 }}> · {notas[p.rut]}</span>}{ficha[p.rut]?.cupo ? (() => { const tot = suma(pendientes.filter(d => d.rut === p.rut)); const u = Math.round((tot / ficha[p.rut].cupo!) * 100); return <span title={`Cupo $${$(ficha[p.rut].cupo!)} · usado $${$(tot)}`} style={{ marginLeft: 8, fontSize: 10, borderRadius: 10, padding: '1px 7px', background: u >= 100 ? '#fce8e6' : u >= 80 ? '#fef7e0' : '#f0f4ff', color: u >= 100 ? '#c5221f' : u >= 80 ? '#986a00' : AZUL }}>cupo {u}%</span> })() : null}</td><td style={td}>{p.docs.length}</td><td style={td}>{fecha(prox)} · {estado(prox)}</td><td style={der}><b>{$(suma(p.docs))}</b></td>
                </tr>,
                ...(ab ? [<tr key={p.rut + 'd'}><td colSpan={4} style={{ padding: '0 0 8px 24px' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>{p.docs.map(d => fila(d, false))}</tbody></table></td></tr>] : [])]
            })}</tbody>
          </table>
        )}
        {!cargando && lista.length === 0 && <p style={{ fontSize: 13, color: '#667085', margin: '8px 0 0' }}>No hay facturas por pagar con estos filtros.</p>}
      </div>

      {modal === 'resumen' && (
        <div style={modalBase} onClick={() => setModal(null)}><div style={modalCaja} onClick={e => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3 style={{ margin: 0, fontSize: 17 }}>Resumen del lote de pago</h3><button style={btn(false)} onClick={() => setModal(null)}>Cerrar</button></div>
          <p style={{ fontSize: 12, color: '#667085', margin: '4px 0 10px' }}>Revisa las facturas y quita las que no quieras pagar hoy. «Guardar como borrador» lo deja guardado para seguir editándolo; «Cerrar lote» lo da por listo y descarga el Excel.</p>
          {itemsSel.length === 0 ? <p style={{ fontSize: 13 }}>No hay facturas seleccionadas.</p> : (
            <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Factura</th><th style={th}>Proveedor</th><th style={th}>Vence</th><th style={{ ...th, textAlign: 'right' }}>Monto</th><th style={th}>Centro de costo</th><th style={th} /></tr></thead>
              <tbody>{porCentroSel.map(([c, l]) => [
                ...l.sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999')).map(i => <tr key={i.clave}><td style={td}>{i.documento} {i.folio}</td><td style={td}>{i.proveedor}</td><td style={td}>{fecha(i.vence)}</td><td style={der}>{$(i.monto)}</td><td style={{ ...td, color: '#667085' }}>{i.centro}</td><td style={td}><button style={{ ...btn(false), padding: '2px 8px', fontSize: 11 }} onClick={() => alternar(i.clave)}>Quitar</button></td></tr>),
                <tr key={'s' + c} style={{ background: '#f9fafb' }}><td style={td} colSpan={3}><b>Subtotal {c}</b></td><td style={der}><b>{$(l.reduce((t, i) => t + i.monto, 0))}</b></td><td style={td} colSpan={2} /></tr>])}
                <tr><td style={td} colSpan={3}><b>TOTAL A PAGAR</b></td><td style={{ ...der, fontSize: 15 }}><b>{$(selTotal)}</b></td><td style={td} colSpan={2} /></tr></tbody>
            </table></div>)}
          <div style={{ marginTop: 10 }}><label style={{ fontSize: 12, color: '#475467' }}>Nota para Angela (opcional)</label><br /><input value={notaLote} onChange={e => setNotaLote(e.target.value)} placeholder="Ej: pagar primero lo vencido de Cubiertas" style={{ ...inp, width: '100%', boxSizing: 'border-box' }} /></div>
          {msg && <p style={{ fontSize: 12, color: '#b42318' }}>{msg}</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button style={btn(true, guardando || itemsSel.length === 0)} disabled={guardando || itemsSel.length === 0} onClick={() => crearLote(false)}>{guardando ? 'Guardando…' : 'Guardar como borrador'}</button>
            <button style={btn(false, guardando || itemsSel.length === 0)} disabled={guardando || itemsSel.length === 0} onClick={() => crearLote(true)}>Cerrar lote y descargar Excel</button>
            {lotes.some(l => l.estado === 'borrador') && <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <select value={destino} onChange={e => setDestino(e.target.value)} style={inp}><option value="">Agregar a un borrador existente…</option>{lotes.filter(l => l.estado === 'borrador').map(l => <option key={l.id} value={l.id}>Borrador N° {l.numero} · {l.n} facturas · ${$(l.total)}</option>)}</select>
              <button style={btn(false, !destino || guardando)} disabled={!destino || guardando} onClick={agregarABorrador}>Agregar</button></span>}
            <button style={btn(false)} onClick={() => setModal(null)}>Seguir seleccionando</button>
          </div>
        </div></div>)}

      {modal === 'lotes' && (
        <div style={modalBase} onClick={() => setModal(null)}><div style={modalCaja} onClick={e => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3 style={{ margin: 0, fontSize: 17 }}>Lotes enviados a pago</h3><button style={btn(false)} onClick={() => setModal(null)}>Cerrar</button></div>
          {msg && <p style={{ fontSize: 13, color: '#137333', background: '#e6f4ea', borderRadius: 8, padding: '8px 10px' }}>{msg}</p>}
          <div style={{ margin: '8px 0', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><label style={{ fontSize: 12, color: '#475467' }}>Correo de Angela</label><input value={correo} onChange={e => setCorreo(e.target.value)} placeholder="angela@..." style={{ ...inp, width: 260 }} /><span style={{ fontSize: 11, color: '#667085' }}>Se recuerda en este navegador. El correo se abre ya redactado; el Excel se adjunta a mano.</span></div>
          {lotes.length === 0 ? <p style={{ fontSize: 13, color: '#667085' }}>Todavía no hay lotes.</p> : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Lote</th><th style={th}>Estado</th><th style={th}>Fecha</th><th style={th}>Facturas</th><th style={{ ...th, textAlign: 'right' }}>Total</th><th style={th}>Aún por pagar en Kame</th><th style={th} /></tr></thead>
              <tbody>{lotes.map(l => { const p = pendientesDeLote(l); const borr = l.estado === 'borrador'; return (
                <tr key={l.id} style={{ background: borr ? '#fffcf0' : undefined }}><td style={td}><b>N° {l.numero}</b>{l.nota && <span style={{ color: '#667085', fontSize: 11 }}> · {l.nota}</span>}</td>
                  <td style={td}><span style={{ fontSize: 11, borderRadius: 10, padding: '1px 8px', background: borr ? '#fef7e0' : '#e6f4ea', color: borr ? '#986a00' : '#137333' }}>{borr ? 'Borrador' : 'Cerrado'}</span></td>
                  <td style={td}>{new Date(l.cerrado_en || l.creado_en).toLocaleString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short' })}</td><td style={td}>{l.n}</td><td style={der}>{$(l.total)}</td>
                  <td style={td}>{p === 0 ? <span style={{ color: '#137333' }}>✓ todas pagadas</span> : <span style={{ color: '#b54708' }}>{p} de {l.n} pendientes</span>}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    {borr && <button style={{ ...btn(true), padding: '4px 10px' }} onClick={() => { setMsg(''); setLoteId(l.id) }}>Editar</button>} <button style={{ ...btn(false), padding: '4px 10px' }} onClick={() => reDescargar(l)}>Excel</button> <button style={{ ...btn(false), padding: '4px 10px' }} onClick={() => abrirCorreo(l.items, l.numero, l.nota || '')}>Correo</button> {!borr && <button style={{ ...btn(false), padding: '4px 10px' }} onClick={() => reabrir(l)}>Reabrir</button>} <button style={{ ...btn(false), padding: '4px 10px', color: '#b42318' }} onClick={() => eliminarLote(l)}>Eliminar</button></td></tr>) })}</tbody>
            </table>)}
        </div></div>)}

      {loteId && (() => { const l = lotes.find(x => x.id === loteId); if (!l) return null
        const its = l.items || []; const pagadas = its.filter(i => !porClave.has(i.clave)).length
        return (
        <div style={modalBase} onClick={() => setLoteId(null)}><div style={modalCaja} onClick={e => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3 style={{ margin: 0, fontSize: 17 }}>Editar borrador N° {l.numero}</h3><button style={btn(false)} onClick={() => setLoteId(null)}>Cerrar ventana</button></div>
          <p style={{ fontSize: 12, color: '#667085', margin: '4px 0 10px' }}>Quita facturas, agrega las que tengas seleccionadas en la lista y cierra el lote cuando Finanzas esté listo.</p>
          <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Factura</th><th style={th}>Proveedor</th><th style={th}>Vence</th><th style={{ ...th, textAlign: 'right' }}>Monto</th><th style={th}>Centro de costo</th><th style={th} /></tr></thead>
            <tbody>{its.map(i => { const d = porClave.get(i.clave); const it = d ? itemDe(d) : i
              return <tr key={i.clave} style={{ opacity: d ? 1 : 0.5 }}><td style={td}>{it.documento} {it.folio}{!d && <span style={{ fontSize: 10, color: '#137333' }}> · ya pagada en Kame</span>}</td><td style={td}>{it.proveedor}</td><td style={td}>{fecha(it.vence)}</td><td style={der}>{$(it.monto)}</td><td style={{ ...td, color: '#667085' }}>{it.centro}</td><td style={td}><button style={{ ...btn(false), padding: '2px 8px', fontSize: 11 }} onClick={() => quitarDeLote(l, i.clave)}>Quitar</button></td></tr> })}
              <tr><td style={td} colSpan={3}><b>TOTAL</b></td><td style={{ ...der, fontSize: 15 }}><b>{$(totalDe(its.filter(i => porClave.has(i.clave)).map(i => itemDe(porClave.get(i.clave)!))))}</b></td><td style={td} colSpan={2} /></tr></tbody>
          </table></div>
          {its.length === 0 && <p style={{ fontSize: 13, color: '#667085' }}>El borrador está vacío. Selecciona facturas en la lista y agrégalas aquí.</p>}
          {pagadas > 0 && <p style={{ fontSize: 12, color: '#137333' }}>{pagadas} factura(s) ya figuran pagadas en Kame; al cerrar el lote saldrán solas.</p>}
          <div style={{ marginTop: 8 }}><label style={{ fontSize: 12, color: '#475467' }}>Nota</label><br /><input defaultValue={l.nota || ''} onBlur={e => { if ((e.target.value.trim() || null) !== (l.nota || null)) guardarLote(l, { nota: e.target.value.trim() || null }) }} placeholder="Nota para Angela" style={{ ...inp, width: '100%', boxSizing: 'border-box' }} /></div>
          {msg && <p style={{ fontSize: 12, color: msg.startsWith('No se') ? '#b42318' : '#137333' }}>{msg}</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button style={btn(true)} onClick={() => cerrarBorrador(l)}>Cerrar lote y descargar Excel</button>
            <button style={btn(false, itemsSel.length === 0)} disabled={itemsSel.length === 0} onClick={() => sumarSeleccion(l)}>Agregar las {itemsSel.length} seleccionadas</button>
            <button style={btn(false)} onClick={() => reDescargar(l)}>Descargar Excel (borrador)</button>
            <button style={{ ...btn(false), color: '#b42318' }} onClick={() => eliminarLote(l)}>Eliminar lote</button>
          </div>
        </div></div>) })()}

      {rutFicha && fichaDatos && (
        <div style={modalBase} onClick={() => setRutFicha(null)}><div style={{ ...modalCaja, width: 'min(760px, 100%)' }} onClick={e => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <div><h3 style={{ margin: 0, fontSize: 17 }}>{fichaDatos.razon}</h3><div style={{ fontSize: 12, color: '#667085' }}>RUT {rutFicha}{fichaDatos.direccion ? ` · ${fichaDatos.direccion}` : ''}</div></div>
            <button style={btn(false)} onClick={() => setRutFicha(null)}>Cerrar</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, margin: '12px 0' }}>
            <div style={{ background: '#f9fafb', borderRadius: 10, padding: '8px 12px' }}><div style={{ fontSize: 11, color: '#667085' }}>Por pagar hoy</div><div style={{ fontWeight: 700 }}>${$(suma(fichaDatos.pend))}</div><div style={{ fontSize: 11, color: '#667085' }}>{fichaDatos.pend.length} facturas</div></div>
            <div style={{ background: '#f9fafb', borderRadius: 10, padding: '8px 12px' }}><div style={{ fontSize: 11, color: '#667085' }}>Comprado en el sistema</div><div style={{ fontWeight: 700 }}>${$(fichaDatos.total)}</div><div style={{ fontSize: 11, color: '#667085' }}>{fichaDatos.documentos} documentos{fichaDatos.ini ? ` · ${fecha(fichaDatos.ini)} a ${fecha(fichaDatos.fin)}` : ''}</div></div>
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, margin: '4px 0' }}>Qué nos vende</div>
          {fichaDatos.cuentas.length === 0 ? <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>Aún no hay compras registradas de este proveedor en el sistema.</p> : (
            <ul style={{ margin: '0 0 8px', paddingLeft: 18, fontSize: 13 }}>{fichaDatos.cuentas.slice(0, 6).map(([c, o]) => <li key={c}>{c} <span style={{ color: '#667085' }}>· {o.n} movimientos · ${$(o.t)}</span></li>)}</ul>)}
          {fichaDatos.centros.length > 0 && <p style={{ fontSize: 12, color: '#475467', margin: '0 0 10px' }}><b>Centros de costo donde aparece:</b> {fichaDatos.centros.join(' · ')}</p>}
          <div style={{ borderTop: '1px solid #eaecf0', paddingTop: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Condiciones comerciales</div>
            {(() => { const cupoGuardado = ficha[rutFicha]?.cupo ?? null
              const vencido = suma(fichaDatos.pend.filter(d => { const v = venceDe(d); return v != null && v < hoy })); const total = suma(fichaDatos.pend); const vigente = total - vencido
              if (cupoGuardado == null && !fichaDatos.pend.length) return null
              const base = Math.max(cupoGuardado ?? 0, total, 1); const pct = (n: number) => `${Math.min(100, Math.max(0, (n / base) * 100))}%`
              const usoPct = cupoGuardado ? Math.round((total / cupoGuardado) * 100) : null
              return (
              <div style={{ background: '#f9fafb', borderRadius: 10, padding: '10px 12px', margin: '0 0 10px' }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Línea de crédito{cupoGuardado != null ? ` · cupo $${$(cupoGuardado)}` : ' · sin cupo definido'}</div>
                <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', background: '#e4e7ec' }}>
                  <div title={`Vencido $${$(vencido)}`} style={{ width: pct(vencido), background: '#b42318' }} />
                  <div title={`Vigente $${$(vigente)}`} style={{ width: pct(vigente), background: AZUL }} />
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, marginTop: 6 }}>
                  <span><span style={{ color: '#b42318' }}>●</span> Vencido <b>${$(vencido)}</b></span>
                  <span><span style={{ color: AZUL }}>●</span> Vigente <b>${$(vigente)}</b></span>
                  <span>Usado <b>${$(total)}</b>{usoPct != null && <> ({usoPct}%)</>}</span>
                  {cupoGuardado != null && <span style={{ color: cupoGuardado - total < 0 ? '#b42318' : '#137333', fontWeight: 600 }}>{cupoGuardado - total >= 0 ? `Disponible $${$(cupoGuardado - total)}` : `Excedido en $${$(total - cupoGuardado)}`}</span>}
                </div>
                {fichaDatos.aFavorProv > 0.5 && <div style={{ fontSize: 11, color: '#667085', marginTop: 4 }}>Este proveedor además tiene ${$(fichaDatos.aFavorProv)} de saldo a favor en Kame (no descontado arriba).</div>}
              </div>) })()}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
              <label style={{ fontSize: 12 }}>Cupo máximo de crédito ($) <MontoInput value={fCupo} onChange={setFCupo} placeholder="Ej: 30.000.000" style={{ ...inp, width: 150, marginLeft: 6 }} /></label>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
              <label style={{ fontSize: 12 }}>Plazo de crédito (días) <input type="number" min={0} max={365} value={fPlazo} onChange={e => setFPlazo(e.target.value)} placeholder="Ej: 30" style={{ ...inp, width: 90, marginLeft: 6 }} /></label>
              {fichaDatos.condicionKame && <span style={{ fontSize: 11, color: '#667085' }}>Condición en Kame: {fichaDatos.condicionKame}</span>}
            </div>
            <p style={{ fontSize: 11, color: '#667085', margin: '0 0 8px' }}>Con un plazo, el vencimiento de sus facturas pasa a ser <b>fecha de emisión + plazo</b> (en lugar del que trae Kame). Déjalo vacío para usar el de Kame.</p>
            <label style={{ fontSize: 12, color: '#475467' }}>Condiciones / acuerdos (texto libre)</label>
            <textarea value={fCond} onChange={e => setFCond(e.target.value)} rows={2} placeholder="Ej: crédito a 30 días; descuento por pronto pago" style={{ ...inp, width: '100%', boxSizing: 'border-box', margin: '2px 0 8px' }} />
            <label style={{ fontSize: 12, color: '#475467' }}>Nota para recordar quién es</label>
            <input value={fNota} onChange={e => setFNota(e.target.value)} placeholder="Ej: arriendo de camionetas; contacto Juan" style={{ ...inp, width: '100%', boxSizing: 'border-box', margin: '2px 0 8px' }} />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><button style={btn(true)} onClick={guardarFicha}>Guardar</button>{fMsg && <span style={{ fontSize: 12, color: fMsg.startsWith('Guardado') ? '#137333' : '#b42318' }}>{fMsg}</span>}</div>
          </div>
        </div></div>)}
    </div>
  )
}

// ───────────────────────── Casa Matriz (costo fijo de la empresa; solo administradores y dueños) ─────────────────────────
function CasaMatriz({ unidad }: { unidad: Unidad }) {
  const [asi, setAsi] = useState<any[]>([]); const [rem, setRem] = useState<any[]>([]); const [cu, setCu] = useState<{ nombres: Record<string, string>, mapa: Record<string, string> }>({ nombres: {}, mapa: {} }); const [cargando, setCargando] = useState(true)
  useEffect(() => { (async () => {
    setCargando(true)
    const [a, r, k] = await Promise.all([traerTodo('fin_asientos', 'kame_id,fecha,cuenta,nombre_cuenta,debe,haber,unidad_id,doc_tipo,doc_folio,doc_nombre,comentario_det,comentario', 'kame_id'), traerTodo('fin_remuneraciones', 'id,periodo,unidad_id,costo_empresa,abierta,nombre,cargo'), cargarCuentas()])
    setAsi(a.filter(x => x.unidad_id === unidad.id && x.cuenta.startsWith('4.') && !x.cuenta.startsWith(CUENTA_REM))); setRem(r.filter(x => x.unidad_id === unidad.id)); setCu({ nombres: k.nombres, mapa: k.mapa }); setCargando(false)
  })() }, [unidad.id])
  const meses = useMemo(() => [...new Set([...asi.map(a => String(a.fecha).slice(0, 7)), ...rem.map(r => r.periodo)].filter(Boolean))].sort() as string[], [asi, rem])
  const abiertos = useMemo(() => new Set(rem.filter(r => r.abierta).map(r => r.periodo as string)), [rem])
  const [verMeses, setVerMeses] = useState(12)
  const ms = meses.slice(-verMeses)
  const [sel, setSel] = useState<{ k: string, mes: string } | null>(null)
  const filasCta = useMemo(() => {
    const m = new Map<string, { v: Record<string, number>, items: { fecha: string, mes: string, quien: string, detalle: string, monto: number }[] }>()
    const add = (clave: string, mes: string, v: number, it: { fecha: string, quien: string, detalle: string }) => { const o = m.get(clave) || { v: {}, items: [] }; o.v[mes] = (o.v[mes] || 0) + v; o.items.push({ ...it, mes, monto: v }); m.set(clave, o) }
    asi.forEach(a => { const g = cu.mapa[a.cuenta] || a.cuenta; const doc = [a.doc_tipo, a.doc_folio].filter(Boolean).join(' '); add(g, String(a.fecha).slice(0, 7), Number(a.debe) - Number(a.haber), { fecha: String(a.fecha).slice(0, 10), quien: a.doc_nombre || 'Sin proveedor', detalle: [doc, a.cuenta !== g ? a.nombre_cuenta : '', a.comentario_det || a.comentario].filter(Boolean).join(' · ') }) })
    rem.forEach(r => add('Remuneraciones', r.periodo, Number(r.costo_empresa), { fecha: r.periodo, quien: r.nombre || 'Sin nombre', detalle: r.cargo || '' }))
    return [...m.entries()].map(([k, o]) => ({ k, nombre: k === 'Remuneraciones' ? 'Remuneraciones (BUK)' : `${k} · ${cu.nombres[k] || a_nombre(k)}`, v: o.v, items: o.items.filter(x => ms.includes(x.mes)).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.monto - a.monto), total: ms.reduce((t, x) => t + (o.v[x] || 0), 0) })).sort((a, b) => b.total - a.total)
  }, [asi, rem, cu, ms])
  function a_nombre(c: string) { return asi.find(x => x.cuenta === c)?.nombre_cuenta || 'Cuenta sin nombre' }
  const totMes = ms.map(x => filasCta.reduce((t, f) => t + (f.v[x] || 0), 0))
  const remMes = ms.map(x => filasCta.find(f => f.k === 'Remuneraciones')?.v[x] || 0)
  const cerrados = ms.filter(x => !abiertos.has(x)); const ult = cerrados[cerrados.length - 1]; const ant = cerrados[cerrados.length - 2]
  const valMes = (x?: string) => x ? totMes[ms.indexOf(x)] : 0
  const prom = totMes.length ? totMes.reduce((t, v) => t + v, 0) / totMes.length : 0
  const maxV = Math.max(1, ...totMes)
  const W = 720, H = 200, pad = 28, bw = ms.length ? Math.min(46, (W - pad * 2) / ms.length - 8) : 40
  const x0 = (i: number) => pad + i * ((W - pad * 2) / Math.max(1, ms.length)) + ((W - pad * 2) / Math.max(1, ms.length) - bw) / 2
  const mm = (v: number) => (v / 1e6).toFixed(1) + ' M'
  return (
    <>
      <div style={card}>
        <h2 style={{ fontSize: 17, margin: '0 0 4px' }}>🏢 Casa Matriz · costo fijo de la empresa</h2>
        <p style={{ fontSize: 12, color: '#667085', margin: '0 0 12px' }}>Solo costos (no tiene ingresos ni presupuesto). Visible solo para administradores y dueños. Kame (cuentas 4.x) + remuneraciones de BUK; montos netos.</p>
        {cargando ? <p style={{ fontSize: 13, color: '#999' }}>Cargando…</p> : ms.length === 0 ? <p style={{ fontSize: 13 }}>Aún no hay costos de Casa Matriz. Sincroniza Kame y BUK.</p> : <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10, marginBottom: 14 }}>
            <Tarjeta t={ult ? `Costo ${ult}` : 'Último mes cerrado'} v={'$' + $(valMes(ult))} s={ant && valMes(ant) ? `${valMes(ult) >= valMes(ant) ? '▲' : '▼'} ${Math.abs((valMes(ult) - valMes(ant)) / valMes(ant) * 100).toFixed(1)}% vs ${ant}` : ''} />
            <Tarjeta t="Promedio mensual" v={'$' + $(prom)} s={`últimos ${ms.length} meses`} />
            <Tarjeta t="Total del período" v={'$' + $(totMes.reduce((t, v) => t + v, 0))} s={`${ms[0]} a ${ms[ms.length - 1]}`} />
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}><span style={{ fontSize: 12, color: '#667085' }}>Mostrar</span>
            <select value={verMeses} onChange={e => setVerMeses(Number(e.target.value))} style={inp}><option value={6}>6 meses</option><option value={12}>12 meses</option><option value={36}>Todo</option></select></div>
          <div style={{ overflowX: 'auto' }}><svg viewBox={`0 0 ${W} ${H + 34}`} style={{ width: '100%', maxWidth: W, height: 'auto' }} role="img" aria-label="Costo fijo mensual de Casa Matriz">
            {[0, 0.5, 1].map(f => <g key={f}><line x1={pad} x2={W - pad} y1={H - f * (H - 20)} y2={H - f * (H - 20)} stroke="#eaecf0" /><text x={pad - 4} y={H - f * (H - 20) + 4} fontSize="10" textAnchor="end" fill="#667085">{mm(maxV * f)}</text></g>)}
            {ms.map((x, i) => { const h = totMes[i] / maxV * (H - 20), hr = remMes[i] / maxV * (H - 20); return <g key={x}>
              <rect x={x0(i)} y={H - h} width={bw} height={Math.max(0, h - hr)} fill={abiertos.has(x) ? '#fdba74' : AZUL} rx="2"><title>{x}: ${$(totMes[i])}</title></rect>
              <rect x={x0(i)} y={H - hr} width={bw} height={Math.max(0, hr)} fill={abiertos.has(x) ? '#fed7aa' : '#8fb2e3'}><title>Remuneraciones {x}: ${$(remMes[i])}</title></rect>
              <text x={x0(i) + bw / 2} y={H - h - 4} fontSize="10" textAnchor="middle" fill="#344054">{mm(totMes[i])}</text>
              <text x={x0(i) + bw / 2} y={H + 14} fontSize="10" textAnchor="middle" fill="#667085">{nombreMes(x)}</text></g> })}
            <line x1={pad} x2={W - pad} y1={H - prom / maxV * (H - 20)} y2={H - prom / maxV * (H - 20)} stroke="#b42318" strokeDasharray="4 3" /><text x={W - pad} y={H - prom / maxV * (H - 20) - 3} fontSize="10" textAnchor="end" fill="#b42318">promedio {mm(prom)}</text>
          </svg></div>
          <p style={{ fontSize: 11, color: '#667085', margin: '4px 0 0' }}>Barra clara abajo = remuneraciones; barra oscura = resto de costos. Naranjo = mes con remuneraciones aún proyectadas por BUK.</p>
        </>}
      </div>
      {!cargando && ms.length > 0 && <div style={card}>
        <h2 style={{ fontSize: 15, margin: '0 0 2px' }}>Costo por cuenta y mes</h2><p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>Haz clic en el nombre de una cuenta para ver todas sus facturas, o en un monto para ver solo ese mes. El detalle aparece debajo de la tabla.</p>
        <div style={{ overflowX: 'auto' }}><table style={{ borderCollapse: 'collapse' }}><thead><tr><th style={th}>Cuenta</th>{ms.map(x => <th key={x} style={{ ...th, textAlign: 'right' }}>{nombreMes(x)}</th>)}<th style={{ ...th, textAlign: 'right' }}>Total</th></tr></thead>
          <tbody>{filasCta.map(f => <tr key={f.k} style={{ background: sel?.k === f.k ? '#eef4ff' : undefined }}>
              <td onClick={() => setSel(sel?.k === f.k && !sel.mes ? null : { k: f.k, mes: '' })} style={{ ...td, whiteSpace: 'nowrap', cursor: 'pointer', position: 'sticky', left: 0, background: sel?.k === f.k ? '#eef4ff' : '#fff' }}>{sel?.k === f.k ? '▼' : '▶'} {f.nombre} <span style={{ color: '#98a2b3', fontSize: 11 }}>({f.items.length})</span></td>
              {ms.map(x => <td key={x} onClick={() => f.v[x] && setSel(sel?.k === f.k && sel.mes === x ? null : { k: f.k, mes: x })} style={{ ...der, cursor: f.v[x] ? 'pointer' : 'default', background: sel?.k === f.k && sel.mes === x ? '#cfe0fb' : undefined }}>{f.v[x] ? $(f.v[x]) : '·'}</td>)}<td style={{ ...der, fontWeight: 600 }}>{$(f.total)}</td></tr>)}
            <tr><td style={{ ...td, fontWeight: 600 }}>Total</td>{totMes.map((v, i) => <td key={i} style={{ ...der, fontWeight: 600 }}>{$(v)}</td>)}<td style={{ ...der, fontWeight: 600 }}>{$(totMes.reduce((t, v) => t + v, 0))}</td></tr></tbody></table></div>
        {(() => { const f = sel && filasCta.find(x => x.k === sel.k); if (!sel || !f) return null
          const its = f.items.filter(it => !sel.mes || it.mes === sel.mes); const porMes = [...new Set(its.map(it => it.mes))]
          const esRem = f.k === 'Remuneraciones'
          return <div style={{ marginTop: 14, border: '1px solid #d0d5dd', borderRadius: 8, padding: 12, maxWidth: 900 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <b style={{ fontSize: 14 }}>{f.nombre}{sel.mes ? ` · ${sel.mes}` : ''}</b>
              <span style={{ fontSize: 12 }}><button onClick={() => setSel({ k: f.k, mes: '' })} style={{ ...btn(!sel.mes), padding: '2px 8px' }}>Todos los meses</button> <button onClick={() => setSel(null)} style={{ ...btn(false), padding: '2px 8px' }}>Cerrar ✕</button></span></div>
            {porMes.map(mm => { const l = its.filter(it => it.mes === mm); return <div key={mm} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#344054', background: '#f2f4f7', padding: '4px 8px', display: 'flex', justifyContent: 'space-between' }}><span>{mm}</span><span>${$(l.reduce((t, it) => t + it.monto, 0))}</span></div>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}><tbody>{l.map((it, n) => <tr key={n}>
                <td style={{ ...td, whiteSpace: 'nowrap', width: 90 }}>{esRem ? '' : it.fecha.slice(8, 10) + '-' + it.fecha.slice(5, 7)}</td>
                <td style={td}><div style={{ fontWeight: 500 }}>{it.quien}</div>{it.detalle && <div style={{ fontSize: 11, color: '#667085' }}>{it.detalle}</div>}</td>
                <td style={{ ...der, whiteSpace: 'nowrap' }}>{$(it.monto)}</td></tr>)}</tbody></table></div> })}
          </div> })()}
      </div>}
    </>
  )
}

// ───────────────────────── Unidades ─────────────────────────
function Unidades({ unidades, recargar }: { unidades: Unidad[], recargar: () => void }) {
  const cambiar = async (id: string, campos: Partial<Unidad>) => { await supabase.from('fin_unidades').update(campos).eq('id', id); recargar() }
  const [nombreU, setNombreU] = useState(''); const [msgU, setMsgU] = useState('')
  const agregarUnidad = async () => {
    const nombre = nombreU.trim().replace(/\s+/g, ' '); if (!nombre) return
    if (unidades.some(u => normNombre(u.nombre) === normNombre(nombre))) { setMsgU(`Ya existe la unidad «${nombre}».`); return }
    const { error } = await supabase.from('fin_unidades').insert({ nombre, activa: true })
    if (error) setMsgU('No se pudo crear: ' + error.message); else { setNombreU(''); setMsgU(`Unidad «${nombre}» creada. Vuelve a sincronizar Kame y BUK para traer sus datos.`); recargar() }
  }
  return (
    <>
      <div style={card}>
        <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Unidades de negocio (centros de costo)</h2>
        <p style={{ fontSize: 12, color: '#667085', margin: '0 0 12px' }}>Las sincronizaciones con Kame y BUK solo guardan las unidades registradas aquí. Para sumar un proyecto nuevo, créalo con el mismo nombre que tiene en Kame como unidad de negocio. Deja activas solo las que quieres controlar; las demás no aparecen en Presupuesto ni en Resultado.</p>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th}>Activa</th><th style={th}>Nombre en Kame</th></tr></thead>
          <tbody>{unidades.map(u => <tr key={u.id} style={{ opacity: u.activa ? 1 : 0.5 }}>
            <td style={td}><input type="checkbox" checked={u.activa} onChange={e => cambiar(u.id, { activa: e.target.checked })} /></td>
            <td style={td}>{u.nombre}</td>
          </tr>)}</tbody></table>
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <input value={nombreU} onChange={e => setNombreU(e.target.value)} placeholder="Nueva unidad (nombre exacto de Kame)" style={{ ...inp, width: 320 }} />
          <button onClick={agregarUnidad} style={btn()}>Crear unidad</button>
        </div>
        {msgU && <p style={{ fontSize: 12, margin: '8px 0 0', color: /^(No|Ya)/.test(msgU) ? '#b42318' : '#067647' }}>{msgU}</p>}
      </div>
      <Catalogo />
    </>
  )
}

// Catálogo oficial de subpartidas (configuración): cada una pertenece a UNA cuenta contable de Kame
function Catalogo() {
  const [catalogo, setCatalogo] = useState<any[]>([]); const [cuentas, setCuentas] = useState<Record<string, string>>({}); const [grupos, setGrupos] = useState<any[]>([])
  const [nuevoNombre, setNuevoNombre] = useState(''); const [nuevaCuenta, setNuevaCuenta] = useState(''); const [msg, setMsg] = useState('')
  const [edNom, setEdNom] = useState<{ id: string, texto: string } | null>(null)
  const cargarCatalogo = useCallback(async () => {
    const [c, k] = await Promise.all([supabase.from('fin_catalogo_partidas').select('*').order('orden').order('nombre'), cargarCuentas()])
    setCatalogo(c.data || []); setCuentas(k.nombres); setGrupos(k.grupos)
  }, [])
  useEffect(() => { cargarCatalogo() }, [cargarCatalogo])
  const agregarCatalogo = async () => {
    const nombre = nuevoNombre.trim().replace(/\s+/g, ' ')
    if (!nombre) return
    if (!nuevaCuenta) { setMsg('Elige a qué cuenta de trabajo pertenece la subpartida.'); return }
    const cuentasGrupo = (catalogo.find(c => c.cuenta === nuevaCuenta)?.cuentas) || nuevaCuenta
    const norm = normNombre(nombre); const ya = catalogo.find(c => c.nombre_norm === norm)
    if (ya) { setMsg(`Ya existe la subpartida «${ya.nombre}». Usa esa en vez de crear «${nombre}».`); return }
    const { error } = await supabase.from('fin_catalogo_partidas').insert({ nombre, nombre_norm: norm, cuenta: nuevaCuenta, cuentas: cuentasGrupo, orden: catalogo.length })
    if (error) setMsg('No se pudo crear: ' + error.message); else { setNuevoNombre(''); setNuevaCuenta(''); setMsg(`Subpartida «${nombre}» creada.`); cargarCatalogo() }
  }
  const renombrarCatalogo = async (c: any, texto: string) => {
    setEdNom(null)
    const nombre = texto.trim().replace(/\s+/g, ' ')
    if (!nombre || nombre === c.nombre) return
    const norm = normNombre(nombre); const ya = catalogo.find(x => x.id !== c.id && x.nombre_norm === norm)
    if (ya) { setMsg(`Ya existe la subpartida «${ya.nombre}». Elige otro nombre.`); return }
    const { error } = await supabase.from('fin_catalogo_partidas').update({ nombre, nombre_norm: norm }).eq('id', c.id)
    if (error) { setMsg('No se pudo renombrar: ' + error.message); return }
    await supabase.from('fin_partidas').update({ nombre }).eq('catalogo_id', c.id)   // el nombre también se copia en cada proyecto
    setMsg(`«${c.nombre}» ahora se llama «${nombre}» (también en todos los proyectos).`); cargarCatalogo()
  }
  const cambiarCuentaCatalogo = async (c: any, cuenta: string) => {
    const { data: ps } = await supabase.from('fin_partidas').select('id').eq('catalogo_id', c.id)
    const ids = (ps || []).map(x => x.id)
    if (ids.length) { const { count } = await supabase.from('fin_asignaciones').select('id', { count: 'exact', head: true }).in('partida_id', ids); if (count) { alert(`«${c.nombre}» ya tiene ${count} costos asignados; no se puede cambiar de cuenta. Quita primero esas asignaciones.`); cargarCatalogo(); return } }
    await supabase.from('fin_catalogo_partidas').update({ cuenta, cuentas: (catalogo.find(x => x.cuenta === cuenta)?.cuentas) || cuenta }).eq('id', c.id); cargarCatalogo()
  }
  const eliminarCatalogo = async (c: any) => {
    const { data: ps } = await supabase.from('fin_partidas').select('id,unidad_id').eq('catalogo_id', c.id)
    const ids = (ps || []).map(x => x.id)
    if (ids.length) {
      const { count } = await supabase.from('fin_asignaciones').select('id', { count: 'exact', head: true }).in('partida_id', ids)
      if (count) { setMsg(`No se puede eliminar «${c.nombre}»: tiene ${count} costo(s) o factura(s) asignados. Quítalos o reasígnalos primero.`); return }
      const { count: nItems } = await supabase.from('fin_version_items').select('id', { count: 'exact', head: true }).in('partida_id', ids).neq('delta', 0)
      if (!confirm(`«${c.nombre}» está en ${ids.length} proyecto(s)${nItems ? ` con presupuesto ingresado (${nItems} montos)` : ''}. Si la eliminas, se quita de esos proyectos${nItems ? ' junto con su presupuesto' : ''}. ¿Eliminar?`)) return
      const { error: e1 } = await supabase.from('fin_partidas').delete().in('id', ids)
      if (e1) { setMsg('No se pudo eliminar: ' + e1.message); return }
    } else if (!confirm(`¿Eliminar la subpartida «${c.nombre}» del catálogo?`)) return
    const { error } = await supabase.from('fin_catalogo_partidas').delete().eq('id', c.id)
    if (error) setMsg('No se pudo eliminar: ' + error.message); else { setMsg(`Subpartida «${c.nombre}» eliminada.`); cargarCatalogo() }
  }
  const cuentasOpc = grupos.map(g => g.grupo)
  return (
    <div style={card}>
      <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Catálogo oficial de subpartidas ({catalogo.length})</h2>
      <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>Trabajamos con 9 cuentas de trabajo (cada una agrupa cuentas parecidas de Kame, ej. «Costos Herramientas» cuenta como Materiales de construcción). Aquí definimos las subpartidas que abren cada cuenta (Fierro, Cubiertas, Combustible…). Todos los proyectos usan esta lista, así nadie escribe «Cubierta» y otro «Cubiertas». El presupuesto de una cuenta es la suma de sus subpartidas.</p>
      <details style={{ margin: '0 0 10px', fontSize: 12 }}><summary style={{ cursor: 'pointer', color: '#344054', fontWeight: 600 }}>Cuentas de Kame que agrupa cada cuenta de trabajo</summary>
        <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: '#475467' }}>{grupos.map(g => <li key={g.grupo}><b>{g.numero}. {g.nombre}</b> (Kame: {g.nombre_kame}, {g.grupo}) — absorbe: {(catalogo.find(c => c.cuenta === g.grupo)?.cuentas || g.grupo).split(',').filter((x: string) => x !== g.grupo).map((x: string) => cuentas[x] ? `${x} ${cuentas[x]}` : x).join('; ') || 'ninguna otra'}</li>)}</ul></details>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th}>Subpartida</th><th style={th}>Cuenta de trabajo</th><th style={th}>Costo real desde</th><th style={th}></th></tr></thead>
        <tbody>{[...catalogo].sort((a, b) => a.cuenta.localeCompare(b.cuenta) || a.nombre.localeCompare(b.nombre)).map(c => <tr key={c.id}><td style={td}>{edNom?.id === c.id
            ? <input autoFocus value={edNom!.texto} onChange={e => setEdNom({ id: c.id, texto: e.target.value })} onBlur={() => renombrarCatalogo(c, edNom!.texto)} onKeyDown={e => { if (e.key === 'Enter') renombrarCatalogo(c, edNom!.texto); if (e.key === 'Escape') setEdNom(null) }} style={{ ...inp, padding: '4px 6px', width: 240 }} />
            : <span>{c.nombre} <button onClick={() => setEdNom({ id: c.id, texto: c.nombre })} title="Editar nombre" style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#667085', fontSize: 13 }}>✎</button></span>}</td>
          <td style={td}>{c.fuente === 'remuneraciones' ? <span style={{ color: '#667085' }}>{nomCuenta(cuentas, CUENTA_REM)}</span> :
            <select value={c.cuenta} onChange={e => cambiarCuentaCatalogo(c, e.target.value)} style={{ ...inp, padding: '4px 6px', maxWidth: 380 }}>{!cuentasOpc.includes(c.cuenta) && <option value={c.cuenta}>{c.cuenta || 'Elegir cuenta…'}</option>}{cuentasOpc.map(k => <option key={k} value={k}>{k} · {cuentas[k]}</option>)}</select>}</td>
          <td style={td}>{c.fuente === 'remuneraciones' ? 'Remuneraciones de BUK' : 'Facturas de Kame asignadas'}</td><td style={td}>{c.fuente !== 'remuneraciones' && <button onClick={() => eliminarCatalogo(c)} title="Eliminar subpartida" style={{ ...btn(false), padding: '3px 8px', fontSize: 12 }}>Eliminar</button>}</td></tr>)}</tbody></table>
      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <input value={nuevoNombre} onChange={e => setNuevoNombre(e.target.value)} placeholder="Nueva subpartida (ej. Fierro)" style={{ ...inp, width: 220 }} />
        <select value={nuevaCuenta} onChange={e => setNuevaCuenta(e.target.value)} style={{ ...inp, maxWidth: 380 }}><option value="">Cuenta de trabajo…</option>{cuentasOpc.map(k => <option key={k} value={k}>{k} · {cuentas[k]}</option>)}</select>
        <button onClick={agregarCatalogo} style={btn()}>Crear subpartida</button>
      </div>
      {msg && <p style={{ fontSize: 12, margin: '8px 0 0', color: /^(No|Ya|Escribe|Elige)/.test(msg) ? '#b42318' : '#067647' }}>{msg}</p>}
    </div>
  )
}

// ───────────────────────── Presupuesto ─────────────────────────
// Nombre normalizado para impedir duplicados tipo "Cubierta" / "cubiertas" / "CUBIERTAS "
const normNombre = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ').split(' ').map(w => w.length > 4 ? w.replace(/(es|s)$/, '') : w).join(' ')
const nombreMes = (m: string) => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm - 1, 1).toLocaleDateString('es-CL', { month: 'short', year: '2-digit' }).replace('.', '') }
const rangoMeses = (d?: string | null, h?: string | null) => { const out: string[] = []; if (!d || !h) return out; let [y, m] = d.slice(0, 7).split('-').map(Number); const [yh, mh] = h.slice(0, 7).split('-').map(Number); while ((y < yh || (y === yh && m <= mh)) && out.length < 60) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++ } } return out }
const CUENTA_REM = '4.02.04'
const nomCuenta = (mapa: Record<string, string>, c: string) => c === CUENTA_REM ? 'Remuneraciones (BUK)' : (mapa[c] || 'Cuenta sin nombre')
// Cuentas de trabajo: varias cuentas de Kame se agrupan en una (ej. «Costos Herramientas» cuenta como Materiales de construcción).
// nombres: código → nombre (Kame, y para las cuentas de trabajo su nombre propio); mapa: cuenta Kame → cuenta de trabajo; grupos: las 9 cuentas de trabajo
async function cargarCuentas() {
  const [k, g, m] = await Promise.all([supabase.from('fin_cuentas').select('*').order('cuenta'), supabase.from('fin_grupos_cuenta').select('*').order('numero'), supabase.from('fin_cuenta_grupo').select('*')])
  const nombres: Record<string, string> = Object.fromEntries((k.data || []).map((x: any) => [x.cuenta, x.nombre_cuenta]))
  const grupos: any[] = g.data || []; grupos.forEach(x => { nombres[x.grupo] = x.nombre })
  const mapa: Record<string, string> = Object.fromEntries((m.data || []).map((x: any) => [x.cuenta_kame, x.grupo]))
  return { nombres, mapa, grupos }
}
// Presupuesto interno efectivo por subpartida y mes. Cada versión del presupuesto puede tener su interno:
// donde una versión no tiene interno para la subpartida se usa el monto del cliente de esa versión.
// Filas sin versión (históricas) = interno global de la subpartida, como antes.
const internoEfectivo = (internos: any[], items: any[]) => {
  const out: { partida_id: string, mes: string, monto: number }[] = []
  const porP = new Map<string, any[]>(); internos.forEach(i => { const l = porP.get(i.partida_id); if (l) l.push(i); else porP.set(i.partida_id, [i]) })
  const itemsP = new Map<string, any[]>(); if (porP.size) items.forEach(i => { if (porP.has(i.partida_id)) { const l = itemsP.get(i.partida_id); if (l) l.push(i); else itemsP.set(i.partida_id, [i]) } })
  porP.forEach((rows, pid) => {
    const global = rows.filter(r => !r.version_id)
    if (global.length) { global.forEach(r => out.push({ partida_id: pid, mes: r.mes, monto: Number(r.monto) })); return }
    const vers = new Set(rows.map(r => r.version_id))
    rows.forEach(r => out.push({ partida_id: pid, mes: r.mes, monto: Number(r.monto) }))
    ;(itemsP.get(pid) || []).filter(i => !vers.has(i.version_id)).forEach(i => out.push({ partida_id: pid, mes: i.mes, monto: Number(i.delta) }))
  })
  return out
}
const agruparPorCuenta = (partidas: any[]) => { const g: Record<string, any[]> = {}; partidas.forEach(p => { const c = p.catalogo?.cuenta || '(sin cuenta)'; (g[c] = g[c] || []).push(p) }); return Object.entries(g).sort((a, b) => a[0].localeCompare(b[0])) }

function Presupuesto({ unidades, uid, recargar }: { unidades: Unidad[], uid: string, recargar: () => void }) {
  const [catalogo, setCatalogo] = useState<any[]>([])
  const [cuentas, setCuentas] = useState<Record<string, string>>({})
  const [partidas, setPartidas] = useState<any[]>([])
  const [versiones, setVersiones] = useState<any[]>([])
  const [items, setItems] = useState<any[]>([])
  const [elegidas, setElegidas] = useState<Record<string, boolean>>({})
  const [vTipo, setVTipo] = useState<'base' | 'adicional'>('base'); const [vDesc, setVDesc] = useState(''); const [vContratoId, setVContratoId] = useState(''); const [draft, setDraft] = useState<Record<string, string>>({})
  const [contratos, setContratos] = useState<any[]>([]); const [editId, setEditId] = useState<string | null>(null); const [abSub, setAbSub] = useState(false); const [abPer, setAbPer] = useState(false)
  const [msg, setMsg] = useState(''); const [guardando, setGuardando] = useState(false)
  const [abInt, setAbInt] = useState<Record<string, boolean>>({}); const [intDraft, setIntDraft] = useState<Record<string, string>>({}); const [intItems, setIntItems] = useState<any[]>([])
  const [intVerId, setIntVerId] = useState<string | null>(null); const [intVerDraft, setIntVerDraft] = useState<Record<string, string>>({})
  const unidad = unidades.find(u => u.id === uid)
  useEffect(() => { setDraft({}); setMsg(''); setEditId(null); setVDesc(''); setVContratoId('') }, [uid])
  const meses = useMemo(() => rangoMeses(unidad?.presupuesto_desde, unidad?.presupuesto_hasta), [unidad])

  const cargarCatalogo = useCallback(async () => {
    const [c, k] = await Promise.all([supabase.from('fin_catalogo_partidas').select('*').order('orden').order('nombre'), cargarCuentas()])
    setCatalogo(c.data || []); setCuentas(k.nombres)
  }, [])
  useEffect(() => { cargarCatalogo() }, [cargarCatalogo])

  const cargar = useCallback(async () => {
    if (!uid) return
    const [p, v, ct] = await Promise.all([
      supabase.from('fin_partidas').select('*, catalogo:fin_catalogo_partidas(nombre,cuenta,fuente)').eq('unidad_id', uid).order('orden').order('nombre'),
      supabase.from('fin_versiones').select('*').eq('unidad_id', uid).order('numero'),
      supabase.from('fin_contratos').select('*').eq('unidad_id', uid).order('creado_en'),
    ])
    setPartidas(p.data || []); setVersiones(v.data || []); setContratos(ct.data || [])
    const ids = (v.data || []).map(x => x.id)
    if (ids.length) { const { data } = await supabase.from('fin_version_items').select('*').in('version_id', ids).limit(20000); setItems(data || []) } else setItems([])
    const pids = (p.data || []).map((x: any) => x.id)
    if (pids.length) { const { data } = await supabase.from('fin_ppto_interno').select('partida_id,mes,monto,version_id').in('partida_id', pids).limit(20000); setIntItems(data || []) } else setIntItems([])
    setIntDraft({}); setIntVerId(null); setIntVerDraft({})
  }, [uid])
  useEffect(() => { cargar() }, [cargar])

  const pres = useMemo(() => { const m: Record<string, number> = {}; items.forEach(i => { const k = i.partida_id + '|' + i.mes; m[k] = (m[k] || 0) + Number(i.delta) }); return m }, [items])
  const grupos = useMemo(() => agruparPorCuenta(partidas), [partidas])
  const contrato = contratos.reduce((a, c) => a + Number(c.monto), 0)
  const totPres = items.reduce((a, i) => a + Number(i.delta), 0)
  const sinMes = items.filter(i => !meses.includes(i.mes)).reduce((a, i) => a + Number(i.delta), 0)
  const intEf = useMemo(() => internoEfectivo(intItems, items), [intItems, items])
  const totInterno = partidas.reduce((a, p) => a + (intEf.some(i => i.partida_id === p.id) ? intEf.filter(i => i.partida_id === p.id).reduce((t, i) => t + i.monto, 0) : items.filter(i => i.partida_id === p.id).reduce((t, i) => t + Number(i.delta), 0)), 0)

  const guardarPeriodo = async (campo: 'presupuesto_desde' | 'presupuesto_hasta', valor: string) => { await supabase.from('fin_unidades').update({ [campo]: valor || null }).eq('id', uid); recargar() }
  const agregarPartidas = async () => {
    const cs = catalogo.filter(x => elegidas[x.id] && !partidas.some(p => p.catalogo_id === x.id)); if (!cs.length) return
    const { error } = await supabase.from('fin_partidas').insert(cs.map((c, i) => ({ unidad_id: uid, nombre: c.nombre, catalogo_id: c.id, fuente: c.fuente === 'remuneraciones' ? 'remuneraciones' : 'manual', orden: partidas.length + i })))
    if (error) setMsg('No se pudo agregar: ' + error.message); else { setElegidas({}); setMsg(`${cs.length} subpartida(s) agregadas.`); cargar() }
  }
  const nElegidas = Object.values(elegidas).filter(Boolean).length
  const quitarPartida = async (p: any) => {
    const { count } = await supabase.from('fin_asignaciones').select('id', { count: 'exact', head: true }).eq('partida_id', p.id)
    if (!confirm(`¿Quitar «${p.nombre}» de este proyecto? Se borra su presupuesto${count ? ` y ${count} asignaciones de costos (esos costos vuelven a «por asignar»)` : ''}.`)) return
    await supabase.from('fin_partidas').delete().eq('id', p.id); cargar()
  }
  const limpiarEdicion = () => { setEditId(null); setDraft({}); setVDesc(''); setVContratoId(''); setVTipo('base') }
  const editarVersion = (v: any) => {
    const d: Record<string, string> = {}
    items.filter(i => i.version_id === v.id).forEach(i => { d[i.partida_id + '|' + i.mes] = String(Math.round(Number(i.delta))) })
    setEditId(v.id); setVTipo(v.tipo); setVDesc(v.descripcion || ''); setDraft(d); setVContratoId(contratos.find(c => c.version_id === v.id)?.id || ''); setMsg('')
    setTimeout(() => document.getElementById('grilla-ppto')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  const guardarVersion = async () => {
    const celdas = Object.entries(draft).filter(([, v]) => v !== '' && !isNaN(Number(v)) && Number(v) !== 0)
    if (!celdas.length) { setMsg('Escribe al menos un monto en la grilla.'); return }
    if (!editId && vTipo === 'base' && versiones.some(v => v.tipo === 'base') && !confirm('Este proyecto ya tiene un presupuesto base. Si guardas otro, los montos se SUMAN. ¿Es lo que quieres? (Para modificar uno existente, púlsalo en el historial de versiones; para un adicional usa «Adicional», con montos positivos o negativos).')) return
    setGuardando(true)
    const desc = vDesc || (vTipo === 'base' ? 'Presupuesto base' : 'Adicional')
    let versionId = editId
    if (editId) {
      const { error } = await supabase.from('fin_versiones').update({ tipo: vTipo, descripcion: desc }).eq('id', editId)
      if (error) { setMsg('No se pudo guardar: ' + error.message); setGuardando(false); return }
      const { error: eD } = await supabase.from('fin_version_items').delete().eq('version_id', editId)
      if (eD) { setMsg('No se pudieron reemplazar los montos: ' + eD.message); setGuardando(false); return }
    } else {
      const numero = (versiones[versiones.length - 1]?.numero || 0) + 1
      const { data: v, error } = await supabase.from('fin_versiones').insert({ unidad_id: uid, numero, tipo: vTipo, descripcion: desc, delta_contrato: 0 }).select('id').single()
      if (error || !v) { setMsg('No se pudo guardar: ' + error?.message); setGuardando(false); return }
      versionId = v.id
    }
    const rows = celdas.map(([k, x]) => { const [partida_id, mes] = k.split('|'); return { version_id: versionId, partida_id, mes, delta: Number(x) } })
    const { error: e2 } = await supabase.from('fin_version_items').insert(rows); if (e2) { setMsg('No se pudieron guardar los montos: ' + e2.message); setGuardando(false); return }
    // Vínculo con el adicional de contrato (se crea en la pestaña Ingresos)
    await supabase.from('fin_contratos').update({ version_id: null }).eq('version_id', versionId)
    if (vTipo === 'adicional' && vContratoId) await supabase.from('fin_contratos').update({ version_id: versionId }).eq('id', vContratoId)
    limpiarEdicion(); setMsg(editId ? 'Versión actualizada.' : 'Versión guardada.'); setGuardando(false); cargar(); recargar()
  }
  const borrarVersion = async (v: any) => { if (!confirm(`¿Borrar la versión #${v.numero} («${v.descripcion}»)? Se quitan sus montos del presupuesto.`)) return; await supabase.from('fin_versiones').delete().eq('id', v.id); cargar(); recargar() }

  const intMap = useMemo(() => { const m: Record<string, number> = {}; intItems.filter(i => !i.version_id).forEach(i => { m[i.partida_id + '|' + i.mes] = (m[i.partida_id + '|' + i.mes] || 0) + Number(i.monto) }); return m }, [intItems])
  const tieneInt = (p: any) => intItems.some(i => i.partida_id === p.id && !i.version_id)   // interno global (histórico) editable en línea
  const tieneIntVer = (p: any) => intItems.some(i => i.partida_id === p.id && !!i.version_id)
  const intVal = (p: any, m: string) => intDraft[p.id + '|' + m] ?? (intMap[p.id + '|' + m] ? String(Math.round(intMap[p.id + '|' + m])) : '')
  const guardarInterno = async (p: any) => {
    const filas = meses.map(m => ({ partida_id: p.id, mes: m, monto: Number(intVal(p, m)) || 0, version_id: null })).filter(f => f.monto !== 0)
    const { error: e1 } = await supabase.from('fin_ppto_interno').delete().eq('partida_id', p.id).is('version_id', null)
    if (e1) { setMsg('No se pudo guardar el presupuesto interno: ' + e1.message); return }
    if (filas.length) { const { error } = await supabase.from('fin_ppto_interno').insert(filas); if (error) { setMsg('No se pudo guardar el presupuesto interno: ' + error.message); return } }
    setMsg(filas.length ? `Presupuesto interno de «${p.nombre}» guardado.` : `Presupuesto interno de «${p.nombre}» quitado (vuelve a usarse el del cliente).`); cargar(); recargar()
  }
  const abrirInternoVersion = (v: any) => {
    const d: Record<string, string> = {}
    intItems.filter(i => i.version_id === v.id).forEach(i => { d[i.partida_id + '|' + i.mes] = String(Math.round(Number(i.monto))) })
    setIntVerId(v.id); setIntVerDraft(d); setEditId(null); setMsg('')
    setTimeout(() => document.getElementById('grilla-interno-version')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  const copiarClienteVersion = (vid: string) => { const d: Record<string, string> = {}; items.filter(i => i.version_id === vid && Number(i.delta) !== 0).forEach(i => { d[i.partida_id + '|' + i.mes] = String(Math.round(Number(i.delta))) }); setIntVerDraft(d) }
  const guardarInternoVersion = async () => {
    if (!intVerId) return
    const celdas = Object.entries(intVerDraft).filter(([, v]) => v !== '' && !isNaN(Number(v)) && Number(v) !== 0)
    const pids = new Set(celdas.map(([k]) => k.split('|')[0]))
    const conGlobal = partidas.filter(p => pids.has(p.id) && tieneInt(p))
    if (conGlobal.length && !confirm(`${conGlobal.length} subpartida(s) tienen un presupuesto interno anterior, válido para todo el proyecto (${conGlobal.slice(0, 3).map(p => p.nombre).join(', ')}${conGlobal.length > 3 ? '…' : ''}). Al guardar uno por versión, ese interno anterior se reemplaza. ¿Continuar?`)) return
    setGuardando(true)
    const { error: eD } = await supabase.from('fin_ppto_interno').delete().eq('version_id', intVerId)
    if (eD) { setMsg('No se pudo guardar el presupuesto interno: ' + eD.message); setGuardando(false); return }
    if (conGlobal.length) { const { error } = await supabase.from('fin_ppto_interno').delete().in('partida_id', conGlobal.map(p => p.id)).is('version_id', null); if (error) { setMsg('No se pudo reemplazar el interno anterior: ' + error.message); setGuardando(false); return } }
    if (celdas.length) {
      const { error } = await supabase.from('fin_ppto_interno').insert(celdas.map(([k, x]) => { const [partida_id, mes] = k.split('|'); return { partida_id, mes, monto: Number(x), version_id: intVerId } }))
      if (error) { setMsg('No se pudo guardar el presupuesto interno: ' + error.message); setGuardando(false); return }
    }
    const v = versiones.find(x => x.id === intVerId)
    setMsg(celdas.length ? `Presupuesto interno de la versión #${v?.numero ?? ''} guardado.` : `Presupuesto interno de la versión #${v?.numero ?? ''} quitado (en esa versión se usa el del cliente).`)
    setGuardando(false); cargar(); recargar()
  }
  const copiarClienteAInterno = (p: any) => setIntDraft(d => ({ ...d, ...Object.fromEntries(meses.map(m => [p.id + '|' + m, pres[p.id + '|' + m] ? String(Math.round(pres[p.id + '|' + m])) : ''])) }))
  const dispo = catalogo.filter(c => !partidas.some(p => p.catalogo_id === c.id))
  const celda: React.CSSProperties = { ...td, padding: '4px 6px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontSize: 12 }
  const cabCuenta: React.CSSProperties = { ...td, background: '#f2f4f7', fontWeight: 600, whiteSpace: 'nowrap' }

  return (
    <>
      <div style={card}>
        {!unidad && <span style={{ fontSize: 13, color: '#667085' }}>Elige un centro de costo arriba para trabajar su presupuesto.</span>}
        {unidad && <span style={{ fontSize: 13 }}><b>{unidad.nombre}</b> · Contrato vigente (ver pestaña Ingresos): <b>${$(contrato)}</b> · Presupuesto cliente: <b>${$(totPres)}</b>{contrato > 0 && totPres > 0 && <> · Margen presupuestado: <b>{(((contrato - totPres) / contrato) * 100).toFixed(1)}%</b></>}{intItems.length > 0 && <> · Presupuesto interno: <b>${$(totInterno)}</b>{contrato > 0 && <> · Margen interno: <b>{(((contrato - totInterno) / contrato) * 100).toFixed(1)}%</b></>}</>}</span>}
        {msg && <p style={{ fontSize: 12, margin: '8px 0 0', color: /^(No|Ya|Escribe|Elige)/.test(msg) ? '#b42318' : '#067647' }}>{msg}</p>}
      </div>

      {unidad && <>
        <details style={card} open={abPer || meses.length === 0} onToggle={e => setAbPer((e.target as HTMLDetailsElement).open)}>
          <summary style={{ fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>Período del proyecto{meses.length ? ` · ${meses.length} meses` : ''}</summary>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, marginTop: 8 }}>
            Inicio <input type="date" defaultValue={(unidad.presupuesto_desde || '').length === 10 ? unidad.presupuesto_desde! : ''} onBlur={e => (e.target.value === '' || /^20\d\d-/.test(e.target.value)) && e.target.value !== (unidad.presupuesto_desde || '') && guardarPeriodo('presupuesto_desde', e.target.value)} style={inp} />
            Término <input type="date" defaultValue={(unidad.presupuesto_hasta || '').length === 10 ? unidad.presupuesto_hasta! : ''} onBlur={e => (e.target.value === '' || /^20\d\d-/.test(e.target.value)) && e.target.value !== (unidad.presupuesto_hasta || '') && guardarPeriodo('presupuesto_hasta', e.target.value)} style={inp} />
            <span style={{ color: '#667085', fontSize: 12 }}>{meses.length ? `${meses.length} meses de presupuesto` : 'Elige fecha de inicio y de término para generar las columnas de meses.'}</span>
          </div>
        </details>

        {partidas.length > 0 && meses.length > 0 && <>
          <div style={{ ...card, border: editId ? '2px solid #f79009' : undefined }} id="grilla-ppto">
            <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>{editId ? `Editando la versión #${versiones.find(v => v.id === editId)?.numero ?? ''}` : 'Ingresar presupuesto por mes'}</h2>
            <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>{editId ? 'Corrige los montos y guarda: esta versión se reemplaza (no se crea otra). ' : ''}Esta grilla es solo de <b>costos</b>: escribe el costo neto de cada subpartida en cada mes; la cuenta suma sola. Guarda primero el <b>presupuesto base</b>. Si hay un adicional, guarda una versión <b>adicional</b> con su costo por subpartida y mes.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <select value={vTipo} onChange={e => setVTipo(e.target.value as any)} style={inp}><option value="base">Presupuesto base</option><option value="adicional">Adicional (costos)</option></select>
              <input value={vDesc} onChange={e => setVDesc(e.target.value)} placeholder="Descripción (ej. Adicional fierro)" style={{ ...inp, width: 280 }} />
              {vTipo === 'adicional' && <select value={vContratoId} onChange={e => { setVContratoId(e.target.value); const c = contratos.find(x => x.id === e.target.value); if (c && !vDesc) setVDesc(c.descripcion) }} style={{ ...inp, maxWidth: 320 }}><option value="">Vincular a un adicional ya registrado (opcional)…</option>{contratos.filter(c => c.tipo === 'adicional' && (!c.version_id || c.version_id === editId)).map(c => <option key={c.id} value={c.id}>{c.descripcion || 'Adicional'} · ${$(Number(c.monto))}</option>)}</select>}
            </div>
            <div style={{ overflowX: 'auto' }}><table style={{ borderCollapse: 'collapse' }}><thead><tr><th style={th}>Cuenta / subpartida</th>{meses.map(m => <th key={m} style={{ ...th, textAlign: 'right' }}>{nombreMes(m)}</th>)}<th style={{ ...th, textAlign: 'right' }}>Total</th></tr></thead>
              <tbody>{grupos.flatMap(([c, ps]) => [
                <tr key={c}><td style={cabCuenta}>{c} · {nomCuenta(cuentas, c)}</td>{meses.map(m => <td key={m} style={{ ...celda, background: '#f2f4f7', fontWeight: 600 }}>{(() => { const v = ps.reduce((a, p) => a + (Number(draft[p.id + '|' + m]) || 0), 0); return v ? $(v) : '' })()}</td>)}<td style={{ ...celda, background: '#f2f4f7', fontWeight: 600 }}>{$(ps.reduce((a, p) => a + meses.reduce((b, m) => b + (Number(draft[p.id + '|' + m]) || 0), 0), 0))}</td></tr>,
                ...ps.map(p => <tr key={p.id}><td style={{ ...td, whiteSpace: 'nowrap', paddingLeft: 24 }}>{p.nombre}</td>{meses.map(m => <td key={m} style={{ ...td, padding: 3 }}>
                  <MontoInput value={draft[p.id + '|' + m] ?? ''} onChange={v => setDraft(d => ({ ...d, [p.id + '|' + m]: v }))} style={{ ...inp, width: 110, padding: '5px 6px', textAlign: 'right' }} /></td>)}
                  <td style={celda}>{$(meses.reduce((b, m) => b + (Number(draft[p.id + '|' + m]) || 0), 0))}</td></tr>),
              ]).concat([<tr key="total-general"><td style={{ ...td, fontWeight: 700, borderTop: '2px solid #344054' }}>Total proyecto</td>{meses.map(m => <td key={m} style={{ ...celda, fontWeight: 700, borderTop: '2px solid #344054' }}>{(() => { const x = partidas.reduce((t, p) => t + (Number(draft[p.id + '|' + m]) || 0), 0); return x ? $(x) : '·' })()}</td>)}<td style={{ ...celda, fontWeight: 700, borderTop: '2px solid #344054' }}>{$(partidas.reduce((t, p) => t + meses.reduce((b, m) => b + (Number(draft[p.id + '|' + m]) || 0), 0), 0))}</td></tr>])}</tbody></table></div>
            <div style={{ display: 'flex', gap: 8, position: 'sticky', bottom: 0, zIndex: 5, background: '#fff', borderTop: '2px solid #1B4F9C', margin: '12px -20px -16px', padding: '10px 20px', borderRadius: '0 0 16px 16px', alignItems: 'center', flexWrap: 'wrap', boxShadow: '0 -4px 12px rgba(16,24,40,0.08)' }}>
              <span style={{ fontSize: 14, marginRight: 8 }}>Total ingresado: <b style={{ fontSize: 17 }}>${$(partidas.reduce((t, p) => t + meses.reduce((b, m) => b + (Number(draft[p.id + '|' + m]) || 0), 0), 0))}</b></span>
              <button onClick={guardarVersion} disabled={guardando} style={btn(true, guardando)}>{guardando ? 'Guardando…' : editId ? 'Guardar cambios de la versión' : `Guardar ${vTipo === 'base' ? 'presupuesto base' : 'adicional'}`}</button>
              {editId && <button onClick={limpiarEdicion} style={btn(false)}>Cancelar edición</button>}
            </div>
          </div>

          {intVerId && (() => {
            const v = versiones.find(x => x.id === intVerId)
            const totV = Object.values(intVerDraft).reduce((a, x) => a + (Number(x) || 0), 0)
            const cliV = items.filter(i => i.version_id === intVerId).reduce((a, i) => a + Number(i.delta), 0)
            return <div style={{ ...card, border: '2px solid #0284c7' }} id="grilla-interno-version">
              <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Presupuesto interno · versión #{v?.numero} · {v?.descripcion}</h2>
              <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>Anota lo que calculas gastar en <b>esta versión</b> (neto, por subpartida y mes). Una subpartida que dejes vacía usa, en esta versión, el monto del cliente. Cliente de esta versión: <b>${$(cliV)}</b> · Interno anotado: <b>${$(totV)}</b>{cliV > 0 && totV > 0 && <> · Holgura: <b style={{ color: cliV - totV < 0 ? '#b42318' : '#067647' }}>${$(cliV - totV)}</b></>}</p>
              <div style={{ overflowX: 'auto' }}><table style={{ borderCollapse: 'collapse' }}><thead><tr><th style={th}>Cuenta / subpartida</th>{meses.map(m => <th key={m} style={{ ...th, textAlign: 'right' }}>{nombreMes(m)}</th>)}<th style={{ ...th, textAlign: 'right' }}>Total</th></tr></thead>
                <tbody>{grupos.flatMap(([c, ps]) => [
                  <tr key={c}><td style={cabCuenta}>{c} · {nomCuenta(cuentas, c)}</td>{meses.map(m => <td key={m} style={{ ...celda, background: '#f2f4f7', fontWeight: 600 }}>{(() => { const x = ps.reduce((a, p) => a + (Number(intVerDraft[p.id + '|' + m]) || 0), 0); return x ? $(x) : '' })()}</td>)}<td style={{ ...celda, background: '#f2f4f7', fontWeight: 600 }}>{$(ps.reduce((a, p) => a + meses.reduce((b, m) => b + (Number(intVerDraft[p.id + '|' + m]) || 0), 0), 0))}</td></tr>,
                  ...ps.map(p => <tr key={p.id}><td style={{ ...td, whiteSpace: 'nowrap', paddingLeft: 24 }}>{p.nombre}</td>{meses.map(m => <td key={m} style={{ ...td, padding: 3 }}>
                    <MontoInput value={intVerDraft[p.id + '|' + m] ?? ''} onChange={x => setIntVerDraft(d => ({ ...d, [p.id + '|' + m]: x }))} style={{ ...inp, width: 110, padding: '5px 6px', textAlign: 'right' }} /></td>)}
                    <td style={celda}>{$(meses.reduce((b, m) => b + (Number(intVerDraft[p.id + '|' + m]) || 0), 0))}</td></tr>),
                ]).concat([<tr key="total-general"><td style={{ ...td, fontWeight: 700, borderTop: '2px solid #344054' }}>Total proyecto</td>{meses.map(m => <td key={m} style={{ ...celda, fontWeight: 700, borderTop: '2px solid #344054' }}>{(() => { const x = partidas.reduce((t, p) => t + (Number(intVerDraft[p.id + '|' + m]) || 0), 0); return x ? $(x) : '·' })()}</td>)}<td style={{ ...celda, fontWeight: 700, borderTop: '2px solid #344054' }}>{$(totV)}</td></tr>])}</tbody></table></div>
              <div style={{ display: 'flex', gap: 8, position: 'sticky', bottom: 0, zIndex: 5, background: '#fff', borderTop: '2px solid #1B4F9C', margin: '12px -20px -16px', padding: '10px 20px', borderRadius: '0 0 16px 16px', alignItems: 'center', flexWrap: 'wrap', boxShadow: '0 -4px 12px rgba(16,24,40,0.08)' }}>
                <span style={{ fontSize: 14, marginRight: 8 }}>Total interno: <b style={{ fontSize: 17 }}>${$(totV)}</b></span>
                <button onClick={guardarInternoVersion} disabled={guardando} style={btn(true, guardando)}>{guardando ? 'Guardando…' : 'Guardar presupuesto interno'}</button>
                <button onClick={() => copiarClienteVersion(intVerId)} style={btn(false)} title="Rellena la grilla con los montos del cliente de esta versión para corregir desde ahí">Copiar montos del cliente</button>
                <button onClick={() => setIntVerDraft({})} style={btn(false)}>Vaciar grilla</button>
                <button onClick={() => { setIntVerId(null); setIntVerDraft({}) }} style={btn(false)}>Cancelar</button>
              </div>
            </div>
          })()}

          <div style={card}>
            <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Presupuesto cliente vigente (base + adicionales)</h2>
            <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>Lo informado al cliente. <b>Pincha una subpartida</b> para anotar su <b>presupuesto interno</b> mes a mes (lo que calculas gastar). El avance contra el costo real está en <b>Resultado por proyecto</b>, medido contra el interno.</p>
            <div style={{ overflowX: 'auto' }}><table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={th}>Cuenta / subpartida</th>{meses.map(m => <th key={m} style={{ ...th, textAlign: 'right' }}>{nombreMes(m)}</th>)}<th style={{ ...th, textAlign: 'right' }}>Total</th></tr></thead>
              <tbody>{grupos.flatMap(([c, ps]) => {
                const tp = (p: any) => meses.reduce((a, m) => a + (pres[p.id + '|' + m] || 0), 0)
                return [
                  <tr key={c}><td style={cabCuenta}>{c} · {nomCuenta(cuentas, c)}</td>{meses.map(m => <td key={m} style={{ ...celda, background: '#f2f4f7', fontWeight: 600 }}>{(() => { const v = ps.reduce((a, p) => a + (pres[p.id + '|' + m] || 0), 0); return v ? $(v) : '·' })()}</td>)}<td style={{ ...celda, background: '#f2f4f7', fontWeight: 600 }}>{$(ps.reduce((a, p) => a + tp(p), 0))}</td></tr>,
                  ...ps.flatMap(p => {
                    const abierto = !!abInt[p.id]; const cli = tp(p); const interno = intEf.some(i => i.partida_id === p.id) ? intEf.filter(i => i.partida_id === p.id && meses.includes(i.mes)).reduce((a, i) => a + i.monto, 0) : null
                    const totDraft = meses.reduce((a, m) => a + (Number(intVal(p, m)) || 0), 0)
                    return [
                      <tr key={p.id} onClick={() => setAbInt(a => ({ ...a, [p.id]: !a[p.id] }))} style={{ cursor: 'pointer' }} title="Pincha para ver / anotar el presupuesto interno"><td style={{ ...td, whiteSpace: 'nowrap', paddingLeft: 24 }}><span style={{ color: '#98a2b3' }}>{abierto ? '▾' : '▸'} </span>{p.nombre}{interno != null && <span style={{ fontSize: 11, background: '#e0f2fe', color: '#075985', borderRadius: 99, padding: '1px 7px', marginLeft: 6 }}>interno ${$(interno)}</span>}</td>{meses.map(m => <td key={m} style={celda}>{pres[p.id + '|' + m] ? $(pres[p.id + '|' + m]) : '·'}</td>)}<td style={celda}>{$(cli)}</td></tr>,
                      ...(abierto && !tieneInt(p) ? [<tr key={p.id + ':nota'} style={{ background: '#f0f9ff' }}><td colSpan={meses.length + 2} style={{ ...td, paddingLeft: 40, fontSize: 12, color: '#475467' }} onClick={e => e.stopPropagation()}>{tieneIntVer(p) ? 'El presupuesto interno de esta subpartida se maneja por versión: ' : 'Para anotar el presupuesto interno usa '}<b>«{tieneIntVer(p) ? 'Editar' : 'Agregar'} Ppto Interno»</b> en el historial de versiones (más abajo), en la versión que corresponda.</td></tr>] : []),
                      ...(abierto && tieneInt(p) ? [<tr key={p.id + ':int'} style={{ background: '#f0f9ff' }}>
                        <td style={{ ...td, paddingLeft: 40, whiteSpace: 'nowrap', fontWeight: 600 }} onClick={e => e.stopPropagation()}>Presupuesto interno<div style={{ fontWeight: 400, fontSize: 11, color: '#475467' }}>{totDraft > 0 && cli > 0 ? <>Holgura vs cliente: <b style={{ color: cli - totDraft < 0 ? '#b42318' : '#067647' }}>${$(cli - totDraft)}</b> ({((cli - totDraft) / cli * 100).toFixed(1)}%)</> : 'Vacío = se usa el del cliente'}</div></td>
                        {meses.map(m => <td key={m} style={{ ...td, padding: 3 }}><MontoInput value={intVal(p, m)} onChange={v => setIntDraft(d => ({ ...d, [p.id + '|' + m]: v }))} style={{ ...inp, width: 110, padding: '5px 6px', textAlign: 'right' }} /></td>)}
                        <td style={{ ...celda, whiteSpace: 'nowrap' }}>{$(totDraft)}<div><button onClick={() => guardarInterno(p)} style={{ ...btn(true), padding: '3px 10px', fontSize: 12, marginTop: 4 }}>Guardar</button> <button onClick={() => copiarClienteAInterno(p)} style={{ ...btn(false), padding: '3px 8px', fontSize: 12, marginTop: 4 }} title="Rellena los meses con lo del cliente para corregir desde ahí">Copiar cliente</button></div></td></tr>] : []),
                    ]
                  }),
                ]
              })}
                <tr><td style={{ ...td, fontWeight: 600 }}>Total proyecto</td>{meses.map(m => <td key={m} style={{ ...celda, fontWeight: 600 }}>{(() => { const v = partidas.reduce((a, p) => a + (pres[p.id + '|' + m] || 0), 0); return v ? $(v) : '·' })()}</td>)}<td style={{ ...celda, fontWeight: 600 }}>{$(totPres - sinMes)}</td></tr>
              </tbody></table></div>
            {Math.abs(sinMes) > 0 && <p style={{ fontSize: 12, color: '#92400e', margin: '8px 0 0' }}>Hay ${$(sinMes)} presupuestados en meses fuera del período (o sin mes) que no aparecen en las columnas.</p>}
          </div>
        </>}
        {!(partidas.length > 0 && meses.length > 0) && <div style={card}><p style={{ fontSize: 13, margin: 0 }}>Para ingresar presupuesto falta {meses.length === 0 ? 'definir el <b>período</b>' : ''}{meses.length === 0 && partidas.length === 0 ? ' y ' : ''}{partidas.length === 0 ? 'agregar las <b>subpartidas</b> del proyecto' : ''}: están en las secciones desplegables de esta pantalla.</p></div>}

        {versiones.length > 0 && <div style={card}>
          <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Historial de versiones</h2>
          <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>Pincha una versión para cargarla en la grilla y corregirla. Con «Agregar Ppto Interno» anotas el presupuesto interno de esa versión por separado.</p>
          {versiones.map(v => <div key={v.id} onClick={() => editarVersion(v)} title="Pincha para editar" style={{ fontSize: 13, padding: '6px 8px', borderBottom: '1px solid #f2f4f7', display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', background: v.id === editId ? '#fff7ed' : undefined }}>
            <span style={{ flex: 1 }}>#{v.numero} · {v.tipo === 'base' ? 'Base' : 'Adicional'} · {v.descripcion} · {new Date(v.fecha + 'T12:00').toLocaleDateString('es-CL')} · montos ${$(items.filter(i => i.version_id === v.id).reduce((a, i) => a + Number(i.delta), 0))}{intItems.some(i => i.version_id === v.id) && <span style={{ fontSize: 11, background: '#e0f2fe', color: '#075985', borderRadius: 99, padding: '1px 7px', marginLeft: 6 }}>interno ${$(intItems.filter(i => i.version_id === v.id).reduce((a, i) => a + Number(i.monto), 0))}</span>}{v.id === editId ? ' · (editando)' : ''}{v.id === intVerId ? ' · (editando interno)' : ''}</span>
            <button onClick={e => { e.stopPropagation(); editarVersion(v) }} style={btn(false)}>Editar</button>
            <button onClick={e => { e.stopPropagation(); abrirInternoVersion(v) }} style={{ ...btn(false), borderColor: '#7cd4fd', color: '#075985' }} title="Anota el presupuesto interno (lo que calculas gastar) de esta versión">{intItems.some(i => i.version_id === v.id) ? 'Editar Ppto Interno' : 'Agregar Ppto Interno'}</button>
            <button onClick={e => { e.stopPropagation(); if (editId === v.id) limpiarEdicion(); borrarVersion(v) }} style={btn(false)}>Borrar</button></div>)}
        </div>}

        <details style={card} open={abSub || partidas.length === 0} onToggle={e => setAbSub((e.target as HTMLDetailsElement).open)}>
          <summary style={{ fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>Subpartidas de este proyecto ({partidas.length})</summary>
          <div style={{ marginTop: 8 }}>
                        {grupos.length === 0 && <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>Aún no hay subpartidas. Agrega las que necesitas desde el catálogo (si falta alguna, créala en la pestaña Unidades).</p>}
            {grupos.map(([c, ps]) => <div key={c} style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#344054' }}>{c} · {nomCuenta(cuentas, c)}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>{ps.map(p => <span key={p.id} style={{ background: '#eef4ff', borderRadius: 99, padding: '4px 10px', fontSize: 13 }}>{p.nombre} <button onClick={() => quitarPartida(p)} title="Quitar" style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#667085' }}>✕</button></span>)}</div>
            </div>)}
            <div style={{ marginTop: 10, borderTop: '1px solid #eaecf0', paddingTop: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#344054', marginBottom: 4 }}>Agregar subpartidas del catálogo (marca las que necesites)</div>
              {dispo.length === 0 ? <p style={{ fontSize: 12, color: '#667085', margin: 0 }}>Este proyecto ya tiene todas las subpartidas del catálogo.</p> :
                Object.entries(dispo.reduce((g: Record<string, any[]>, c) => { (g[c.cuenta] = g[c.cuenta] || []).push(c); return g }, {})).sort((a, b) => a[0].localeCompare(b[0])).map(([cta, cs]) => {
                  const todas = cs.every(c => elegidas[c.id])
                  return <div key={cta} style={{ marginBottom: 6 }}>
                    <label style={{ fontSize: 12, fontWeight: 600, color: '#475467' }}><input type="checkbox" checked={todas} onChange={e => setElegidas(s => ({ ...s, ...Object.fromEntries(cs.map(c => [c.id, e.target.checked])) }))} /> {cta} · {nomCuenta(cuentas, cta)}</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 16px', paddingLeft: 22 }}>{cs.map(c => <label key={c.id} style={{ fontSize: 13 }}><input type="checkbox" checked={!!elegidas[c.id]} onChange={e => setElegidas(s => ({ ...s, [c.id]: e.target.checked }))} /> {c.nombre}</label>)}</div>
                  </div>
                })}
              <button onClick={agregarPartidas} disabled={!nElegidas} style={{ ...btn(true, !nElegidas), marginTop: 6 }}>Agregar seleccionadas{nElegidas ? ` (${nElegidas})` : ''}</button>
            </div>
          </div>
        </details>
      </>}
    </>
  )
}

// ───────────────────────── Ingresos (contratos, EDP, órdenes de compra) ─────────────────────────
// Número de EDP dentro de la glosa de una factura: «EDP N°1», «EDP N1», «EDP de 3 rev 0», «EDP 2»
const numEdp = (t: string) => { const m = String(t || '').match(/\bEDP\s*(?:n\s*[°º.o]?\s*|nro\.?\s*|de\s+)?0*(\d+)/i); return m ? m[1] : '' }
const soloNum = (t: string) => { const m = String(t || '').match(/\d+/); return m ? m[0].replace(/^0+(?=\d)/, '') : '' }
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const fechaCL = (f?: string | null) => f ? new Date(String(f).slice(0, 10) + 'T12:00').toLocaleDateString('es-CL') : '—'

// Agrupa las líneas de venta de Kame por documento (rut + tipo + folio) y les pone su EDP, si ya calzó
const claveCxc = (rut: any, tipo: any, folio: any) => `${String(rut || '').replace(/\./g, '').toUpperCase().trim()}|${String(tipo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim()}|${Math.round(Number(folio) || 0)}`
function estadoCobro(rec: any) {
  if (!rec) return { txt: 'Sin dato', color: '#98a2b3', bg: '#f2f4f7', saldo: 0, vencida: false }
  const hoy = new Date().toISOString().slice(0, 10); const saldo = Number(rec.saldo)
  if (Math.abs(saldo) < 1) return { txt: rec.en_factoring ? 'Cobrada (factoring)' : 'Cobrada', color: '#067647', bg: '#d1fae5', saldo: 0, vencida: false }
  const vencida = !!rec.vence && rec.vence < hoy
  return { txt: (vencida ? 'Vencida · ' : 'Por cobrar · ') + '$' + Math.round(saldo).toLocaleString('es-CL'), color: vencida ? '#b42318' : '#92400e', bg: vencida ? '#fee4e2' : '#fef3c7', saldo, vencida }
}

const sumarDias = (f: string, n: number) => { const d = new Date(String(f).slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const PLAZO_COBRO = 30   // plazo por defecto de nuestras facturas de venta (días desde la emisión)
const claveDocVenta = (x: any) => x.folio ? claveCxc(x.rut, x.tipo, x.folio) : x.key

// Estado de cobro de una factura de venta. Una factura cedida a factoring NO se da por pagada aunque Kame muestre saldo 0
// (Kame la rebaja cuando el factoring nos adelanta el dinero): sigue por cobrar, pero al factoring, hasta que el administrador marque que el cliente pagó.
// Solo cuenta como factoring el EDP que se marcó «Factorizado» en Ingresos (Kame no informa cuándo el cliente le pagó al factoring).
function cobroVenta(x: any, kame: any, man: any, edp: any) {
  const hoy = hoyISO(); const vence: string = man?.vence || (edp?.factorizado && edp?.factoring_vence) || sumarDias(x.fecha, PLAZO_COBRO)
  const factoring: string | null = edp?.factorizado ? (edp.factoring || 'Factoring sin elegir') : null
  const bruto = kame ? Number(kame.total) : Math.round(x.monto * 1.19)
  if (man?.pagada) return { txt: 'Pagada', color: '#067647', bg: '#d1fae5', saldo: 0, saldoNeto: 0, bruto, vencida: false, pagada: true, vence, fechaPago: man.fecha_pago as string | null, manual: true, factoring }
  if (kame && Math.abs(Number(kame.saldo)) < 1 && !factoring) { const c = estadoCobro(kame); return { ...c, saldoNeto: 0, bruto, pagada: true, vence, fechaPago: null as string | null, manual: false, factoring } }
  const saldo = factoring ? bruto : kame ? Number(kame.saldo) : bruto; const vencida = vence < hoy
  const saldoNeto = /EXENTA/i.test(String(x.tipo || '')) ? saldo : saldo / 1.19   // sin IVA
  return { txt: (vencida ? 'Vencida · ' : 'Por cobrar · ') + '$' + Math.round(saldo).toLocaleString('es-CL'), color: vencida ? '#b42318' : '#92400e', bg: vencida ? '#fee4e2' : '#fef3c7', saldo, saldoNeto, bruto, vencida, pagada: false, vence, fechaPago: null as string | null, manual: false, factoring }
}

function docsVenta(ventas: any[], links: any[]) {
  const lk = new Map(links.map(l => [Number(l.kame_id), l]))
  const m = new Map<string, any>()
  ventas.forEach(a => {
    const k = a.doc_folio ? `${a.doc_rut}|${a.doc_tipo}|${a.doc_folio}` : `k${a.kame_id}`
    const o = m.get(k) || { key: k, fecha: String(a.fecha).slice(0, 10), tipo: a.doc_tipo, folio: a.doc_folio, rut: a.doc_rut, nombre: a.doc_nombre, unidad_id: a.unidad_id as string | undefined, glosa: String(a.comentario_det || a.comentario || ''), texto: `${a.comentario_det || ''} ${a.comentario || ''}`, monto: 0, ids: [] as number[] }
    o.monto += Number(a.haber) - Number(a.debe); o.ids.push(Number(a.kame_id)); m.set(k, o)
  })
  return [...m.values()].map(o => { const l = lk.get(o.ids[0]); return { ...o, edp_id: (l?.edp_id as string) || null, forzado: !!l && !l.edp_id } }).sort((a, b) => a.fecha.localeCompare(b.fecha))
}

// Datos de ingresos de un proyecto. Calza solo las facturas cuya glosa trae el número de EDP.
function useIngresos(uid: string) {
  const vacio = { contratos: [] as any[], edps: [] as any[], links: [] as any[], ventas: [] as any[], cxc: [] as any[], cobros: [] as any[] }
  const [d, setD] = useState(vacio); const [auto, setAuto] = useState(0)
  const cargar = useCallback(async () => {
    if (!uid) { setD(vacio); return }
    const [c, e, v, cx, cb] = await Promise.all([
      supabase.from('fin_contratos').select('*').eq('unidad_id', uid).order('creado_en'),
      supabase.from('fin_edp').select('*').eq('unidad_id', uid).order('creado_en'),
      supabase.from('fin_asientos').select('kame_id,fecha,cuenta,debe,haber,doc_tipo,doc_folio,doc_rut,doc_nombre,comentario,comentario_det').eq('unidad_id', uid).like('cuenta', '3.%').order('fecha').limit(5000),
      supabase.from('fin_cxc').select('*').limit(5000),
      supabase.from('fin_factura_cobro').select('*').limit(5000),
    ])
    const ventas = v.data || []; let links: any[] = []
    const ids = ventas.map(x => Number(x.kame_id))
    for (let i = 0; i < ids.length; i += 400) { const { data } = await supabase.from('fin_edp_asientos').select('*').in('kame_id', ids.slice(i, i + 400)); links = links.concat(data || []) }
    // Calce automático: facturas sin vínculo previo cuya glosa nombra un EDP existente del proyecto
    const edps = e.data || []; const porNum = new Map<string, any[]>(); edps.forEach(x => { const n = soloNum(x.numero); if (n) porNum.set(n, [...(porNum.get(n) || []), x]) })
    const nuevos: any[] = []
    docsVenta(ventas, links).filter(x => !x.edp_id && !x.forzado).forEach(x => { const c = porNum.get(numEdp(x.texto)); if (c && c.length === 1) x.ids.forEach((k: number) => nuevos.push({ kame_id: k, edp_id: c[0].id, manual: false })) })
    if (nuevos.length) { const { error } = await supabase.from('fin_edp_asientos').upsert(nuevos, { onConflict: 'kame_id' }); if (!error) { links = links.concat(nuevos); setAuto(nuevos.length) } }
    setD({ contratos: c.data || [], edps, links, ventas, cxc: cx.data || [], cobros: cb.data || [] })
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { cargar() }, [cargar])
  const docs = useMemo(() => docsVenta(d.ventas, d.links), [d.ventas, d.links])
  const cxcMap = useMemo(() => new Map<string, any>(d.cxc.map((x: any) => [`${x.rut}|${x.documento}|${x.folio}`, x])), [d.cxc])
  const cobrosMap = useMemo(() => new Map<string, any>(d.cobros.map((x: any) => [x.clave, x])), [d.cobros])
  // Cobro de una factura: vence a 30 días de la emisión (se puede cambiar) y el administrador marca si se pagó. Si Kame ya la muestra cobrada, también cuenta como pagada.
  const edpMap = useMemo(() => new Map<string, any>(d.edps.map((e: any) => [e.id, e])), [d.edps])
  const cobroDoc = (x: any) => cobroVenta(x, cxcMap.get(claveCxc(x.rut, x.tipo, x.folio)) || null, cobrosMap.get(claveDocVenta(x)), x.edp_id ? edpMap.get(x.edp_id) : null)
  const cobroEdp = (edpId: string) => { const l = docs.filter(x => x.edp_id === edpId); if (!l.length) return null; const e = l.map(cobroDoc); const pend = e.filter(c => !c.pagada); const saldo = pend.reduce((t, c) => t + c.saldo, 0)
    const vence = pend.length ? pend.map(c => c.vence).sort()[0] : null
    if (!pend.length) return { ...estadoCobro({ saldo: 0 }), parcial: false, vence: null as string | null, pagada: true }
    const vencida = pend.some(c => c.vencida)
    return { txt: (vencida ? 'Vencida · ' : 'Por cobrar · ') + '$' + Math.round(saldo).toLocaleString('es-CL'), color: vencida ? '#b42318' : '#92400e', bg: vencida ? '#fee4e2' : '#fef3c7', saldo, vencida, parcial: false, vence, pagada: false } }
  const facturadoDe = (edpId: string) => docs.filter(x => x.edp_id === edpId).reduce((t, x) => t + x.monto, 0)
  const contratado = d.contratos.reduce((t, c) => t + Number(c.monto), 0)
  const edpTot = d.edps.reduce((t, x) => t + Number(x.monto), 0)
  const facturadoTot = docs.reduce((t, x) => t + x.monto, 0)
  const sinEdp = docs.filter(x => !x.edp_id)
  const porAprobar = d.edps.filter(x => x.estado === 'presentado').reduce((t, x) => t + Math.max(0, Number(x.monto) - facturadoDe(x.id)), 0)
  const porFacturar = d.edps.filter(x => x.estado === 'aprobado').reduce((t, x) => t + Math.max(0, Number(x.monto) - facturadoDe(x.id)), 0)
  const porCobrar = docs.filter(x => x.edp_id).map(cobroDoc).reduce((t, c) => t + c.saldoNeto, 0); const vencido = docs.filter(x => x.edp_id).map(cobroDoc).filter(c => c.vencida).reduce((t, c) => t + c.saldoNeto, 0); const conDato = docs.filter(x => x.edp_id).length
  return { ...d, docs, cargar, auto, cobroDoc, cobroEdp, porCobrar, vencido, conDato, facturadoDe, contratado, edpTot, facturadoTot, sinEdp, porAprobar, porFacturar, sinPresentar: contratado - edpTot }
}

// Campo de fecha que no se rompe al teclear el año: mientras el año está incompleto («2», «20», «202») no se guarda nada, así «2026» no queda como «0002».
function FechaInput({ value, onChange, style, title }: { value: string, onChange: (v: string) => void, style?: React.CSSProperties, title?: string }) {
  const [d, setD] = useState(value || '')
  useEffect(() => { setD(value || '') }, [value])
  return <input type="date" value={d} title={title} style={style} min="2000-01-01" max="2099-12-31" onChange={e => { const v = e.target.value; setD(v); if (v === '' || /^20\d\d-/.test(v)) onChange(v) }} />
}

function Tarjeta({ t, v, s, color }: { t: string, v: string, s?: string, color?: string }) {
  return <div style={{ background: '#f8fafc', borderRadius: 12, padding: '10px 12px' }}><div style={{ fontSize: 11, color: '#667085' }}>{t}</div><div style={{ fontSize: 18, fontWeight: 600, color }}>{v}</div><div style={{ fontSize: 11, color: '#667085' }}>{s || ' '}</div></div>
}

function Ingresos({ unidades, uid }: { unidades: Unidad[], uid: string }) {
  const unidad = unidades.find(u => u.id === uid)
  const I = useIngresos(uid)
  const [msg, setMsg] = useState(''); const [abiertos, setAbiertos] = useState<Record<string, boolean>>({}); const [sel, setSel] = useState<Record<string, string>>({})
  const err = (e: any) => { if (e) { setMsg('No se pudo guardar: ' + e.message); return true } return false }
  // Contratos
  const [cEdit, setCEdit] = useState<string | null>(null); const cVacio = { tipo: 'original', descripcion: '', oc: '', monto: '', fecha: '' }; const [fc, setFc] = useState(cVacio)
  const guardarContrato = async () => {
    if (!Number(fc.monto)) { setMsg('Escribe el monto del contrato.'); return }
    const fila = { unidad_id: uid, tipo: fc.tipo, descripcion: fc.descripcion || (fc.tipo === 'original' ? 'Contrato original' : 'Adicional'), orden_compra: fc.oc, monto: Number(fc.monto), fecha: fc.fecha || null }
    const { error } = cEdit ? await supabase.from('fin_contratos').update(fila).eq('id', cEdit) : await supabase.from('fin_contratos').insert(fila)
    if (err(error)) return; setCEdit(null); setFc(cVacio); setMsg('Contrato guardado.'); I.cargar()
  }
  const borrarContrato = async (c: any) => { if (!confirm(`¿Borrar «${c.descripcion}»? Los EDP asociados quedan sin contrato.`)) return; await supabase.from('fin_contratos').delete().eq('id', c.id); I.cargar() }
  // EDP
  const FACTORINGS = ['PRIMUS CAPITAL S.A.', 'Factoring Security S.A.', 'ACF CAPITAL S.A.']   // empresas de factoring con las que ya hemos operado (por defecto)
  const opcionesFactoring = [...new Set([...FACTORINGS, ...I.edps.map(x => x.factoring).filter(Boolean)])]
  const cambiarFactoring = async (x: any, factorizado: boolean, factoring: string | null) => {
    const { error } = await supabase.from('fin_edp').update(factorizado ? { factorizado, factoring } : { factorizado, factoring: null, factoring_fecha: null, factoring_dias: null, factoring_vence: null }).eq('id', x.id)
    if (!err(error)) I.cargar()
  }
  // Condiciones del factoring: fecha de cesión + plazo en días = vencimiento exacto
  const guardarCondFactoring = async (x: any, parche: { fecha?: string | null, dias?: number | null }) => {
    const fecha = parche.fecha !== undefined ? parche.fecha : (x.factoring_fecha || null); const dias = parche.dias !== undefined ? parche.dias : (x.factoring_dias ?? null)
    const f = fecha || (dias ? hoyISO() : null)
    const { error } = await supabase.from('fin_edp').update({ factoring_fecha: f, factoring_dias: dias, factoring_vence: f && dias ? sumarDias(f, dias) : null }).eq('id', x.id)
    if (!err(error)) I.cargar()
  }
  const elegirFactoring = (x: any, v: string) => {
    if (v === '__otro') { const n = (prompt('Nombre de la empresa de factoring:') || '').trim(); if (n) cambiarFactoring(x, true, n); return }
    cambiarFactoring(x, true, v || null)
  }
  const [eEdit, setEEdit] = useState<string | null>(null); const eVacio = { numero: '', descripcion: '', oc: '', contrato_id: '', monto: '', avance: '', fecha: hoyISO() }; const [fe, setFe] = useState(eVacio)
  const cDefecto = I.contratos.find(c => c.tipo === 'original')?.id || I.contratos[0]?.id || ''
  const cSel = fe.contrato_id || cDefecto
  const guardarEdp = async () => {
    if (!fe.numero.trim() || !Number(fe.monto)) { setMsg('Escribe el número del EDP y su valor neto.'); return }
    if (I.edps.some(x => x.id !== eEdit && (x.contrato_id || '') === (cSel || '') && soloNum(x.numero) === soloNum(fe.numero))) { setMsg(`Ya existe el EDP N°${fe.numero} en este contrato (el número se repite solo entre contratos distintos, por ejemplo en un adicional).`); return }
    const fila: any = { unidad_id: uid, numero: fe.numero.trim(), descripcion: fe.descripcion, orden_compra: fe.oc, contrato_id: cSel || null, monto: Number(fe.monto), avance_pct: fe.avance === '' ? null : Number(fe.avance), fecha_presentacion: fe.fecha || null }
    const { error } = eEdit ? await supabase.from('fin_edp').update(fila).eq('id', eEdit) : await supabase.from('fin_edp').insert(fila)
    if (err(error)) return; setEEdit(null); setFe(eVacio); setMsg('EDP guardado. Si una factura de Kame nombra este EDP en su glosa, calza sola.'); I.cargar()
  }
  const cambiarEstado = async (x: any, estado: string) => { await supabase.from('fin_edp').update({ estado, fecha_aprobacion: estado === 'aprobado' ? (x.fecha_aprobacion || hoyISO()) : null }).eq('id', x.id); I.cargar() }
  const borrarEdp = async (x: any) => { if (!confirm(`¿Borrar el EDP N°${x.numero}? Sus facturas quedan «sin EDP».`)) return; await supabase.from('fin_edp').delete().eq('id', x.id); I.cargar() }
  // Cobranza: vencimiento (30 días por defecto) y marca de pagada, por factura
  const guardarCobro = async (docs: any[], parche: { vence?: string | null, pagada?: boolean, fecha_pago?: string | null }) => {
    const filas = docs.map(d => ({ clave: claveDocVenta(d), vence: I.cobroDoc(d).vence, pagada: I.cobroDoc(d).pagada && I.cobroDoc(d).manual, fecha_pago: I.cobroDoc(d).fechaPago, ...parche, actualizado_en: new Date().toISOString() }))
    const { error } = await supabase.from('fin_factura_cobro').upsert(filas, { onConflict: 'clave' })
    if (!err(error)) I.cargar()
  }
  const marcarPagada = (docs: any[], pagada: boolean) => guardarCobro(docs, pagada ? { pagada: true, fecha_pago: hoyISO() } : { pagada: false, fecha_pago: null })
  const asignarDoc = async (doc: any, edpId: string | null) => {
    const { error } = await supabase.from('fin_edp_asientos').upsert(doc.ids.map((k: number) => ({ kame_id: k, edp_id: edpId, manual: true })), { onConflict: 'kame_id' })
    if (!err(error)) { setMsg(edpId ? 'Factura asignada al EDP.' : 'Factura sacada del EDP: volvió a «3. Facturas de venta sin EDP» (no se vuelve a calzar sola; ahí puedes asignarla a otro EDP).'); I.cargar() }
  }
  useEffect(() => { setMsg(''); setCEdit(null); setEEdit(null); setFc(cVacio); setFe(eVacio) }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  const ep = (x: any) => ({ presentado: ['Presentado', '#92400e', '#fef3c7'], aprobado: ['Aprobado', '#065f46', '#d1fae5'] } as any)[x.estado]
  const rojo = (v: number) => v < 0 ? '#b42318' : undefined

  return (
    <>
      <div style={card}>
        {!unidad ? <span style={{ fontSize: 13, color: '#667085' }}>Elige un centro de costo arriba para ver y registrar sus ingresos.</span> : <span style={{ fontSize: 14 }}><b>{unidad.nombre}</b></span>}
        {msg && <p style={{ fontSize: 12, margin: '8px 0 0', color: /^(No|Ya|Escribe)/.test(msg) ? '#b42318' : '#067647' }}>{msg}</p>}
        {I.auto > 0 && <p style={{ fontSize: 12, margin: '8px 0 0', color: '#067647' }}>{I.auto} línea(s) de factura de Kame se calzaron solas con su EDP.</p>}
      </div>

      {unidad && <>
        <div style={card}>
          <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Cómo fluye un ingreso</h2>
          <p style={{ fontSize: 12, color: '#667085', margin: '0 0 10px' }}><b>Contrato</b> → se cobra por partes con <b>EDP</b> (estados de pago) → el cliente los <b>aprueba</b> → se <b>factura</b> (esa factura sale de Kame). Cada tarjeta muestra cuánto hay en cada etapa:</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
            <Tarjeta t="1. Contrato vigente" v={'$' + $(I.contratado)} s="original + adicionales" />
            <Tarjeta t="2. Aún sin presentar" v={'$' + $(I.sinPresentar)} s="contrato sin EDP todavía" color={rojo(I.sinPresentar)} />
            <Tarjeta t="3. EDP por aprobar" v={'$' + $(I.porAprobar)} s="presentados, esperando al cliente" />
            <Tarjeta t="4. EDP por facturar" v={'$' + $(I.porFacturar)} s="aprobados, sin factura aún" />
            <Tarjeta t="5. Facturado (Kame)" v={'$' + $(I.facturadoTot)} s={I.contratado > 0 ? Math.round(I.facturadoTot / I.contratado * 100) + '% del contrato' : ''} />
            <Tarjeta t="6. Por cobrar" v={'$' + $(I.porCobrar)} s={I.conDato === 0 ? 'sin facturas de EDP aún' : I.vencido > 0 ? `de eso vencido $${$(I.vencido)}` : 'facturas de EDP aún impagas'} color={I.vencido > 0 ? '#b42318' : undefined} />
          </div>
        </div>

        <div style={card}>
          <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>1. Contrato y adicionales</h2>
          <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>El valor de venta (neto) del contrato original y de cada adicional. Al registrar un adicional, ve a <b>Presupuesto</b> y carga su costo por subpartida; aquí queda marcado si ya lo hiciste.</p>
          {I.contratos.length > 0 && <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 8 }}><thead><tr><th style={th}>Tipo</th><th style={th}>Descripción</th><th style={th}>N° OC</th><th style={th}>Fecha</th><th style={{ ...th, textAlign: 'right' }}>Monto neto</th><th style={th}>Costos (Presupuesto)</th><th style={th} /></tr></thead>
            <tbody>{I.contratos.map(c => <tr key={c.id}><td style={td}>{c.tipo === 'original' ? 'Original' : 'Adicional'}</td><td style={td}>{c.descripcion}</td><td style={td}>{c.orden_compra || '—'}</td><td style={td}>{fechaCL(c.fecha)}</td><td style={der}>{$(Number(c.monto))}</td>
              <td style={td}>{c.tipo === 'adicional' ? (c.version_id ? <span style={{ color: '#067647' }}>✔ cargado</span> : <span style={{ color: '#b54708' }}>pendiente: ve a Presupuesto</span>) : ''}</td>
              <td style={{ ...td, whiteSpace: 'nowrap' }}><button onClick={() => { setCEdit(c.id); setFc({ tipo: c.tipo, descripcion: c.descripcion, oc: c.orden_compra || '', monto: String(Math.round(Number(c.monto))), fecha: c.fecha || '' }) }} style={{ ...btn(false), padding: '3px 8px', fontSize: 12 }}>Editar</button> <button onClick={() => borrarContrato(c)} style={{ ...btn(false), padding: '3px 8px', fontSize: 12 }}>Borrar</button></td></tr>)}
              <tr><td style={{ ...td, fontWeight: 600 }} colSpan={4}>Total vigente</td><td style={{ ...der, fontWeight: 600 }}>{$(I.contratado)}</td><td style={td} colSpan={2} /></tr></tbody></table>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', background: cEdit ? '#fff7ed' : undefined, padding: cEdit ? 8 : 0, borderRadius: 8 }}>
            <select value={fc.tipo} onChange={e => setFc({ ...fc, tipo: e.target.value })} style={inp}><option value="original">Contrato original</option><option value="adicional">Adicional</option></select>
            <input value={fc.descripcion} onChange={e => setFc({ ...fc, descripcion: e.target.value })} placeholder="Descripción" style={{ ...inp, width: 220 }} />
            <input value={fc.oc} onChange={e => setFc({ ...fc, oc: e.target.value })} placeholder="N° OC" style={{ ...inp, width: 130 }} />
            <FechaInput value={fc.fecha} onChange={v => setFc({ ...fc, fecha: v })} style={inp} />
            <MontoInput value={fc.monto} onChange={v => setFc({ ...fc, monto: v })} placeholder="Monto neto $" style={{ ...inp, width: 160, textAlign: 'right' }} />
            <button onClick={guardarContrato} style={btn()}>{cEdit ? 'Guardar cambios' : 'Agregar'}</button>
            {cEdit && <button onClick={() => { setCEdit(null); setFc(cVacio) }} style={btn(false)}>Cancelar</button>}
          </div>
        </div>

        <div style={card}>
          <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>2. EDP: lo que le cobramos al cliente</h2>
          <p style={{ fontSize: 12, color: '#667085', margin: '0 0 4px' }}><b>Qué hacer:</b> crea un EDP cada vez que presentas un estado de pago (N°, valor neto, fecha). Cuando el cliente lo apruebe, cambia su estado a <b>Aprobado</b>.</p>
          <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}><b>Facturado:</b> las facturas de venta de Kame se asocian solas al EDP si su glosa dice «EDP N°…». <b>Pincha el valor neto</b> para ver esas facturas y, si alguna está mal, sacarla del EDP: vuelve a la sección 3 para asignarla a otro.</p>
          {I.edps.length > 0 && <div style={{ overflowX: 'auto', marginBottom: 8 }}><table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th}>N°</th><th style={th}>Descripción</th><th style={th}>N° OC</th><th style={th}>Presentado</th><th style={{ ...th, textAlign: 'right' }}>Avance acum.</th><th style={{ ...th, textAlign: 'right' }}>Valor neto</th><th style={th}>Estado</th><th style={{ ...th, textAlign: 'right' }}>Por facturar</th><th style={th}>Cobro bruto</th><th style={th}>Vence (30 días)</th><th style={th}>Factoring</th><th style={th} /></tr></thead>
            <tbody>{I.edps.map(x => {
              const fac = I.facturadoDe(x.id); const dif = Number(x.monto) - fac; const e = ep(x); const docsX = I.docs.filter(d => d.edp_id === x.id)
              return [<tr key={x.id}><td style={td}>{docsX.length > 0 && <span onClick={() => setAbiertos(a => ({ ...a, [x.id]: !a[x.id] }))} style={{ cursor: 'pointer', color: '#98a2b3' }}>{abiertos[x.id] ? '▾' : '▸'} </span>}{x.numero}</td><td style={td}>{x.descripcion || '—'}{I.contratos.length > 1 && I.contratos.find(c => c.id === x.contrato_id) && <div style={{ fontSize: 11, color: '#667085' }}>{I.contratos.find(c => c.id === x.contrato_id)?.descripcion}</div>}</td><td style={td}>{x.orden_compra || '—'}</td><td style={td}>{fechaCL(x.fecha_presentacion)}</td><td style={der}>{x.avance_pct != null ? Number(x.avance_pct) + '%' : '—'}</td><td style={der}>{docsX.length > 0 ? <span onClick={() => setAbiertos(a => ({ ...a, [x.id]: !a[x.id] }))} title="Ver las facturas de Kame de este EDP" style={{ cursor: 'pointer', color: AZUL, textDecoration: 'underline' }}>{$(Number(x.monto))}</span> : $(Number(x.monto))}</td>
                <td style={td}><select value={x.estado} onChange={ev => cambiarEstado(x, ev.target.value)} style={{ ...inp, padding: '3px 6px', fontSize: 12, background: e[2], color: e[1] }}><option value="presentado">Presentado</option><option value="aprobado">Aprobado</option></select>{x.fecha_aprobacion && <div style={{ fontSize: 11, color: '#667085' }}>aprob. {fechaCL(x.fecha_aprobacion)}</div>}</td>
                <td style={{ ...der, color: Math.abs(dif) < 1 ? '#067647' : undefined }}>{Math.abs(dif) < 1 ? 'Facturado' : $(dif)}</td>
                <td style={td}>{(() => { const c = I.cobroEdp(x.id); return c ? <span title={c.parcial ? 'Algunas facturas del EDP aún no aparecen en Kame' : undefined} style={{ fontSize: 12, padding: '2px 8px', borderRadius: 99, background: c.bg, color: c.color, whiteSpace: 'nowrap' }}>{c.txt}{c.parcial ? ' *' : ''}</span> : <span style={{ color: '#98a2b3' }}>—</span> })()}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{(() => { const c = I.cobroEdp(x.id); if (!c) return <span style={{ color: '#98a2b3', fontSize: 12 }}>sin factura</span>
                  const pend = docsX.filter(d => !I.cobroDoc(d).pagada)
                  return c.pagada ? <span style={{ fontSize: 12 }}><span style={{ color: '#067647' }}>✓ Pagada</span> <button onClick={() => marcarPagada(docsX.filter(d => I.cobroDoc(d).manual), false)} title="Deshacer la marca de pagada" style={{ ...btn(false), padding: '1px 6px', fontSize: 11 }}>Deshacer</button></span>
                    : <span style={{ fontSize: 12 }}><span style={{ color: c.vencida ? '#b42318' : undefined, fontWeight: c.vencida ? 600 : undefined }}>{fechaCL(c.vence)}</span> <button onClick={() => { if (pend.length > 1 && !confirm(`El EDP N°${x.numero} tiene ${pend.length} facturas sin pagar. ¿Marcarlas todas como pagadas?`)) return; marcarPagada(pend, true) }} title="Marcar como pagada por el cliente" style={{ ...btn(true), padding: '2px 8px', fontSize: 11 }}>Marcar pagada</button></span> })()}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>
                  <button onClick={() => cambiarFactoring(x, !x.factorizado, x.factorizado ? null : (x.factoring || null))} title="Marca si este EDP se cedió a una empresa de factoring" style={{ ...btn(!!x.factorizado), padding: '3px 10px', fontSize: 12, background: x.factorizado ? '#7c3aed' : '#fff' }}>{x.factorizado ? '✓ Factorizado' : 'Factorizado'}</button>
                  {x.factorizado && <div><select value={x.factoring || ''} onChange={ev => elegirFactoring(x, ev.target.value)} style={{ ...inp, padding: '3px 6px', fontSize: 12, marginTop: 4, maxWidth: 190 }}><option value="">Elegir factoring…</option>{opcionesFactoring.map(f => <option key={f} value={f}>{f}</option>)}<option value="__otro">Otro…</option></select>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 4, fontSize: 11, color: '#475467' }}>
                      <label>Cesión <FechaInput value={x.factoring_fecha || ''} onChange={v => guardarCondFactoring(x, { fecha: v || null })} style={{ ...inp, padding: '1px 4px', fontSize: 11 }} /></label>
                      <label>Plazo <input key={x.id + '-d-' + (x.factoring_dias ?? '')} type="number" min={0} defaultValue={x.factoring_dias ?? ''} placeholder="días" onBlur={ev => { const v = ev.target.value === '' ? null : Math.max(0, Math.round(Number(ev.target.value))); if (v !== (x.factoring_dias ?? null)) guardarCondFactoring(x, { dias: v }) }} style={{ ...inp, padding: '1px 4px', fontSize: 11, width: 56 }} /> días</label>
                      {x.factoring_vence ? <b style={{ color: x.factoring_vence < hoyISO() && !I.cobroEdp(x.id)?.pagada ? '#b42318' : '#5b21b6' }}>Vence {fechaCL(x.factoring_vence)}</b> : <span style={{ color: '#98a2b3' }}>escribe los días y se calcula el vencimiento</span>}
                    </div></div>}
                </td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}><button onClick={() => { setEEdit(x.id); setFe({ numero: x.numero, descripcion: x.descripcion || '', oc: x.orden_compra || '', contrato_id: x.contrato_id || '', monto: String(Math.round(Number(x.monto))), avance: x.avance_pct != null ? String(x.avance_pct) : '', fecha: x.fecha_presentacion || '' }) }} style={{ ...btn(false), padding: '3px 8px', fontSize: 12 }}>Editar</button> <button onClick={() => borrarEdp(x)} style={{ ...btn(false), padding: '3px 8px', fontSize: 12 }}>Borrar</button></td></tr>,
                ...(abiertos[x.id] ? [<tr key={x.id + 'det'}><td style={{ ...td, background: '#f8fafc' }} colSpan={12}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Facturas de Kame dentro del EDP N°{x.numero} (suman ${$(fac)})</div>
                  {docsX.map(d => <div key={d.key} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12, padding: '4px 0', borderBottom: '1px solid #eaecf0' }}>
                    <span style={{ width: 80 }}>{fechaCL(d.fecha)}</span><span style={{ width: 190 }}>{d.tipo ? `${d.tipo} ${d.folio || ''}` : 'Asiento sin documento'}</span><span style={{ flex: 1, color: '#667085' }}>{d.nombre || ''} · {d.glosa.slice(0, 70)}</span>
                    <span style={{ width: 110, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{$(d.monto)}</span>
                    {(() => { const c = I.cobroDoc(d); return <>
                      <span style={{ fontSize: 11, padding: '1px 8px', borderRadius: 99, background: c.bg, color: c.color, whiteSpace: 'nowrap' }}>{c.txt}{c.pagada && c.fechaPago ? ` ${fechaCL(c.fechaPago)}` : ''}</span>
                      <label style={{ fontSize: 11, color: '#667085', whiteSpace: 'nowrap' }}>vence <FechaInput value={c.vence} onChange={v => v && guardarCobro([d], { vence: v })} style={{ ...inp, padding: '1px 4px', fontSize: 11 }} /></label>
                      <button onClick={() => marcarPagada([d], !(c.pagada && c.manual))} disabled={c.pagada && !c.manual} title={c.pagada && !c.manual ? 'Kame ya la muestra cobrada' : undefined} style={{ ...btn(!c.pagada), padding: '2px 8px', fontSize: 11, whiteSpace: 'nowrap' }}>{c.pagada ? (c.manual ? 'Deshacer pago' : 'Cobrada en Kame') : 'Marcar pagada'}</button></> })()}
                    <button onClick={() => asignarDoc(d, null)} title="Sacarla de este EDP: vuelve a «Facturas de venta sin EDP»" style={{ ...btn(false), padding: '2px 8px', fontSize: 12 }}>Sacar del EDP</button></div>)}
                </td></tr>] : [])]
            })}
              <tr><td style={{ ...td, fontWeight: 600 }} colSpan={5}>Total</td><td style={{ ...der, fontWeight: 600 }}>{$(I.edpTot)}</td><td style={td} /><td style={{ ...der, fontWeight: 600 }}>{$(I.porFacturar + I.porAprobar)}</td><td style={td} /><td style={td} /><td style={td} /><td style={td} /></tr></tbody></table></div>}
          {(() => { const f = I.edps.filter(x => x.factorizado); if (!f.length) return null; const por: Record<string, { n: number, m: number }> = {}; f.forEach(x => { const k = x.factoring || 'Sin elegir factoring'; por[k] = por[k] || { n: 0, m: 0 }; por[k].n++; por[k].m += Number(x.monto) }); return <p style={{ fontSize: 12, margin: '0 0 8px', color: '#5b21b6' }}><b>Factorizado:</b> ${$(f.reduce((t, x) => t + Number(x.monto), 0))} en {f.length} EDP · {Object.entries(por).map(([k, v]) => `${k}: ${v.n} EDP, $${$(v.m)}`).join(' · ')}</p> })()}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', background: eEdit ? '#fff7ed' : undefined, padding: eEdit ? 8 : 0, borderRadius: 8 }}>
            <input value={fe.numero} onChange={e => setFe({ ...fe, numero: e.target.value })} placeholder="N° EDP" style={{ ...inp, width: 80 }} />
            <input value={fe.descripcion} onChange={e => setFe({ ...fe, descripcion: e.target.value })} placeholder="Descripción (ej. Anticipo)" style={{ ...inp, width: 220 }} />
            <input value={fe.oc} onChange={e => setFe({ ...fe, oc: e.target.value })} placeholder="N° OC" style={{ ...inp, width: 120 }} />
            {I.contratos.length > 0 && <select value={cSel} onChange={e => setFe({ ...fe, contrato_id: e.target.value })} style={{ ...inp, maxWidth: 240 }}>{[...I.contratos].sort((a, b) => (a.tipo === 'original' ? 0 : 1) - (b.tipo === 'original' ? 0 : 1)).map(c => <option key={c.id} value={c.id}>{c.tipo === 'original' ? 'Contrato original' : c.descripcion}</option>)}</select>}
            <FechaInput value={fe.fecha} onChange={v => setFe({ ...fe, fecha: v })} title="Fecha de presentación" style={inp} />
            <input type="number" value={fe.avance} onChange={e => setFe({ ...fe, avance: e.target.value })} placeholder="% avance acum." style={{ ...inp, width: 110 }} />
            <MontoInput value={fe.monto} onChange={v => setFe({ ...fe, monto: v })} placeholder="Valor neto $" style={{ ...inp, width: 150, textAlign: 'right' }} />
            <button onClick={guardarEdp} style={btn()}>{eEdit ? 'Guardar cambios' : 'Agregar EDP'}</button>
            {eEdit && <button onClick={() => { setEEdit(null); setFe(eVacio) }} style={btn(false)}>Cancelar</button>}
          </div>
        </div>

        <div style={card}>
          <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>3. Facturas de venta de Kame sin EDP ({I.sinEdp.length})</h2>
          <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}><b>Qué hacer:</b> aquí están las facturas de venta que Kame ya contabilizó pero que no están en ningún EDP (la glosa no trae el número de EDP, o ese EDP aún no existe, o la sacaste de uno). Elige el EDP al que pertenecen y toca Asignar.</p>
          {I.sinEdp.length === 0 ? <p style={{ fontSize: 13, color: '#067647', margin: 0 }}>Todas las ventas de Kame están asignadas a un EDP.</p> :
            <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th}>Fecha</th><th style={th}>Documento</th><th style={th}>Cliente / glosa</th><th style={{ ...th, textAlign: 'right' }}>Monto neto</th><th style={th}>Asignar a EDP</th></tr></thead>
              <tbody>{I.sinEdp.map(d => <tr key={d.key}><td style={td}>{fechaCL(d.fecha)}</td><td style={td}>{d.tipo ? `${d.tipo} ${d.folio || ''}` : 'Asiento sin documento'}</td><td style={{ ...td, fontSize: 12 }}>{d.nombre || ''}<div style={{ color: '#667085' }}>{d.glosa.slice(0, 80)}</div></td><td style={der}>{$(d.monto)}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{I.edps.length === 0 ? <span style={{ fontSize: 12, color: '#667085' }}>Crea primero el EDP</span> : <><select value={sel[d.key] || ''} onChange={e => setSel(s => ({ ...s, [d.key]: e.target.value }))} style={{ ...inp, padding: '3px 6px', fontSize: 12 }}><option value="">EDP…</option>{I.edps.map(x => <option key={x.id} value={x.id}>N°{x.numero}{x.descripcion ? ' · ' + x.descripcion.slice(0, 25) : ''}</option>)}</select> <button disabled={!sel[d.key]} onClick={() => asignarDoc(d, sel[d.key])} style={{ ...btn(true, !sel[d.key]), padding: '3px 8px', fontSize: 12 }}>Asignar</button></>}</td></tr>)}</tbody></table>}
        </div>

      </>}
    </>
  )
}

// ───────────────────────── Resultado ─────────────────────────
// ───────────────────────── Por cobrar (cuentas por cobrar con antigüedad: INDELI y factoring) ─────────────────────────
const BANDAS_COBRO = ['0 a 30 días', '31 a 60 días', 'Más de 60 días']
const COLOR_BANDA = ['#067647', '#b54708', '#b42318']
const bandaCobro = (dias: number) => dias <= 30 ? 0 : dias <= 60 ? 1 : 2
const diasDesde = (f: string) => Math.floor((Date.parse(hoyISO() + 'T12:00:00Z') - Date.parse(String(f).slice(0, 10) + 'T12:00:00Z')) / 86400000)

function PorCobrar({ unidades, uid }: { unidades: Unidad[], uid: string }) {
  const [d, setD] = useState<{ docs: any[], edps: any[], cxc: any[], cobros: any[] } | null>(null); const [msg, setMsg] = useState('')
  const [fCuenta, setFCuenta] = useState('todas'); const [fBanda, setFBanda] = useState('todas'); const [verPagadas, setVerPagadas] = useState(false); const [verSinDato, setVerSinDato] = useState(false)
  const cargar = useCallback(async () => {
    try {
      const ventas: any[] = []
      for (let desde = 0; ; desde += 1000) {
        let q = supabase.from('fin_asientos').select('kame_id,fecha,cuenta,debe,haber,doc_tipo,doc_folio,doc_rut,doc_nombre,comentario,comentario_det,unidad_id').like('cuenta', '3.%').not('unidad_id', 'is', null).order('kame_id').range(desde, desde + 999)
        if (uid) q = q.eq('unidad_id', uid)
        const { data, error } = await q; if (error) throw error
        ventas.push(...(data || [])); if (!data || data.length < 1000) break
      }
      const [links, edps, cxc, cobros] = await Promise.all([traerTodo('fin_edp_asientos', '*', 'kame_id'), traerTodo('fin_edp', '*', 'id'), traerTodo('fin_cxc', '*', 'clave'), traerTodo('fin_factura_cobro', '*', 'clave')])
      setD({ docs: docsVenta(ventas, links).filter(x => x.folio), edps, cxc, cobros }); setMsg('')
    } catch (e: any) { setMsg('No se pudo cargar: ' + (e?.message || e)) }
  }, [uid])
  useEffect(() => { setD(null); cargar() }, [cargar])

  const calc = useMemo(() => {
    if (!d) return null
    const cxcMap = new Map<string, any>(d.cxc.map((x: any) => [`${x.rut}|${x.documento}|${x.folio}`, x])); const cobMap = new Map<string, any>(d.cobros.map((x: any) => [x.clave, x])); const edpMap = new Map<string, any>(d.edps.map((e: any) => [e.id, e]))
    const nomU = new Map(unidades.map(u => [u.id, u.nombre])); const sync = d.cxc.map((x: any) => String(x.sincronizado_en || '')).sort().pop() || ''
    const limiteSync = sync ? sumarDias(sync.slice(0, 10), -3) : '0000-00-00'
    const filas: any[] = []; const sinDato: any[] = []
    const ids = new Set(unidades.map(u => u.id))   // solo los centros de costo activos
    d.docs.filter(x => ids.has(x.unidad_id || '')).forEach(x => {
      if (/NOTA DE CREDITO/i.test(String(x.tipo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) return   // Kame ya la aplica al saldo de la factura
      const kame = cxcMap.get(claveCxc(x.rut, x.tipo, x.folio)) || null; const edp = x.edp_id ? edpMap.get(x.edp_id) : null
      const c = cobroVenta(x, kame, cobMap.get(claveDocVenta(x)), edp)
      const fila = { doc: x, c, kame: !!kame, unidad: nomU.get(x.unidad_id || '') || '—', edp: edp ? 'EDP ' + edp.numero : 'sin EDP', cuenta: c.factoring ? 'Factoring · ' + c.factoring : 'INDELI', dias: diasDesde(x.fecha) }
      if (!kame && !c.pagada && x.fecha < limiteSync) sinDato.push(fila); else filas.push(fila)
    })
    const abiertas = filas.filter(f => !f.c.pagada && Math.abs(f.c.saldoNeto) >= 1)
    const cuentas = [...new Set(abiertas.map(f => f.cuenta))].sort((a, b) => a === 'INDELI' ? -1 : b === 'INDELI' ? 1 : a.localeCompare(b))
    const matriz = (llave: (f: any) => string, claves: string[]) => claves.map(k => { const b = [0, 0, 0]; const n = [0, 0, 0]; abiertas.filter(f => llave(f) === k).forEach(f => { const i = bandaCobro(f.dias); b[i] += f.c.saldoNeto; n[i]++ }); return { k, b, n, tot: b[0] + b[1] + b[2], nt: n[0] + n[1] + n[2] } })
    const porCuenta = matriz(f => f.cuenta, cuentas)
    const proys = [...new Set(abiertas.map(f => f.unidad))].sort()
    const porProyecto = matriz(f => f.unidad, proys)
    const suma = (m: { b: number[], n: number[] }[]) => { const b = [0, 0, 0]; const n = [0, 0, 0]; m.forEach(r => r.b.forEach((v, i) => { b[i] += v; n[i] += r.n[i] })); return { b, n, tot: b[0] + b[1] + b[2], nt: n[0] + n[1] + n[2] } }
    const indeli = porCuenta.find(r => r.k === 'INDELI')?.tot || 0; const total = suma(porCuenta).tot
    const vencido = abiertas.filter(f => f.c.vencida).reduce((t, f) => t + f.c.saldoNeto, 0)
    return { filas, abiertas, sinDato, cuentas, porCuenta, porProyecto, totCuenta: suma(porCuenta), totProy: suma(porProyecto), indeli, factoring: total - indeli, total, vencido, sync }
  }, [d, unidades, uid])

  const marcar = async (f: any, pagada: boolean) => {
    const { error } = await supabase.from('fin_factura_cobro').upsert({ clave: claveDocVenta(f.doc), vence: f.c.vence, pagada, fecha_pago: pagada ? hoyISO() : null, actualizado_en: new Date().toISOString() }, { onConflict: 'clave' })
    if (error) setMsg('No se pudo guardar: ' + error.message); else cargar()
  }
  if (msg && !d) return <div style={card}><p style={{ fontSize: 13, color: '#b42318' }}>{msg}</p></div>
  if (!d || !calc) return <div style={card}><p style={{ fontSize: 13, color: '#999' }}>Cargando…</p></div>

  const tablaBandas = (titulo: string, etiqueta: string, m: typeof calc.porCuenta, t: typeof calc.totCuenta) => (
    <div style={card}>
      <h2 style={{ fontSize: 15, margin: '0 0 8px' }}>{titulo}</h2>
      {m.length === 0 ? <p style={{ fontSize: 13, color: '#067647', margin: 0 }}>No hay facturas por cobrar.</p> :
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>{etiqueta}</th>{BANDAS_COBRO.map((b, i) => <th key={b} style={{ ...th, textAlign: 'right', color: COLOR_BANDA[i] }}>{b}</th>)}<th style={{ ...th, textAlign: 'right' }}>Total por cobrar</th><th style={{ ...th, textAlign: 'right' }}>N° facturas</th></tr></thead>
          <tbody>{m.map(r => <tr key={r.k}><td style={{ ...td, fontWeight: r.k === 'INDELI' ? 600 : 400 }}>{r.k}</td>{r.b.map((v, i) => <td key={i} style={{ ...der, color: v ? COLOR_BANDA[i] : '#98a2b3' }}>{v ? $(v) : '—'}</td>)}<td style={{ ...der, fontWeight: 600 }}>{$(r.tot)}</td><td style={der}>{r.nt}</td></tr>)}
            <tr><td style={{ ...td, fontWeight: 600 }}>Total</td>{t.b.map((v, i) => <td key={i} style={{ ...der, fontWeight: 600, color: COLOR_BANDA[i] }}>{$(v)}</td>)}<td style={{ ...der, fontWeight: 600 }}>{$(t.tot)}</td><td style={{ ...der, fontWeight: 600 }}>{t.nt}</td></tr></tbody></table></div>}
    </div>)

  const lista = calc.filas.filter(f => (verPagadas || !f.c.pagada) && (f.c.pagada || Math.abs(f.c.saldoNeto) >= 1) && (fCuenta === 'todas' || f.cuenta === fCuenta) && (fBanda === 'todas' || f.c.pagada || bandaCobro(f.dias) === Number(fBanda))).sort((a, b) => Number(a.c.pagada) - Number(b.c.pagada) || b.dias - a.dias)
  const sumaLista = lista.filter(f => !f.c.pagada).reduce((t, f) => t + f.c.saldoNeto, 0)
  return (
    <div>
      {msg && <div style={{ ...card, background: '#fff7ed', fontSize: 13 }}>{msg}</div>}
      <div style={card}>
        <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Cuentas por cobrar {uid ? '· ' + (unidades.find(u => u.id === uid)?.nombre || '') : '· todos los proyectos'}</h2>
        <p style={{ fontSize: 12, color: '#667085', margin: '0 0 10px' }}>Montos <b>netos (sin IVA)</b>. La antigüedad se cuenta en días desde la emisión de la factura. Las facturas de un EDP marcado <b>Factorizado</b> (en Ingresos) <b>no se dan por pagadas</b> cuando el factoring nos adelanta el dinero: siguen por cobrar a nombre del factoring hasta que marques que el cliente pagó.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 8 }}>
          <Tarjeta t="Total por cobrar" v={'$' + $(calc.total)} s={`${calc.totCuenta.nt} facturas`} />
          <Tarjeta t="Por cobrar INDELI" v={'$' + $(calc.indeli)} s="clientes que nos deben a nosotros" />
          <Tarjeta t="Por cobrar Factoring" v={'$' + $(calc.factoring)} s="facturas cedidas, el cliente aún no paga" />
          <Tarjeta t="Vencido (más de 30 días)" v={'$' + $(calc.vencido)} s="pasó su fecha de vencimiento" color={calc.vencido > 0 ? '#b42318' : undefined} />
        </div>
      </div>
      {tablaBandas('Antigüedad por cuenta: INDELI y factoring', 'Quién cobra', calc.porCuenta, calc.totCuenta)}
      {!uid && calc.porProyecto.length > 0 && tablaBandas('Antigüedad por proyecto', 'Proyecto', calc.porProyecto, calc.totProy)}
      <div style={card}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ fontSize: 15, margin: 0, marginRight: 8 }}>Facturas ({lista.length}) · por cobrar en esta vista: ${$(sumaLista)}</h2>
          <select value={fCuenta} onChange={e => setFCuenta(e.target.value)} style={inp}><option value="todas">Todas las cuentas</option>{calc.cuentas.map(c => <option key={c} value={c}>{c}</option>)}</select>
          <select value={fBanda} onChange={e => setFBanda(e.target.value)} style={inp}><option value="todas">Todas las antigüedades</option>{BANDAS_COBRO.map((b, i) => <option key={b} value={i}>{b}</option>)}</select>
          <label style={{ fontSize: 12, color: '#475467' }}><input type="checkbox" checked={verPagadas} onChange={e => setVerPagadas(e.target.checked)} /> Mostrar también las pagadas</label>
        </div>
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Emisión</th><th style={th}>Documento</th>{!uid && <th style={th}>Proyecto</th>}<th style={th}>Cliente</th><th style={th}>EDP</th><th style={th}>Cuenta</th><th style={{ ...th, textAlign: 'right' }}>Por cobrar (neto)</th><th style={{ ...th, textAlign: 'right' }}>Días</th><th style={th}>Antigüedad</th><th style={th}>Vence</th><th style={th} /></tr></thead>
          <tbody>{lista.map(f => <tr key={f.doc.key} style={{ opacity: f.c.pagada ? 0.55 : 1 }}>
            <td style={td}>{fechaCL(f.doc.fecha)}</td><td style={td}>{f.doc.tipo ? `${f.doc.tipo} ${f.doc.folio || ''}`.replace('ELECTRONICA', 'ELEC.') : '—'}</td>{!uid && <td style={{ ...td, fontSize: 12 }}>{f.unidad}</td>}
            <td style={{ ...td, fontSize: 12 }}>{f.doc.nombre || ''}</td><td style={{ ...td, fontSize: 12 }}>{f.edp}</td>
            <td style={td}><span style={{ fontSize: 11, padding: '1px 8px', borderRadius: 99, background: f.c.factoring ? '#ede9fe' : '#eff6ff', color: f.c.factoring ? '#5b21b6' : AZUL, whiteSpace: 'nowrap' }}>{f.cuenta}</span></td>
            <td style={der}>{f.c.pagada ? '—' : $(f.c.saldoNeto)}</td><td style={der}>{f.dias}</td>
            <td style={{ ...td, fontSize: 12, color: COLOR_BANDA[bandaCobro(f.dias)], whiteSpace: 'nowrap' }}>{f.c.pagada ? <span style={{ color: '#067647' }}>✓ Pagada{f.c.fechaPago ? ' ' + fechaCL(f.c.fechaPago) : ''}</span> : BANDAS_COBRO[bandaCobro(f.dias)]}</td>
            <td style={{ ...td, fontSize: 12, whiteSpace: 'nowrap', color: f.c.vencida ? '#b42318' : undefined }}>{fechaCL(f.c.vence)}</td>
            <td style={{ ...td, whiteSpace: 'nowrap' }}>{f.c.pagada ? (f.c.manual ? <button onClick={() => marcar(f, false)} style={{ ...btn(false), padding: '2px 8px', fontSize: 11 }}>Deshacer</button> : <span style={{ fontSize: 11, color: '#667085' }}>Cobrada en Kame</span>) : <button onClick={() => marcar(f, true)} title={f.c.factoring ? 'El cliente ya pagó al factoring' : 'El cliente ya pagó'} style={{ ...btn(true), padding: '2px 8px', fontSize: 11 }}>Marcar pagada</button>}</td></tr>)}
            {lista.length === 0 && <tr><td style={td} colSpan={11}>No hay facturas con ese filtro.</td></tr>}</tbody></table></div>
      </div>
      {calc.sinDato.length > 0 && <div style={card}>
        <p style={{ fontSize: 12, color: '#667085', margin: 0 }}><b>{calc.sinDato.length} facturas antiguas</b> (por ${$(calc.sinDato.reduce((t, f) => t + f.c.saldoNeto, 0))} neto) no aparecen en las cuentas por cobrar de Kame, por eso no se cuentan arriba (suelen ser facturas anuladas o ya regularizadas). <button onClick={() => setVerSinDato(v => !v)} style={{ ...btn(false), padding: '1px 8px', fontSize: 11 }}>{verSinDato ? 'Ocultar' : 'Ver cuáles'}</button></p>
        {verSinDato && <div style={{ marginTop: 6 }}>{calc.sinDato.map(f => <div key={f.doc.key} style={{ fontSize: 12, padding: '3px 0', borderBottom: '1px solid #eaecf0', display: 'flex', gap: 10 }}><span style={{ width: 80 }}>{fechaCL(f.doc.fecha)}</span><span style={{ width: 180 }}>{f.doc.tipo} {f.doc.folio}</span><span style={{ flex: 1, color: '#667085' }}>{f.unidad} · {f.doc.nombre}</span><span>${$(f.c.saldoNeto)}</span></div>)}</div>}
      </div>}
      <p style={{ fontSize: 12, color: '#667085', margin: '0 0 12px' }}>Fuente: cuentas por cobrar de Kame; solo los centros de costo activos (Argollas, Cubiertas Engie Tocopilla y Pozo 6 Eurohinca){calc.sync ? ` (sincronizadas el ${fechaCL(calc.sync)})` : ''}, EDP y marcas de pago de este sistema. Las notas de crédito ya vienen descontadas en el saldo de cada factura.</p>
    </div>
  )
}

const colorAvance = (real: number, ppto: number) => ppto > 0 ? (real / ppto > 1 ? '#d92d20' : real / ppto >= 0.85 ? '#f79009' : '#12b76a') : (real > 0 ? '#d92d20' : '#98a2b3')
function Barra({ real, ppto }: { real: number, ppto: number }) {
  const pct = ppto > 0 ? real / ppto * 100 : 0; const c = colorAvance(real, ppto)
  return <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
    <div style={{ flex: 1, height: 10, background: '#eaecf0', borderRadius: 99, overflow: 'hidden' }}><div style={{ width: Math.min(100, Math.max(0, ppto > 0 ? pct : (real > 0 ? 100 : 0))) + '%', height: '100%', background: c }} /></div>
    <span style={{ fontSize: 12, width: 52, textAlign: 'right', color: c, fontVariantNumeric: 'tabular-nums' }}>{ppto > 0 ? Math.round(pct) + '%' : (real > 0 ? 's/ppto' : '—')}</span>
  </div>
}
const COLS = 'minmax(240px,1fr) 190px 105px 105px 105px'

function Resultado({ unidades, proyecto, setProyecto }: { unidades: Unidad[], proyecto: string, setProyecto: (id: string) => void }) {
  const [mes, setMes] = useState('')
  const [rem, setRem] = useState<any[]>([]); const [contr, setContr] = useState<any[]>([]); const [asi, setAsi] = useState<any[]>([]); const [asig, setAsig] = useState<any[]>([])
  const [ext, setExt] = useState<{ edps: any[], links: any[], cxc: any[], cobros: any[], partidas: any[], items: any[], interno: any[], versiones: any[] }>({ edps: [], links: [], cxc: [], cobros: [], partidas: [], items: [], interno: [], versiones: [] })
  const [cargando, setCargando] = useState(true)
  useEffect(() => {
    (async () => {
      setCargando(true)
      const [r, v, a, g] = await Promise.all([
        traerTodo('fin_remuneraciones', 'id,periodo,unidad_id,rut,nombre,cargo,costo_empresa,abierta'),
        traerTodo('fin_contratos', 'id,unidad_id,monto'),
        traerTodo('fin_asientos', 'kame_id,fecha,cuenta,nombre_cuenta,debe,haber,unidad_id,doc_tipo,doc_folio,doc_rut,doc_nombre,comentario_det,comentario,tipo_comprobante,folio_comprobante', 'kame_id'),
        traerTodo('fin_asignaciones', 'id,kame_id,monto'),
      ])
      setRem(r); setContr(v); setAsi(a); setAsig(g)
      // Para cobrado vs contrato y costos proyectados (presupuesto)
      try {
        const [edps, links, cxc, cobros, partidas, items, interno, versiones] = await Promise.all([
          traerTodo('fin_edp', 'id,unidad_id,factorizado,factoring,factoring_vence'), traerTodo('fin_edp_asientos', 'kame_id,edp_id', 'kame_id'), traerTodo('fin_cxc', 'clave,rut,documento,folio,total,saldo,en_factoring', 'clave'), traerTodo('fin_factura_cobro', 'clave,vence,pagada,fecha_pago', 'clave'),
          traerTodo('fin_partidas', 'id,unidad_id'), traerTodo('fin_version_items', 'id,version_id,partida_id,mes,delta'), traerTodo('fin_ppto_interno', 'partida_id,mes,monto,version_id', 'partida_id'), traerTodo('fin_versiones', 'id,unidad_id'),
        ])
        setExt({ edps, links, cxc, cobros, partidas, items, interno, versiones })
      } catch { /* las barras quedan en blanco si falla */ }
      setCargando(false)
    })()
  }, [])
  const ids = useMemo(() => new Set(unidades.map(u => u.id)), [unidades])
  const meses = useMemo(() => [...new Set([...asi.filter(a => ids.has(a.unidad_id)).map(a => String(a.fecha).slice(0, 7)), ...rem.filter(r => ids.has(r.unidad_id)).map(r => r.periodo)].filter(Boolean))].sort().reverse() as string[], [rem, asi, ids])

  const mesesAbiertos = useMemo(() => new Set(rem.filter(r => r.abierta && (!proyecto || r.unidad_id === proyecto)).map(r => r.periodo as string)), [rem, proyecto])
  const hayProyeccion = mes ? mesesAbiertos.has(mes) : mesesAbiertos.size > 0
  const filas = unidades.map(u => {
    const as = asi.filter(a => a.unidad_id === u.id && (!mes || String(a.fecha).slice(0, 7) === mes))
    const ventas = as.filter(a => a.cuenta.startsWith('3.')).reduce((t, a) => t + Number(a.haber) - Number(a.debe), 0)
    const compras = as.filter(a => a.cuenta.startsWith('4.')).reduce((t, a) => t + Number(a.debe) - Number(a.haber), 0)
    const sueldos = rem.filter(r => r.unidad_id === u.id && (!mes || r.periodo === mes)).reduce((a, r) => a + Number(r.costo_empresa), 0)
    const contrato = contr.filter(v => v.unidad_id === u.id).reduce((a, v) => a + Number(v.monto), 0)
    const margen = ventas - compras
    return { u, ventas, compras, sueldos, margen, pct: ventas ? (margen / ventas) * 100 : null, contrato }
  }).filter(f => f.ventas || f.compras || f.sueldos || f.contrato)
  const tot = filas.reduce((a, f) => ({ v: a.v + f.ventas, c: a.c + f.compras, s: a.s + f.sueldos }), { v: 0, c: 0, s: 0 })
  // Resumen por proyecto: contrato, venta, costos reales (Kame sin remuneraciones + BUK), costos proyectados (presupuesto) y cobrado
  const resumen = useMemo(() => {
    const cxcMap = new Map<string, any>(ext.cxc.map((x: any) => [`${x.rut}|${x.documento}|${x.folio}`, x])); const cobMap = new Map<string, any>(ext.cobros.map((x: any) => [x.clave, x])); const edpMap = new Map<string, any>(ext.edps.map((e: any) => [e.id, e]))
    const verU = new Map<string, string>(ext.versiones.map((v: any) => [v.id, v.unidad_id])); const partU = new Map<string, string>(ext.partidas.map((p: any) => [p.id, p.unidad_id]))
    const cli = new Map<string, number>(); ext.items.forEach((i: any) => cli.set(i.partida_id, (cli.get(i.partida_id) || 0) + Number(i.delta)))
    const int = new Map<string, number>(); internoEfectivo(ext.interno, ext.items).forEach(i => int.set(i.partida_id, (int.get(i.partida_id) || 0) + i.monto))
    const out = new Map<string, { contrato: number, venta: number, kame: number, buk: number, real: number, realAcum: number, proy: number, cobrado: number, facturado: number }>()
    unidades.forEach(u => {
      const as = asi.filter(a => a.unidad_id === u.id); const enMes = (f: any) => !mes || String(f).slice(0, 7) === mes
      const kameCosto = (l: any[]) => l.filter(a => a.cuenta.startsWith('4.') && !a.cuenta.startsWith(CUENTA_REM)).reduce((t, a) => t + Number(a.debe) - Number(a.haber), 0)
      const kame = kameCosto(as.filter(a => enMes(a.fecha))); const kameAcum = kameCosto(as)
      const buk = rem.filter(r => r.unidad_id === u.id && (!mes || r.periodo === mes)).reduce((t, r) => t + Number(r.costo_empresa), 0); const bukAcum = rem.filter(r => r.unidad_id === u.id).reduce((t, r) => t + Number(r.costo_empresa), 0)
      const venta = as.filter(a => a.cuenta.startsWith('3.') && enMes(a.fecha)).reduce((t, a) => t + Number(a.haber) - Number(a.debe), 0)
      let proy = 0; partU.forEach((uid, pid) => { if (uid !== u.id) return; const i = int.get(pid) || 0; proy += i > 0 ? i : (cli.get(pid) || 0) })
      const docs = docsVenta(as.filter(a => a.cuenta.startsWith('3.')), ext.links).filter(x => x.folio && !/NOTA DE CREDITO/i.test(String(x.tipo || '')))
      const cobrado = docs.filter(x => cobroVenta(x, cxcMap.get(claveCxc(x.rut, x.tipo, x.folio)) || null, cobMap.get(claveDocVenta(x)), x.edp_id ? edpMap.get(x.edp_id) : null).pagada).reduce((t, x) => t + x.monto, 0)
      out.set(u.id, { contrato: contr.filter(v => v.unidad_id === u.id).reduce((a, v) => a + Number(v.monto), 0), venta, kame, buk, real: kame + buk, realAcum: kameAcum + bukAcum, proy, cobrado, facturado: docs.reduce((t, x) => t + x.monto, 0) })
    })
    return out
  }, [unidades, asi, rem, contr, ext, mes])
  const uSel = unidades.find(u => u.id === proyecto)

  // Cuadre con Kame y control de calidad (sobre el proyecto elegido, o todos)
  const alcance = useMemo(() => asi.filter(a => (uSel ? a.unidad_id === uSel.id : ids.has(a.unidad_id)) && (!mes || String(a.fecha).slice(0, 7) === mes)), [asi, uSel, ids, mes])
  const costosK = useMemo(() => alcance.filter(a => a.cuenta.startsWith('4.') && !a.cuenta.startsWith(CUENTA_REM)), [alcance])
  const cuadre = useMemo(() => {
    const por = new Map<number, number>(); asig.forEach(x => por.set(Number(x.kame_id), (por.get(Number(x.kame_id)) || 0) + Number(x.monto)))
    const total = costosK.reduce((t, a) => t + Number(a.debe) - Number(a.haber), 0)
    const asignado = costosK.reduce((t, a) => t + (por.get(Number(a.kame_id)) || 0), 0)
    return { total, asignado, pendiente: total - asignado }
  }, [costosK, asig])
  const calidad = useMemo(() => {
    const sinProv = costosK.filter(a => !a.doc_rut && a.doc_tipo)   // con documento pero sin RUT (los asientos manuales se cuentan aparte, una sola vez)
    // Un asiento manual ya asignado por completo a subpartidas se da por revisado y sale de la lista
    const asignado = new Map<number, number>(); asig.forEach(x => asignado.set(Number(x.kame_id), (asignado.get(Number(x.kame_id)) || 0) + Number(x.monto)))
    const manuales = costosK.filter(a => !a.doc_tipo && Math.abs(Number(a.debe) - Number(a.haber)) - Math.abs(asignado.get(Number(a.kame_id)) || 0) >= 1)
    const g = new Map<string, any[]>(); costosK.filter(a => a.doc_tipo && a.doc_folio).forEach(a => { const k = [a.doc_rut, a.doc_tipo, a.doc_folio, a.cuenta, Math.round(Number(a.debe) - Number(a.haber))].join('|'); g.set(k, [...(g.get(k) || []), a]) })
    const dup = [...g.values()].filter(x => x.length > 1)
    return { sinProv, manuales, dup }
  }, [costosK, asig])
  const sum = (l: any[]) => l.reduce((t, a) => t + Number(a.debe) - Number(a.haber), 0)
  const nProb = calidad.sinProv.length + calidad.manuales.length + calidad.dup.length
  const lista = (titulo: string, l: any[], nombre: (a: any) => string) => l.length === 0 ? null : <details style={{ marginBottom: 6 }}><summary style={{ cursor: 'pointer', fontSize: 13 }}><b>{titulo}</b>: {l.length} · ${$(sum(l))}</summary>
    <ul style={{ margin: '4px 0 0', paddingLeft: 20, fontSize: 12, color: '#475467' }}>{l.slice(0, 8).map((a, i) => <li key={a.kame_id + '-' + i}>{String(a.fecha).slice(0, 10)} · {nombre(a)} · ${$(Number(a.debe) - Number(a.haber))}</li>)}{l.length > 8 && <li>… y {l.length - 8} más</li>}</ul></details>

  return (
    <>
      <div style={card}>
        <span style={{ fontSize: 13, marginRight: 8 }}>Período:</span>
        <select value={mes} onChange={e => setMes(e.target.value)} style={inp}><option value="">Acumulado</option>{meses.map(m => <option key={m} value={m}>{m}{mesesAbiertos.has(m) ? ' (proyectado)' : ''}</option>)}</select>
        <p style={{ fontSize: 12, color: '#667085', margin: '8px 0 0' }}>Fuente: contabilidad de Kame (Libro Diario), por fecha del asiento. Ingresos = cuentas 3.x, costos = cuentas 4.x (esta tabla incluye los sueldos que Kame tenga contabilizados). Elige un centro de costo arriba (o haz clic en un proyecto de la tabla) para ver su detalle.</p>
        {!cargando && costosK.length > 0 && <p style={{ fontSize: 12, margin: '8px 0 0', color: Math.abs(cuadre.pendiente) < 1 ? '#067647' : '#475467' }}><b>Cuadre con Kame:</b> costos de Kame ${$(cuadre.total)} = asignado a subpartidas ${$(cuadre.asignado)} + por asignar ${$(cuadre.pendiente)} {Math.abs(cuadre.asignado + cuadre.pendiente - cuadre.total) < 1 ? '✓' : '⚠'}{' '}<span style={{ color: '#98a2b3' }}>(sin remuneraciones, que vienen de BUK)</span></p>}
      </div>
      {!cargando && nProb > 0 && <div style={card}>
        <h2 style={{ fontSize: 15, margin: '0 0 6px' }}>Control de calidad <span style={{ fontSize: 12, fontWeight: 400, color: '#92400e' }}>· {nProb} por revisar{uSel ? '' : ' (todos los proyectos)'}</span></h2>
        {lista('Costos sin proveedor (sin RUT)', calidad.sinProv, a => a.comentario_det || a.comentario || 'sin glosa')}
        {lista('Asientos manuales (sin factura) aún sin asignar a subpartida', calidad.manuales, a => a.comentario_det || a.comentario || 'sin glosa')}
        {lista('Posibles duplicados (mismo proveedor, folio, cuenta y monto)', calidad.dup.flat(), a => `${a.doc_nombre || a.doc_rut} · ${a.doc_tipo} ${a.doc_folio}`)}
      </div>}
      {hayProyeccion && <div style={{ ...card, background: '#fff7ed' }}><p style={{ fontSize: 13, margin: 0 }}>⚠ {mes ? `Las remuneraciones de ${mes}` : `Las remuneraciones de ${[...mesesAbiertos].sort().join(', ')}`} son una <b>proyección de BUK</b>: las liquidaciones aún no están cerradas y los montos pueden cambiar hasta el cierre.</p></div>}
      {!uSel && <div style={card}>
        {cargando ? <p style={{ fontSize: 13, color: '#999' }}>Cargando…</p> : filas.length === 0 ? <p style={{ fontSize: 13 }}>Aún no hay datos. Sincroniza con Kame en «Conexión Kame» y marca las unidades activas.</p> :
          <div style={{ overflowX: 'auto' }}>
            {(() => {
              const R = filas.map(f => ({ f, r: resumen.get(f.u.id)! })).filter(x => x.r)
              const T = R.reduce((a, { r }) => ({ contrato: a.contrato + r.contrato, venta: a.venta + r.venta, real: a.real + r.real, realAcum: a.realAcum + r.realAcum, proy: a.proy + r.proy, cobrado: a.cobrado + r.cobrado }), { contrato: 0, venta: 0, real: 0, realAcum: 0, proy: 0, cobrado: 0 })
              const BarraPct = ({ pct, color, vacio }: { pct: number, color: string, vacio?: string }) => <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 150 }}><div style={{ flex: 1, height: 10, background: '#eaecf0', borderRadius: 99, overflow: 'hidden' }}><div style={{ width: Math.min(100, Math.max(0, pct)) + '%', height: '100%', background: color }} /></div><span style={{ fontSize: 12, width: 52, textAlign: 'right', color, fontVariantNumeric: 'tabular-nums' }}>{vacio || Math.round(pct) + '%'}</span></div>
              const cobBarra = (cob: number, con: number) => con > 0 ? <BarraPct pct={cob / con * 100} color="#1B4F9C" /> : <span style={{ color: '#98a2b3', fontSize: 12 }}>sin contrato</span>
              const costoBarra = (real: number, proy: number) => proy > 0 ? <BarraPct pct={real / proy * 100} color={colorAvance(real, proy)} /> : <span style={{ color: '#98a2b3', fontSize: 12 }}>{real > 0 ? 'sin presupuesto' : '—'}</span>
              const mg = (v: number, base: number) => <><div style={{ color: v < 0 ? '#b42318' : '#067647', fontWeight: 600 }}>{$(v)}</div><div style={{ fontSize: 11, color: '#667085' }}>{base ? (v / base * 100).toFixed(1) + '%' : '—'}</div></>
              const cab = (t: string, der = true) => <th style={{ ...th, textAlign: der ? 'right' : 'left' }}>{t}</th>
              return <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{cab('Proyecto', false)}{cab('Contrato')}{cab('Venta')}{cab('Costos reales (Kame + BUK)')}{cab('Margen real')}{cab('Costos proyectados')}{cab('Margen proyectado')}{cab('Cobrado vs contrato', false)}{cab('Costo real vs proyectado', false)}</tr></thead>
                <tbody>{R.map(({ f, r }) => <tr key={f.u.id} onClick={() => setProyecto(f.u.id)} style={{ cursor: 'pointer', background: f.u.id === proyecto ? '#eef4ff' : undefined }}>
                  <td style={td}>{f.u.nombre}</td><td style={der}>{r.contrato ? $(r.contrato) : '—'}</td><td style={der}>{$(r.venta)}</td>
                  <td style={der} title={`Kame $${$(r.kame)} + BUK $${$(r.buk)}`}>{$(r.real)}<div style={{ fontSize: 11, color: '#667085' }}>Kame {$(r.kame)} · BUK {$(r.buk)}</div></td>
                  <td style={der}>{mg(r.venta - r.real, r.venta)}</td><td style={der}>{r.proy ? $(r.proy) : '—'}</td><td style={der}>{r.contrato && r.proy ? mg(r.contrato - r.proy, r.contrato) : '—'}</td>
                  <td style={td}>{cobBarra(r.cobrado, r.contrato)}</td><td style={td}>{costoBarra(r.realAcum, r.proy)}</td></tr>)}
                  <tr><td style={{ ...td, fontWeight: 600 }}>Total</td><td style={{ ...der, fontWeight: 600 }}>{$(T.contrato)}</td><td style={{ ...der, fontWeight: 600 }}>{$(T.venta)}</td><td style={{ ...der, fontWeight: 600 }}>{$(T.real)}</td><td style={{ ...der, fontWeight: 600 }}>{mg(T.venta - T.real, T.venta)}</td><td style={{ ...der, fontWeight: 600 }}>{$(T.proy)}</td><td style={{ ...der, fontWeight: 600 }}>{T.contrato && T.proy ? mg(T.contrato - T.proy, T.contrato) : '—'}</td><td style={td}>{cobBarra(T.cobrado, T.contrato)}</td><td style={td}>{costoBarra(T.realAcum, T.proy)}</td></tr></tbody></table>
            })()}
            <p style={{ fontSize: 11, color: '#667085', margin: '8px 0 0', lineHeight: 1.5 }}><b>Costos reales</b> = costos de Kame (sin la cuenta de remuneraciones) + costo empresa de BUK. <b>Margen real</b> = venta − costos reales. <b>Costos proyectados</b> = presupuesto del proyecto (interno si existe, si no el del cliente). <b>Margen proyectado</b> = contrato − costos proyectados. <b>Cobrado</b> = facturas netas que el cliente ya pagó (las de EDP factorizados cuentan cuando marcas que el cliente pagó). Las barras son acumuladas al día; Venta, Costos y Margen real siguen el período elegido.</p>
          </div>}
      </div>}
      {uSel && <DetalleProyecto key={uSel.id} unidad={uSel} mes={mes} asiU={asi.filter(a => a.unidad_id === uSel.id)} remU={rem.filter(r => r.unidad_id === uSel.id)} />}
    </>
  )
}

// Dashboard de un proyecto: cuenta contable → subpartidas → proveedores → documentos, con asignación y reasignación de costos
function DetalleProyecto({ unidad, mes, asiU, remU }: { unidad: Unidad, mes: string, asiU: any[], remU: any[] }) {
  const I = useIngresos(unidad.id)
  const [partidas, setPartidas] = useState<any[]>([]); const [items, setItems] = useState<any[]>([]); const [intItems, setIntItems] = useState<any[]>([]); const [asigs, setAsigs] = useState<any[]>([]); const [cuentas, setCuentas] = useState<Record<string, string>>({}); const [mapaGrupo, setMapaGrupo] = useState<Record<string, string>>({})
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({}); const [sel, setSel] = useState<Record<string, string>>({}); const [monto, setMonto] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState(''); const [ocupado, setOcupado] = useState(false)
  const [docVer, setDocVer] = useState<any>(null)
  const [histProv, setHistProv] = useState<any>(null)
  useEffect(() => {
    setHistProv(null); const rut = docVer?.doc_rut; if (!rut) return; let vivo = true
    ;(async () => {
      const { data: ls } = await supabase.from('fin_asientos').select('kame_id,cuenta,debe,haber,doc_tipo,doc_folio,fecha,unidad_id').eq('doc_rut', rut).like('cuenta', '4.%').limit(3000)
      const lineas = ls || []; const ids = lineas.map(l => Number(l.kame_id)); const asg: any[] = []
      for (let i = 0; i < ids.length; i += 150) { const { data } = await supabase.from('fin_asignaciones').select('kame_id,monto,partida:fin_partidas(nombre)').in('kame_id', ids.slice(i, i + 150)); asg.push(...(data || [])) }
      if (!vivo) return
      const docs = new Set(lineas.map(l => `${l.doc_tipo}|${l.doc_folio}`)); const porCuenta: Record<string, number> = {}; const porSub: Record<string, number> = {}
      lineas.forEach(l => { porCuenta[l.cuenta] = (porCuenta[l.cuenta] || 0) + Number(l.debe) - Number(l.haber) })
      asg.forEach((x: any) => { const n = x.partida?.nombre || '?'; porSub[n] = (porSub[n] || 0) + Number(x.monto) })
      const fechas = lineas.map(l => String(l.fecha).slice(0, 10)).sort()
      setHistProv({ docs: docs.size, total: lineas.reduce((t, l) => t + Number(l.debe) - Number(l.haber), 0), desde: fechas[0], hasta: fechas[fechas.length - 1], porCuenta: Object.entries(porCuenta).sort((x, y) => y[1] - x[1]), porSub: Object.entries(porSub).sort((x, y) => y[1] - x[1]) })
    })()
    return () => { vivo = false }
  }, [docVer])
  const [reglas, setReglas] = useState<Record<string, string>>({}); const [recordar, setRecordar] = useState<Record<string, boolean>>({})
  const [hist, setHist] = useState<Record<string, { catalogo_id: string, veces: number }[]>>({})
  const [catAll, setCatAll] = useState<any[]>([])
  const [notas, setNotas] = useState<Record<string, string>>({}); const [notaEdit, setNotaEdit] = useState('')

  const cargar = useCallback(async () => {
    const [p, v, k, r, h, cg, nt] = await Promise.all([
      supabase.from('fin_partidas').select('*, catalogo:fin_catalogo_partidas(nombre,cuenta,fuente)').eq('unidad_id', unidad.id).order('orden'),
      supabase.from('fin_versiones').select('id').eq('unidad_id', unidad.id),
      cargarCuentas(),
      supabase.from('fin_reglas_proveedor').select('clave,catalogo_id'),
      supabase.from('fin_historial_proveedor').select('clave,catalogo_id,veces').limit(20000),
      supabase.from('fin_catalogo_partidas').select('id,nombre,cuenta,fuente'),
      supabase.from('fin_proveedor_notas').select('clave,nota'),
    ])
    setCatAll(cg.data || []); setNotas(Object.fromEntries((nt.data || []).map((x: any) => [x.clave, x.nota])))
    const hh: Record<string, { catalogo_id: string, veces: number }[]> = {}; (h.data || []).forEach((x: any) => { (hh[x.clave] = hh[x.clave] || []).push({ catalogo_id: x.catalogo_id, veces: x.veces }) }); Object.values(hh).forEach(l => l.sort((a, b) => b.veces - a.veces)); setHist(hh)
    setReglas(Object.fromEntries((r.data || []).map((x: any) => [x.clave, x.catalogo_id])))
    const ps = p.data || []; setPartidas(ps); setCuentas(k.nombres); setMapaGrupo(k.mapa)
    const vids = (v.data || []).map(x => x.id)
    if (vids.length) { const { data } = await supabase.from('fin_version_items').select('version_id,partida_id,mes,delta').in('version_id', vids).limit(20000); setItems(data || []) } else setItems([])
    const pids = ps.map(x => x.id)
    if (pids.length) { const { data } = await supabase.from('fin_ppto_interno').select('partida_id,mes,monto,version_id').in('partida_id', pids).limit(20000); setIntItems(data || []) } else setIntItems([])
    if (pids.length) { const { data } = await supabase.from('fin_asignaciones').select('*').in('partida_id', pids).limit(20000); setAsigs(data || []) } else setAsigs([])
  }, [unidad.id])
  useEffect(() => { cargar() }, [cargar])

  const inMes = (f: string) => !mes || String(f).slice(0, 7) === mes
  const grupoDe = (c: string) => mapaGrupo[c] || c
  const monto$ = (a: any) => Number(a.debe) - Number(a.haber)
  const costos = useMemo(() => asiU.filter(a => a.cuenta.startsWith('4.') && !a.cuenta.startsWith(CUENTA_REM)), [asiU])
  const asiMap = useMemo(() => new Map(asiU.map(a => [Number(a.kame_id), a])), [asiU])
  const porKame = useMemo(() => { const m = new Map<number, any[]>(); asigs.forEach(x => { const k = Number(x.kame_id); m.set(k, [...(m.get(k) || []), x]) }); return m }, [asigs])
  const pendiente = (a: any) => monto$(a) - (porKame.get(Number(a.kame_id)) || []).reduce((t, x) => t + Number(x.monto), 0)

  const esClave = (p: any) => items.some(i => i.partida_id === p.id && Number(i.delta) !== 0)   // con presupuesto = se vigila; sin presupuesto = solo costo
  const pptoCliDe = (p: any) => items.filter(i => i.partida_id === p.id && (!mes || i.mes === mes)).reduce((t, i) => t + Number(i.delta), 0)
  // Presupuesto interno por subpartida y mes. Subpartida sin interno = se usa el del cliente.
  const intEf = useMemo(() => internoEfectivo(intItems, items), [intItems, items])
  const hayInterno = intEf.length > 0
  const tieneInt = (p: any) => intEf.some(i => i.partida_id === p.id)
  const pptoDe = (p: any) => tieneInt(p) ? intEf.filter(i => i.partida_id === p.id && (!mes || i.mes === mes)).reduce((t, i) => t + i.monto, 0) : pptoCliDe(p)
  const asigDe = (p: any) => asigs.filter(x => x.partida_id === p.id && asiMap.has(Number(x.kame_id)) && inMes(asiMap.get(Number(x.kame_id)).fecha))
  const realDe = (p: any) => p.catalogo?.fuente === 'remuneraciones' ? remU.filter(r => !mes || r.periodo === mes).reduce((t, r) => t + Number(r.costo_empresa), 0) : asigDe(p).reduce((t, x) => t + Number(x.monto), 0)

  // Cuentas del proyecto: las de sus subpartidas + todas las que tengan costo en Kame
  const codigos = useMemo(() => { const s = new Set<string>(); partidas.forEach(p => { if (p.catalogo?.fuente !== 'remuneraciones' && p.catalogo?.cuenta) s.add(p.catalogo.cuenta) }); costos.forEach(a => s.add(grupoDe(a.cuenta))); return [...s].sort() }, [partidas, costos, mapaGrupo])
  const partRem = partidas.find(p => p.catalogo?.fuente === 'remuneraciones')
  const hayRem = !!partRem || remU.length > 0

  const grupos = codigos.map(c => {
    const ps = partidas.filter(p => p.catalogo?.cuenta === c && p.catalogo?.fuente !== 'remuneraciones')
    const lineas = costos.filter(a => grupoDe(a.cuenta) === c && inMes(a.fecha))
    const real = lineas.reduce((t, a) => t + monto$(a), 0)
    const ppto = ps.reduce((t, p) => t + pptoDe(p), 0); const pcli = ps.reduce((t, p) => t + pptoCliDe(p), 0)
    const pend = lineas.filter(a => Math.abs(pendiente(a)) > 0.5)
    const realClave = ps.filter(p => esClave(p)).reduce((t, p) => t + realDe(p), 0); const realOtras = ps.filter(p => !esClave(p)).reduce((t, p) => t + realDe(p), 0)
    return { c, ps, lineas, real, ppto, pcli, realClave, realOtras, pend, pendTotal: pend.reduce((t, a) => t + pendiente(a), 0) }
  }).filter(g => g.real || g.ppto || g.pcli || g.ps.length)
  const remReal = hayRem ? remU.filter(r => !mes || r.periodo === mes).reduce((t, r) => t + Number(r.costo_empresa), 0) : 0
  const remPpto = partRem ? pptoDe(partRem) : 0; const remPcli = partRem ? pptoCliDe(partRem) : 0
  const pptoTot = grupos.reduce((t, g) => t + g.ppto, 0) + remPpto
  const pcliTot = grupos.reduce((t, g) => t + g.pcli, 0) + remPcli
  const remClave = !!partRem && esClave(partRem)
  const realClaveTot = grupos.reduce((t, g) => t + g.realClave, 0) + (remClave ? remReal : 0)
  const otrosTot = grupos.reduce((t, g) => t + g.realOtras, 0) + (partRem && !remClave ? remReal : 0)
  const realTot = grupos.reduce((t, g) => t + g.real, 0) + remReal
  const pendTot = grupos.reduce((t, g) => t + g.pendTotal, 0)
  const ventas = asiU.filter(a => a.cuenta.startsWith('3.') && inMes(a.fecha)).reduce((t, a) => t + Number(a.haber) - Number(a.debe), 0)
  const contrato = I.contratado

  const toggle = (k: string) => setAbiertos(a => ({ ...a, [k]: !a[k] }))
  const nombreDoc = (a: any) => (a.doc_tipo ? `${a.doc_tipo} ${a.doc_folio || ''}` : (a.comentario_det || a.comentario || 'Asiento manual')) + (grupoDe(a.cuenta) !== a.cuenta ? ` · Kame: ${cuentas[a.cuenta] || a.cuenta}` : '')
  const claveProv = (a: any) => a.doc_rut || a.doc_nombre || '(sin proveedor)'
  const nombreProv = (a: any) => a.doc_nombre || a.doc_rut || 'Sin proveedor (asiento manual)'

  // ---- operaciones (todas pasan por fin_asignaciones, única por línea y subpartida: no se duplica) ----
  const guardar = async (rows: { kame_id: number, partida_id: string, monto: number }[]) => {
    const { error } = await supabase.from('fin_asignaciones').upsert(rows, { onConflict: 'kame_id,partida_id' })
    if (error) setMsg('No se pudo guardar: ' + error.message)
  }
  const asignar = async (a: any, partidaId: string, montoTxt: string) => {
    if (!partidaId) { setMsg('Elige la subpartida.'); return }
    const pend = pendiente(a); const m = montoTxt === '' ? pend : Number(montoTxt)
    if (!m || isNaN(m) || Math.sign(m) !== Math.sign(pend) || Math.abs(m) > Math.abs(pend) + 0.5) { setMsg(`El monto debe ser del mismo signo y no superar lo pendiente (${$(pend)}).`); return }
    setOcupado(true); const ex = (porKame.get(Number(a.kame_id)) || []).find(x => x.partida_id === partidaId)
    await guardar([{ kame_id: Number(a.kame_id), partida_id: partidaId, monto: (ex ? Number(ex.monto) : 0) + m }]); setMsg(''); await cargar(); setOcupado(false)
  }
  const asignarTodos = async (lineas: any[], partidaId: string) => {
    if (!partidaId) { setMsg('Elige la subpartida.'); return }
    setOcupado(true)
    const rows = lineas.map(a => { const ex = (porKame.get(Number(a.kame_id)) || []).find(x => x.partida_id === partidaId); return { kame_id: Number(a.kame_id), partida_id: partidaId, monto: (ex ? Number(ex.monto) : 0) + pendiente(a) } })
    await guardar(rows); setMsg(`${rows.length} movimiento(s) asignados.`); await cargar(); setOcupado(false)
  }
  // Reglas por proveedor: «este proveedor siempre va a esta subpartida» (vale para todos los proyectos que la tengan)
  const partidaRegla = (clave: string, ps: any[]) => ps.find(p => p.catalogo_id && p.catalogo_id === reglas[clave])
  const asignarProv = async (clave: string, nombre: string, lineas: any[], partidaId: string, guardarRegla: boolean) => {
    if (!partidaId) { setMsg('Elige la subpartida.'); return }
    await asignarTodos(lineas, partidaId)
    const cat = partidas.find(p => p.id === partidaId)?.catalogo_id
    if (guardarRegla && cat) { await supabase.from('fin_reglas_proveedor').upsert({ clave, proveedor: nombre, catalogo_id: cat }); setMsg(`Asignados. Regla guardada: «${nombre}» irá siempre a esa subpartida.`); await cargar() }
  }
  const quitarRegla = async (clave: string) => { await supabase.from('fin_reglas_proveedor').delete().eq('clave', clave); setMsg('Regla quitada.'); await cargar() }
  const aplicarReglas = async (pend: any[], ps: any[]) => {
    const rows: { kame_id: number, partida_id: string, monto: number }[] = []
    pend.forEach(a => { const p = partidaRegla(claveProv(a), ps); if (p) rows.push({ kame_id: Number(a.kame_id), partida_id: p.id, monto: ((porKame.get(Number(a.kame_id)) || []).find(x => x.partida_id === p.id)?.monto ? Number((porKame.get(Number(a.kame_id)) || []).find(x => x.partida_id === p.id)!.monto) : 0) + pendiente(a) }) })
    if (!rows.length) { setMsg('Ningún proveedor pendiente tiene regla con una subpartida de este proyecto.'); return }
    setOcupado(true); await guardar(rows); setMsg(`${rows.length} movimiento(s) asignados por regla de proveedor.`); await cargar(); setOcupado(false)
  }
  // Sugerencia por historial: la subpartida a la que más veces se ha mandado este proveedor (en cualquier proyecto), si este proyecto la tiene en la cuenta.
  const sugerida = (clave: string, ps: any[]) => { for (const h of hist[clave] || []) { const p = ps.find(q => q.catalogo_id === h.catalogo_id); if (p) return { p, veces: h.veces } } return null }
  // Movimientos pendientes con regla de proveedor cuya subpartida el proyecto aún no tiene (en esa cuenta): se pueden agregar y aplicar de una vez.
  const faltantes = () => {
    const porCat = new Map<string, { cat: any, lineas: any[] }>()
    grupos.forEach(g => g.pend.forEach(a => {
      if (partidaRegla(claveProv(a), g.ps)) return
      const cid = reglas[claveProv(a)]; const cat = cid && catAll.find(x => x.id === cid)
      if (!cat || cat.fuente === 'remuneraciones' || cat.cuenta !== g.c) return
      const o = porCat.get(cid) || { cat, lineas: [] as any[] }; o.lineas.push(a); porCat.set(cid, o)
    }))
    return [...porCat.values()]
  }
  const aplicarReglasTodas = async (agregar: boolean) => {
    const rows: { kame_id: number, partida_id: string, monto: number }[] = []
    grupos.forEach(g => g.pend.forEach(a => { const p = partidaRegla(claveProv(a), g.ps); if (p) { const ex = (porKame.get(Number(a.kame_id)) || []).find(x => x.partida_id === p.id); rows.push({ kame_id: Number(a.kame_id), partida_id: p.id, monto: (ex ? Number(ex.monto) : 0) + pendiente(a) }) } }))
    setOcupado(true)
    let nuevas = 0
    if (agregar) {
      const f = faltantes()
      if (f.length) {
        const { data, error } = await supabase.from('fin_partidas').insert(f.map((x, i) => ({ unidad_id: unidad.id, nombre: x.cat.nombre, catalogo_id: x.cat.id, fuente: 'manual', orden: partidas.length + i }))).select('id,catalogo_id')
        if (error || !data) { setMsg('No se pudieron agregar las subpartidas: ' + (error?.message || '')); setOcupado(false); return }
        nuevas = data.length
        data.forEach((np: any) => (f.find(x => x.cat.id === np.catalogo_id)?.lineas || []).forEach(a => rows.push({ kame_id: Number(a.kame_id), partida_id: np.id, monto: pendiente(a) })))
      }
    }
    if (!rows.length) { setMsg('Ningún proveedor pendiente tiene regla con una subpartida de este proyecto.'); setOcupado(false); return }
    await guardar(rows); setMsg(`${rows.length} movimiento(s) asignados por regla de proveedor${nuevas ? ` (se agregaron ${nuevas} subpartida(s) al proyecto, sin presupuesto: quedan como «solo costo»)` : ''}.`); await cargar(); setOcupado(false)
  }
  const reasignar = async (x: any, nuevo: string) => {
    if (!nuevo || nuevo === x.partida_id) return
    setOcupado(true)
    const destino = (porKame.get(Number(x.kame_id)) || []).find(y => y.partida_id === nuevo)
    if (destino) { await supabase.from('fin_asignaciones').update({ monto: Number(destino.monto) + Number(x.monto) }).eq('id', destino.id); await supabase.from('fin_asignaciones').delete().eq('id', x.id) }
    else await supabase.from('fin_asignaciones').update({ partida_id: nuevo }).eq('id', x.id)
    setMsg('Asignación cambiada.'); await cargar(); setOcupado(false)
  }
  const quitar = async (x: any) => { setOcupado(true); await supabase.from('fin_asignaciones').delete().eq('id', x.id); setMsg('Asignación quitada: el costo vuelve a «por asignar».'); await cargar(); setOcupado(false) }

  // ---- piezas de dibujo ----
  const Fila = ({ nivel, k, nombre, real, ppto, pcli, extra, fuerte, barReal }: { nivel: number, k?: string, nombre: React.ReactNode, real: number, ppto: number | null, pcli?: number | null, extra?: React.ReactNode, fuerte?: boolean, barReal?: number }) => (
    <div onClick={k ? () => toggle(k) : undefined} style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, alignItems: 'center', padding: '6px 8px', paddingLeft: 8 + nivel * 22, borderBottom: '1px solid #f2f4f7', cursor: k ? 'pointer' : 'default', background: fuerte ? '#f2f4f7' : undefined, fontWeight: fuerte ? 600 : 400, fontSize: 13 }}>
      <div>{k && <span style={{ color: '#98a2b3' }}>{abiertos[k] ? '▾' : '▸'} </span>}{nombre}{extra}</div>
      {ppto == null ? <div /> : <Barra real={barReal ?? real} ppto={ppto} />}
      <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{$(real)}</div>
      <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#667085' }}>{ppto == null ? '' : $(ppto)}</div>
      <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#98a2b3' }}>{pcli == null ? '' : $(pcli)}</div>
    </div>
  )
  const guardarNota = async (a: any) => {
    const clave = claveProv(a); const texto = notaEdit.trim()
    const { error } = texto ? await supabase.from('fin_proveedor_notas').upsert({ clave, proveedor: nombreProv(a), nota: texto, actualizado_en: new Date().toISOString() }) : await supabase.from('fin_proveedor_notas').delete().eq('clave', clave)
    if (error) { setMsg('No se pudo guardar la nota: ' + error.message); return }
    setNotas(n => { const m = { ...n }; if (texto) m[clave] = texto; else delete m[clave]; return m }); setMsg(texto ? 'Nota del proveedor guardada.' : 'Nota del proveedor borrada.')
  }
  useEffect(() => { setNotaEdit(docVer ? (notas[claveProv(docVer)] || '') : '') }, [docVer]) // eslint-disable-line react-hooks/exhaustive-deps
  const chipNota = (k: string, doc: any) => k === '(sin proveedor)' ? null : <span onClick={e => { e.stopPropagation(); setDocVer(doc) }} title={notas[k] ? notas[k] : 'Agregar una nota sobre este proveedor (quién es, qué vende)'} style={{ cursor: 'pointer', fontSize: 11, marginLeft: 6, color: notas[k] ? '#475467' : '#98a2b3', fontStyle: notas[k] ? 'italic' : undefined }}>{notas[k] ? '📝 ' + (notas[k].length > 60 ? notas[k].slice(0, 60) + '…' : notas[k]) : '✎ nota'}</span>
  const grupoProv = (rows: any[]) => { const m: Record<string, { n: string, rows: any[] }> = {}; rows.forEach(a => { const k = claveProv(a.a || a); m[k] = m[k] || { n: nombreProv(a.a || a), rows: [] }; m[k].rows.push(a) }); return Object.entries(m) }

  return (
    <div style={card}>
      <h2 style={{ fontSize: 17, margin: '0 0 4px' }}>{unidad.nombre}</h2>
      {docVer && (() => {
        const a = docVer; const mismo = (x: any) => a.doc_tipo ? (x.doc_tipo === a.doc_tipo && String(x.doc_folio) === String(a.doc_folio) && (x.doc_rut || '') === (a.doc_rut || '')) : Number(x.kame_id) === Number(a.kame_id)
        const lineas = asiU.filter(mismo).sort((x, y) => String(x.cuenta).localeCompare(String(y.cuenta)))
        const total = lineas.reduce((t, x) => t + (x.cuenta.startsWith('4.') ? monto$(x) : 0), 0)
        const fila = (l: string, v: React.ReactNode) => <div style={{ display: 'flex', gap: 8, padding: '3px 0', fontSize: 13 }}><span style={{ width: 130, color: '#667085', flexShrink: 0 }}>{l}</span><span style={{ flex: 1 }}>{v}</span></div>
        return <div onClick={() => setDocVer(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(16,24,40,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, padding: 18, width: 560, maxWidth: '100%', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 12px 40px rgba(0,0,0,.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: 8 }}>
              <h3 style={{ fontSize: 16, margin: 0 }}>{a.doc_tipo ? `${a.doc_tipo} ${a.doc_folio || ''}` : 'Asiento sin documento'}</h3>
              <button onClick={() => setDocVer(null)} style={{ ...btn(false), padding: '2px 10px' }}>Cerrar</button></div>
            {fila('Proveedor', <b>{a.doc_nombre || '—'}</b>)}
            {fila('RUT', a.doc_rut || '—')}
            {(a.doc_rut || a.doc_nombre) && <div style={{ margin: '6px 0 8px', padding: 8, background: '#f9fafb', borderRadius: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#344054', marginBottom: 4 }}>Nota sobre este proveedor <span style={{ fontWeight: 400, color: '#667085' }}>(quién es, qué vende; se ve en todos los proyectos)</span></div>
              <textarea value={notaEdit} onChange={e => setNotaEdit(e.target.value)} rows={3} placeholder="Ej. Ferretería industrial de Antofagasta; vende pernos y soldadura." style={{ ...inp, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' }} />
              <div style={{ marginTop: 4, display: 'flex', gap: 8, alignItems: 'center' }}><button onClick={() => guardarNota(a)} disabled={notaEdit.trim() === (notas[claveProv(a)] || '')} style={{ ...btn(true, notaEdit.trim() === (notas[claveProv(a)] || '')), padding: '3px 10px', fontSize: 12 }}>Guardar nota</button>{notas[claveProv(a)] && <span style={{ fontSize: 11, color: '#067647' }}>Guardada</span>}</div>
            </div>}
            {fila('Fecha', fechaCL(String(a.fecha).slice(0, 10)))}
            {fila('Comprobante Kame', `${a.tipo_comprobante || '—'} ${a.folio_comprobante || ''}`)}
            {fila('Glosa', a.comentario_det || a.comentario || '(sin glosa)')}
            {a.comentario_det && a.comentario && a.comentario !== a.comentario_det && fila('Glosa general', a.comentario)}
            <div style={{ fontSize: 12, fontWeight: 600, color: '#344054', margin: '10px 0 4px' }}>Cómo quedó registrada en este proyecto</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th}>Cuenta Kame</th><th style={th}>Subpartida asignada</th><th style={{ ...th, textAlign: 'right' }}>Monto neto</th></tr></thead>
              <tbody>{lineas.map(l => { const as = (porKame.get(Number(l.kame_id)) || []).map(x => partidas.find(p => p.id === x.partida_id)?.nombre).filter(Boolean)
                const pend = l.cuenta.startsWith('4.') ? pendiente(l) : 0
                return <tr key={l.kame_id}><td style={td}>{l.cuenta} {cuentas[l.cuenta] || l.nombre_cuenta || ''}</td><td style={td}>{l.cuenta.startsWith('4.') ? (as.length ? as.join(', ') : <span style={{ color: '#92400e' }}>Por asignar</span>) : 'Ingreso'}{Math.abs(pend) > 0.5 && as.length ? <span style={{ color: '#92400e' }}> (queda ${$(pend)} por asignar)</span> : null}</td><td style={der}>{$(l.cuenta.startsWith('4.') ? monto$(l) : Number(l.haber) - Number(l.debe))}</td></tr> })}
                {lineas.filter(l => l.cuenta.startsWith('4.')).length > 1 && <tr><td style={{ ...td, fontWeight: 600 }} colSpan={2}>Total costo</td><td style={{ ...der, fontWeight: 600 }}>{$(total)}</td></tr>}</tbody></table>
            {a.doc_rut && <>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#344054', margin: '12px 0 4px' }}>Qué le hemos comprado a este proveedor (todos los proyectos)</div>
              {!histProv ? <p style={{ fontSize: 12, color: '#667085', margin: 0 }}>Buscando…</p> : histProv.docs === 0 ? <p style={{ fontSize: 12, color: '#667085', margin: 0 }}>Sin otros movimientos de costo.</p> : <div style={{ fontSize: 13, lineHeight: 1.6 }}>
                <div>{histProv.docs} documento(s) · ${$(histProv.total)} neto · de {fechaCL(histProv.desde)} a {fechaCL(histProv.hasta)}</div>
                <div><b>Por cuenta de Kame:</b> {histProv.porCuenta.slice(0, 6).map(([c, m]: any) => `${cuentas[c] || c} $${$(m)}`).join(' · ')}</div>
                {histProv.porSub.length > 0 && <div><b>Subpartidas donde ya se asignó:</b> {histProv.porSub.slice(0, 6).map(([n, m]: any) => `${n} $${$(m)}`).join(' · ')}</div>}
              </div>}
            </>}
            <p style={{ fontSize: 11, color: '#667085', margin: '10px 0 0' }}>El libro diario de Kame no incluye el PDF de la factura; con el folio y el RUT puedes buscarla en Kame.</p>
          </div></div>
      })()}

      <p style={{ fontSize: 12, color: '#667085', margin: '0 0 12px' }}>{mes ? `Mes ${mes}: presupuesto del mes vs costo del mes.` : 'Acumulado: presupuesto total vs costo a la fecha.'} Montos netos.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10, marginBottom: 14 }}>
        <Tarjeta t="Contrato vigente" v={'$' + $(contrato)} s={contrato > 0 ? `${I.contratos.length} contrato(s) y adicionales` : 'Regístralo en Ingresos'} />
        <Tarjeta t="Facturado (Kame)" v={'$' + $(ventas)} s={contrato > 0 ? Math.round(ventas / contrato * 100) + '% del contrato' : ''} color={'#f79009'} />
        <Tarjeta t={hayInterno ? 'Presupuesto interno' : 'Presupuesto de costos'} v={'$' + $(pptoTot)} s={contrato > 0 && pptoTot > 0 ? 'Margen presup. ' + ((contrato - pptoTot) / contrato * 100).toFixed(1) + '%' : ''} />
        <Tarjeta t="Costo real" v={'$' + $(realTot)} s={pptoTot > 0 ? Math.round(realTot / pptoTot * 100) + '% del presupuesto' + (hayInterno ? ' interno' : '') : ''} />
        <Tarjeta t="Margen a la fecha" v={'$' + $(ventas - realTot)} s={ventas > 0 ? ((ventas - realTot) / ventas * 100).toFixed(1) + '% de lo facturado' : ''} color={ventas - realTot < 0 ? '#b42318' : undefined} />
      </div>

      <h3 style={{ fontSize: 14, margin: '4px 0 6px' }}>Contratos</h3>
      {I.contratos.length === 0 ? <p style={{ fontSize: 12, color: '#667085', margin: '0 0 12px' }}>Aún no hay contrato registrado: ingrésalo en la pestaña Ingresos.</p> :
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 14 }}><tbody>
          {I.contratos.map(c => <tr key={c.id}><td style={td}>{c.tipo === 'original' ? 'Contrato original' : 'Adicional'}{c.descripcion && c.tipo === 'adicional' ? ` · ${c.descripcion}` : ''}{c.orden_compra ? ` · OC ${c.orden_compra}` : ''}</td><td style={der}>{$(Number(c.monto))}</td></tr>)}
          <tr><td style={{ ...td, fontWeight: 600 }}>Total contrato vigente</td><td style={{ ...der, fontWeight: 600 }}>{$(contrato)}</td></tr></tbody></table>}

      <h3 style={{ fontSize: 14, margin: '4px 0 6px' }}>Ingresos <span style={{ fontWeight: 400, fontSize: 12, color: '#667085' }}>(acumulado, desde los EDP y las ventas reales de Kame)</span></h3>
      {I.edps.length === 0 && I.docs.length === 0 ? <p style={{ fontSize: 12, color: '#667085', margin: '0 0 12px' }}>Aún no hay EDP ni ventas en Kame para este proyecto.</p> :
        <div style={{ overflowX: 'auto', marginBottom: 14 }}><table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th}>EDP</th><th style={th}>Estado</th><th style={{ ...th, textAlign: 'right' }}>Valor neto</th><th style={{ ...th, textAlign: 'right' }}>Facturado (Kame)</th><th style={{ ...th, textAlign: 'right' }}>Por facturar</th></tr></thead>
          <tbody>{I.edps.map(x => { const fac = I.facturadoDe(x.id); const dif = Number(x.monto) - fac; const docsX = I.docs.filter(d => d.edp_id === x.id); const k = 'edp:' + x.id
            return [<tr key={x.id} onClick={() => docsX.length && toggle(k)} style={{ cursor: docsX.length ? 'pointer' : 'default' }}><td style={td}>{docsX.length > 0 && <span style={{ color: '#98a2b3' }}>{abiertos[k] ? '▾' : '▸'} </span>}N°{x.numero}{x.descripcion ? ` · ${x.descripcion}` : ''}{x.avance_pct != null ? <span style={{ color: '#98a2b3' }}> · {Number(x.avance_pct)}% avance</span> : null}</td>
              <td style={td}><span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 99, background: x.estado === 'aprobado' ? '#d1fae5' : '#fef3c7', color: x.estado === 'aprobado' ? '#065f46' : '#92400e' }}>{x.estado === 'aprobado' ? 'Aprobado' : 'Presentado'}</span></td><td style={der}>{$(Number(x.monto))}</td><td style={der}>{fac ? $(fac) : '—'}</td><td style={der}>{Math.abs(dif) < 1 ? <span style={{ color: '#067647' }}>Facturado</span> : $(dif)}</td></tr>,
              ...(abiertos[k] ? docsX.map(d => <tr key={x.id + d.key} style={{ background: '#fafafa' }}><td style={{ ...td, fontSize: 12, paddingLeft: 24 }} colSpan={3}>{d.tipo ? `${d.tipo} ${d.folio || ''}` : 'Asiento sin documento'} · {fechaCL(d.fecha)} · {d.nombre || ''}</td><td style={{ ...der, fontSize: 12 }}>{$(d.monto)}</td><td style={td} /></tr>) : [])] })}
            {I.sinEdp.length > 0 && <tr><td style={{ ...td, color: '#92400e' }}>Ventas de Kame sin EDP ({I.sinEdp.length} doc.)</td><td style={td} /><td style={der} /><td style={{ ...der, color: '#92400e' }}>{$(I.sinEdp.reduce((t, d) => t + d.monto, 0))}</td><td style={td} /></tr>}
            <tr><td style={{ ...td, fontWeight: 600 }}>Total</td><td style={td} /><td style={{ ...der, fontWeight: 600 }}>{$(I.edpTot)}</td><td style={{ ...der, fontWeight: 600 }}>{$(I.facturadoTot)}</td><td style={{ ...der, fontWeight: 600 }}>{$(I.porFacturar + I.porAprobar)}</td></tr></tbody></table>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', fontSize: 12, color: '#475467', marginTop: 6 }}>
            <span>EDP aprobados por facturar: <b>${$(I.porFacturar)}</b></span><span>EDP por aprobar: <b>${$(I.porAprobar)}</b></span>
            <span>Contrato aún sin EDP: <b style={{ color: I.sinPresentar < 0 ? '#b42318' : undefined }}>${$(I.sinPresentar)}</b></span>
          </div></div>}

      <h3 style={{ fontSize: 14, margin: '4px 0 6px' }}>Costos: presupuesto vs real</h3>
      {(() => { const n = grupos.reduce((t, g) => t + g.pend.filter(a => partidaRegla(claveProv(a), g.ps)).length, 0); const f = faltantes(); const m = f.reduce((t, x) => t + x.lineas.length, 0)
        if (!n && !m) return null
        return <div style={{ margin: '0 0 8px', fontSize: 12, color: '#475467', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {n > 0 && <span>{n} movimiento(s) pendientes ya tienen regla de proveedor. <button disabled={ocupado} onClick={() => aplicarReglasTodas(false)} style={{ ...btn(true, ocupado), padding: '3px 10px', fontSize: 12, marginLeft: 6 }}>Aplicar reglas en todas las cuentas ({n})</button></span>}
          {m > 0 && <span>{m} movimiento(s) más tienen regla, pero este proyecto no tiene la subpartida ({f.map(x => x.cat.nombre).join(', ')}). <button disabled={ocupado} onClick={() => aplicarReglasTodas(true)} style={{ ...btn(n === 0, ocupado), padding: '3px 10px', fontSize: 12, marginLeft: 6 }}>Agregar {f.length} subpartida(s) y aplicar todo ({n + m})</button></span>}
        </div> })()}
      {msg && <p style={{ fontSize: 12, margin: '0 0 8px', color: /^(No|El|Elige)/.test(msg) ? '#b42318' : '#067647' }}>{msg}</p>}
      {partidas.length === 0 && <p style={{ fontSize: 12, color: '#667085', margin: '0 0 8px' }}>Este proyecto aún no tiene subpartidas ni presupuesto: defínelos en la pestaña Presupuesto. Mientras tanto ves el costo por cuenta contable.</p>}

      <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '4px 8px', fontSize: 11, color: '#667085', fontWeight: 600, borderBottom: '1px solid #eaecf0' }}><div>Cuenta / subpartida</div><div>Avance</div><div style={{ textAlign: 'right' }}>Real</div><div style={{ textAlign: 'right' }}>{hayInterno ? 'Ppto. interno' : 'Presupuesto'}</div><div style={{ textAlign: 'right' }}>{hayInterno ? 'Ppto. cliente' : ''}</div></div>
      <div style={{ opacity: ocupado ? 0.6 : 1 }}>
        {grupos.map(g => <div key={g.c}>
          <Fila nivel={0} k={'c:' + g.c} fuerte nombre={<>{g.c} · {nomCuenta(cuentas, g.c)}</>} extra={<>{g.realOtras > 0.5 && <span style={{ color: '#667085', fontWeight: 400, fontSize: 12 }}> · incluye ${$(g.realOtras)} solo costo</span>}{g.pend.length > 0 && <span style={{ color: '#92400e', fontWeight: 400, fontSize: 12 }}> · {g.pend.length} por asignar</span>}</>} real={g.real} ppto={g.ppto} pcli={hayInterno ? g.pcli : null} barReal={g.realClave} />
          {abiertos['c:' + g.c] && <>
            {[...g.ps].sort((a, b) => Number(!esClave(a)) - Number(!esClave(b))).map(p => {
              const dp = asigDe(p); const pk = 'p:' + p.id; const clave = esClave(p)
              return <div key={p.id}>
                <Fila nivel={1} k={pk} nombre={clave ? p.nombre : <span style={{ color: '#667085' }}>{p.nombre} <span style={{ fontSize: 11, background: '#f2f4f7', borderRadius: 99, padding: '1px 7px' }}>solo costo</span></span>} real={realDe(p)} ppto={clave ? pptoDe(p) : null} extra={<span style={{ color: '#98a2b3' }}> · {dp.length} mov.</span>} />
                {abiertos[pk] && grupoProv(dp.map(x => ({ x, a: asiMap.get(Number(x.kame_id)) }))).map(([k, pv]) => {
                  const vk = pk + '|' + k
                  return <div key={vk}>
                    <Fila nivel={2} k={vk} nombre={<>{pv.n}{chipNota(k, pv.rows[0].a)}</>} real={pv.rows.reduce((t: number, r: any) => t + Number(r.x.monto), 0)} ppto={null} extra={<span style={{ color: '#98a2b3' }}> · {pv.rows.length} doc.</span>} />
                    {abiertos[vk] && pv.rows.sort((r: any, s: any) => String(r.a.fecha).localeCompare(String(s.a.fecha))).map((r: any) => <div key={r.x.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 8px', paddingLeft: 8 + 3 * 22, fontSize: 12, color: '#475467', borderBottom: '1px solid #f9fafb' }}>
                      <span style={{ width: 80 }}>{String(r.a.fecha).slice(0, 10)}</span><span style={{ flex: 1 }}><span onClick={() => setDocVer(r.a)} style={{ cursor: 'pointer', textDecoration: 'underline dotted' }} title="Ver el detalle de este documento">{nombreDoc(r.a)}</span>{(r.a.comentario_det || r.a.comentario) && <span style={{ color: '#98a2b3' }}> · {String(r.a.comentario_det || r.a.comentario).slice(0, 70)}</span>}</span><span style={{ width: 100, textAlign: 'right' }}>{$(Number(r.x.monto))}</span>
                      <select value="" onChange={e => reasignar(r.x, e.target.value)} style={{ ...inp, padding: '3px 6px', fontSize: 12 }}><option value="">Cambiar a…</option>{g.ps.filter(q => q.id !== p.id).map(q => <option key={q.id} value={q.id}>{q.nombre}</option>)}</select>
                      <button onClick={() => quitar(r.x)} style={{ ...btn(false), padding: '3px 8px', fontSize: 12 }}>Quitar</button></div>)}
                  </div>
                })}
              </div>
            })}
            {Math.abs(g.pendTotal) > 0.5 && (() => {
              const pk = 'pen:' + g.c
              return <div>
                <Fila nivel={1} k={pk} nombre={<span style={{ color: '#92400e' }}>Por asignar</span>} real={g.pendTotal} ppto={null} extra={<span style={{ color: '#98a2b3' }}> · {g.pend.length} mov.</span>} />
                {abiertos[pk] && g.ps.length > 0 && (() => { const nReg = g.pend.filter(a => partidaRegla(claveProv(a), g.ps)).length
                  return <div style={{ padding: '6px 8px', paddingLeft: 8 + 2 * 22, fontSize: 12, color: '#475467' }}>{nReg > 0 ? <>{nReg} movimiento(s) tienen regla de proveedor. <button disabled={ocupado} onClick={() => aplicarReglas(g.pend, g.ps)} style={{ ...btn(true, ocupado), padding: '3px 8px', fontSize: 12, marginLeft: 6 }}>Aplicar reglas</button></> : 'Marca «Recordar proveedor» al asignar para que ese proveedor vaya siempre a la misma subpartida.'}</div> })()}
                {abiertos[pk] && (g.ps.length === 0 ? <p style={{ fontSize: 12, color: '#667085', padding: '6px 8px', paddingLeft: 8 + 2 * 22 }}>Para asignar estos costos, agrega primero subpartidas de esta cuenta al proyecto (pestaña Presupuesto).</p> :
                  grupoProv(g.pend).map(([k, pv]) => {
                    const vk = pk + '|' + k; const sk = 'sel|' + vk; const reg = partidaRegla(k, g.ps); const sug = reg ? null : sugerida(k, g.ps); const elegidaProv = sel[sk] || reg?.id || sug?.p.id || ''
                    return <div key={vk}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 8px', paddingLeft: 8 + 2 * 22, fontSize: 13, borderBottom: '1px solid #f2f4f7' }}>
                        <span onClick={() => toggle(vk)} style={{ cursor: 'pointer', flex: 1 }}><span style={{ color: '#98a2b3' }}>{abiertos[vk] ? '▾' : '▸'} </span>{pv.n} <span style={{ color: '#98a2b3' }}>· {pv.rows.length} mov.</span>{chipNota(k, pv.rows[0])}</span>
                        <span style={{ width: 100, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{$(pv.rows.reduce((t: number, a: any) => t + pendiente(a), 0))}</span>
                        {sug && !sel[sk] && <span title="Según lo que has asignado antes a este proveedor en tus proyectos. Ya viene elegida; cámbiala si no corresponde." style={{ fontSize: 11, padding: '1px 6px', borderRadius: 99, background: '#fef9c3', color: '#854d0e' }}>sugerida: {sug.p.nombre} ({sug.veces} {sug.veces === 1 ? 'vez' : 'veces'})</span>}
                        {reg && <span title="Regla de proveedor" style={{ fontSize: 11, padding: '1px 6px', borderRadius: 99, background: '#e0f2fe', color: '#075985' }}>regla: {reg.nombre} <span onClick={() => quitarRegla(k)} style={{ cursor: 'pointer' }} title="Quitar regla">✕</span></span>}
                        <select value={elegidaProv} onChange={e => setSel(s => ({ ...s, [sk]: e.target.value }))} style={{ ...inp, padding: '3px 6px', fontSize: 12 }}><option value="">Subpartida…</option>{g.ps.map(q => <option key={q.id} value={q.id}>{q.nombre}</option>)}</select>
                        <label style={{ fontSize: 11, color: '#667085', whiteSpace: 'nowrap' }}><input type="checkbox" checked={!!recordar[vk]} onChange={e => setRecordar(r => ({ ...r, [vk]: e.target.checked }))} /> Recordar proveedor</label>
                        <button disabled={ocupado} onClick={() => asignarProv(k, pv.n, pv.rows, elegidaProv, !!recordar[vk])} style={{ ...btn(true, ocupado), padding: '3px 8px', fontSize: 12 }}>Asignar todos</button>
                      </div>
                      {abiertos[vk] && pv.rows.sort((r: any, s: any) => String(r.fecha).localeCompare(String(s.fecha))).map((a: any) => {
                        const dk = 'sel|d|' + a.kame_id
                        return <div key={a.kame_id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 8px', paddingLeft: 8 + 3 * 22, fontSize: 12, color: '#475467', borderBottom: '1px solid #f9fafb' }}>
                          <span style={{ width: 80 }}>{String(a.fecha).slice(0, 10)}</span>
                          <span style={{ flex: 1 }}><span onClick={() => setDocVer(a)} style={{ cursor: 'pointer', textDecoration: 'underline dotted' }} title="Ver el detalle de este documento">{nombreDoc(a)}</span>
                            {(a.comentario_det || a.comentario) && <span style={{ color: '#98a2b3' }}> · {String(a.comentario_det || a.comentario).slice(0, 70)}</span>}</span>
                          <input type="number" value={monto[dk] ?? ''} placeholder={String(Math.round(pendiente(a)))} onChange={e => setMonto(m => ({ ...m, [dk]: e.target.value }))} style={{ ...inp, width: 100, padding: '3px 6px', fontSize: 12, textAlign: 'right' }} />
                          <select value={sel[dk] || elegidaProv} onChange={e => setSel(s => ({ ...s, [dk]: e.target.value }))} style={{ ...inp, padding: '3px 6px', fontSize: 12 }}><option value="">Subpartida…</option>{g.ps.map(q => <option key={q.id} value={q.id}>{q.nombre}</option>)}</select>
                          <button disabled={ocupado} onClick={() => asignar(a, sel[dk] || elegidaProv, monto[dk] ?? '')} style={{ ...btn(true, ocupado), padding: '3px 8px', fontSize: 12 }}>Asignar</button></div>
                      })}
                    </div>
                  }))}
              </div>
            })()}
          </>}
        </div>)}
        {hayRem && <div>
          <Fila nivel={0} k="c:rem" fuerte nombre={<>{CUENTA_REM} · {nomCuenta(cuentas, CUENTA_REM)}</>} real={remReal} ppto={remPpto} pcli={hayInterno ? remPcli : null} barReal={remClave ? remReal : 0} />
          {abiertos['c:rem'] && (() => {
            const m: Record<string, { n: string, cargo: string, v: number }> = {}
            remU.filter(r => !mes || r.periodo === mes).forEach(r => { m[r.rut] = m[r.rut] || { n: r.nombre, cargo: r.cargo, v: 0 }; m[r.rut].v += Number(r.costo_empresa) })
            return Object.values(m).sort((a, b) => b.v - a.v).map((x, i) => <div key={i} style={{ display: 'flex', gap: 8, padding: '4px 8px', paddingLeft: 8 + 2 * 22, fontSize: 12, color: '#475467', borderBottom: '1px solid #f9fafb' }}><span style={{ flex: 1 }}>{x.n} · {x.cargo}</span><span>{$(x.v)}</span></div>)
          })()}
        </div>}
        {otrosTot > 0.5 && <div style={{ padding: '4px 8px', fontSize: 12, color: '#667085' }}>De lo real, <b>${$(otrosTot)}</b> son subpartidas «solo costo» (fuera de presupuesto): suman al total pero no cuentan en la barra.</div>}
        <Fila nivel={0} fuerte nombre="TOTAL COSTOS: real vs proyectado" real={realTot} ppto={pptoTot} pcli={hayInterno ? pcliTot : null} barReal={realClaveTot} />
      </div>

      {(() => {
        const costoFinal = realTot + Math.max(0, pptoTot - realTot)   // lo ya gastado + lo que falta del presupuesto (si hay sobregasto, es lo gastado)
        const fila = (n: string, a: number | null, b: number, pct: boolean, realMenosPpto = false, cli: number | null | undefined = undefined) => {
          const dif = a == null ? null : realMenosPpto ? b - a : a - b
          const fmt = (v: number | null | undefined) => v == null ? '—' : pct ? v.toFixed(1) + '%' : $(v)
          return <tr key={n}><td style={td}>{n}</td>{hayInterno && <td style={{ ...der, color: '#98a2b3' }}>{fmt(cli)}</td>}<td style={der}>{a == null ? '—' : pct ? a.toFixed(1) + '%' : $(a)}</td><td style={der}>{pct ? b.toFixed(1) + '%' : $(b)}</td><td style={{ ...der, color: dif == null ? undefined : dif < 0 ? '#b42318' : '#067647' }}>{dif == null ? '' : pct ? (dif >= 0 ? '+' : '') + dif.toFixed(1) + ' pts' : (dif >= 0 ? '+' : '') + $(dif)}</td></tr>
        }
        const mp = contrato - pptoTot, mr = ventas - realTot, mpc = contrato - pcliTot
        return <div style={{ marginTop: 16 }}>
          <h3 style={{ fontSize: 14, margin: '0 0 6px' }}>Márgenes: presupuestado vs real{mes ? ` (${mes})` : ''}</h3>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th} />{hayInterno && <th style={{ ...th, textAlign: 'right' }}>Ppto. cliente</th>}<th style={{ ...th, textAlign: 'right' }}>{hayInterno ? 'Ppto. interno' : 'Presupuestado'}</th><th style={{ ...th, textAlign: 'right' }}>Real a la fecha</th><th style={{ ...th, textAlign: 'right' }}>Diferencia</th></tr></thead>
            <tbody>
              {fila('Ingresos (contrato vs facturado)', mes ? null : contrato, ventas, false, true, mes ? null : contrato)}
              {fila('Costos', pptoTot, realTot, false, false, pcliTot)}
              {fila('Margen $', mes ? null : mp, mr, false, false, mes ? null : mpc)}
              {fila('Margen %', mes || contrato <= 0 ? null : mp / contrato * 100, ventas > 0 ? mr / ventas * 100 : 0, true, false, mes || contrato <= 0 ? null : mpc / contrato * 100)}
            </tbody></table>
          {!mes && contrato > 0 && <p style={{ fontSize: 12, color: '#475467', margin: '8px 0 0' }}>Proyección al término del proyecto: costo final estimado <b>${$(costoFinal)}</b> (lo gastado más lo que falta del presupuesto) · margen proyectado <b style={{ color: contrato - costoFinal < 0 ? '#b42318' : undefined }}>${$(contrato - costoFinal)} ({((contrato - costoFinal) / contrato * 100).toFixed(1)}%)</b>.</p>}
        </div>
      })()}
    </div>
  )
}

// ───────────────────────── Conexión Kame ─────────────────────────
const SUGERIDOS = ['/api/Contabilidad/getCuentaxCobrar', '/api/Contabilidad/getLibroDiario']
function ConexionKame() {
  const [ultSync, setUltSync] = useState<any | null | undefined>(undefined)
  useEffect(() => { supabase.from('fin_sync_log').select('*').order('id', { ascending: false }).limit(1).then(({ data }) => setUltSync(data?.[0] || null)) }, [])
  const [ruta, setRuta] = useState('/api/Contabilidad/getCuentaxCobrar'); const [metodo, setMetodo] = useState<'GET' | 'POST'>('GET')
  const [query, setQuery] = useState('{"fechaVencimientoDesde":"2026-01-01","fechaVencimientoHasta":"2026-12-31"}'); const [cuerpo, setCuerpo] = useState('{}')
  const [pref, setPref] = useState('/api/Contabilidad,/api/Compras,/api/Ventas,/api/Tesoreria,/api/Informes,/api/Maestros')
  const [nom, setNom] = useState('getInformeCompras,getInformeVentas,getLibroCompras,getLibroVentas,getLibroMayor,getLibroDiario,getBalance,getComprobantes,getAsientos,getCentrosCosto,getUnidadesNegocio,getListUnidadNegocio,getListCentroCosto,getListFicha,getListCuentas,getPlanCuentas,getDocumentosCompra,getDocumentosVenta,getCompras,getVentas')
  const [rutaBuk, setRutaBuk] = useState('/api/v1/chile/employees')
  const [mesBuk, setMesBuk] = useState('2026-10')
  const [salida, setSalida] = useState(''); const [ocupado, setOcupado] = useState(false)
  const llamar = async (payload: any) => {
    setOcupado(true); setSalida('Consultando…')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const r = await fetch('/api/finanzas/kame', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify(payload) })
      const j = await r.json()
      if (j.estructura !== undefined) setSalida(`HTTP ${j.status} · ${j.largo} caracteres\n\n${j.estructura}`)
      else if (j.resumen) setSalida(j.resumen)
      else if (j.intentos) setSalida(j.intentos.map((x: any) => `${x.parametros}\n  HTTP ${x.status} · ${x.estado || '-'} · ${x.largo} caracteres\n  ${x.msg}`).join('\n\n'))
      else if (j.distintas) setSalida(`Probé ${j.probadas} rutas. Las que NO dieron 404:\n\n` + (j.distintas.length ? j.distintas.map((x: any) => `${x.status}  ${x.ruta}`).join('\n') : '(ninguna: todas dieron 404)'))
      else if (j.respuesta !== undefined) { let t = j.respuesta; try { t = JSON.stringify(JSON.parse(t), null, 2) } catch {} ; setSalida(`HTTP ${j.status} · ${j.tipo} · ${j.largo} caracteres\n\n${t}`) }
      else setSalida(j.mensaje || j.error || JSON.stringify(j))
    } catch (e: any) { setSalida('Error: ' + e.message) }
    setOcupado(false)
  }
  const hoy = new Date(); const mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`
  const [mDesde, setMDesde] = useState(mesActual); const [mHasta, setMHasta] = useState(mesActual); const [log, setLog] = useState<string[]>([])
  const sincronizar = async () => {
    setOcupado(true); setLog([])
    try {
      const meses: string[] = []
      for (let [y, m] = mDesde.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= mHasta; m++) { if (m > 12) { m = 1; y++ } meses.push(`${y}-${String(m).padStart(2, '0')}`); if (meses.length > 36) break }
      for (const mes of meses) {
        const [y, m] = mes.split('-').map(Number); const fin = new Date(y, m, 0).getDate()
        let total = 0, guardadas = 0; const sinUnidad = new Set<string>()
        for (let page = 1; page <= 40; page++) {
          setLog(l => [...l.filter(x => !x.startsWith(mes + ':')), `${mes}: página ${page}…`])
          const { data: { session } } = await supabase.auth.getSession()
          const r = await fetch('/api/finanzas/kame', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify({ accion: 'sync_pagina', desde: `${mes}-01`, hasta: `${mes}-${fin}`, page }) })
          const j = await r.json()
          if (!r.ok) throw new Error(`${mes} página ${page}: ${j.error || r.status}`)
          total += j.lineas; guardadas += j.guardadas; (j.descartadasNombres || []).forEach((n: string) => sinUnidad.add(n))
          if (!j.hayMas) break
        }
        setLog(l => [...l.filter(x => !x.startsWith(mes + ':')), `${mes}: listo · ${total} líneas leídas, ${guardadas} de ingresos/costos guardadas${sinUnidad.size ? ` · ⚠ centros de Kame sin unidad con ese nombre exacto (sus líneas NO se guardaron): ${[...sinUnidad].join(', ')}` : ''}`])
      }
    } catch (e: any) { setLog(l => [...l, 'Error: ' + e.message]) }
    setOcupado(false)
  }
  const [bDesde, setBDesde] = useState('2026-01'); const [bHasta, setBHasta] = useState(mesActual); const [logB, setLogB] = useState<string[]>([])
  const sincronizarBuk = async () => {
    setOcupado(true); setLogB([])
    try {
      const meses: string[] = []
      for (let [y, m] = bDesde.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= bHasta; m++) { if (m > 12) { m = 1; y++ } meses.push(`${y}-${String(m).padStart(2, '0')}`); if (meses.length > 24) break }
      for (const mes of meses) {
        setLogB(l => [...l, `${mes}: leyendo BUK…`])
        const pedir = async (forzar: boolean) => {
          const { data: { session } } = forzar ? await supabase.auth.refreshSession() : await supabase.auth.getSession()
          return fetch('/api/finanzas/kame', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify({ accion: 'buk_sync_mes', mes }) })
        }
        let r = await pedir(false)
        if (r.status === 401) r = await pedir(true)
        const j = await r.json().catch(() => ({ error: 'respuesta inválida (¿tiempo agotado?)' }))
        const fmt = (n: number) => miles(String(Math.round(n)))
        setLogB(l => [...l.filter(x => !x.startsWith(mes + ':')), r.ok
          ? `${mes}: listo · ${j.personas} personas · haberes $${fmt(j.haberes)} · aportes $${fmt(j.aporte_patronal)} · costo empresa $${fmt(j.costo_empresa)}${j.abiertas ? ` · ⚠ ${j.abiertas} liquidaciones aún abiertas` : ''}${j.omitidas ? ` · ${j.omitidas} personas de otros centros omitidas (${(j.centrosSinUnidad || []).join(', ')})` : ''}`
          : `${mes}: ${r.status === 404 ? 'BUK no tiene liquidaciones (se omite)' : 'error: ' + (j.error || r.status)}`])
      }
    } catch (e: any) { setLogB(l => [...l, 'Error: ' + e.message]) }
    setOcupado(false)
  }
  const parse = (t: string) => { try { return JSON.parse(t || '{}') } catch { return {} } }
  return (
    <div style={card}>
      <div style={{ background: ultSync && !ultSync.ok ? '#fef3f2' : '#f0fdf4', borderRadius: 10, padding: '8px 12px', fontSize: 13, marginBottom: 12 }}>
        <b>Sincronización automática</b> (cada madrugada: Kame y BUK del mes actual y el anterior, más cuentas por cobrar y por pagar). {ultSync === undefined ? 'Cargando…' : ultSync === null ? 'Aún no se ha ejecutado; la primera corrida es esta madrugada.' : <>Última: {new Date(ultSync.ejecutado_en).toLocaleString('es-CL', { timeZone: 'America/Santiago' })} · {ultSync.detalle?.estado === 'en curso' ? '⚠ no alcanzó a terminar (o sigue en curso)' : ultSync.ok ? '✓ todo bien' : '⚠ con errores'}
          {!ultSync.ok && <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12 }}>{(ultSync.detalle?.resultados || []).filter((r: any) => !r.ok).map((r: any, i: number) => <li key={i}>{r.trabajo}: {r.error}</li>)}</ul>}</>}
      </div>
      <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Conexión con la API de Kame</h2>
      <p style={{ fontSize: 12, color: '#667085', margin: '0 0 12px' }}>Las credenciales están solo en el servidor (variables KAME_CLIENT_ID y KAME_CLIENT_SECRET en Vercel). Esta pantalla sirve para probar la conexión y descubrir qué endpoints responden.</p>
      <div style={{ background: '#f0f9ff', borderRadius: 12, padding: 12, marginBottom: 16 }}>
        <b style={{ fontSize: 14 }}>Sincronizar contabilidad desde Kame (Libro Diario)</b>
        <p style={{ fontSize: 12, color: '#667085', margin: '4px 0 8px' }}>Trae ingresos (cuentas 3.x) y costos (cuentas 4.x) con su unidad de negocio. Volver a sincronizar un mes reemplaza ese mes completo, sin duplicar.</p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          Desde <input type="month" value={mDesde} onChange={e => setMDesde(e.target.value)} style={inp} /> hasta <input type="month" value={mHasta} onChange={e => setMHasta(e.target.value)} style={inp} />
          <button disabled={ocupado} onClick={sincronizar} style={btn(true, ocupado)}>Sincronizar</button>
        </div>
        {log.length > 0 && <pre style={{ fontSize: 12, margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{log.join('\n')}</pre>}
      </div>
      <div style={{ background: '#fff7ed', borderRadius: 12, padding: 12, marginBottom: 16 }}>
        <b style={{ fontSize: 14 }}>Sincronizar remuneraciones desde BUK</b>
        <p style={{ fontSize: 12, color: '#667085', margin: '4px 0 8px' }}>Reemplaza las remuneraciones de cada mes elegido con lo que hay en BUK (haberes + aportes patronales, centro de costo vigente en el mes). Volver a sincronizar no duplica.</p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          Desde <input type="month" value={bDesde} onChange={e => setBDesde(e.target.value)} style={inp} /> hasta <input type="month" value={bHasta} onChange={e => setBHasta(e.target.value)} style={inp} />
          <button disabled={ocupado} onClick={sincronizarBuk} style={btn(true, ocupado)}>Sincronizar desde BUK</button>
        </div>
        {logB.length > 0 && <pre style={{ fontSize: 12, margin: '8px 0 12px', whiteSpace: 'pre-wrap' }}>{logB.join('\n')}</pre>}
        <details style={{ marginTop: 12 }}><summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#475467' }}>Avanzado · diagnóstico de BUK</summary>
        <b style={{ fontSize: 14, display: 'block', marginTop: 8 }}>BUK (herramientas de diagnóstico)</b>
        <p style={{ fontSize: 12, color: '#667085', margin: '4px 0 8px' }}>Usa la variable BUK_API_TOKEN del servidor. Solo muestra la estructura de los datos (nombres de campos), nunca sueldos ni datos personales.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button disabled={ocupado} onClick={() => llamar({ accion: 'buk_descubrir' })} style={btn(true, ocupado)}>Descubrir endpoints BUK</button>
          <input value={rutaBuk} onChange={e => setRutaBuk(e.target.value)} style={{ ...inp, width: 380 }} />
          <button disabled={ocupado} onClick={() => llamar({ accion: 'buk_llamar', ruta: rutaBuk })} style={btn(false, ocupado)}>Ver estructura</button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
          <input value={mesBuk} onChange={e => setMesBuk(e.target.value)} placeholder="AAAA-MM" style={{ ...inp, width: 110 }} />
          <button disabled={ocupado} onClick={() => llamar({ accion: 'buk_conciliar', mes: mesBuk })} style={btn(true, ocupado)}>Conciliar mes con la planilla</button>
          <span style={{ fontSize: 12, color: '#667085' }}>Suma todo el mes en BUK y lo compara con la planilla (solo totales).</span>
        </div>
        </details>
      </div>
      <details><summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#475467' }}>Avanzado · diagnóstico de Kame</summary>
      <div style={{ marginTop: 8 }}>
      <button disabled={ocupado} onClick={() => llamar({ accion: 'token' })} style={btn(true, ocupado)}>1. Probar conexión (token)</button>
      <button disabled={ocupado} onClick={() => llamar({ accion: 'descubrir', prefijos: pref.split(',').map(x => x.trim()), nombres: nom.split(',').map(x => x.trim()) })} style={{ ...btn(false, ocupado), marginLeft: 8 }}>Descubrir endpoints</button>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <label style={{ fontSize: 12 }}>Carpetas a probar<br /><input value={pref} onChange={e => setPref(e.target.value)} style={{ ...inp, width: 340 }} /></label>
        <label style={{ fontSize: 12 }}>Nombres a probar<br /><input value={nom} onChange={e => setNom(e.target.value)} style={{ ...inp, width: 440 }} /></label>
      </div>
      <div style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select value={metodo} onChange={e => setMetodo(e.target.value as any)} style={inp}><option>GET</option><option>POST</option></select>
        <input list="sug" value={ruta} onChange={e => setRuta(e.target.value)} style={{ ...inp, width: 300 }} /><datalist id="sug">{SUGERIDOS.map(x => <option key={x} value={x} />)}</datalist>
        <button disabled={ocupado} onClick={() => llamar({ accion: 'paginar' })} style={btn(false, ocupado)}>Probar paginación Libro Diario</button>
        <button disabled={ocupado} onClick={() => llamar({ accion: 'resumen_diario' })} style={btn(false, ocupado)}>Resumen Libro Diario (octubre)</button>
        <button disabled={ocupado} onClick={() => llamar({ accion: 'parametros', ruta })} style={btn(false, ocupado)}>Buscar parámetros de fecha</button>
        <button disabled={ocupado} onClick={() => llamar({ accion: 'cxc_resumen' })} style={btn(false, ocupado)}>Resumen cuentas por cobrar</button>
        <button disabled={ocupado} onClick={() => llamar({ accion: 'cxc_resumen', endpoint: 'getCuentaxPagar' })} style={btn(false, ocupado)}>Resumen cuentas por pagar</button>
        <button disabled={ocupado} onClick={() => llamar({ accion: 'cxp_sync' })} style={btn(true, ocupado)}>Sincronizar cuentas por pagar</button>
        <button disabled={ocupado} onClick={() => llamar({ accion: 'cxc_sync' })} style={btn(true, ocupado)}>Sincronizar cuentas por cobrar</button>
        <button disabled={ocupado} onClick={() => llamar({ accion: 'llamar', metodo, ruta, query: parse(query), cuerpo: parse(cuerpo) })} style={btn(true, ocupado)}>2. Consultar</button>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <label style={{ fontSize: 12 }}>Parámetros URL (JSON)<br /><input value={query} onChange={e => setQuery(e.target.value)} style={{ ...inp, width: 340 }} /></label>
        <label style={{ fontSize: 12 }}>Cuerpo POST (JSON)<br /><input value={cuerpo} onChange={e => setCuerpo(e.target.value)} style={{ ...inp, width: 340 }} /></label>
      </div>
      </div></details>
      {salida && <pre style={{ marginTop: 12, background: '#101828', color: '#e4e7ec', padding: 12, borderRadius: 8, fontSize: 12, maxHeight: 420, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{salida}</pre>}
    </div>
  )
}
