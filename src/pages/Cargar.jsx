import { useState, useRef, useEffect } from 'react'
import { analizar, guardar, correrCruce, nutrirConIA, totales, resumen, TIPOS } from '../lib/cargar'
import { Aviso, Tarjeta } from '../components/ui'

// ── Paleta
const C = {
  accent: '#B5E000',
  accentDim: '#8aab00',
  dark: '#0a0a0a',
  card: '#111a0f',
  border: '#1a2a17',
  text1: '#e8f5e2',
  text2: '#7a9a72',
  text3: '#3a5230',
  bad: '#ef5350',
  warn: '#f0a030',
}

// ── Tipos separados en dos categorías
const TIPO_DATOS = ['celer', 'derivado', 'darwin', 'turnera']
const TIPO_PREVENTAS = ['preventas']

function Badge({ children, color }) {
  return (
    <span style={{
      background: color + '22', color, borderRadius: 99,
      padding: '2px 10px', fontSize: 11, fontWeight: 700, letterSpacing: '.03em'
    }}>{children}</span>
  )
}

function KPICard({ titulo, valor, detalle, color }) {
  return (
    <div style={{
      background: C.card, border: `1px solid ${C.border}`, borderRadius: 10,
      padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 4
    }}>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: C.text2 }}>{titulo}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color: color || C.text1, lineHeight: 1 }}>{valor ?? '…'}</div>
      {detalle && <div style={{ fontSize: 11, color: C.text3 }}>{detalle}</div>}
    </div>
  )
}

export default function Cargar() {
  const [items, setItems]           = useState([])
  const [over, setOver]             = useState(false)
  const [estado, setEstado]         = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [resultado, setResultado]   = useState(null)
  const [error, setError]           = useState('')
  const [tot, setTot]               = useState(null)
  const [res, setRes]               = useState(null)
  const [guardadoOk, setGuardadoOk] = useState(false)
  const input = useRef()

  const refrescar = () => {
    totales().then(setTot).catch(() => {})
    resumen().then(setRes).catch(() => {})
  }
  useEffect(() => { refrescar() }, [])

  async function agregar(files) {
    setError(''); setResultado(null); setGuardadoOk(false)
    const nuevos = []
    for (const f of files) {
      setEstado(`Leyendo ${f.name}…`)
      try { nuevos.push(await analizar(f)) }
      catch (e) { nuevos.push({ file: f, tipo: null, filas: 0, registros: [], error: e.message }) }
    }
    setEstado('')
    setItems(v => [...v, ...nuevos])
  }

  // ── FORZAR GUARDADO en Supabase (sin cruce)
  async function forzarGuardado() {
    setTrabajando(true); setError(''); setResultado(null); setGuardadoOk(false)
    try {
      const orden = [...items].filter(i => i.tipo)
        .sort((a, b) => (a.tipo === 'preventas') - (b.tipo === 'preventas'))
      for (const it of orden) {
        await guardar(it, (n, t) =>
          setEstado(`Guardando ${it.file.name}: ${n.toLocaleString('es-AR')} de ${t.toLocaleString('es-AR')} registros en la nube…`))
      }
      setGuardadoOk(true)
      setEstado('✓ Todos los datos quedaron guardados en la nube. Podés cerrar y los datos persisten.')
      setItems([])
      refrescar()
    } catch (e) { setError(e.message) }
    setTrabajando(false)
  }

  // ── GUARDAR + CRUZAR
  async function procesarYCruzar() {
    setTrabajando(true); setError(''); setResultado(null); setGuardadoOk(false)
    try {
      const orden = [...items].filter(i => i.tipo)
        .sort((a, b) => (a.tipo === 'preventas') - (b.tipo === 'preventas'))
      for (const it of orden) {
        await guardar(it, (n, t) =>
          setEstado(`Guardando ${it.file.name}: ${n.toLocaleString('es-AR')} de ${t.toLocaleString('es-AR')}`))
      }
      setEstado('Cruzando leads con preventas… (puede tardar unos segundos)')
      setResultado(await correrCruce())
      setItems([])
      refrescar()
    } catch (e) { setError(e.message) }
    setEstado(''); setTrabajando(false)
  }

  async function soloCruzar() {
    setTrabajando(true); setError(''); setResultado(null)
    setEstado('Cruzando leads con preventas…')
    try { setResultado(await correrCruce()); refrescar() }
    catch (e) { setError(e.message) }
    setEstado(''); setTrabajando(false)
  }

  async function nutrir() {
    setTrabajando(true); setError('')
    setEstado('Leyendo campo Consulta de leads Internet y completando teléfonos y emails faltantes…')
    try { await nutrirConIA(); setEstado('Listo. Corré el cruce para ver si mejoró.') }
    catch (e) { setError(e.message); setEstado('') }
    setTrabajando(false)
  }

  const validos = items.filter(i => i.tipo)
  const datosItems = validos.filter(i => TIPO_DATOS.includes(i.tipo))
  const preventasItems = validos.filter(i => TIPO_PREVENTAS.includes(i.tipo))

  return (
    <div style={{ maxWidth: 980, display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* ── KPIs en la nube */}
      <div>
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: C.text2, marginBottom: 10 }}>
          Datos guardados en la nube
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10 }}>
          <KPICard titulo="Leads Internet" valor={tot ? tot.celer.toLocaleString('es-AR') : '…'} detalle="Celer en la base" color={C.accent} />
          <KPICard titulo="Leads Derivado" valor={tot ? tot.derivado.toLocaleString('es-AR') : '…'} detalle="CRM en la base" />
          <KPICard titulo="Conversaciones Darwin" valor={tot ? (tot.darwin ?? 0).toLocaleString('es-AR') : '…'} detalle="en la base" />
          <KPICard titulo="Ingresos Turnera" valor={tot ? (tot.turnera ?? 0).toLocaleString('es-AR') : '…'} detalle="visitas a salones" />
          <KPICard titulo="Preventas" valor={tot ? tot.preventas.toLocaleString('es-AR') : '…'} detalle="en la base" />
        </div>
      </div>

      {/* ── Zona de carga */}
      <div>
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: C.text2, marginBottom: 10 }}>
          Cargar nuevos reportes
        </div>

        {/* Drop zone */}
        <div
          onClick={() => input.current.click()}
          onDragOver={e => { e.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); agregar([...e.dataTransfer.files]) }}
          style={{
            border: `2px dashed ${over ? C.accent : C.border}`,
            borderRadius: 12, padding: '28px 24px', textAlign: 'center',
            cursor: 'pointer', background: over ? C.accent + '08' : C.card,
            transition: '.2s'
          }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>☁️</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.text1 }}>Arrastrá los reportes acá o hacé clic para elegirlos</div>
          <div style={{ fontSize: 12, color: C.text2, marginTop: 6 }}>
            Celer · Derivado · Darwin · Turnera · Preventas — se detecta automáticamente el tipo
          </div>
          <input ref={input} type="file" multiple accept=".xls,.xlsx,.csv,.txt" style={{ display: 'none' }}
            onChange={e => { agregar([...e.target.files]); e.target.value = '' }} />
        </div>
      </div>

      {/* ── Lista de archivos cargados */}
      {items.length > 0 && (
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, overflow: 'hidden' }}>
          {/* Encabezado con resumen por categoría */}
          <div style={{ padding: '12px 16px', borderBottom: `1px solid ${C.border}`, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700, fontSize: 13, color: C.text1 }}>Archivos listos para guardar</span>
            {datosItems.length > 0 && <Badge color={C.accent}>📊 {datosItems.length} reporte{datosItems.length > 1 ? 's' : ''} de leads</Badge>}
            {preventasItems.length > 0 && <Badge color={C.warn}>🗂 {preventasItems.length} reporte{preventasItems.length > 1 ? 's' : ''} de preventas</Badge>}
            {validos.length < items.length && <Badge color={C.bad}>⚠ {items.length - validos.length} no reconocido{items.length - validos.length > 1 ? 's' : ''}</Badge>}
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${C.border}` }}>
                {['Archivo', 'Tipo', 'Registros', 'Período', ''].map(h => (
                  <th key={h} style={{ padding: '8px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: C.text2 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${C.border}` }}>
                  <td style={{ padding: '10px 14px', fontSize: 12, color: C.text1, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.file.name}</td>
                  <td style={{ padding: '10px 14px' }}>
                    {it.tipo
                      ? <Badge color={TIPO_PREVENTAS.includes(it.tipo) ? C.warn : C.accent}>{TIPOS[it.tipo].nombre}</Badge>
                      : <Badge color={C.bad}>{it.error}</Badge>}
                  </td>
                  <td style={{ padding: '10px 14px', fontSize: 12, color: C.text2 }}>
                    {it.tipo ? `${it.registros.length.toLocaleString('es-AR')} de ${it.filas.toLocaleString('es-AR')} filas` : '—'}
                  </td>
                  <td style={{ padding: '10px 14px', fontSize: 12, color: C.text3 }}>
                    {it.desde ? `${it.desde} → ${it.hasta}` : '—'}
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <button disabled={trabajando}
                      onClick={() => setItems(v => v.filter((_, j) => j !== i))}
                      style={{ background: 'none', border: `1px solid ${C.border}`, color: C.text2, borderRadius: 6, padding: '3px 10px', fontSize: 11, cursor: 'pointer' }}>
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Botones de acción — separados claramente */}
          <div style={{ padding: '16px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* FORZAR GUARDADO — acción principal */}
            <button
              disabled={trabajando || !validos.length}
              onClick={forzarGuardado}
              style={{
                background: C.accent, color: '#0a0a0a', border: 'none', borderRadius: 8,
                padding: '10px 22px', fontSize: 13, fontWeight: 800, cursor: trabajando || !validos.length ? 'not-allowed' : 'pointer',
                opacity: trabajando || !validos.length ? 0.6 : 1, display: 'flex', alignItems: 'center', gap: 8
              }}>
              ☁️ Forzar guardado en la nube
            </button>

            {/* GUARDAR + CRUZAR */}
            <button
              disabled={trabajando || !validos.length}
              onClick={procesarYCruzar}
              style={{
                background: 'transparent', color: C.accent, border: `1px solid ${C.accent}`, borderRadius: 8,
                padding: '10px 22px', fontSize: 13, fontWeight: 700, cursor: trabajando || !validos.length ? 'not-allowed' : 'pointer',
                opacity: trabajando || !validos.length ? 0.6 : 1
              }}>
              ⚡ Guardar y cruzar con preventas
            </button>

            <span style={{ fontSize: 11, color: C.text3, marginLeft: 4 }}>
              "Forzar guardado" guarda todo sin cruzar. Los datos persisten aunque no cargues preventas.
            </span>
          </div>
        </div>
      )}

      {/* ── Estado / progreso */}
      {estado && (
        <div style={{
          background: guardadoOk ? C.accent + '15' : C.card,
          border: `1px solid ${guardadoOk ? C.accent : C.border}`,
          borderRadius: 10, padding: '12px 16px', fontSize: 13,
          color: guardadoOk ? C.accent : C.text1
        }}>
          {estado}
        </div>
      )}
      {error && (
        <div style={{ background: '#ef535015', border: `1px solid ${C.bad}`, borderRadius: 10, padding: '12px 16px', fontSize: 13, color: C.bad }}>
          ✗ {error}
        </div>
      )}

      {/* ── Resultado del cruce */}
      {resultado && res && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ background: C.accent + '15', border: `1px solid ${C.accent}`, borderRadius: 10, padding: '12px 16px', fontSize: 13, color: C.accent, fontWeight: 700 }}>
            ✓ Cruce completado — {res.pct_digital ?? 0}% con origen digital ({res.digital} de {res.medibles} preventas)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10 }}>
            <KPICard titulo="Preventas a medir"      valor={res.medibles}   detalle={`${res.preventas} en la base − ${res.internas} internas`} />
            <KPICard titulo="% con origen digital"   valor={`${res.pct_digital ?? 0}%`} color={C.accent} detalle={`${res.digital} preventas trazadas`} />
            <KPICard titulo="Con origen digital"     valor={res.digital}    color={C.accent} />
            <KPICard titulo="Presencial (De Paso)"   valor={res.presencial} detalle="confirmado por turnera" />
            <KPICard titulo="Para confirmar"         valor={res.posibles}   color={C.warn} detalle="ver pestaña Confirmar" />
            <KPICard titulo="Sin vínculo"            valor={res.sin_vinculo} color={C.bad} />
          </div>
        </div>
      )}

      {/* ── Acciones sin archivos */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button disabled={trabajando} onClick={soloCruzar}
          style={{
            background: 'transparent', color: C.text2, border: `1px solid ${C.border}`, borderRadius: 8,
            padding: '8px 16px', fontSize: 12, cursor: 'pointer', opacity: trabajando ? 0.6 : 1
          }}>
          ⟳ Volver a cruzar sin cargar archivos
        </button>
        <span style={{ fontSize: 11, color: C.text3 }}>Útil después de corregir el catálogo de vendedores.</span>
      </div>

      {/* ── Enriquecer con IA */}
      <div style={{
        background: C.card, border: `1px solid ${C.accent}`, borderRadius: 12,
        padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap'
      }}>
        <div>
          <div style={{ fontWeight: 800, color: C.accent, fontSize: 15, marginBottom: 4 }}>✦ Enriquecer leads con IA</div>
          <div style={{ fontSize: 12, color: C.text2, maxWidth: 520 }}>
            Lee el campo Consulta de los leads de Internet (Celer) y completa teléfonos y emails faltantes.
            Mejora la tasa de cruce sin necesidad de subir archivos nuevos.
          </div>
        </div>
        <button
          disabled={trabajando} onClick={nutrir}
          style={{
            background: C.accent, color: '#0a0a0a', border: 'none', borderRadius: 8,
            padding: '12px 28px', fontSize: 14, fontWeight: 800,
            cursor: trabajando ? 'not-allowed' : 'pointer', opacity: trabajando ? 0.6 : 1, whiteSpace: 'nowrap', flexShrink: 0
          }}>
          {trabajando ? 'Enriqueciendo…' : '✦ Enriquecer con IA'}
        </button>
      </div>

    </div>
  )
}
