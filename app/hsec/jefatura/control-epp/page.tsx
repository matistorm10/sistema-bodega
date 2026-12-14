'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { AZUL, fondoPagina } from '@/lib/theme'
import { useUsuarioActual } from '@/lib/useUsuarioActual'
import { card } from '@/components/programa/ui'

type Mes = { mes: string, cliente: number, ppto: number, real: number, pendiente: number }
type Centro = { unidad_id: string, nombre: string, desde: string | null, hasta: string | null, tiene_partida: boolean, cliente: number, ppto: number, real: number, pendiente: number, meses: Mes[] }
const $ = (n: number) => Math.round(n).toLocaleString('es-CL')
const nombreMes = (m: string) => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm - 1, 1).toLocaleDateString('es-CL', { month: 'short', year: 'numeric' }) }
const colorUso = (p: number) => p > 100 ? '#c0392b' : p >= 80 ? '#b7791f' : '#1e8e4e'

// Control de costo de EPP: solo la partida EPP de cada centro de costo vigente, tomada de Finanzas (presupuesto vs costo real de Kame).
export default function ControlEpp() {
  const { usuario, cargando: cargandoUsuario } = useUsuarioActual()
  const puede = usuario?.rol === 'admin' || usuario?.rol === 'gerente_general' || !!usuario?.esJefeHsec
  const [centros, setCentros] = useState<Centro[]>([]); const [cargando, setCargando] = useState(true); const [err, setErr] = useState('')
  const [cerrado, setCerrado] = useState<Record<string, boolean>>({}); const [mes, setMes] = useState('')

  useEffect(() => {
    if (!usuario || !puede) return
    supabase.rpc('hsec_control_epp').then(({ data, error }) => { if (error) setErr(error.message); setCentros((data || []) as Centro[]); setCargando(false) })
  }, [usuario, puede])

  const mesesTodos = [...new Set(centros.flatMap(c => c.meses.map(m => m.mes)))].sort()
  // Con un mes elegido, cada centro muestra solo las cifras de ese mes
  const vista: Centro[] = centros.map(c => { if (!mes) return c; const m = c.meses.find(x => x.mes === mes); return { ...c, cliente: m?.cliente || 0, ppto: m?.ppto || 0, real: m?.real || 0, pendiente: m?.pendiente || 0, meses: c.meses } })
  const tot = vista.filter(c => c.ppto > 0).reduce((a, c) => ({ ppto: a.ppto + c.ppto, real: a.real + c.real }), { ppto: 0, real: 0 })
  const resumenMes = mesesTodos.map(m => { const f = centros.map(c => c.meses.find(x => x.mes === m)).filter(Boolean) as Mes[]; return { mes: m, ppto: f.reduce((t, x) => t + x.ppto, 0), real: f.reduce((t, x) => t + x.real, 0) } })
  const cab = <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1.2rem', background: '#fff', borderRadius: '16px', padding: '14px 20px', flexWrap: 'wrap', boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 8px 24px rgba(16,24,40,0.06)' }}>
    <Link href="/hsec/jefatura" style={{ fontSize: '13px', color: AZUL, textDecoration: 'none' }}>← Panel de Jefatura</Link>
    <h1 style={{ fontSize: '20px', fontWeight: 600, margin: 0 }}>Control de costo de EPP</h1>
  </div>
  const wrap = (c: React.ReactNode) => <main style={fondoPagina}><div style={{ padding: '1.2rem', fontFamily: 'system-ui,sans-serif', maxWidth: '900px', margin: '0 auto' }}>{cab}{c}</div></main>
  if (cargandoUsuario || cargando) return wrap(<p style={{ fontSize: '13px', color: '#999' }}>Cargando...</p>)
  if (!puede) return wrap(<p style={{ fontSize: '13px', color: '#999' }}>No tienes acceso a esta sección.</p>)

  return wrap(<>
    <p style={{ fontSize: '12.5px', color: '#667085', margin: '0 0 12px' }}>Compara el <b>presupuesto de la partida EPP</b> con el <b>costo real</b> que Finanzas asigna a esa partida desde Kame (montos netos). Solo se muestra esta partida; el resto de las finanzas no es visible aquí.</p>
    {mesesTodos.length > 0 && <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '12px' }}>
      <span style={{ fontSize: '12.5px', fontWeight: 600 }}>Ver:</span>
      <button onClick={() => setMes('')} style={{ padding: '6px 12px', borderRadius: '20px', fontSize: '12.5px', cursor: 'pointer', border: `1px solid ${!mes ? AZUL : '#d0d5dd'}`, background: !mes ? AZUL : '#fff', color: !mes ? '#fff' : '#344054' }}>Todo el período</button>
      {mesesTodos.map(m => <button key={m} onClick={() => setMes(m)} style={{ padding: '6px 12px', borderRadius: '20px', fontSize: '12.5px', cursor: 'pointer', border: `1px solid ${mes === m ? AZUL : '#d0d5dd'}`, background: mes === m ? AZUL : '#fff', color: mes === m ? '#fff' : '#344054' }}>{nombreMes(m)}</button>)}
    </div>}
    {err && <p style={{ fontSize: '13px', color: '#b42318' }}>No se pudo cargar: {err}</p>}
    {tot.ppto > 0 && <div style={{ ...card, marginBottom: '12px', display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
      <div><div style={{ fontSize: '11px', color: '#667085' }}>Presupuesto EPP{mes ? ` · ${nombreMes(mes)}` : ''}</div><div style={{ fontSize: '20px', fontWeight: 700 }}>${$(tot.ppto)}</div></div>
      <div><div style={{ fontSize: '11px', color: '#667085' }}>Costo real</div><div style={{ fontSize: '20px', fontWeight: 700 }}>${$(tot.real)}</div></div>
      <div><div style={{ fontSize: '11px', color: '#667085' }}>Disponible</div><div style={{ fontSize: '20px', fontWeight: 700, color: tot.ppto - tot.real < 0 ? '#c0392b' : '#1e8e4e' }}>${$(tot.ppto - tot.real)}</div></div>
      <div><div style={{ fontSize: '11px', color: '#667085' }}>Uso</div><div style={{ fontSize: '20px', fontWeight: 700, color: colorUso((tot.real / tot.ppto) * 100) }}>{Math.round((tot.real / tot.ppto) * 100)}%</div></div>
    </div>}

    {resumenMes.length > 0 && <div style={{ ...card, marginBottom: '12px' }}>
      <h2 style={{ fontSize: '15px', margin: '0 0 6px' }}>Resumen por mes (todos los centros)</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
        <thead><tr style={{ textAlign: 'right', color: '#667085' }}><th style={{ textAlign: 'left', padding: '4px 6px' }}>Mes</th><th style={{ padding: '4px 6px' }}>Presupuesto</th><th style={{ padding: '4px 6px' }}>Costo real</th><th style={{ padding: '4px 6px' }}>Diferencia</th><th style={{ padding: '4px 6px' }}>Uso</th></tr></thead>
        <tbody>{resumenMes.map(m => <tr key={m.mes} onClick={() => setMes(m.mes)} style={{ borderTop: '1px solid #eef1f6', textAlign: 'right', cursor: 'pointer', background: mes === m.mes ? '#f0f5ff' : undefined }}><td style={{ textAlign: 'left', padding: '4px 6px' }}>{nombreMes(m.mes)}</td><td style={{ padding: '4px 6px' }}>{m.ppto ? $(m.ppto) : '—'}</td><td style={{ padding: '4px 6px' }}>{$(m.real)}</td><td style={{ padding: '4px 6px', color: m.ppto && m.ppto - m.real < 0 ? '#c0392b' : undefined }}>{m.ppto ? $(m.ppto - m.real) : '—'}</td><td style={{ padding: '4px 6px', color: m.ppto ? colorUso((m.real / m.ppto) * 100) : undefined }}>{m.ppto ? Math.round((m.real / m.ppto) * 100) + '%' : '—'}</td></tr>)}</tbody>
      </table>
      <p style={{ fontSize: '11px', color: '#98a2b3', margin: '6px 0 0' }}>El presupuesto solo cuenta en los meses donde está cargado; los meses sin presupuesto muestran solo el costo real. Pincha un mes para ver cada centro en ese mes.</p>
    </div>}
    {vista.length === 0 && <p style={{ fontSize: '13px', color: '#667085' }}>No hay centros de costo vigentes.</p>}
    {vista.map(c => { const sin = c.ppto <= 0; const uso = sin ? 0 : (c.real / c.ppto) * 100; return (
      <div key={c.unidad_id} style={{ ...card, marginBottom: '12px' }}>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: '16px', margin: 0 }}>{c.nombre}</h2>
          {c.desde && <span style={{ fontSize: '12px', color: '#98a2b3' }}>presupuesto {nombreMes(c.desde.slice(0, 7))} – {c.hasta ? nombreMes(c.hasta.slice(0, 7)) : '…'}</span>}
          {!c.tiene_partida && <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '20px', background: '#f2f4f7', color: '#667085' }}>sin partida EPP en Finanzas</span>}
        </div>
        <div style={{ display: 'flex', gap: '22px', flexWrap: 'wrap', margin: '10px 0 8px' }}>
          <div><div style={{ fontSize: '11px', color: '#667085' }}>Presupuesto</div><div style={{ fontSize: '17px', fontWeight: 700 }}>{sin ? 'sin definir' : '$' + $(c.ppto)}</div></div>
          <div><div style={{ fontSize: '11px', color: '#667085' }}>Costo real</div><div style={{ fontSize: '17px', fontWeight: 700 }}>${$(c.real)}</div></div>
          {!sin && <div><div style={{ fontSize: '11px', color: '#667085' }}>{c.ppto - c.real < 0 ? 'Excedido en' : 'Disponible'}</div><div style={{ fontSize: '17px', fontWeight: 700, color: c.ppto - c.real < 0 ? '#c0392b' : '#1e8e4e' }}>${$(Math.abs(c.ppto - c.real))}</div></div>}
          {!sin && <div><div style={{ fontSize: '11px', color: '#667085' }}>Uso</div><div style={{ fontSize: '17px', fontWeight: 700, color: colorUso(uso) }}>{Math.round(uso)}%</div></div>}
        </div>
        {!sin && <div style={{ height: '10px', background: '#eef1f6', borderRadius: '6px', overflow: 'hidden' }}><div style={{ width: `${Math.min(100, uso)}%`, height: '100%', background: colorUso(uso) }} /></div>}
        {c.cliente > 0 && c.cliente !== c.ppto && <p style={{ fontSize: '11.5px', color: '#98a2b3', margin: '6px 0 0' }}>Presupuesto informado al cliente: ${$(c.cliente)} (arriba se usa tu presupuesto interno).</p>}
        {Math.abs(c.pendiente) > 0.5 && <p style={{ fontSize: '11.5px', color: '#b54708', margin: '6px 0 0' }}>Hay ${$(c.pendiente)} de gasto en la cuenta EPP de Kame que Finanzas aún no asigna a la partida; cuando lo asigne, se suma al costo real.</p>}
        {c.meses.length > 0 && <>
          <button onClick={() => setCerrado(a => ({ ...a, [c.unidad_id]: !a[c.unidad_id] }))} style={{ background: 'none', border: 'none', color: AZUL, fontSize: '12.5px', cursor: 'pointer', padding: '8px 0 0' }}>{!cerrado[c.unidad_id] ? '▾ Ocultar detalle por mes' : '▸ Ver detalle por mes'}</button>
          {!cerrado[c.unidad_id] && <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', marginTop: '6px' }}>
            <thead><tr style={{ textAlign: 'right', color: '#667085' }}><th style={{ textAlign: 'left', padding: '4px 6px' }}>Mes</th><th style={{ padding: '4px 6px' }}>Presupuesto</th><th style={{ padding: '4px 6px' }}>Costo real</th><th style={{ padding: '4px 6px' }}>Diferencia</th></tr></thead>
            <tbody>{c.meses.map(m => <tr key={m.mes} style={{ borderTop: '1px solid #eef1f6', textAlign: 'right', background: mes === m.mes ? '#f0f5ff' : undefined }}><td style={{ textAlign: 'left', padding: '4px 6px' }}>{nombreMes(m.mes)}</td><td style={{ padding: '4px 6px' }}>{m.ppto ? $(m.ppto) : '—'}</td><td style={{ padding: '4px 6px' }}>{$(m.real)}</td><td style={{ padding: '4px 6px', color: m.ppto && m.ppto - m.real < 0 ? '#c0392b' : undefined }}>{m.ppto ? $(m.ppto - m.real) : '—'}</td></tr>)}</tbody>
          </table>}
        </>}
      </div>) })}
  </>)
}
