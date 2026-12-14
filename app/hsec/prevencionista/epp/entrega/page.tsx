'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { AZUL, fondoPagina } from '@/lib/theme'
import { useUsuarioActual } from '@/lib/useUsuarioActual'
import { card, btn, input, label } from '@/components/programa/ui'
import { fechaCL } from '@/lib/prevencion'
import { tallasDe } from '@/lib/epp'
import FirmaCanvas from '@/components/programa/FirmaCanvas'

type Linea = { item: string, talla: string, cantidad: string, movimiento: 'I' | 'R' | 'P', marca: string, serie: string, certificacion: string, motivo: string, retirado: string }
const lineaVacia = (): Linea => ({ item: '', talla: '', cantidad: '1', movimiento: 'I', marca: '', serie: '', certificacion: '', motivo: '', retirado: '' })
const MOV: Record<string, string> = { I: 'Entrega inicial', R: 'Renovación programada', P: 'Reposición (deterioro, pérdida u otro)' }
const RETIRADO = ['devuelto', 'inutilizado', 'eliminado', 'no aplica']

// Entrega de EPP en terreno: se elige el contrato, el trabajador (vigente en ese contrato, desde Operaciones), se agregan los EPP y el trabajador firma en la pantalla.
// Al confirmar, el servidor guarda el acta, descuenta el stock de la bodega del contrato y marca alertas de trazabilidad.
export default function EntregaEpp() {
  const { usuario, cargando: cargandoUsuario } = useUsuarioActual()
  const esJefe = usuario?.rol === 'admin' || !!usuario?.esJefeHsec
  const puede = esJefe || !!usuario?.esPrevencionista

  const [contratos, setContratos] = useState<any[]>([])
  const [ubicaciones, setUbicaciones] = useState<any[]>([])
  const [catalogo, setCatalogo] = useState<any[]>([])
  const [cid, setCid] = useState('')
  const [trabajadores, setTrabajadores] = useState<any[]>([])
  const [stock, setStock] = useState<any[]>([])
  const [busca, setBusca] = useState('')
  const [trab, setTrab] = useState<any | null>(null)
  const [hist, setHist] = useState<any[]>([])
  const [lineas, setLineas] = useState<Linea[]>([lineaVacia()])
  const [firma, setFirma] = useState<string | null>(null)
  const [firmaKey, setFirmaKey] = useState(0)
  const [msg, setMsg] = useState(''); const [ok, setOk] = useState<any | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [ubSel, setUbSel] = useState('')

  const contrato = contratos.find(c => c.id === cid)
  const ubic = contrato?.ubicacion_id || ''

  const cargarBase = useCallback(async () => {
    if (!usuario) return
    const [c, u, cat, asig] = await Promise.all([
      supabase.from('pr_contratos').select('id,nombre,empresa,referencia,activo,ubicacion_id').eq('activo', true).order('nombre'),
      supabase.from('ubicaciones').select('id,nombre,activa').order('nombre'),
      supabase.from('pr_epp_catalogo').select('*').eq('activo', true).order('nombre'),
      supabase.from('pr_epp_ubicaciones').select('ubicacion_id').eq('usuario_id', usuario.id),
    ])
    const propias = new Set((asig.data || []).map((x: any) => x.ubicacion_id))
    const lista = (c.data || []).filter((x: any) => esJefe || (x.ubicacion_id && propias.has(x.ubicacion_id)))
    setContratos(lista); setUbicaciones(u.data || []); setCatalogo(cat.data || [])
    setCid(prev => prev && lista.some((x: any) => x.id === prev) ? prev : (lista[0]?.id || ''))
  }, [usuario, esJefe])
  useEffect(() => { if (usuario && puede) cargarBase() }, [usuario, puede, cargarBase])

  const cargarContrato = useCallback(async () => {
    setTrab(null); setTrabajadores([]); setStock([])
    if (!cid || !ubic) return
    const [t, s] = await Promise.all([
      supabase.rpc('epp_trabajadores_contrato', { p_contrato: cid }),
      supabase.from('pr_epp_stock').select('*').eq('ubicacion_id', ubic),
    ])
    if (t.error) setMsg('No se pudo cargar los trabajadores: ' + t.error.message)
    setTrabajadores(t.data || []); setStock(s.data || [])
  }, [cid, ubic])
  useEffect(() => { cargarContrato() }, [cargarContrato])

  const elegirTrab = async (t: any) => {
    setTrab(t); setMsg(''); setOk(null); setLineas([lineaVacia()]); setFirma(null); setFirmaKey(k => k + 1)
    const { data } = await supabase.from('pr_epp_entregas').select('id,fecha,contrato_id,estado,pr_epp_entrega_items(item_id,item_nombre,talla,cantidad,movimiento,serie,estado_retirado)').eq('trabajador_rut', t.rut).order('fecha', { ascending: false }).limit(12)
    setHist(data || [])
  }

  const stockDeLinea = (l: Linea) => { const it = catalogo.find(c => c.id === l.item); if (!it) return null; return stock.filter(s => s.item_id === l.item && (s.talla || '') === (it.usa_talla ? l.talla : '')).reduce((a, s) => a + s.stock, 0) }
  const sugerirTalla = (it: any) => { if (!it?.usa_talla || !trab) return ''; const opts = tallasDe(it); const nombre = String(it.nombre).toLowerCase(); const t = /zapato|bota/.test(nombre) ? trab.talla_calzado : /guante/.test(nombre) ? '' : trab.talla_ropa; return t && opts.includes(String(t)) ? String(t) : '' }
  const setL = (i: number, p: Partial<Linea>) => setLineas(ls => ls.map((l, k) => k === i ? { ...l, ...p } : l))
  const cambiaItem = (i: number, id: string) => { const it = catalogo.find(c => c.id === id); setL(i, { item: id, talla: sugerirTalla(it) }) }

  // Aviso previo (el servidor lo vuelve a calcular): ¿ya recibió ese EPP dentro de su vida útil?
  const avisoVida = (l: Linea) => {
    const it = catalogo.find(c => c.id === l.item); if (!it?.vida_util_dias) return ''
    for (const e of hist) for (const x of (e.pr_epp_entrega_items || [])) {
      if (x.item_id !== l.item || e.estado === 'objetada') continue
      const dias = Math.floor((Date.now() - new Date(e.fecha + 'T12:00').getTime()) / 86400000)
      if (dias < it.vida_util_dias) return `Recibió este EPP el ${fechaCL(e.fecha)} (hace ${dias} días); su vida útil es de ${it.vida_util_dias} días.`
    }
    return ''
  }

  const confirmar = async () => {
    setMsg(''); if (!trab) return
    const validas = lineas.filter(l => l.item)
    if (!validas.length) { setMsg('Agrega al menos un EPP.'); return }
    for (const l of validas) {
      const it = catalogo.find(c => c.id === l.item)
      if (!(parseInt(l.cantidad, 10) > 0)) { setMsg(`Cantidad inválida en ${it?.nombre}.`); return }
      if (it?.usa_talla && !l.talla) { setMsg(`Falta la talla de ${it.nombre}.`); return }
      if (l.movimiento !== 'I' && !l.retirado) { setMsg(`Indica el estado del EPP retirado de ${it?.nombre}.`); return }
      if (l.movimiento === 'P' && !l.motivo.trim()) { setMsg(`Escribe el motivo de la reposición de ${it?.nombre}.`); return }
      const disp = stockDeLinea(l); if (disp !== null && disp < parseInt(l.cantidad, 10)) { setMsg(`Stock insuficiente de ${it?.nombre}${l.talla ? ' talla ' + l.talla : ''}: hay ${disp}.`); return }
    }
    if (!firma) { setMsg('El trabajador debe firmar en el recuadro.'); return }
    setGuardando(true)
    const items = validas.map(l => ({ item_id: l.item, talla: l.talla, cantidad: parseInt(l.cantidad, 10), movimiento: l.movimiento, marca: l.marca.trim(), serie: l.serie.trim(), certificacion: l.certificacion.trim(), motivo: l.motivo.trim(), estado_retirado: l.movimiento === 'I' ? '' : l.retirado }))
    const { data, error } = await supabase.rpc('confirmar_entrega_epp', { p_contrato: cid, p_trabajador: trab.id, p_firma: firma, p_items: items })
    setGuardando(false)
    if (error) { setMsg(error.message.replace(/^.*Stock/, 'Stock')); return }
    const { data: e } = await supabase.from('pr_epp_entregas').select('numero,estado,alertas').eq('id', data).maybeSingle()
    setOk({ id: data, numero: e?.numero, estado: e?.estado, alertas: e?.alertas || [], nombre: trab.nombre, rut: trab.rut })
    setTrab(null); setLineas([lineaVacia()]); setFirma(null); setFirmaKey(k => k + 1); cargarContrato()
  }

  const asignarBodega = async (crear: boolean) => {
    setMsg(''); const { error } = await supabase.rpc('epp_bodega_contrato', { p_contrato: cid, p_ubicacion: crear ? null : (ubSel || null) })
    if (error) { setMsg('No se pudo asignar: ' + error.message); return }
    setUbSel(''); await cargarBase()
  }

  const filtrados = useMemo(() => trabajadores.filter(t => { const q = busca.trim().toLowerCase(); return !q || `${t.nombre} ${t.rut} ${t.cargo || ''}`.toLowerCase().includes(q) }), [trabajadores, busca])
  const cab = <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1rem', background: '#fff', borderRadius: '16px', padding: '14px 20px', flexWrap: 'wrap', boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 8px 24px rgba(16,24,40,0.06)' }}>
    <Link href="/hsec/prevencionista/epp" style={{ fontSize: '13px', color: AZUL, textDecoration: 'none' }}>← Stock de EPP</Link>
    <h1 style={{ fontSize: '20px', fontWeight: 600, margin: 0 }}>Entrega de EPP con firma</h1>
    <Link href="/hsec/prevencionista/epp/trabajador" style={{ fontSize: '13px', color: AZUL, marginLeft: 'auto' }}>Ficha por trabajador →</Link>
  </div>
  const wrap = (c: React.ReactNode) => <main style={fondoPagina}><div style={{ padding: '1.2rem', fontFamily: 'system-ui,sans-serif', maxWidth: '820px', margin: '0 auto' }}>{cab}{c}</div></main>
  if (cargandoUsuario) return wrap(<p style={{ fontSize: '13px', color: '#999' }}>Cargando...</p>)
  if (!puede) return wrap(<p style={{ fontSize: '13px', color: '#999' }}>No tienes acceso a esta sección.</p>)
  if (!contratos.length) return wrap(<p style={{ fontSize: '13px', color: '#667085' }}>No tienes contratos con bodega de EPP asignada. La jefatura te los asignará.</p>)

  return wrap(
    <>
      {ok && <div style={{ ...card, marginBottom: '12px', borderColor: ok.estado === 'revisar' ? '#f0c36d' : '#9fd6b2', background: ok.estado === 'revisar' ? '#fffbeb' : '#f0faf4' }}>
        <p style={{ margin: 0, fontWeight: 700, fontSize: '14px' }}>✓ Acta N° {ok.numero} guardada: {ok.nombre}. El stock ya fue descontado.</p>
        {ok.alertas.length > 0 && <div style={{ marginTop: '6px', fontSize: '12.5px', color: '#92400e' }}><b>Queda para revisión de Prevención:</b><ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>{ok.alertas.map((a: any, i: number) => <li key={i}>{a.texto}</li>)}</ul></div>}
        <p style={{ margin: '6px 0 0', fontSize: '12.5px' }}><Link href={`/hsec/prevencionista/epp/trabajador?rut=${encodeURIComponent(ok.rut || '')}`} style={{ color: AZUL }}>Ver ficha de trazabilidad</Link></p>
      </div>}

      <div style={{ ...card, marginBottom: '12px' }}>
        <label style={label}>Contrato</label>
        <select value={cid} onChange={e => { setCid(e.target.value); setOk(null); setMsg('') }} style={{ ...input, fontWeight: 600 }}>{contratos.map(c => <option key={c.id} value={c.id}>{c.nombre}{c.empresa ? ` · ${c.empresa}` : ''}{c.referencia ? ` · ${String(c.referencia).slice(0, 40)}` : ''}</option>)}</select>
        {!ubic && <div style={{ marginTop: '10px', fontSize: '13px' }}>
          <p style={{ margin: '0 0 6px', color: '#b54708' }}>Este contrato aún no tiene bodega de EPP.</p>
          {esJefe ? <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={ubSel} onChange={e => setUbSel(e.target.value)} style={{ ...input, width: 'auto' }}><option value="">Usar una bodega/faena existente…</option>{ubicaciones.filter(u => u.activa !== false).map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select>
            <button onClick={() => asignarBodega(false)} disabled={!ubSel} style={{ ...btn(true), opacity: ubSel ? 1 : 0.5 }}>Asignar</button>
            <button onClick={() => asignarBodega(true)} style={btn(false)}>Crear bodega virtual nueva</button>
          </div> : <p style={{ margin: 0, color: '#667085' }}>Pídele a la jefatura que se la asigne.</p>}
        </div>}
        {msg && !trab && <p style={{ fontSize: '12.5px', color: '#b42318', margin: '8px 0 0' }}>{msg}</p>}
      </div>

      {ubic && !trab && <div style={card}>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
          <h2 style={{ fontSize: '15px', margin: 0 }}>Trabajadores del contrato ({trabajadores.length})</h2>
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar nombre, RUT o cargo" style={{ ...input, maxWidth: '260px', marginLeft: 'auto' }} />
        </div>
        {trabajadores.length === 0 ? <p style={{ fontSize: '13px', color: '#667085', margin: 0 }}>No hay trabajadores vigentes asignados a este contrato en Operaciones.</p> :
          <div style={{ display: 'grid', gap: '6px' }}>{filtrados.map(t => <button key={t.id} onClick={() => elegirTrab(t)} style={{ textAlign: 'left', background: '#fff', border: '1px solid #e2e6ed', borderRadius: '10px', padding: '10px 12px', cursor: 'pointer' }}>
            <b style={{ fontSize: '14px' }}>{t.nombre}</b> <span style={{ fontSize: '12px', color: '#667085' }}>· {t.rut} · {t.cargo || 'sin cargo'}</span>
          </button>)}</div>}
      </div>}

      {ubic && trab && <div style={card}>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: '16px', margin: 0 }}>{trab.nombre}</h2><span style={{ fontSize: '12.5px', color: '#667085' }}>{trab.rut} · {trab.cargo || 'sin cargo'} · calzado {trab.talla_calzado || '—'} · ropa {trab.talla_ropa || '—'}</span>
          <button onClick={() => { setTrab(null); setMsg('') }} style={{ ...btn(false), padding: '5px 10px', marginLeft: 'auto' }}>Cambiar</button>
        </div>
        {hist.length > 0 && <div style={{ margin: '10px 0', background: '#f8fafc', borderRadius: '10px', padding: '8px 10px', fontSize: '12px' }}>
          <b>Últimas entregas (todos sus contratos)</b>
          {hist.slice(0, 5).map(e => <div key={e.id} style={{ color: '#475467' }}>{fechaCL(e.fecha)} · {(e.pr_epp_entrega_items || []).map((x: any) => `${x.item_nombre}${x.talla ? ' ' + x.talla : ''} ×${x.cantidad} (${x.movimiento})`).join(', ')}{e.estado === 'revisar' ? ' ⚠' : ''}</div>)}
        </div>}

        {lineas.map((l, i) => { const it = catalogo.find(c => c.id === l.item); const disp = stockDeLinea(l); const av = avisoVida(l); return (
          <div key={i} style={{ border: '1px solid #e2e6ed', borderRadius: '10px', padding: '10px', marginTop: '10px' }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ flex: '2 1 220px' }}><label style={label}>EPP *</label><select value={l.item} onChange={e => cambiaItem(i, e.target.value)} style={input}><option value="">Elegir…</option>{catalogo.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></div>
              {it?.usa_talla && <div style={{ flex: '0 1 90px' }}><label style={label}>Talla *</label><select value={l.talla} onChange={e => setL(i, { talla: e.target.value })} style={input}><option value="">—</option>{tallasDe(it).map(t => <option key={t} value={t}>{t}</option>)}</select></div>}
              <div style={{ flex: '0 1 80px' }}><label style={label}>Cant. *</label><input type="number" min={1} value={l.cantidad} onChange={e => setL(i, { cantidad: e.target.value })} style={input} /></div>
              <div style={{ flex: '1 1 190px' }}><label style={label}>Movimiento</label><select value={l.movimiento} onChange={e => setL(i, { movimiento: e.target.value as any })} style={input}>{Object.entries(MOV).map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</select></div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
              <div style={{ flex: '1 1 150px' }}><label style={label}>Marca / modelo</label><input value={l.marca} onChange={e => setL(i, { marca: e.target.value })} style={input} /></div>
              <div style={{ flex: '1 1 110px' }}><label style={label}>N.º serie</label><input value={l.serie} onChange={e => setL(i, { serie: e.target.value })} style={input} /></div>
              <div style={{ flex: '1 1 150px' }}><label style={label}>Certificación / registro ISP</label><input value={l.certificacion} onChange={e => setL(i, { certificacion: e.target.value })} style={input} /></div>
            </div>
            {l.movimiento !== 'I' && <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
              <div style={{ flex: '2 1 220px' }}><label style={label}>Motivo{l.movimiento === 'P' ? ' *' : ''}</label><input value={l.motivo} onChange={e => setL(i, { motivo: e.target.value })} placeholder="Ej. suela desgastada" style={input} /></div>
              <div style={{ flex: '1 1 160px' }}><label style={label}>Estado del EPP retirado *</label><select value={l.retirado} onChange={e => setL(i, { retirado: e.target.value })} style={input}><option value="">Elegir…</option>{RETIRADO.map(r => <option key={r} value={r}>{r}</option>)}</select></div>
            </div>}
            {disp !== null && <p style={{ fontSize: '12px', margin: '6px 0 0', color: disp < (parseInt(l.cantidad, 10) || 1) ? '#b42318' : '#667085' }}>Stock en esta bodega: <b>{disp}</b></p>}
            {av && <p style={{ fontSize: '12px', margin: '4px 0 0', color: '#92400e' }}>⚠ {av} Se puede entregar, pero quedará marcada para revisión.</p>}
            {lineas.length > 1 && <button onClick={() => setLineas(ls => ls.filter((_, k) => k !== i))} style={{ ...btn(false, true), padding: '4px 10px', fontSize: '12px', marginTop: '8px' }}>Quitar</button>}
          </div>) })}
        <button onClick={() => setLineas(ls => [...ls, lineaVacia()])} style={{ ...btn(false), marginTop: '10px' }}>+ Agregar otro EPP</button>

        <div style={{ marginTop: '14px' }}>
          <label style={label}>Firma del trabajador (con el dedo en el celular o tablet) *</label>
          <p style={{ fontSize: '11.5px', color: '#667085', margin: '0 0 6px' }}>Al firmar declara haber recibido gratuitamente los EPP indicados, con instrucción de uso, ajuste, limitaciones y recambio, y se compromete a usarlos y cuidarlos (REG-SST-EPP-01).</p>
          <FirmaCanvas key={firmaKey} onChange={setFirma} />
        </div>
        {msg && <p style={{ fontSize: '12.5px', color: '#b42318', margin: '10px 0 0' }}>{msg}</p>}
        <button onClick={confirmar} disabled={guardando} style={{ ...btn(true), marginTop: '12px', width: '100%', padding: '12px', opacity: guardando ? 0.6 : 1 }}>{guardando ? 'Guardando…' : 'Confirmar entrega y descontar stock'}</button>
      </div>}
    </>
  )
}
