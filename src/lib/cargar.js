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
  const r = {}
  for (const k of Object.keys(row)) {
    r[k.toLowerCase().replace(/\s+/g, '_')] = row[k]
  }

  const nombre   = r['nombre'] || r['nombre_completo'] || r['name'] || ''
  const telefono = r['teléfono'] || r['telefono'] || r['tel'] || r['phone'] || ''
  const email    = r['email'] || r['correo'] || r['mail'] || ''
  const consulta = r['consulta'] || r['comentario'] || r['mensaje'] || r['comments'] || ''
  const id_ext   = r['id'] || r['id_lead'] || r['lead_id'] || ''
  const fecha    = r['fecha'] || r['fecha_creación'] || r['created_at'] || null

  if (!nombre && !email && !telefono) return null

  const tels   = telefono ? [limpiarTel(telefono)].filter(Boolean) : []
  const emails = email    ? [email.toLowerCase().trim()] : []

  return {
    id_externo: String(id_ext || `${tipo}-${nombre}-${email}`).slice(0, 100),
    fuente:     tipo,
    nombre:     nombre.trim(),
    tels,
    emails,
    consulta:   consulta.trim() || null,
    fecha_lead: fecha || null,
  }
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
