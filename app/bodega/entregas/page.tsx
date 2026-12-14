'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { AZUL, fondoPagina } from '@/lib/theme'
import { useUsuarioActual } from '@/lib/useUsuarioActual'
import { card, btn, input, label } from '@/components/programa/ui'
import { fechaCL } from '@/lib/prevencion'
import FirmaCanvas from '@/components/programa/FirmaCanvas'

const dias = (f: string) => Math.max(0, Math.floor((Date.now() - new Date(f + 'T12:00').getTime()) / 86400000))
const DIAS_ALERTA = 30

// Entrega de herramientas y materiales a trabajadores de un contrato, con firma en pantalla, y seguimiento de lo que cada persona tiene en su poder.
export default function EntregasBodega() {
  const { usuario, cargando: cargandoUsuario } = useUsuarioActual()
  const puede = usuario?.rol === 'admin' || !!usuario?.accesoBodega
  const [tab, setTab] = useState<'entregar' | 'enpoder' | 'historial'>('entregar')
  const [ubicaciones, setUbicaciones] = useState<any[]>([]); const [contratos, setContratos] = useState<any[]>([])
  const [ubic, setUbic] = useState(''); const [cid, setCid] = useState('')
  const [trabajadores, setTrabajadores] = useState<any[]>([]); const [trab, setTrab] = useState('')
  const [unidades, setUnidades] = useState<any[]>([]); const [stock, setStock] = useState<any[]>([])
  const [selU, setSelU] = useState<Set<string>>(new Set()); const [selS, setSelS] = useState<Record<string, string>>({})
  const [busca, setBusca] = useState(''); const [firma, setFirma] = useState<string | null>(null); const [firmaKey, setFirmaKey] = useState(0)
  const [custodias, setCustodias] = useState<any[]>([]); const [msg, setMsg] = useState(''); const [ok, setOk] = useState(''); const [guardando, setGuardando] = useState(false)
  const [cerrando, setCerrando] = useState<any | null>(null); const [fc, setFc] = useState({ resultado: 'devuelta', estado: 'bueno', nota: '' }); const [firmaD, setFirmaD] = useState<string | null>(null); const [filtro, setFiltro] = useState('')

  const cargarBase = useCallback(async () => {
    const [u, c] = await Promise.all([supabase.from('ubicaciones').select('id,nombre,tipo,activa').eq('activa', true).order('nombre'), supabase.rpc('bodega_contratos')])
    setUbicaciones(u.data || []); setContratos(c.data || []); setUbic(p => p || u.data?.[0]?.id || ''); setCid(p => p || c.data?.[0]?.id || '')
  }, [])
  const cargarCust = useCallback(async () => { const { data } = await supabase.from('bodega_custodia').select('*').order('created_at', { ascending: false }).limit(800); setCustodias(data || []) }, [])
  useEffect(() => { if (usuario && puede) { cargarBase(); cargarCust() } }, [usuario, puede, cargarBase, cargarCust])
  useEffect(() => { setTrab(''); if (!cid) { setTrabajadores([]); return } supabase.rpc('bodega_trabajadores_contrato', { p_contrato: cid }).then(({ data, error }) => { if (error) setMsg(error.message); setTrabajadores(data || []) }) }, [cid])
  const cargarInv = useCallback(async () => {
    if (!ubic) { setUnidades([]); setStock([]); return }
    const [u, s] = await Promise.all([
      supabase.from('unidades').select('id,codigo,estado,producto:productos(id,nombre)').eq('ubicacion_id', ubic).eq('estado', 'bueno').order('codigo').limit(1000),
      supabase.from('stock').select('producto_id,cantidad,producto:productos(id,nombre,retornable)').eq('ubicacion_id', ubic).gt('cantidad', 0).limit(1000),
    ])
    setUnidades(u.data || []); setStock(s.data || []); setSelU(new Set()); setSelS({})
  }, [ubic])
  useEffect(() => { cargarInv() }, [cargarInv])

  const enPoder = useMemo(() => custodias.filter(c => c.estado === 'en_poder'), [custodias])
  const ocupadas = useMemo(() => new Set(enPoder.map(c => c.unidad_id).filter(Boolean)), [enPoder])
  const libres = useMemo(() => unidades.filter(u => !ocupadas.has(u.id) && `${u.producto?.nombre} ${u.codigo}`.toLowerCase().includes(busca.trim().toLowerCase())), [unidades, ocupadas, busca])
  const stockF = useMemo(() => stock.filter(s => `${s.producto?.nombre}`.toLowerCase().includes(busca.trim().toLowerCase())), [stock, busca])
  const tEl = trabajadores.find(t => t.id === trab)
  const pendientesDe = (rut: string) => enPoder.filter(c => c.trabajador_rut === rut)

  const confirmar = async () => {
    setMsg(''); setOk('')
    const items = [...[...selU].map(id => ({ unidad_id: id })), ...Object.entries(selS).filter(([, v]) => parseInt(v, 10) > 0).map(([producto_id, v]) => ({ producto_id, cantidad: parseInt(v, 10) }))]
    if (!trab) { setMsg('Elige al trabajador.'); return } if (!items.length) { setMsg('Elige al menos una herramienta o material.'); return } if (!firma) { setMsg('Quien recibe debe firmar.'); return }
    setGuardando(true); const { error } = await supabase.rpc('bodega_entregar', { p_ubicacion: ubic, p_contrato: cid, p_trabajador: trab, p_firma: firma, p_items: items }); setGuardando(false)
    if (error) { setMsg(error.message); return }
    setOk(`Entrega registrada a ${tEl?.nombre}: ${items.length} ítem(s). Quedó en su poder hasta que lo devuelva.`); setFirma(null); setFirmaKey(k => k + 1); setBusca(''); await Promise.all([cargarInv(), cargarCust()])
  }
  const cerrar = async () => {
    if (!cerrando) return; setMsg('')
    const { error } = await supabase.rpc('bodega_cerrar_custodia', { p_id: cerrando.id, p_resultado: fc.resultado, p_estado: fc.resultado === 'devuelta' ? fc.estado : null, p_firma: fc.resultado === 'devuelta' ? firmaD : null, p_nota: fc.nota })
    if (error) { setMsg(error.message); return }
    setCerrando(null); setFc({ resultado: 'devuelta', estado: 'bueno', nota: '' }); setFirmaD(null); await Promise.all([cargarInv(), cargarCust()])
  }

  const porTrab = useMemo(() => { const m = new Map<string, any[]>(); enPoder.filter(c => `${c.trabajador_nombre} ${c.trabajador_rut} ${c.descripcion} ${c.codigo || ''}`.toLowerCase().includes(filtro.trim().toLowerCase())).forEach(c => m.set(c.trabajador_rut, [...(m.get(c.trabajador_rut) || []), c])); return [...m.entries()].sort((a, b) => Math.max(...b[1].map(x => dias(x.fecha_entrega))) - Math.max(...a[1].map(x => dias(x.fecha_entrega)))) }, [enPoder, filtro])
  const cab = <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1rem', background: '#fff', borderRadius: '16px', padding: '14px 20px', flexWrap: 'wrap', boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 8px 24px rgba(16,24,40,0.06)' }}>
    <Link href="/bodega" style={{ fontSize: '13px', color: AZUL, textDecoration: 'none' }}>← Bodega</Link><h1 style={{ fontSize: '20px', fontWeight: 600, margin: 0 }}>Entregas y custodia</h1></div>
  const wrap = (c: React.ReactNode) => <main style={fondoPagina}><div style={{ padding: '1.2rem', fontFamily: 'system-ui,sans-serif', maxWidth: '900px', margin: '0 auto' }}>{cab}{c}</div></main>
  if (cargandoUsuario) return wrap(<p style={{ fontSize: '13px', color: '#999' }}>Cargando...</p>)
  if (!puede) return wrap(<p style={{ fontSize: '13px', color: '#999' }}>No tienes acceso a este módulo.</p>)
  const tabBtn = (t: typeof tab, txt: string) => <button onClick={() => { setTab(t); setMsg(''); setOk('') }} style={{ ...btn(tab === t), padding: '8px 14px', fontSize: '12.5px' }}>{txt}</button>

  return wrap(<>
    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>{tabBtn('entregar', '✍ Entregar')}{tabBtn('enpoder', `En poder de trabajadores (${enPoder.length})`)}{tabBtn('historial', 'Historial')}</div>
    {ok && <div style={{ ...card, borderColor: '#9fd6b2', background: '#f0faf4', marginBottom: '12px', fontSize: '13px' }}>✓ {ok}</div>}

    {tab === 'entregar' && <div style={card}>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 220px' }}><label style={label}>Sale de la bodega</label><select value={ubic} onChange={e => setUbic(e.target.value)} style={input}>{ubicaciones.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select></div>
        <div style={{ flex: '1 1 220px' }}><label style={label}>Contrato que lo recibe</label><select value={cid} onChange={e => setCid(e.target.value)} style={input}>{contratos.map(c => <option key={c.id} value={c.id}>{c.nombre}{c.empresa ? ` · ${c.empresa}` : ''}{c.referencia ? ` · ${String(c.referencia).slice(0, 30)}` : ''}</option>)}</select></div>
        <div style={{ flex: '1 1 220px' }}><label style={label}>Trabajador *</label><select value={trab} onChange={e => setTrab(e.target.value)} style={input}><option value="">Elegir…</option>{trabajadores.map(t => <option key={t.id} value={t.id}>{t.nombre} · {t.rut}</option>)}</select></div>
      </div>
      {tEl && pendientesDe(tEl.rut).length > 0 && <p style={{ fontSize: '12.5px', color: '#92400e', background: '#fffbeb', borderRadius: '8px', padding: '8px 10px', margin: '10px 0 0' }}>⚠ {tEl.nombre} ya tiene en su poder: {pendientesDe(tEl.rut).map(c => `${c.descripcion}${c.codigo ? ' ' + c.codigo : ''}`).join(', ')}.</p>}
      <div style={{ marginTop: '12px' }}><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar herramienta o código" style={input} /></div>
      <p style={{ fontSize: '12px', fontWeight: 700, margin: '10px 0 4px' }}>Herramientas con código (disponibles, en buen estado)</p>
      {libres.length === 0 ? <p style={{ fontSize: '12.5px', color: '#98a2b3', margin: 0 }}>No hay herramientas disponibles en esta bodega.</p> : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: '6px', maxHeight: '260px', overflowY: 'auto' }}>{libres.map(u => <label key={u.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', border: `1px solid ${selU.has(u.id) ? AZUL : '#e2e6ed'}`, background: selU.has(u.id) ? '#f0f5ff' : '#fff', borderRadius: '8px', padding: '7px 9px', fontSize: '12.5px', cursor: 'pointer' }}>
        <input type="checkbox" checked={selU.has(u.id)} onChange={() => setSelU(s => { const n = new Set(s); n.has(u.id) ? n.delete(u.id) : n.add(u.id); return n })} /><span><b>{u.producto?.nombre}</b> · {u.codigo}</span></label>)}</div>}
      {stockF.length > 0 && <><p style={{ fontSize: '12px', fontWeight: 700, margin: '12px 0 4px' }}>Materiales por cantidad</p>
        {stockF.map(s => <div key={s.producto_id} style={{ display: 'flex', gap: '10px', alignItems: 'center', fontSize: '12.5px', padding: '4px 0' }}><span style={{ flex: 1 }}>{s.producto?.nombre} <span style={{ color: '#98a2b3' }}>(hay {s.cantidad}{s.producto?.retornable ? ', se devuelve' : ', se consume'})</span></span><input type="number" min={0} max={s.cantidad} value={selS[s.producto_id] || ''} onChange={e => setSelS({ ...selS, [s.producto_id]: e.target.value })} placeholder="0" style={{ ...input, width: '80px' }} /></div>)}</>}
      <div style={{ marginTop: '14px' }}><label style={label}>Firma de quien recibe (con el dedo) *</label><p style={{ fontSize: '11.5px', color: '#667085', margin: '0 0 6px' }}>Declara recibir lo indicado en buen estado y se hace responsable de su cuidado y devolución.</p><FirmaCanvas key={firmaKey} onChange={setFirma} /></div>
      {msg && <p style={{ fontSize: '12.5px', color: '#b42318', margin: '10px 0 0' }}>{msg}</p>}
      <button onClick={confirmar} disabled={guardando} style={{ ...btn(true), marginTop: '12px', width: '100%', padding: '12px', opacity: guardando ? 0.6 : 1 }}>{guardando ? 'Guardando…' : 'Confirmar entrega'}</button>
    </div>}

    {tab === 'enpoder' && <div style={card}>
      <input value={filtro} onChange={e => setFiltro(e.target.value)} placeholder="Buscar trabajador, herramienta o código" style={{ ...input, maxWidth: '320px', marginBottom: '10px' }} />
      {msg && <p style={{ fontSize: '12.5px', color: '#b42318' }}>{msg}</p>}
      {porTrab.length === 0 ? <p style={{ fontSize: '13px', color: '#667085', margin: 0 }}>Nadie tiene herramientas en su poder.</p> : porTrab.map(([rut, l]) => <div key={rut} style={{ borderTop: '1px solid #eef1f6', padding: '8px 0' }}>
        <b style={{ fontSize: '14px' }}>{l[0].trabajador_nombre}</b> <span style={{ fontSize: '12px', color: '#667085' }}>· {rut} · {l.length} ítem(s)</span>
        {l.map(c => { const d = dias(c.fecha_entrega); return <div key={c.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '12.5px', padding: '3px 0 3px 10px', flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: '180px' }}>{c.descripcion}{c.codigo ? ` · ${c.codigo}` : ''}{c.cantidad > 1 ? ` ×${c.cantidad}` : ''}</span>
          <span style={{ color: d > DIAS_ALERTA ? '#b42318' : '#667085', fontWeight: d > DIAS_ALERTA ? 700 : 400 }}>desde {fechaCL(c.fecha_entrega)} · {d} días{d > DIAS_ALERTA ? ' ⚠' : ''}</span>
          <button onClick={() => { setCerrando(c); setMsg('') }} style={{ ...btn(false), padding: '4px 10px', fontSize: '12px' }}>Recibir / dar de baja</button></div> })}
      </div>)}
      {cerrando && <div style={{ marginTop: '12px', border: `2px solid ${AZUL}`, borderRadius: '12px', padding: '12px' }}>
        <b style={{ fontSize: '13.5px' }}>{cerrando.descripcion}{cerrando.codigo ? ` · ${cerrando.codigo}` : ''} — {cerrando.trabajador_nombre}</b>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '8px 0' }}>
          <div style={{ flex: '1 1 160px' }}><label style={label}>Qué pasó</label><select value={fc.resultado} onChange={e => setFc({ ...fc, resultado: e.target.value })} style={input}><option value="devuelta">Lo devuelve</option><option value="perdida">Se perdió / no lo devolvió</option></select></div>
          {fc.resultado === 'devuelta' && <div style={{ flex: '1 1 160px' }}><label style={label}>Estado en que vuelve</label><select value={fc.estado} onChange={e => setFc({ ...fc, estado: e.target.value })} style={input}><option value="bueno">Bueno</option><option value="malo">Malo (revisar)</option><option value="baja">De baja</option></select></div>}
          <div style={{ flex: '2 1 240px' }}><label style={label}>Nota{fc.resultado === 'perdida' ? ' *' : ''}</label><input value={fc.nota} onChange={e => setFc({ ...fc, nota: e.target.value })} style={input} /></div>
        </div>
        {fc.resultado === 'devuelta' && <><label style={label}>Firma de quien devuelve *</label><FirmaCanvas key={cerrando.id} onChange={setFirmaD} /></>}
        <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}><button onClick={cerrar} style={btn(true)}>Confirmar</button><button onClick={() => setCerrando(null)} style={btn(false)}>Cancelar</button></div>
      </div>}
    </div>}

    {tab === 'historial' && <div style={card}>
      <input value={filtro} onChange={e => setFiltro(e.target.value)} placeholder="Buscar trabajador, herramienta o código" style={{ ...input, maxWidth: '320px', marginBottom: '10px' }} />
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
        <thead><tr style={{ textAlign: 'left', color: '#667085' }}>{['Fecha', 'Trabajador', 'Herramienta', 'Estado', 'Cierre', 'Firma'].map(h => <th key={h} style={{ padding: '4px 6px' }}>{h}</th>)}</tr></thead>
        <tbody>{custodias.filter(c => `${c.trabajador_nombre} ${c.trabajador_rut} ${c.descripcion} ${c.codigo || ''}`.toLowerCase().includes(filtro.trim().toLowerCase())).slice(0, 200).map(c => <tr key={c.id} style={{ borderTop: '1px solid #eef1f6' }}>
          <td style={{ padding: '4px 6px' }}>{fechaCL(c.fecha_entrega)}</td><td style={{ padding: '4px 6px' }}>{c.trabajador_nombre}</td><td style={{ padding: '4px 6px' }}>{c.descripcion}{c.codigo ? ` · ${c.codigo}` : ''}{c.cantidad > 1 ? ` ×${c.cantidad}` : ''}</td>
          <td style={{ padding: '4px 6px', color: c.estado === 'en_poder' ? '#92400e' : c.estado === 'perdida' ? '#b42318' : '#067647' }}>{{ en_poder: 'En su poder', devuelta: 'Devuelta', perdida: 'Perdida', consumida: 'Consumida' }[c.estado as string]}</td>
          <td style={{ padding: '4px 6px', color: '#667085' }}>{c.fecha_cierre ? `${fechaCL(c.fecha_cierre)}${c.estado_devolucion ? ' · ' + c.estado_devolucion : ''}${c.nota ? ' · ' + c.nota : ''}` : '—'}</td>
          <td style={{ padding: '2px 6px' }}>{c.firma_entrega && <img src={c.firma_entrega} alt="firma" style={{ maxHeight: '26px', maxWidth: '70px' }} />}</td></tr>)}</tbody></table></div>
    </div>}
  </>)
}
