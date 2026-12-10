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

// ── Patrones para extraer tel de Consulta ────────────────────────────────
const RE_FB_TEL  = /(?:n.mero_de_whatsapp|n.mero_de_tel.fono|phone_number|mobile.?phone)\s*=\s*(\+?[\d][\d\s\-\.]{7,20})/gi
const RE_CHAT_TEL = /(?:tel[eé]fono|n[uú]mero(?:\s+de\s+contacto)?)[:\s]+(\d{7,12})/gi
const RE_DERIVADO = /Telefono:\s*[-]?(\d{7,12})/gi

function extraerTelDeConsulta(consulta) {
  const c = consulta || ''
  for (const re of [RE_FB_TEL, RE_CHAT_TEL, RE_DERIVADO]) {
    re.lastIndex = 0
    const m = re.exec(c)
    if (m) {
      const t = limpiarTel(m[1])
      if (t) return t
    }
  }
  return null
}

function extraerEmailDeConsulta(consulta) {
  if (!consulta) return null
  const m = consulta.match(/(?:email|correo)\s*[=:]\s*([\w.+\-]+@[\w.\-]+)/i)
         || consulta.match(/([\w.+\-]{2,}@[\w.\-]+\.[a-z]{2,})/i)
  return normEmail(m?.[1])
}

function mapearFila(row, tipo) {
  // Normalizar claves: minúsculas sin espacios
  const r = {}
  for (const k of Object.keys(row)) {
    r[k.toLowerCase().replace(/[\s\/]/g, '_')] = row[k]
  }

  // Columnas exactas del reporte Celer/Derivado
  const nombre   = r['nombre']   || r['nombre_completo'] || r['name'] || ''
  const apellido = r['apellido'] || ''
  const emailRaw = r['email']    || r['mail_community']  || r['correo'] || ''
  const codArea  = String(r['telcodarea'] || '').replace(/\D/g, '')
  const numTel   = String(r['telnumero']  || '').replace(/\D/g, '')
  const consulta = String(r['consulta']   || r['comentario'] || '')
  const id_ext   = String(r['id'] || r['job_seq'] || `${tipo}-${nombre}-${emailRaw}`).slice(0, 100)
  const fecha    = r['fecha_de_consulta'] || r['fecha'] || null
  const dni      = String(r['dni'] || '').replace(/\D/g, '') || null

  // 1. Teléfono: columna directa
  let telLimpio = ''
  if (numTel.length >= 6) {
    telLimpio = limpiarTel(codArea ? codArea + numTel : numTel)
  }
  // 2. Si no tiene, buscarlo en Consulta (Facebook Lead Ads, chat, etc.)
  if (!telLimpio && consulta) {
    telLimpio = extraerTelDeConsulta(consulta) || ''
  }

  // 1. Email: columna directa
  let email = normEmail(emailRaw)
  // 2. Si no tiene, buscarlo en Consulta
  if (!email && consulta) {
    email = extraerEmailDeConsulta(consulta)
  }

  if (!nombre && !email && !telLimpio) return null

  const tels   = telLimpio ? [telLimpio] : []
  const emails = email     ? [email]     : []

  return {
    id_externo:  id_ext,
    fuente:      tipo,
    nombre:      `${nombre} ${apellido}`.trim(),
    tels,
    tels8:       tels.map(t => t.slice(-8)),
    tels7:       tels.map(t => t.slice(-7)),
    emails,
    emails_base: emails,
    consulta:    consulta.trim() || null,
    fecha_lead:  fecha || null,
    dni:         dni   || null,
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
