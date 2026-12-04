// Excel del lote de facturas aprobadas para pago: una hoja agrupada por centro de costo y otra por proveedor.
export type ItemPago = { clave: string, rut: string, proveedor: string, documento: string, folio: number, emision: string | null, vence: string | null, monto: number, centro: string }

const fmtF = (v: string | null) => v ? v.split('-').reverse().join('-') : ''

export async function generarExcelPagos(items: ItemPago[], opts: { numero?: number | null, fecha: string, nota?: string | null }): Promise<{ blob: Blob, nombre: string }> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const AZUL = 'FF1B4F9C'
  const ws = wb.addWorksheet('Pagos por centro de costo')
  ws.columns = [{ width: 34 }, { width: 38 }, { width: 14 }, { width: 24 }, { width: 12 }, { width: 13 }, { width: 13 }, { width: 16 }]
  ws.addRow([`Facturas aprobadas para pago${opts.numero ? ` · lote N° ${opts.numero}` : ''} · ${fmtF(opts.fecha)}`]).font = { bold: true, size: 13 }
  if (opts.nota) ws.addRow([opts.nota]).font = { italic: true, color: { argb: 'FF667085' } }
  ws.addRow([])
  const cab = ws.addRow(['Centro de costo', 'Proveedor', 'RUT', 'Documento', 'Folio', 'Emisión', 'Vencimiento', 'Monto a pagar'])
  cab.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } } })
  const porCentro = new Map<string, ItemPago[]>()
  items.forEach(i => { const k = i.centro || 'Sin centro de costo'; porCentro.set(k, [...(porCentro.get(k) || []), i]) })
  const centros = [...porCentro.keys()].sort((a, b) => a.localeCompare(b))
  let total = 0
  for (const c of centros) {
    const l = (porCentro.get(c) || []).sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999') || a.proveedor.localeCompare(b.proveedor))
    l.forEach(i => { const r = ws.addRow([c, i.proveedor, i.rut, i.documento, i.folio, fmtF(i.emision), fmtF(i.vence), Math.round(i.monto)]); r.getCell(8).numFmt = '#,##0' })
    const sub = l.reduce((t, i) => t + i.monto, 0); total += sub
    const rs = ws.addRow([`Subtotal ${c}`, '', '', '', '', '', '', Math.round(sub)]); rs.font = { bold: true }; rs.getCell(8).numFmt = '#,##0'
    rs.eachCell(x => { x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF8FF' } } })
    ws.addRow([])
  }
  const rt = ws.addRow(['TOTAL A PAGAR', '', '', '', '', '', '', Math.round(total)]); rt.font = { bold: true, size: 12 }; rt.getCell(8).numFmt = '#,##0'
  ws.views = [{ state: 'frozen', ySplit: 4 }]

  const w2 = wb.addWorksheet('Por proveedor')
  w2.columns = [{ width: 44 }, { width: 14 }, { width: 10 }, { width: 16 }]
  const c2 = w2.addRow(['Proveedor', 'RUT', 'Facturas', 'Monto a pagar'])
  c2.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } } })
  const porProv = new Map<string, { n: string, rut: string, c: number, m: number }>()
  items.forEach(i => { const o = porProv.get(i.rut) || { n: i.proveedor, rut: i.rut, c: 0, m: 0 }; o.c++; o.m += i.monto; porProv.set(i.rut, o) })
  ;[...porProv.values()].sort((a, b) => b.m - a.m).forEach(p => { const r = w2.addRow([p.n, p.rut, p.c, Math.round(p.m)]); r.getCell(4).numFmt = '#,##0' })
  const r2 = w2.addRow(['TOTAL', '', items.length, Math.round(total)]); r2.font = { bold: true }; r2.getCell(4).numFmt = '#,##0'

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  return { blob, nombre: `Pagos_${opts.fecha}${opts.numero ? `_lote${opts.numero}` : ''}.xlsx` }
}

export function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
