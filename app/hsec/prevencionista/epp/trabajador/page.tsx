'use client'
import { useState, useEffect, useMemo, useCallback } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { AZUL, fondoPagina } from '@/lib/theme'
import { useUsuarioActual } from '@/lib/useUsuarioActual'
import { card, btn, input, label } from '@/components/programa/ui'
import { fechaCL } from '@/lib/prevencion'

const MOV: Record<string, string> = { I: 'Inicial', R: 'Renovación', P: 'Reposición' }
const rutN = (x: string) => String(x || '').replace(/[.\s]/g, '').toUpperCase()

// Trazabilidad de EPP por trabajador (por RUT, no por contrato): todas sus entregas entre contratos, con alertas y acta imprimible.
export default function FichaEppTrabajador() {
  const { usuario, cargando: cargandoUsuario } = useUsuarioActual()
  const esJefe = usuario?.rol === 'admin' || !!usuario?.esJefeHsec
  const puede = esJefe || !!usuario?.esPrevencionista
  const [entregas, setEntregas] = useState<any[]>([])
  const [contratos, setContratos] = useState<Record<string, string>>({})
  const [busca, setBusca] = useState(''); const [rut, setRut] = useState('')
  const [cargando, setCargando] = useState(true); const [soloRevisar, setSoloRevisar] = useState(false)
  const [nota, setNota] = useState<Record<string, string>>({}); const [msg, setMsg] = useState('')

  const cargar = useCallback(async () => {
    const [e, c] = await Promise.all([
      supabase.from('pr_epp_entregas').select('*, pr_epp_entrega_items(*)').order('fecha', { ascending: false }).order('numero', { ascending: false }).limit(3000),
      supabase.from('pr_contratos').select('id,nombre'),
    ])
    setEntregas(e.data || []); setContratos(Object.fromEntries((c.data || []).map((x: any) => [x.id, x.nombre]))); setCargando(false)
  }, [])
  useEffect(() => { if (usuario && puede) cargar() }, [usuario, puede, cargar])
  useEffect(() => { const q = new URLSearchParams(window.location.search).get('rut'); if (q) setRut(rutN(q)) }, [])

  const personas = useMemo(() => {
    const m = new Map<string, any>()
    entregas.forEach(e => { const k = rutN(e.trabajador_rut); const o = m.get(k) || { rut: k, rutTxt: e.trabajador_rut, nombre: e.trabajador_nombre, n: 0, revisar: 0, ultima: e.fecha }; o.n++; if (e.estado === 'revisar') o.revisar++; m.set(k, o) })
    return [...m.values()].filter(p => { const q = busca.trim().toLowerCase(); return (!q || `${p.nombre} ${p.rutTxt}`.toLowerCase().includes(q)) && (!soloRevisar || p.revisar > 0) }).sort((a, b) => b.revisar - a.revisar || a.nombre.localeCompare(b.nombre))
  }, [entregas, busca, soloRevisar])
  const delRut = useMemo(() => entregas.filter(e => rutN(e.trabajador_rut) === rut), [entregas, rut])
  const filas = useMemo(() => delRut.slice().reverse().flatMap(e => (e.pr_epp_entrega_items || []).map((i: any) => ({ e, i }))), [delRut])
  const resumen = useMemo(() => ({ entregas: delRut.length, repos: filas.filter(f => f.i.movimiento === 'P').length, contratos: new Set(delRut.map(e => e.contrato_id)).size, revisar: delRut.filter(e => e.estado === 'revisar').length }), [delRut, filas])
  const t0 = delRut[0]

  const resolver = async (e: any, estado: 'aprobada' | 'objetada') => {
    const { error } = await supabase.from('pr_epp_entregas').update({ estado, revision_nota: (nota[e.id] || '').trim() || null, revisado_por: usuario!.id, revisado_en: new Date().toISOString() }).eq('id', e.id)
    if (error) { setMsg('No se pudo guardar: ' + error.message); return }
    setMsg(''); cargar()
  }

  const cab = <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1rem', background: '#fff', borderRadius: '16px', padding: '14px 20px', flexWrap: 'wrap', boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 8px 24px rgba(16,24,40,0.06)' }}>
    <Link href="/hsec/prevencionista/epp" style={{ fontSize: '13px', color: AZUL, textDecoration: 'none' }}>← Stock de EPP</Link>
    <h1 style={{ fontSize: '20px', fontWeight: 600, margin: 0 }}>Trazabilidad de EPP por trabajador</h1>
    <Link href="/hsec/prevencionista/epp/entrega" style={{ fontSize: '13px', color: AZUL, marginLeft: 'auto' }}>Nueva entrega →</Link>
  </div>
  const wrap = (c: React.ReactNode) => <main style={fondoPagina}><div style={{ padding: '1.2rem', fontFamily: 'system-ui,sans-serif', maxWidth: '960px', margin: '0 auto' }}>{cab}{c}</div></main>
  if (cargandoUsuario || cargando) return wrap(<p style={{ fontSize: '13px', color: '#999' }}>Cargando...</p>)
  if (!puede) return wrap(<p style={{ fontSize: '13px', color: '#999' }}>No tienes acceso a esta sección.</p>)

  return wrap(<>
    <style>{`@media print { body * { visibility: hidden } #acta, #acta * { visibility: visible } #acta { position: absolute; left: 0; top: 0; width: 100% } .no-print { display: none !important } }`}</style>
    {!rut ? <div style={card}>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nombre o RUT" style={{ ...input, maxWidth: '280px' }} />
        <label style={{ fontSize: '13px', display: 'flex', gap: '6px', alignItems: 'center' }}><input type="checkbox" checked={soloRevisar} onChange={e => setSoloRevisar(e.target.checked)} /> Solo con entregas por revisar</label>
      </div>
      {personas.length === 0 ? <p style={{ fontSize: '13px', color: '#667085', margin: 0 }}>Aún no hay entregas con firma registradas.</p> :
        <div style={{ display: 'grid', gap: '6px' }}>{personas.map(p => <button key={p.rut} onClick={() => setRut(p.rut)} style={{ textAlign: 'left', background: '#fff', border: '1px solid #e2e6ed', borderRadius: '10px', padding: '10px 12px', cursor: 'pointer' }}>
          <b style={{ fontSize: '14px' }}>{p.nombre}</b> <span style={{ fontSize: '12px', color: '#667085' }}>· {p.rutTxt} · {p.n} entrega(s)</span>{p.revisar > 0 && <span style={{ marginLeft: '8px', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', background: '#fef3c7', color: '#92400e' }}>⚠ {p.revisar} por revisar</span>}
        </button>)}</div>}
    </div> : <>
      <div className="no-print" style={{ ...card, marginBottom: '12px' }}>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button onClick={() => setRut('')} style={{ ...btn(false), padding: '5px 10px' }}>← Todos</button>
          <h2 style={{ fontSize: '17px', margin: 0 }}>{t0?.trabajador_nombre}</h2><span style={{ fontSize: '12.5px', color: '#667085' }}>{t0?.trabajador_rut}</span>
          <button onClick={() => window.print()} style={{ ...btn(true), marginLeft: 'auto' }}>Imprimir acta / guardar PDF</button>
        </div>
        <p style={{ fontSize: '12.5px', margin: '8px 0 0', color: '#475467' }}>{resumen.entregas} entrega(s) · {resumen.contratos} contrato(s) · {resumen.repos} reposición(es) · {resumen.revisar > 0 ? <b style={{ color: '#92400e' }}>{resumen.revisar} por revisar</b> : 'sin alertas'}</p>
        {msg && <p style={{ fontSize: '12.5px', color: '#b42318' }}>{msg}</p>}
        {delRut.filter(e => e.estado === 'revisar' || e.alertas?.length).map(e => <div key={e.id} style={{ marginTop: '8px', background: e.estado === 'revisar' ? '#fffbeb' : '#f8fafc', border: '1px solid #f0e2b6', borderRadius: '10px', padding: '8px 10px', fontSize: '12.5px' }}>
          <b>Acta N° {e.numero} · {fechaCL(e.fecha)} · contrato {contratos[e.contrato_id] || '—'}</b> {e.estado !== 'revisar' && <span style={{ color: e.estado === 'aprobada' ? '#067647' : '#b42318' }}>· {e.estado}{e.revision_nota ? `: ${e.revision_nota}` : ''}</span>}
          <ul style={{ margin: '4px 0 0', paddingLeft: '18px', color: '#92400e' }}>{(e.alertas || []).map((a: any, i: number) => <li key={i}>{a.texto}</li>)}</ul>
          {esJefe && e.estado === 'revisar' && <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}><input value={nota[e.id] || ''} onChange={ev => setNota({ ...nota, [e.id]: ev.target.value })} placeholder="Comentario (opcional)" style={{ ...input, maxWidth: '300px' }} /><button onClick={() => resolver(e, 'aprobada')} style={{ ...btn(true), padding: '6px 12px' }}>Está bien</button><button onClick={() => resolver(e, 'objetada')} style={{ ...btn(false, true), padding: '6px 12px' }}>Objetar</button></div>}
        </div>)}
      </div>

      <div id="acta" style={{ ...card, fontSize: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #16213E', paddingBottom: '6px', marginBottom: '8px' }}>
          <div><b>INDELI Montaje y Construcción Limitada</b> · RUT 79.866.670-3<br />REGISTRO INDIVIDUAL DE ENTREGA, RENOVACIÓN Y REPOSICIÓN DE EPP</div>
          <div style={{ textAlign: 'right' }}>Código: REG-SST-EPP-01<br />Revisión: 00 · 08/09/2026</div>
        </div>
        <p style={{ margin: '0 0 8px' }}><b>Trabajador:</b> {t0?.trabajador_nombre} · <b>RUT:</b> {t0?.trabajador_rut} · <b>Cargo:</b> {t0?.cargo || '—'} · <b>Talla calzado:</b> {t0?.talla_calzado || '—'} · <b>Talla ropa:</b> {t0?.talla_ropa || '—'}</p>
        <p style={{ margin: '0 0 6px', color: '#667085' }}>Movimiento: I = entrega inicial · R = renovación programada · P = reposición por deterioro, pérdida, contaminación, incompatibilidad o cambio de riesgo.</p>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['Fecha', 'Mov.', 'EPP entregado', 'Marca / modelo', 'N.º serie', 'Talla', 'Cant.', 'Certificación / ISP', 'Motivo', 'EPP retirado', 'Contrato', 'Firma'].map(h => <th key={h} style={{ border: '1px solid #98a2b3', padding: '4px', background: '#f2f4f7', textAlign: 'left' }}>{h}</th>)}</tr></thead>
          <tbody>{filas.map(({ e, i }) => <tr key={i.id}>
            {[fechaCL(e.fecha), i.movimiento, i.item_nombre, i.marca || '', i.serie || '', i.talla || '', i.cantidad, i.certificacion || '', i.motivo || '', i.estado_retirado || '', contratos[e.contrato_id] || ''].map((v, k) => <td key={k} style={{ border: '1px solid #98a2b3', padding: '4px' }}>{v}</td>)}
            <td style={{ border: '1px solid #98a2b3', padding: '2px', height: '34px' }}>{e.firma && <img src={e.firma} alt="firma" style={{ maxHeight: '30px', maxWidth: '90px' }} />}</td></tr>)}</tbody>
        </table>
        <p style={{ margin: '10px 0 0', color: '#475467' }}>Declaración: el trabajador declara haber recibido gratuitamente los EPP indicados, adecuados a los riesgos de sus labores y en condiciones de uso, con información e instrucción sobre su colocación, ajuste, limitaciones, inspección previa, limpieza, mantención, almacenamiento y recambio, y se compromete a usarlos correctamente e informar de inmediato cualquier pérdida, daño o defecto. La firma no libera a la entidad empleadora de sus obligaciones legales ni autoriza descuentos por la entrega ordinaria de EPP.</p>
      </div>
    </>}
  </>)
}
