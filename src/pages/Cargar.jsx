import { useState, useRef, useEffect } from 'react'
import { analizar, guardar, correrCruce, nutrirConIA, totales, resumen, TIPOS } from '../lib/cargar'
import { Aviso, Tarjeta } from '../components/ui'

export default function Cargar() {
  const [items, setItems] = useState([])        // archivos analizados
  const [over, setOver] = useState(false)
  const [estado, setEstado] = useState('')      // texto de avance
  const [trabajando, setTrabajando] = useState(false)
  const [resultado, setResultado] = useState(null)
  const [error, setError] = useState('')
  const [tot, setTot] = useState(null)
  const input = useRef()

  const [res, setRes] = useState(null)
  const refrescar = () => { totales().then(setTot).catch(() => {}); resumen().then(setRes).catch(() => {}) }
  useEffect(() => { refrescar() }, [])

  async function nutrir() {
    setTrabajando(true); setError('')
    setEstado('Leyendo campo Consulta de leads Internet y completando teléfonos y emails faltantes…')
    try { await nutrirConIA(); setEstado('Listo. Corré el cruce para ver si mejoró.') }
    catch (e) { setError(e.message); setEstado('') }
    setTrabajando(false)
  }

  async function agregar(files) {
    setError(''); setResultado(null)
    const nuevos = []
    for (const f of files) {
      setEstado(`Leyendo ${f.name}…`)
      try { nuevos.push(await analizar(f)) } catch (e) { nuevos.push({ file: f, tipo: null, filas: 0, registros: [], error: e.message }) }
    }
    setEstado('')
    setItems(v => [...v, ...nuevos])
  }

  async function procesar() {
    setTrabajando(true); setError(''); setResultado(null)
    try {
      // primero leads, al final preventas
      const orden = [...items].filter(i => i.tipo).sort((a, b) => (a.tipo === 'preventas') - (b.tipo === 'preventas'))
      for (const it of orden) {
        await guardar(it, (n, t) => setEstado(`Guardando ${it.file.name}: ${n.toLocaleString('es-AR')} de ${t.toLocaleString('es-AR')}`))
      }
      setEstado('Cruzando leads con preventas… (puede tardar unos segundos)')
      setResultado(await correrCruce())
      setItems([])
      refrescar()
    } catch (e) { setError(e.message) }
    setEstado(''); setTrabajando(false)
  }

  async function soloCruzar() {
    setTrabajando(true); setError(''); setResultado(null); setEstado('Cruzando leads con preventas…')
    try { setResultado(await correrCruce()); refrescar() } catch (e) { setError(e.message) }
    setEstado(''); setTrabajando(false)
  }

  const validos = items.filter(i => i.tipo)
  return (
    <div style={{ maxWidth: 900 }}>
      <div className="grid grid-cols-5 gap-3 mb-4">
        <Tarjeta titulo="Leads Celer" valor={tot ? tot.celer.toLocaleString('es-AR') : '…'} detalle="en la base" />
        <Tarjeta titulo="Leads Derivado" valor={tot ? tot.derivado.toLocaleString('es-AR') : '…'} detalle="en la base" />
        <Tarjeta titulo="Conversaciones Darwin" valor={tot ? (tot.darwin ?? 0).toLocaleString('es-AR') : '…'} detalle="en la base" />
        <Tarjeta titulo="Ingresos turnera" valor={tot ? (tot.turnera ?? 0).toLocaleString('es-AR') : '…'} detalle="visitas a salones" />
        <Tarjeta titulo="Preventas" valor={tot ? tot.preventas.toLocaleString('es-AR') : '…'} detalle="en la base" />
      </div>

      <div className={`dropzone ${over ? 'active' : ''} ${items.length ? 'filled' : ''}`}
        onClick={() => input.current.click()}
        onDragOver={e => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); agregar([...e.dataTransfer.files]) }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Arrastrá acá los reportes o hacé clic para elegirlos</div>
        <div style={{ fontSize: 11, color: '#7a9a72', marginTop: 4 }}>Celer (Leads por Facilitadores) · Derivado · Darwin (conversaciones) · Turnera (ingresos a salones) · PV Vinculadas — se detecta solo cuál es cada uno. Podés subir varios a la vez.</div>
        <input ref={input} type="file" multiple accept=".xls,.xlsx,.csv,.txt" style={{ display: 'none' }}
          onChange={e => { agregar([...e.target.files]); e.target.value = '' }} />
      </div>

      {items.length > 0 && (
        <div className="card mt-4">
          <table className="dark-table">
            <thead><tr><th>Archivo</th><th>Reporte</th><th>Registros</th><th>Período</th><th></th></tr></thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i}>
                  <td>{it.file.name}</td>
                  <td>{it.tipo ? <span className="badge badge-green">{TIPOS[it.tipo].nombre}</span> : <span className="badge badge-red">{it.error}</span>}</td>
                  <td>{it.tipo ? `${it.registros.length.toLocaleString('es-AR')} de ${it.filas.toLocaleString('es-AR')} filas` : '—'}</td>
                  <td>{it.desde ? `${it.desde} → ${it.hasta}` : '—'}</td>
                  <td><button className="btn-ghost" disabled={trabajando} onClick={() => setItems(v => v.filter((_, j) => j !== i))}>Quitar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="filter-bar mt-3">
            <button className="btn-primary" disabled={trabajando || !validos.length} onClick={procesar}>Cargar y cruzar</button>
            <span style={{ fontSize: 11, color: '#7a9a72' }}>Si un registro ya estaba cargado, se actualiza (no se duplica). Los vínculos confirmados o rechazados a mano no se tocan.</span>
          </div>
        </div>
      )}

      {estado && <div className="mt-4"><Aviso>{estado}</Aviso></div>}
      {error && <div className="mt-4"><Aviso tipo="error">{error}</Aviso></div>}

      {res && (
        <div className="mt-4">
          {resultado && <Aviso tipo="ok">Cruce terminado.</Aviso>}
          <div className="grid grid-cols-3 gap-3 mt-3">
            <Tarjeta titulo="Preventas a medir" valor={res.medibles} detalle={`${res.preventas} en la base − ${res.internas} internas o excluidas`} />
            <Tarjeta titulo="% con origen digital" valor={`${res.pct_digital ?? 0}%`} detalle={`${res.digital} de ${res.medibles} preventas`} color="#B5E000" />
            <Tarjeta titulo="Con origen digital" valor={res.digital} color="#B5E000" detalle={`${res.digital - (res.digital_por_cita || 0) - (res.digital_por_turnera || 0)} con lead digital concreto · ${res.digital_por_cita || 0} por cita vendedor · ${res.digital_por_turnera || 0} por turnera`} />
            <Tarjeta titulo="Presencial (De Paso)" valor={res.presencial} detalle="De Paso confirmado por la turnera y otros orígenes" />
            <Tarjeta titulo="Origen sin asignar" valor={res.sin_asignar} color="#f0a030" detalle={`De Paso fuera de la turnera · ${res.leads_sin_asignar} leads`} />
            <Tarjeta titulo="Para confirmar" valor={res.posibles} color="#f0a030" detalle="ver pestaña Confirmar" />
            <Tarjeta titulo="Sin vínculo" valor={res.sin_vinculo} color="#ef5350" />
            <Tarjeta titulo="Con ingreso a salón" valor={res.con_ingreso} detalle="preventas que figuran en la turnera" />
            <Tarjeta titulo="Vinculadas por turnera" valor={res.via_turnera} detalle="lead hallado a través del ingreso" />
          </div>
        </div>
      )}

      <div className="mt-6">
        <button className="btn-ghost" disabled={trabajando} onClick={soloCruzar}>Volver a cruzar sin cargar archivos</button>
        <span style={{ fontSize: 11, color: '#3a5230', marginLeft: 8 }}>Útil después de corregir el catálogo de vendedores.</span>
      </div>

      <div className="mt-4 card" style={{ padding: '20px 24px', borderColor: '#B5E000', borderWidth: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 700, color: '#B5E000', fontSize: 15, marginBottom: 4 }}>✦ Enriquecer leads con IA</div>
            <div style={{ fontSize: 12, color: '#7a9a72' }}>Lee el campo Consulta de los leads Internet (Celer) y completa teléfonos y emails faltantes. Después corré el cruce para ver si mejoró el % digital.</div>
          </div>
          <button
            style={{ background: '#B5E000', color: '#0a0a0a', border: 'none', borderRadius: 8, padding: '12px 28px', fontSize: 14, fontWeight: 800, cursor: trabajando ? 'not-allowed' : 'pointer', opacity: trabajando ? 0.6 : 1, whiteSpace: 'nowrap', flexShrink: 0 }}
            disabled={trabajando} onClick={nutrir}>
            {trabajando ? 'Enriqueciendo…' : '✦ Enriquecer con IA'}
          </button>
        </div>
      </div>
    </div>
  )
}
