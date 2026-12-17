// Excel de cuentas por pagar: resumen (por semana y por mes), detalle de facturas y totales por proveedor.
export type FilaPorPagar = { vence: string | null, estado: string, proveedor: string, rut: string, documento: string, folio: number, centro: string, emision: string | null, total: number, pagado: number, saldo: number, lote: string }
export type TramoResumen = { etiqueta: string, monto: number, n: number }

const fmtF = (v: string | null) => v ? v.split('-').reverse().join('-') : ''

export async function generarExcelPorPagar(filas: FilaPorPagar[], semanas: TramoResumen[], meses: TramoResumen[], opts: { fecha: string, filtro?: string }): Promise<{ blob: Blob, nombre: string }> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook(); const AZUL = 'FF1B4F9C'
  const cab = (r: any) => r.eachCell((c: any) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } } })
  const total = filas.reduce((t, f) => t + f.saldo, 0)

  const w1 = wb.addWorksheet('Resumen')
  w1.columns = [{ width: 30 }, { width: 18 }, { width: 12 }]
  w1.addRow([`Cuentas por pagar · al ${fmtF(opts.fecha)}`]).font = { bold: true, size: 13 }
  w1.addRow([opts.filtro || 'Todas las facturas pendientes']).font = { italic: true, color: { argb: 'FF667085' } }
  w1.addRow([`Total por pagar: ${Math.round(total).toLocaleString('es-CL')} · ${filas.length} facturas`]).font = { bold: true }
  w1.addRow([])
  const tabla = (titulo: string, l: TramoResumen[]) => {
    w1.addRow([titulo]).font = { bold: true, size: 12 }
    cab(w1.addRow(['Período', 'Monto por pagar', 'Facturas']))
    l.forEach(t => { const r = w1.addRow([t.etiqueta, Math.round(t.monto), t.n]); r.getCell(2).numFmt = '#,##0' })
    const r = w1.addRow(['Total', Math.round(l.reduce((a, t) => a + t.monto, 0)), l.reduce((a, t) => a + t.n, 0)]); r.font = { bold: true }; r.getCell(2).numFmt = '#,##0'
    w1.addRow([])
  }
  tabla('Cuánto hay que pagar, semana a semana', semanas)
  tabla('Cuánto hay que pagar, por mes', meses)

  const w2 = wb.addWorksheet('Facturas por pagar')
  w2.columns = [{ width: 12 }, { width: 22 }, { width: 38 }, { width: 14 }, { width: 24 }, { width: 11 }, { width: 30 }, { width: 12 }, { width: 15 }, { width: 15 }, { width: 16 }, { width: 18 }]
  cab(w2.addRow(['Vence', 'Estado', 'Proveedor', 'RUT', 'Documento', 'Folio', 'Centro de costo', 'Emisión', 'Total', 'Pagado', 'Saldo por pagar', 'Lote de pago']))
  ;[...filas].sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999') || b.saldo - a.saldo).forEach(f => {
    const r = w2.addRow([fmtF(f.vence), f.estado, f.proveedor, f.rut, f.documento, f.folio, f.centro, fmtF(f.emision), Math.round(f.total), Math.round(f.pagado), Math.round(f.saldo), f.lote])
    ;[9, 10, 11].forEach(i => { r.getCell(i).numFmt = '#,##0' }); if (/vencida/.test(f.estado)) r.getCell(2).font = { color: { argb: 'FFB42318' }, bold: true }
  })
  const rt = w2.addRow(['TOTAL', '', '', '', '', '', '', '', '', '', Math.round(total), '']); rt.font = { bold: true }; rt.getCell(11).numFmt = '#,##0'
  w2.views = [{ state: 'frozen', ySplit: 1 }]; w2.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 12 } }

  const w3 = wb.addWorksheet('Por proveedor')
  w3.columns = [{ width: 44 }, { width: 14 }, { width: 10 }, { width: 16 }]
  cab(w3.addRow(['Proveedor', 'RUT', 'Facturas', 'Saldo por pagar']))
  const pp = new Map<string, { n: string, rut: string, c: number, m: number }>()
  filas.forEach(f => { const o = pp.get(f.rut) || { n: f.proveedor, rut: f.rut, c: 0, m: 0 }; o.c++; o.m += f.saldo; pp.set(f.rut, o) })
  ;[...pp.values()].sort((a, b) => b.m - a.m).forEach(p => { const r = w3.addRow([p.n, p.rut, p.c, Math.round(p.m)]); r.getCell(4).numFmt = '#,##0' })
  const r3 = w3.addRow(['TOTAL', '', filas.length, Math.round(total)]); r3.font = { bold: true }; r3.getCell(4).numFmt = '#,##0'

  const buf = await wb.xlsx.writeBuffer()
  return { blob: new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nombre: `Cuentas_por_pagar_${opts.fecha}.xlsx` }
}
