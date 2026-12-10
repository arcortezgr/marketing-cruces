// src/lib/cargar.js
// Funciones para carga de reportes, nutrición con IA y cruce con preventas

import { createClient } from '@supabase/supabase-js'
import * as XLSX from 'xlsx'

// ─── Supabase ────────────────────────────────────────────────────────────────

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'http://localhost',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sin-clave'
)

// ─── Tipos de reporte ────────────────────────────────────────────────────────

export const TIPOS = {
  celer:    { label: 'Celer' },
  derivado: { label: 'Derivado' },
  darwin:   { label: 'Darwin Seguros' },
}

// ─── Webhooks n8n ────────────────────────────────────────────────────────────

const WEBHOOK_NUTRIR = 'https://finanzasgr.app.n8n.cloud/webhook/mkt-nutrir-ia'
const WEBHOOK_CRUCE  = 'https://finanzasgr.app.n8n.cloud/webhook/mkt-ejecutar-cruce'

// ─── Cargar reporte ──────────────────────────────────────────────────────────

/**
 * Lee el archivo Excel/CSV y hace upsert de los leads en Supabase.
 * @param {File} archivo
 * @param {'celer'|'derivado'|'darwin'} tipo
 * @returns {Promise<{ insertados: number, actualizados: number }>}
 */
export async function cargarReporte(archivo, tipo) {
  const buffer = await archivo.arrayBuffer()

  const wb   = XLSX.read(buffer, { type: 'array' })
  const ws   = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(ws, { defval: '' })

  if (!rows.length) throw new Error('El archivo no tiene filas.')

  const leads = rows.map(r => mapearFila(r, tipo)).filter(Boolean)

  if (!leads.length) throw new Error('No se encontraron leads válidos en el archivo.')

  const { data, error } = await supabase
    .from('leads')
    .upsert(leads, { onConflict: 'id_externo,fuente', ignoreDuplicates: false })
    .select('id')

  if (error) throw new Error(`Error Supabase: ${error.message}`)

  return { insertados: data?.length ?? leads.length, actualizados: 0 }
}

function mapearFila(row, tipo) {
  // Normalizar claves: minúsculas sin espacios
  const r = {}
  for (const k of Object.keys(row)) {
    r[k.toLowerCase().replace(/\s+/g, '_')] = row[k]
  }

  // Columnas exactas del reporte de Celer/Derivado:
  // Nombre, Email, TELNUMERO, TELCODAREA, Consulta, ID, Fecha de consulta
  const nombre   = r['nombre']    || r['nombre_completo'] || r['name'] || ''
  const apellido = r['apellido']  || ''
  const emailRaw = r['email']     || r['mail_community'] || r['correo'] || ''
  const codArea  = String(r['telcodarea'] || '').replace(/\D/g, '')
  const numTel   = String(r['telnumero']  || '').replace(/\D/g, '')
  const consulta = r['consulta']  || r['comentario'] || ''
  const id_ext   = String(r['id'] || r['job_seq'] || `${tipo}-${nombre}-${emailRaw}`).slice(0, 100)
  const fecha    = r['fecha_de_consulta'] || r['fecha'] || null
  const dni      = String(r['dni'] || '').replace(/\D/g, '') || null

  // Construir teléfono: codArea + numTel, o buscar en consulta como fallback
  let telCompleto = ''
  if (numTel.length >= 6) {
    telCompleto = codArea ? codArea + numTel : numTel
  }

  const email = normEmail(emailRaw)

  // Si no hay ni email ni tel ni nombre, descartar
  if (!nombre && !email && !telCompleto) return null

  const telLimpio = telCompleto ? limpiarTel(telCompleto) : ''
  const tels   = telLimpio ? [telLimpio] : []
  const tels8  = tels.map(t => t.slice(-8))
  const tels7  = tels.map(t => t.slice(-7))
  const emails = email ? [email] : []

  return {
    id_externo:  id_ext,
    fuente:      tipo,
    nombre:      `${nombre} ${apellido}`.trim(),
    tels,
    tels8,
    tels7,
    emails,
    emails_base: emails,
    consulta:    consulta.trim() || null,
    fecha_lead:  fecha || null,
    dni:         dni || null,
  }
}

function normEmail(v) {
  if (!v) return null
  const m = String(v).trim().toLowerCase()
  if (!m.includes('@')) return null
  if (/notiene|sin_?mail|^nn@|^no@|^x+@|ejemplo|^correo@/.test(m)) return null
  return m
}

function limpiarTel(raw) {
  let t = String(raw).replace(/\D/g, '')
  if (t.startsWith('54')) t = t.slice(2)
  if (t.startsWith('9'))  t = t.slice(1)
  if (t.startsWith('0'))  t = t.slice(1)
  if (t.startsWith('15')) t = t.slice(2)
  return t.length >= 7 ? t : ''
}

// ─── Nutrir con IA (MKT-01) ──────────────────────────────────────────────────

/**
 * Llama al webhook de n8n que enriquece leads sin teléfono usando Claude.
 * @returns {Promise<void>}
 */
export async function nutrirConIA() {
  const res = await fetch(WEBHOOK_NUTRIR, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ trigger: 'manual', ts: Date.now() }),
  })

  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`MKT-01 error ${res.status}: ${txt}`)
  }

  const json = await res.json().catch(() => ({}))
  const data = Array.isArray(json) ? json[0] : json
  return {
    leads_actualizados: Number(data.leads_actualizados) || 0,
    vinculadas_digital: data.vinculadas_digital ?? null,
    vinculadas:         data.vinculadas         ?? null,
    sin_vinculo:        data.sin_vinculo         ?? null,
    posibles:           data.posibles            ?? null,
    preventas:          data.preventas           ?? null,
  }
}

// ─── Ejecutar cruce (MKT-02) ─────────────────────────────────────────────────

/**
 * Llama al webhook de n8n que ejecuta ejecutar_cruce() en Supabase.
 * @returns {Promise<{
 *   vinculadas_digital: number,
 *   vinculadas: number,
 *   sin_vinculo: number,
 *   posibles: number,
 *   preventas: number,
 *   internas: number,
 *   con_ingreso: number,
 * }>}
 */
export async function ejecutarCruce() {
  const res = await fetch(WEBHOOK_CRUCE, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ trigger: 'manual', ts: Date.now() }),
  })

  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`MKT-02 error ${res.status}: ${txt}`)
  }

  const json = await res.json()
  const data = Array.isArray(json) ? json[0] : json

  return {
    vinculadas_digital: data.vinculadas_digital ?? 0,
    vinculadas:         data.vinculadas         ?? 0,
    sin_vinculo:        data.sin_vinculo         ?? 0,
    posibles:           data.posibles            ?? 0,
    preventas:          data.preventas           ?? 0,
    internas:           data.internas            ?? 0,
    con_ingreso:        data.con_ingreso          ?? 0,
  }
}
