import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'

const C = {
  bg:     '#0d1a0b',
  card:   '#111b0f',
  border: '#1e2d1a',
  accent: '#B5E000',
  text1:  '#e8f5e2',
  text2:  '#7a9a72',
  text3:  '#3a5230',
  bad:    '#ef5350',
  warn:   '#f0a030',
  blue:   '#338ced',
}

const WEBHOOK_CRUCE = 'https://finanzasgr.app.n8n.cloud/webhook/mkt-ejecutar-cruce'

// Mapeo automático de sub_origen_crudo → nombre display
const CANAL_META = {
  'Facebook Ads':          { icon: '📘', color: '#1877f2' },
  'Instagram Ads':         { icon: '📸', color: '#e1306c' },
  'Darwin':                { icon: '🤖', color: '#B5E000' },
  'WhatsApp Business':     { icon: '💬', color: '#25d366' },
  'Mercado Libre':         { icon: '🛒', color: '#ffe600' },
  'Web Grupo Randazzo':    { icon: '🌐', color: '#338ced' },
  'Google Ads':            { icon: '🔍', color: '#ea4335' },
  'Derivado (otro salón)': { icon: '🔀', color: '#a78bfa' },
  'Otros digitales':       { icon: '📡', color: '#7a9a72' },
}

function mapearOrigen(raw) {
  if (!raw) return 'Otros digitales'
  const r = raw.toLowerCase()
  if (r.includes('facebook') || r.includes(' fb')) return 'Facebook Ads'
  if (r.includes('instagram') || r.includes(' ig')) return 'Instagram Ads'
  if (r.includes('darwin')) return 'Darwin'
  if (r.includes('whatsapp') || r.includes('wsp')) return 'WhatsApp Business'
  if (r.includes('mercado') || r.includes('meli')) return 'Mercado Libre'
  if (r.includes('web') || r.includes('randazzo') || r.includes('sitio')) return 'Web Grupo Randazzo'
  if (r.includes('google') || r.includes('sem')) return 'Google Ads'
  if (r.includes('derivado') || r.includes('referido')) return 'Derivado (otro salón)'
  return 'Otros digitales'
}

function pct(a, b) { return b ? Math.round(10 * a / b) / 10 : 0 }
function fmt(n) { return (n ?? 0).toLocaleString('es-AR') }
function colorPct(v) { return v >= 60 ? C.accent : v >= 30 ? C.warn : C.bad }

// ── Gráfico de torta SVG
function TortaSVG({ segmentos, size = 180 }) {
  const r = size / 2 - 10
  const cx = size / 2, cy = size / 2
  let acum = 0
  const total = segmentos.reduce((s, g) => s + g.valor, 0)
  if (total === 0) return <div style={{ width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.text3, fontSize: 12 }}>Sin datos</div>

  const arcos = segmentos.map(seg => {
    const frac = seg.valor / total
    const ang = frac * 2 * Math.PI
    const x1 = cx + r * Math.sin(acum * 2 * Math.PI)
    const y1 = cy - r * Math.cos(acum * 2 * Math.PI)
    acum += frac
    const x2 = cx + r * Math.sin(acum * 2 * Math.PI)
    const y2 = cy - r * Math.cos(acum * 2 * Math.PI)
    const large = ang > Math.PI ? 1 : 0
    return { ...seg, x1, y1, x2, y2, large, cx, cy, r, frac }
  })

  return (
    <svg width={size} height={size} style={{ overflow: 'visible' }}>
      {arcos.map((a, i) => (
        <path key={i}
          d={`M ${a.cx} ${a.cy} L ${a.x1} ${a.y1} A ${a.r} ${a.r} 0 ${a.large} 1 ${a.x2} ${a.y2} Z`}
          fill={a.color}
          opacity={0.9}
          stroke={C.card}
          strokeWidth={2}
        />
      ))}
      {/* Donut hole */}
      <circle cx={cx} cy={cy} r={r * 0.52} fill={C.card} />
    </svg>
  )
}

export default function Metricas() {
  const [cargando, setCargando] = useState(true)
  const [crucando, setCrucando] = useState(false)
  const [cruceStatus, setCruceStatus] = useState({ tipo: 'idle', msg: '' })
  const [ultima, setUltima]     = useState(null)

  // Resumen del cruce (vista resumen_cruce)
  const [resumen, setResumen] = useState(null)

  // Distribución de leads por origen
  const [distribOrigen, setDistribOrigen] = useState({
    internet: 0,
    paso: 0,
    cita: 0,
    llamados: 0,
    otros: 0,
  })

  // Sub-origenes de Internet
  const [suborigenes, setSuborigenes] = useState([])

  async function cargarDatos() {
    setCargando(true)
    try {
      // ── Resumen del cruce
      const { data: res } = await supabase.from('resumen_cruce').select('*').single()
      setResumen(res)

      // ── Distribución de leads por fuente/origen
      const { data: leadsAll } = await supabase
        .from('leads')
        .select('fuente, sub_origen_crudo, origen')

      if (leadsAll) {
        const dist = { internet: 0, paso: 0, cita: 0, llamados: 0, otros: 0 }
        const subMap = {}

        for (const l of leadsAll) {
          const f = (l.fuente || '').toLowerCase()
          const o = (l.origen || l.sub_origen_crudo || '').toLowerCase()

          if (f === 'celer' || f === 'derivado' || f === 'darwin') {
            // Si tiene origen de paso lo clasificamos aparte
            const esPaso = o.includes('paso') || o.includes('presencial') || o.includes('walk')
            if (esPaso) {
              dist.paso++
            } else {
              dist.internet++
              const nombre = mapearOrigen(l.sub_origen_crudo || l.origen)
              subMap[nombre] = (subMap[nombre] || 0) + 1
            }
          } else if (o.includes('paso') || o.includes('presencial') || f === 'presencial' || f === 'paso') {
            dist.paso++
          } else if (o.includes('cita') || o.includes('vendedor')) {
            dist.cita++
          } else if (o.includes('llamado') || o.includes('entrante') || o.includes('saliente')) {
            dist.llamados++
          } else {
            dist.otros++
          }
        }

        setDistribOrigen(dist)
        const subArr = Object.entries(subMap)
          .map(([nombre, leads]) => ({ nombre, leads }))
          .sort((a, b) => b.leads - a.leads)
        setSuborigenes(subArr)
      }

      setUltima(new Date())
    } catch (e) {
      console.error('Error al cargar métricas:', e)
    }
    setCargando(false)
  }

  async function ejecutarCruce() {
    setCrucando(true)
    setCruceStatus({ tipo: 'loading', msg: 'Ejecutando cruce… puede tardar hasta 30 segundos' })
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 90000)
      const r = await fetch(WEBHOOK_CRUCE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trigger: 'metricas', ts: Date.now() }),
        signal: ctrl.signal,
      })
      clearTimeout(timer)
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const json = await r.json().catch(() => ({}))
      const vinc = json.vinculadas_digital ?? json.vinculadas ?? '—'
      const total = json.preventas ?? '—'
      setCruceStatus({ tipo: 'ok', msg: `✓ Cruce completado · ${vinc} vinculadas de ${total} preventas · ${new Date().toLocaleTimeString('es-AR')}` })
      await cargarDatos()
    } catch (e) {
      setCruceStatus({ tipo: 'err', msg: '✗ Error al ejecutar el cruce — ' + e.message })
    }
    setCrucando(false)
  }

  useEffect(() => { cargarDatos() }, [])
  useEffect(() => {
    const t = setInterval(cargarDatos, 120000)
    return () => clearInterval(t)
  }, [])

  const pctInt  = pct(resumen?.digital ?? 0, resumen?.medibles ?? 0)
  const pctPaso = pct(resumen?.presencial ?? 0, resumen?.medibles ?? 0)

  const statusColor = { idle: C.text3, ok: C.accent, err: C.bad, loading: C.warn }

  // ── Datos para torta principal (distribución de orígenes)
  const totalDist = Object.values(distribOrigen).reduce((a, b) => a + b, 0)
  const tortaPrincipal = [
    { label: 'Internet',     valor: distribOrigen.internet, color: C.accent },
    { label: 'De Paso',      valor: distribOrigen.paso,     color: C.blue },
    { label: 'Cita Vendedor',valor: distribOrigen.cita,     color: C.warn },
    { label: 'Llamados',     valor: distribOrigen.llamados,  color: '#a78bfa' },
    { label: 'Otros',        valor: distribOrigen.otros,     color: C.text3 },
  ].filter(s => s.valor > 0)

  // ── Datos para torta de sub-origenes Internet
  const totalSub = suborigenes.reduce((s, o) => s + o.leads, 0)
  const tortaSubOrig = suborigenes.map(s => ({
    label: s.nombre,
    valor: s.leads,
    color: (CANAL_META[s.nombre] || CANAL_META['Otros digitales']).color
  }))

  return (
    <div style={{ maxWidth: 1100, display: 'flex', flexDirection: 'column', gap: 22 }}>

      {/* ── BARRA DE ACCIÓN */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
        background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: '12px 16px'
      }}>
        <button onClick={ejecutarCruce} disabled={crucando || cargando} style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: crucando ? '#8aab00' : C.accent, color: '#0a0a0a',
          border: 'none', borderRadius: 8, padding: '9px 20px', fontSize: 13, fontWeight: 800,
          cursor: crucando || cargando ? 'not-allowed' : 'pointer', opacity: crucando || cargando ? 0.6 : 1
        }}>
          <span style={{ display: 'inline-block', animation: crucando ? 'spin 1s linear infinite' : 'none' }}>⟳</span>
          Volver a cruzar
        </button>
        {cruceStatus.msg && (
          <span style={{ fontSize: 12, color: statusColor[cruceStatus.tipo] ?? C.text3 }}>{cruceStatus.msg}</span>
        )}
        <div style={{ marginLeft: 'auto', fontSize: 11, color: C.text3 }}>
          {ultima && `Datos al ${ultima.toLocaleTimeString('es-AR')}`}
          {cargando && ' · actualizando…'}
        </div>
      </div>

      {/* ── HERO: Consultas → Preventas */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        {[
          {
            eyebrow: '📥 Consultas ingresadas (Internet)',
            val: cargando ? '…' : fmt(distribOrigen.internet),
            sub: 'leads digitales en la base',
            color: C.accent, border: C.accent
          },
          {
            eyebrow: '→ Preventas generadas',
            val: cargando ? '…' : fmt(resumen?.preventas ?? 0),
            sub: `${fmt(resumen?.medibles ?? 0)} medibles (sin internas)`,
            color: C.text1, border: C.border
          },
          {
            eyebrow: '✓ Vinculadas digitalmente',
            val: cargando ? '…' : `${pctInt}%`,
            sub: `${fmt(resumen?.digital ?? 0)} preventas trazadas`,
            color: colorPct(pctInt), border: colorPct(pctInt)
          },
          {
            eyebrow: '⚠ Sin vínculo',
            val: cargando ? '…' : fmt(resumen?.sin_vinculo ?? 0),
            sub: `${fmt(resumen?.posibles ?? 0)} para confirmar`,
            color: C.bad, border: C.bad
          },
        ].map(k => (
          <div key={k.eyebrow} style={{
            background: C.card, border: `1px solid ${k.border}22`,
            borderTop: `3px solid ${k.border}`, borderRadius: 10,
            padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 4
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: C.text2 }}>{k.eyebrow}</div>
            <div style={{ fontSize: 36, fontWeight: 900, color: k.color, lineHeight: 1 }}>{k.val}</div>
            <div style={{ fontSize: 11, color: C.text3 }}>{k.sub}</div>
          </div>
        ))}
      </div>

      {/* ── GRÁFICOS DE TORTA */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>

        {/* Torta 1: Distribución general de orígenes */}
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: C.text2, marginBottom: 16 }}>
            ¿Cómo se divide el 100% de las consultas?
          </div>
          <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
            <TortaSVG segmentos={tortaPrincipal} size={160} />
            <div style={{ flex: 1, minWidth: 150 }}>
              {tortaPrincipal.map(s => (
                <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <div style={{ width: 10, height: 10, borderRadius: 2, background: s.color, flexShrink: 0 }} />
                  <div style={{ flex: 1, fontSize: 12, color: C.text2 }}>{s.label}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.text1 }}>{fmt(s.valor)}</div>
                  <div style={{ fontSize: 11, color: C.text3, minWidth: 36, textAlign: 'right' }}>{totalDist > 0 ? Math.round(s.valor / totalDist * 100) : 0}%</div>
                </div>
              ))}
              {!cargando && totalDist === 0 && (
                <div style={{ fontSize: 12, color: C.text3 }}>Sin datos cargados aún</div>
              )}
            </div>
          </div>
        </div>

        {/* Torta 2: Zoom en sub-origenes de Internet */}
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: C.text2, marginBottom: 4 }}>
            Zoom en Internet — ¿de dónde viene cada consulta?
          </div>
          <div style={{ fontSize: 11, color: C.text3, marginBottom: 14 }}>
            Del total de leads digitales ({fmt(totalSub)})
          </div>
          <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
            <TortaSVG segmentos={tortaSubOrig} size={160} />
            <div style={{ flex: 1, minWidth: 150 }}>
              {tortaSubOrig.map(s => {
                const meta = CANAL_META[s.label] || CANAL_META['Otros digitales']
                return (
                  <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <span style={{ fontSize: 14, flexShrink: 0 }}>{meta.icon}</span>
                    <div style={{ flex: 1, fontSize: 12, color: C.text2 }}>{s.label}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: C.text1 }}>{fmt(s.valor)}</div>
                    <div style={{ fontSize: 11, color: C.text3, minWidth: 36, textAlign: 'right' }}>{totalSub > 0 ? Math.round(s.valor / totalSub * 100) : 0}%</div>
                  </div>
                )
              })}
              {!cargando && tortaSubOrig.length === 0 && (
                <div style={{ fontSize: 12, color: C.text3 }}>Sin sub-origenes registrados</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── VINCULACIÓN POR SUB-ORIGEN */}
      {suborigenes.length > 0 && (
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: C.text2, marginBottom: 4 }}>
            Consultas de Internet por canal
          </div>
          <div style={{ fontSize: 11, color: C.text3, marginBottom: 16 }}>
            Volumen de leads recibidos por sub-origen
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 8, fontSize: 10, color: C.text3 }}>
            <span style={{ width: 60, textAlign: 'right' }}>Leads</span>
            <span style={{ width: 40, textAlign: 'right' }}>%</span>
          </div>
          {suborigenes.map(s => {
            const meta = CANAL_META[s.nombre] || CANAL_META['Otros digitales']
            const pctBar = totalSub > 0 ? Math.round(s.leads / totalSub * 100) : 0
            return (
              <div key={s.nombre} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <div style={{
                  width: 28, height: 28, borderRadius: 6, flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14,
                  background: meta.color + '22'
                }}>{meta.icon}</div>
                <div style={{ fontSize: 13, color: C.text1, fontWeight: 600, minWidth: 170, flexShrink: 0 }}>{s.nombre}</div>
                <div style={{ flex: 1, height: 10, background: C.border, borderRadius: 5, overflow: 'hidden' }}>
                  <div style={{ width: `${pctBar}%`, height: 10, background: meta.color + 'aa', borderRadius: 5, transition: 'width .5s ease' }} />
                </div>
                <div style={{ fontSize: 12, color: C.text2, width: 60, textAlign: 'right' }}>{fmt(s.leads)}</div>
                <div style={{ fontSize: 11, color: C.text3, width: 40, textAlign: 'right' }}>{pctBar}%</div>
              </div>
            )
          })}
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
