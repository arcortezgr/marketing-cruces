import { useState } from 'react'
import { TIPOS, cargarReporte, nutrirConIA, ejecutarCruce } from '../lib/cargar'

export default function Cargar() {
  const [archivo, setArchivo] = useState(null)
  const [tipo, setTipo] = useState('')
  const [cargando, setCargando] = useState(false)
  const [nutriendo, setNutriendo] = useState(false)
  const [cruzando, setCruzando] = useState(false)
  const [resultado, setResultado] = useState(null)
  const [resultadoCruce, setResultadoCruce] = useState(null)
  const [error, setError] = useState(null)

  async function handleCargar(e) {
    e.preventDefault()
    if (!archivo || !tipo) return
    setCargando(true)
    setError(null)
    setResultado(null)
    try {
      const res = await cargarReporte(archivo, tipo)
      setResultado(res)
    } catch (err) {
      setError(err.message || 'Error al cargar el archivo')
    } finally {
      setCargando(false)
    }
  }

  async function handleNutrir() {
    setNutriendo(true)
    setError(null)
    try {
      await nutrirConIA()
      setResultado(r => ({ ...r, _nutrido: true }))
    } catch (err) {
      setError(err.message || 'Error al nutrir con IA')
    } finally {
      setNutriendo(false)
    }
  }

  async function handleCruce() {
    setCruzando(true)
    setError(null)
    setResultadoCruce(null)
    try {
      const res = await ejecutarCruce()
      setResultadoCruce(res)
    } catch (err) {
      setError(err.message || 'Error al ejecutar el cruce')
    } finally {
      setCruzando(false)
    }
  }

  const pct = resultadoCruce
    ? Math.round((resultadoCruce.vinculadas_digital / (resultadoCruce.preventas - (resultadoCruce.internas || 0))) * 1000) / 10
    : null

  return (
    <div style={{ padding: '24px', maxWidth: 640, margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      <h2 style={{ color: '#B5E000', marginBottom: 24 }}>Cargar reporte</h2>

      {/* Formulario de carga */}
      <form onSubmit={handleCargar} style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 32 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 13, color: '#7a9a72' }}>Tipo de reporte</span>
          <select
            value={tipo}
            onChange={e => setTipo(e.target.value)}
            required
            style={{
              background: '#172314', border: '1px solid #1e2d1a', color: '#e8f5e2',
              borderRadius: 6, padding: '8px 12px', fontSize: 14
            }}
          >
            <option value="">Seleccioná un tipo…</option>
            {Object.entries(TIPOS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 13, color: '#7a9a72' }}>Archivo</span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={e => setArchivo(e.target.files[0])}
            required
            style={{
              background: '#172314', border: '1px solid #1e2d1a', color: '#e8f5e2',
              borderRadius: 6, padding: '8px 12px', fontSize: 14
            }}
          />
        </label>

        <button
          type="submit"
          disabled={cargando || !archivo || !tipo}
          style={{
            background: cargando ? '#4a6a44' : '#B5E000',
            color: '#0d1a0b', border: 'none', borderRadius: 8,
            padding: '10px 20px', fontSize: 14, fontWeight: 700,
            cursor: cargando ? 'not-allowed' : 'pointer', alignSelf: 'flex-start'
          }}
        >
          {cargando ? 'Cargando…' : 'Cargar reporte'}
        </button>
      </form>

      {/* Resultado de carga */}
      {resultado && (
        <div style={{
          background: '#172314', border: '1px solid #1e2d1a', borderRadius: 10,
          padding: 16, marginBottom: 24
        }}>
          <p style={{ color: '#B5E000', fontWeight: 700, marginBottom: 8 }}>
            ✓ Reporte cargado correctamente
          </p>
          {resultado.insertados !== undefined && (
            <p style={{ color: '#7a9a72', fontSize: 13 }}>
              {resultado.insertados} leads insertados · {resultado.actualizados ?? 0} actualizados
            </p>
          )}
        </div>
      )}

      {/* Separador */}
      <div style={{ borderTop: '1px solid #1e2d1a', marginBottom: 24 }} />

      {/* Acciones de enriquecimiento y cruce */}
      <h3 style={{ color: '#e8f5e2', fontSize: 15, marginBottom: 16 }}>
        Enriquecimiento y cruce con preventas
      </h3>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Paso 1: Nutrir con IA */}
        <div style={{
          background: '#172314', border: '1px solid #1e2d1a', borderRadius: 10, padding: 16
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p style={{ color: '#e8f5e2', fontWeight: 600, marginBottom: 4 }}>
                Paso 1 — Nutrir información con IA
              </p>
              <p style={{ color: '#4a6a44', fontSize: 12 }}>
                Lee el campo Consulta y completa teléfonos/emails faltantes usando Claude.
              </p>
            </div>
            <button
              onClick={handleNutrir}
              disabled={nutriendo}
              style={{
                background: nutriendo ? '#4a6a44' : '#B5E000',
                color: '#0d1a0b', border: 'none', borderRadius: 8,
                padding: '9px 18px', fontSize: 13, fontWeight: 700,
                cursor: nutriendo ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap'
              }}
            >
              {nutriendo ? 'Nutriendo…' : '✦ Nutrir con IA'}
            </button>
          </div>
          {resultado?._nutrido && (
            <p style={{ color: '#B5E000', fontSize: 12, marginTop: 10 }}>
              ✓ Leads enriquecidos. Ahora ejecutá el cruce.
            </p>
          )}
        </div>

        {/* Paso 2: Ejecutar cruce */}
        <div style={{
          background: '#172314', border: '1px solid #1e2d1a', borderRadius: 10, padding: 16
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p style={{ color: '#e8f5e2', fontWeight: 600, marginBottom: 4 }}>
                Paso 2 — Ejecutar cruce con preventas
              </p>
              <p style={{ color: '#4a6a44', fontSize: 12 }}>
                Vincula leads con preventas por tel, email y DNI. Tarda ~90 seg.
              </p>
            </div>
            <button
              onClick={handleCruce}
              disabled={cruzando}
              style={{
                background: cruzando ? '#4a6a44' : '#338ced',
                color: '#fff', border: 'none', borderRadius: 8,
                padding: '9px 18px', fontSize: 13, fontWeight: 700,
                cursor: cruzando ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap'
              }}
            >
              {cruzando ? 'Cruzando…' : '⟳ Ejecutar cruce'}
            </button>
          </div>

          {/* Resultado del cruce */}
          {resultadoCruce && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #1e2d1a' }}>
              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 28, fontWeight: 800, color: '#B5E000' }}>
                    {pct}%
                  </div>
                  <div style={{ fontSize: 11, color: '#4a6a44' }}>origen digital</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, justifyContent: 'center' }}>
                  <span style={{ fontSize: 12, color: '#7a9a72' }}>
                    Vinculadas digital: <strong style={{ color: '#B5E000' }}>{resultadoCruce.vinculadas_digital}</strong>
                  </span>
                  <span style={{ fontSize: 12, color: '#7a9a72' }}>
                    Total vinculadas: <strong style={{ color: '#e8f5e2' }}>{resultadoCruce.vinculadas}</strong>
                  </span>
                  <span style={{ fontSize: 12, color: '#7a9a72' }}>
                    Sin vínculo: <strong style={{ color: '#ef5350' }}>{resultadoCruce.sin_vinculo}</strong>
                  </span>
                  <span style={{ fontSize: 12, color: '#7a9a72' }}>
                    Posibles: <strong style={{ color: '#f0a030' }}>{resultadoCruce.posibles}</strong>
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div style={{
          marginTop: 16, background: '#2d1a1a', border: '1px solid #ef5350',
          borderRadius: 8, padding: 12, color: '#ef5350', fontSize: 13
        }}>
          {error}
        </div>
      )}
    </div>
  )
}
