import { useState } from 'react'
import { TIPOS, cargarReporte, nutrirConIA, ejecutarCruce } from '../lib/cargar'

const GREEN  = '#B5E000'
const BLUE   = '#338ced'
const DARK   = '#172314'
const BORDER = '#1e2d1a'
const TEXT   = '#e8f5e2'
const MUTED  = '#7a9a72'
const DIM    = '#4a6a44'
const RED    = '#ef5350'
const ORANGE = '#f0a030'

// ── Pasos del nutrir para mostrar progreso ──────────────────────────────────
const PASOS_NUTRIR = [
  { id: 1, label: 'Buscando leads sin datos completos…'   },
  { id: 2, label: 'Leyendo campo Consulta con regex…'     },
  { id: 3, label: 'Completando con IA los que faltan…'    },
  { id: 4, label: 'Guardando en base de datos…'           },
  { id: 5, label: 'Ejecutando cruce con preventas…'       },
]

export default function Cargar() {
  const [archivo,         setArchivo]         = useState(null)
  const [tipo,            setTipo]            = useState('')
  const [cargando,        setCargando]        = useState(false)
  const [nutriendo,       setNutriendo]       = useState(false)
  const [pasoActual,      setPasoActual]      = useState(0)
  const [cruzando,        setCruzando]        = useState(false)
  const [resultadoCarga,  setResultadoCarga]  = useState(null)   // { insertados }
  const [resultadoNutrir, setResultadoNutrir] = useState(null)   // { leads_actualizados, vinculadas_digital, ... }
  const [resultadoCruce,  setResultadoCruce]  = useState(null)
  const [error,           setError]           = useState(null)

  // ── Paso 0: cargar reporte ─────────────────────────────────────────────────
  async function handleCargar(e) {
    e.preventDefault()
    if (!archivo || !tipo) return
    setCargando(true)
    setError(null)
    setResultadoCarga(null)
    setResultadoNutrir(null)
    setResultadoCruce(null)
    try {
      const res = await cargarReporte(archivo, tipo)
      setResultadoCarga(res)
    } catch (err) {
      setError(err.message || 'Error al cargar el archivo')
    } finally {
      setCargando(false)
    }
  }

  // ── Paso 1: nutrir con IA ─────────────────────────────────────────────────
  async function handleNutrir() {
    setNutriendo(true)
    setError(null)
    setResultadoNutrir(null)
    setResultadoCruce(null)
    setPasoActual(1)

    // Avanzar pasos visualmente mientras espera la respuesta
    const timers = []
    timers.push(setTimeout(() => setPasoActual(2),  3000))
    timers.push(setTimeout(() => setPasoActual(3), 10000))
    timers.push(setTimeout(() => setPasoActual(4), 90000))
    timers.push(setTimeout(() => setPasoActual(5),110000))

    try {
      const res = await nutrirConIA()   // espera hasta ~3 min
      timers.forEach(clearTimeout)
      setResultadoNutrir(res)
      setPasoActual(0)

      // Si el resultado ya trae el cruce (vinculadas_digital), mostrarlo
      if (res.vinculadas_digital != null) {
        setResultadoCruce({
          vinculadas_digital: res.vinculadas_digital,
          vinculadas:         res.vinculadas,
          sin_vinculo:        res.sin_vinculo,
          posibles:           res.posibles,
          preventas:          res.preventas,
        })
      }
    } catch (err) {
      timers.forEach(clearTimeout)
      setError(err.message || 'Error al nutrir con IA')
      setPasoActual(0)
    } finally {
      setNutriendo(false)
    }
  }

  // ── Paso 2: cruce manual ──────────────────────────────────────────────────
  async function handleCruce() {
    setCruzando(true)
    setError(null)
    try {
      const res = await ejecutarCruce()
      setResultadoCruce(res)
    } catch (err) {
      setError(err.message || 'Error al ejecutar el cruce')
    } finally {
      setCruzando(false)
    }
  }

  const pct = resultadoCruce?.preventas
    ? Math.round((resultadoCruce.vinculadas_digital / (resultadoCruce.preventas - (resultadoCruce.internas || 0))) * 1000) / 10
    : null

  const nutrirListo = !!resultadoCarga && !nutriendo

  return (
    <div style={{ padding: '24px', maxWidth: 640, margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      <h2 style={{ color: GREEN, marginBottom: 24 }}>Cargar reporte</h2>

      {/* ── Formulario ── */}
      <form onSubmit={handleCargar} style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 28 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 13, color: MUTED }}>Tipo de reporte</span>
          <select value={tipo} onChange={e => setTipo(e.target.value)} required
            style={{ background: DARK, border: `1px solid ${BORDER}`, color: TEXT, borderRadius: 6, padding: '8px 12px', fontSize: 14 }}>
            <option value="">Seleccioná un tipo…</option>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 13, color: MUTED }}>Archivo</span>
          <input type="file" accept=".xlsx,.xls,.csv" required
            onChange={e => setArchivo(e.target.files[0])}
            style={{ background: DARK, border: `1px solid ${BORDER}`, color: TEXT, borderRadius: 6, padding: '8px 12px', fontSize: 14 }} />
        </label>

        <button type="submit" disabled={cargando || !archivo || !tipo}
          style={{ background: cargando ? DIM : GREEN, color: '#0d1a0b', border: 'none', borderRadius: 8,
            padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: cargando ? 'not-allowed' : 'pointer', alignSelf: 'flex-start' }}>
          {cargando ? 'Cargando…' : 'Cargar reporte'}
        </button>
      </form>

      {/* ── Resultado carga ── */}
      {resultadoCarga && (
        <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 14, marginBottom: 20 }}>
          <p style={{ color: GREEN, fontWeight: 700, marginBottom: 4 }}>✓ Reporte cargado</p>
          <p style={{ color: MUTED, fontSize: 13 }}>{resultadoCarga.insertados} leads procesados</p>
        </div>
      )}

      {/* ── Separador ── */}
      {resultadoCarga && <div style={{ borderTop: `1px solid ${BORDER}`, marginBottom: 20 }} />}

      {/* ── Paso 1: Nutrir ── */}
      {resultadoCarga && (
        <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 16, marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: 1 }}>
              <p style={{ color: TEXT, fontWeight: 600, marginBottom: 4 }}>Paso 1 — Nutrir con IA</p>
              <p style={{ color: DIM, fontSize: 12, marginBottom: nutriendo ? 12 : 0 }}>
                Lee el campo Consulta y completa teléfonos/emails faltantes.
              </p>

              {/* Progreso paso a paso */}
              {nutriendo && pasoActual > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                  {PASOS_NUTRIR.map(p => {
                    const hecho  = p.id < pasoActual
                    const activo = p.id === pasoActual
                    return (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 13, color: hecho ? GREEN : activo ? '#fff' : DIM,
                          fontWeight: activo ? 700 : 400 }}>
                          {hecho ? '✓' : activo ? '⟳' : '○'}
                        </span>
                        <span style={{ fontSize: 12, color: hecho ? GREEN : activo ? '#fff' : DIM }}>
                          {p.label}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Resultado del nutrir */}
              {resultadoNutrir && (
                <p style={{ color: GREEN, fontSize: 12, marginTop: 10 }}>
                  ✓ {resultadoNutrir.leads_actualizados} leads actualizados
                  {resultadoNutrir.vinculadas_digital != null
                    ? ` · cruce incluido (${resultadoNutrir.vinculadas_digital} digital)`
                    : ' · ahora ejecutá el cruce'}
                </p>
              )}
            </div>

            <button onClick={handleNutrir} disabled={!nutrirListo || nutriendo}
              style={{ background: nutriendo ? DIM : GREEN, color: '#0d1a0b', border: 'none', borderRadius: 8,
                padding: '9px 18px', fontSize: 13, fontWeight: 700,
                cursor: (!nutrirListo || nutriendo) ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', alignSelf: 'flex-start' }}>
              {nutriendo ? 'Nutriendo…' : '✦ Nutrir con IA'}
            </button>
          </div>
        </div>
      )}

      {/* ── Paso 2: Cruce ── */}
      {resultadoCarga && (
        <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 16, marginBottom: 20,
          opacity: !resultadoNutrir ? 0.5 : 1 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: 1 }}>
              <p style={{ color: TEXT, fontWeight: 600, marginBottom: 4 }}>Paso 2 — Ejecutar cruce con preventas</p>
              <p style={{ color: DIM, fontSize: 12 }}>
                {!resultadoNutrir
                  ? 'Completá el Paso 1 primero.'
                  : 'Vincula leads con preventas por tel, email y DNI. Tarda ~90 seg.'}
              </p>

              {/* Resultado del cruce */}
              {resultadoCruce && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${BORDER}` }}>
                  <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center' }}>
                    {pct != null && (
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: 32, fontWeight: 800, color: GREEN }}>{pct}%</div>
                        <div style={{ fontSize: 11, color: DIM }}>origen digital</div>
                      </div>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 12, color: MUTED }}>Vinculadas digital: <strong style={{ color: GREEN }}>{resultadoCruce.vinculadas_digital}</strong></span>
                      <span style={{ fontSize: 12, color: MUTED }}>Total vinculadas: <strong style={{ color: TEXT }}>{resultadoCruce.vinculadas}</strong></span>
                      <span style={{ fontSize: 12, color: MUTED }}>Sin vínculo: <strong style={{ color: RED }}>{resultadoCruce.sin_vinculo}</strong></span>
                      <span style={{ fontSize: 12, color: MUTED }}>Posibles: <strong style={{ color: ORANGE }}>{resultadoCruce.posibles}</strong></span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button onClick={handleCruce} disabled={!resultadoNutrir || cruzando}
              style={{ background: !resultadoNutrir ? '#2a3a2a' : cruzando ? DIM : BLUE,
                color: !resultadoNutrir ? MUTED : '#fff', border: 'none', borderRadius: 8,
                padding: '9px 18px', fontSize: 13, fontWeight: 700,
                cursor: (!resultadoNutrir || cruzando) ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', alignSelf: 'flex-start' }}>
              {cruzando ? 'Cruzando…' : '⟳ Ejecutar cruce'}
            </button>
          </div>
        </div>
      )}

      {/* ── Error ── */}
      {error && (
        <div style={{ background: '#2d1a1a', border: `1px solid ${RED}`, borderRadius: 8, padding: 12, color: RED, fontSize: 13 }}>
          {error}
        </div>
      )}
    </div>
  )
}
