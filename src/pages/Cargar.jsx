import { useState } from 'react'
import * as XLSX from 'xlsx'
import { TIPOS, cargarReporte } from '../lib/cargar'

const GREEN  = '#B5E000'
const BLUE   = '#338ced'
const DARK   = '#172314'
const BORDER = '#1e2d1a'
const TEXT   = '#e8f5e2'
const MUTED  = '#7a9a72'
const DIM    = '#4a6a44'
const RED    = '#ef5350'
const ORANGE = '#f0a030'

// ── Normalizar teléfono: últimos 8 dígitos ────────────────────────────────
function normTel(v) {
  if (!v) return null
  const d = String(v).replace(/\D/g, '')
  return d.length >= 7 ? d.slice(-8) : null
}

// ── Normalizar email ──────────────────────────────────────────────────────
function normEmail(v) {
  if (!v) return null
  const m = String(v).trim().toLowerCase()
  return m.includes('@') ? m : null
}

// ── Normalizar DNI ────────────────────────────────────────────────────────
function normDNI(v) {
  if (!v) return null
  const d = String(v).replace(/\D/g, '')
  return d.length >= 7 ? d : null
}

// ── Leer Excel y devolver filas como objetos ──────────────────────────────
function leerExcel(archivo) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = e => {
      try {
        const wb   = XLSX.read(e.target.result, { type: 'array' })
        const ws   = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' })
        resolve(rows)
      } catch (err) {
        reject(err)
      }
    }
    reader.onerror = reject
    reader.readAsArrayBuffer(archivo)
  })
}

// ── Cruce en memoria ──────────────────────────────────────────────────────
function ejecutarCruceLocal(leads, preventas) {
  // Indexar preventas por tel (3 columnas), email y DNI
  const porTel   = new Map()
  const porEmail = new Map()
  const porDNI   = new Map()

  for (const p of preventas) {
    const r = {}
    for (const k of Object.keys(p)) r[k.toLowerCase().replace(/[\s\/]/g, '_')] = p[k]

    const tels = [
      normTel(r['celular_personal']),
      normTel(r['telefono_personal']),
      normTel(r['telefono_laboral']),
      normTel(r['celular_laboral']),
    ].filter(Boolean)

    const email = normEmail(r['email'])
    const dni   = normDNI(r['dni'] || r['cuil_cuit'])
    const pv    = r['pv_solicitud'] || r['pvsolicitud'] || ''
    const fecha = r['fecha'] || ''
    const nombre = r['nombre'] || ''

    const preventa = { pv, fecha, nombre, email, tels, dni }

    tels.forEach(t => { if (!porTel.has(t))   porTel.set(t, []);   porTel.get(t).push(preventa)   })
    if (email) {        if (!porEmail.has(email)) porEmail.set(email, []); porEmail.get(email).push(preventa) }
    if (dni)   {        if (!porDNI.has(dni))   porDNI.set(dni, []);   porDNI.get(dni).push(preventa)   }
  }

  // Cruzar leads
  let vinculadas        = 0
  let sin_vinculo       = 0
  let vinculadas_digital = 0
  const detalle = []

  for (const lead of leads) {
    const tels   = (lead.tels  || []).map(t => normTel(t)).filter(Boolean)
    const emails = (lead.emails || []).map(e => normEmail(e)).filter(Boolean)
    const dni    = normDNI(lead.dni)

    let match = null

    // Buscar por tel
    for (const t of tels) {
      if (porTel.has(t)) { match = { via: 'tel', preventa: porTel.get(t)[0] }; break }
    }
    // Buscar por email
    if (!match) {
      for (const e of emails) {
        if (porEmail.has(e)) { match = { via: 'email', preventa: porEmail.get(e)[0] }; break }
      }
    }
    // Buscar por DNI
    if (!match && dni && porDNI.has(dni)) {
      match = { via: 'dni', preventa: porDNI.get(dni)[0] }
    }

    if (match) {
      vinculadas++
      if (['celer', 'derivado'].includes(lead.fuente)) vinculadas_digital++
      detalle.push({ lead, match })
    } else {
      sin_vinculo++
    }
  }

  return {
    total_leads:        leads.length,
    total_preventas:    preventas.length,
    vinculadas,
    vinculadas_digital,
    sin_vinculo,
    tasa_digital:       preventas.length > 0
      ? Math.round((vinculadas_digital / preventas.length) * 1000) / 10
      : 0,
    detalle,
  }
}

export default function Cargar() {
  const [archivoLeads,     setArchivoLeads]     = useState(null)
  const [tipoLeads,        setTipoLeads]        = useState('')
  const [archivoPreventas, setArchivoPreventas] = useState(null)
  const [cargando,         setCargando]         = useState(false)
  const [cruzando,         setCruzando]         = useState(false)
  const [resultadoCarga,   setResultadoCarga]   = useState(null)
  const [resultadoCruce,   setResultadoCruce]   = useState(null)
  const [error,            setError]            = useState(null)

  // ── Paso 1: cargar leads en Supabase ─────────────────────────────────────
  async function handleCargar(e) {
    e.preventDefault()
    if (!archivoLeads || !tipoLeads) return
    setCargando(true)
    setError(null)
    setResultadoCarga(null)
    setResultadoCruce(null)
    try {
      const res = await cargarReporte(archivoLeads, tipoLeads)
      setResultadoCarga(res)
    } catch (err) {
      setError(err.message || 'Error al cargar el archivo')
    } finally {
      setCargando(false)
    }
  }

  // ── Paso 2: cruce en memoria ──────────────────────────────────────────────
  async function handleCruce() {
    if (!archivoLeads || !archivoPreventas) return
    setCruzando(true)
    setError(null)
    setResultadoCruce(null)
    try {
      const [rowsLeads, rowsPreventas] = await Promise.all([
        leerExcel(archivoLeads),
        leerExcel(archivoPreventas),
      ])

      // Normalizar leads del Excel (mismas columnas que el reporte)
      const leads = rowsLeads.map(row => {
        const r = {}
        for (const k of Object.keys(row)) r[k.toLowerCase().replace(/[\s\/]/g, '_')] = row[k]
        const codArea = String(r['telcodarea'] || '').replace(/\D/g, '')
        const numTel  = String(r['telnumero']  || '').replace(/\D/g, '')
        const telCompleto = numTel.length >= 6 ? (codArea + numTel) : ''
        return {
          fuente: tipoLeads,
          nombre: `${r['nombre'] || ''} ${r['apellido'] || ''}`.trim(),
          tels:   telCompleto ? [telCompleto] : [],
          emails: r['email'] ? [r['email'].toLowerCase().trim()] : [],
          dni:    String(r['dni'] || '').replace(/\D/g, '') || null,
        }
      }).filter(l => l.tels.length || l.emails.length || l.dni)

      const resultado = ejecutarCruceLocal(leads, rowsPreventas)
      setResultadoCruce(resultado)
    } catch (err) {
      setError(err.message || 'Error al ejecutar el cruce')
    } finally {
      setCruzando(false)
    }
  }

  const r = resultadoCruce

  return (
    <div style={{ padding: '24px', maxWidth: 680, margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      <h2 style={{ color: GREEN, marginBottom: 24 }}>Marketing · Cruce de reportes</h2>

      {/* ── Formulario ── */}
      <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20, marginBottom: 16 }}>
        <p style={{ color: TEXT, fontWeight: 600, marginBottom: 16 }}>Paso 1 — Cargar reporte de leads</p>

        <form onSubmit={handleCargar} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 13, color: MUTED }}>Tipo</span>
            <select value={tipoLeads} onChange={e => setTipoLeads(e.target.value)} required
              style={{ background: '#0d1a0b', border: `1px solid ${BORDER}`, color: TEXT, borderRadius: 6, padding: '8px 12px', fontSize: 14 }}>
              <option value="">Seleccioná…</option>
              {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 13, color: MUTED }}>Archivo de leads (.xlsx)</span>
            <input type="file" accept=".xlsx,.xls,.csv" required
              onChange={e => { setArchivoLeads(e.target.files[0]); setResultadoCruce(null) }}
              style={{ background: '#0d1a0b', border: `1px solid ${BORDER}`, color: TEXT, borderRadius: 6, padding: '8px 12px', fontSize: 14 }} />
          </label>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="submit" disabled={cargando || !archivoLeads || !tipoLeads}
              style={{ background: cargando ? DIM : GREEN, color: '#0d1a0b', border: 'none', borderRadius: 8,
                padding: '9px 20px', fontSize: 14, fontWeight: 700, cursor: cargando ? 'not-allowed' : 'pointer' }}>
              {cargando ? 'Guardando…' : 'Guardar en base'}
            </button>
            {resultadoCarga && (
              <span style={{ fontSize: 13, color: GREEN }}>✓ {resultadoCarga.insertados} leads guardados</span>
            )}
          </div>
        </form>
      </div>

      {/* ── Cruce ── */}
      <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20, marginBottom: 16 }}>
        <p style={{ color: TEXT, fontWeight: 600, marginBottom: 4 }}>Paso 2 — Cruzar con preventas</p>
        <p style={{ color: DIM, fontSize: 12, marginBottom: 16 }}>
          El reporte de preventas no se guarda — solo se usa para calcular el cruce.
        </p>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
          <span style={{ fontSize: 13, color: MUTED }}>Reporte de preventas (.xlsx)</span>
          <input type="file" accept=".xlsx,.xls,.csv"
            onChange={e => { setArchivoPreventas(e.target.files[0]); setResultadoCruce(null) }}
            style={{ background: '#0d1a0b', border: `1px solid ${BORDER}`, color: TEXT, borderRadius: 6, padding: '8px 12px', fontSize: 14 }} />
        </label>

        <button onClick={handleCruce}
          disabled={cruzando || !archivoLeads || !archivoPreventas}
          style={{ background: (!archivoLeads || !archivoPreventas) ? '#1a2a1a' : cruzando ? DIM : BLUE,
            color: (!archivoLeads || !archivoPreventas) ? MUTED : '#fff',
            border: 'none', borderRadius: 8, padding: '9px 20px', fontSize: 14, fontWeight: 700,
            cursor: (cruzando || !archivoLeads || !archivoPreventas) ? 'not-allowed' : 'pointer' }}>
          {cruzando ? 'Cruzando…' : '⟳ Ejecutar cruce'}
        </button>

        {/* ── Resultado ── */}
        {r && (
          <div style={{ marginTop: 20, paddingTop: 20, borderTop: `1px solid ${BORDER}` }}>
            {/* KPI principal */}
            <div style={{ display: 'flex', gap: 24, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 40, fontWeight: 800, color: GREEN, lineHeight: 1 }}>{r.tasa_digital}%</div>
                <div style={{ fontSize: 12, color: DIM, marginTop: 4 }}>origen digital</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <Row label="Vinculadas digital" value={r.vinculadas_digital} color={GREEN} />
                <Row label="Total vinculadas"   value={r.vinculadas}         color={TEXT}  />
                <Row label="Sin vínculo"        value={r.sin_vinculo}        color={RED}   />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <Row label="Leads procesados"  value={r.total_leads}      color={MUTED} />
                <Row label="Total preventas"   value={r.total_preventas}  color={MUTED} />
              </div>
            </div>

            {/* Barra de conversión */}
            <div style={{ background: '#0d1a0b', borderRadius: 6, height: 8, overflow: 'hidden' }}>
              <div style={{ background: GREEN, height: '100%',
                width: `${Math.min(r.tasa_digital, 100)}%`, transition: 'width 0.6s ease' }} />
            </div>
            <p style={{ fontSize: 11, color: DIM, marginTop: 6 }}>
              {r.vinculadas_digital} de {r.total_preventas} preventas con origen digital confirmado
            </p>
          </div>
        )}
      </div>

      {error && (
        <div style={{ background: '#2d1a1a', border: `1px solid ${RED}`, borderRadius: 8, padding: 12, color: RED, fontSize: 13 }}>
          {error}
        </div>
      )}
    </div>
  )
}

function Row({ label, value, color }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <span style={{ fontSize: 12, color: MUTED, minWidth: 140 }}>{label}:</span>
      <strong style={{ fontSize: 13, color }}>{value}</strong>
    </div>
  )
}
