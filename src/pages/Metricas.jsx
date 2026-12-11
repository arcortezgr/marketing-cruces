import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

// ── Paleta
const C = {
  bg:     '#0d1a0b',
  card:   '#172314',
  border: '#1e2d1a',
  accent: '#B5E000',
  accentDim: '#8aab00',
  text1:  '#e8f5e2',
  text2:  '#7a9a72',
  text3:  '#4a6a44',
  good:   '#B5E000',
  warn:   '#f0a030',
  bad:    '#ef5350',
  blue:   '#338ced',
}

// ── Mapeo automático de sub_origen_crudo → nombre display (nunca texto técnico)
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
  if (r.includes('facebook') || r.includes(' fb') || r.startsWith('fb')) return 'Facebook Ads'
  if (r.includes('instagram') || r.includes(' ig') || r.startsWith('ig')) return 'Instagram Ads'
  if (r.includes('darwin')) return 'Darwin'
  if (r.includes('whatsapp') || r.includes('wsp') || r.includes('wha')) return 'WhatsApp Business'
  if (r.includes('mercado') || r.includes('meli') || r.includes('ml ')) return 'Mercado Libre'
  if (r.includes('web') || r.includes('randazzo') || r.includes('sitio')) return 'Web Grupo Randazzo'
  if (r.includes('google') || r.includes('sem') || r.includes('ads')) return 'Google Ads'
  if (r.includes('derivado') || r.includes('celer') || r.includes('referido')) return 'Derivado (otro salón)'
  return 'Otros digitales'
}

function pct(a, b) { return b ? Math.round(10 * a / b) / 10 : 0 }
function fmt(n) { return (n ?? 0).toLocaleString('es-AR') }
function colorPct(v) { return v >= 80 ? C.good : v >= 40 ? C.warn : C.bad }

const WEBHOOK_CRUCE = 'https://finanzasgr.app.n8n.cloud/webhook/mkt-ejecutar-cruce'

// ── Componente: barra de sub-origen
function SuborigenRow({ nombre, leads, vinculados, maxLeads }) {
  const meta = CANAL_META[nombre] || CANAL_META['Otros digitales']
  const pctBar = maxLeads > 0 ? Math.round(leads / maxLeads * 100) : 0
  const pctV = pct(vinculados, leads)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <div style={{
        width: 28, height: 28, borderRadius: 6, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14,
        background: meta.color + '22'
      }}>{meta.icon}</div>
      <div style={{ fontSize: 13, color: C.text1, fontWeight: 600, minWidth: 170, flexShrink: 0 }}>{nombre}</div>
      <div style={{ flex: 1, height: 10, background: C.border, borderRadius: 5, overflow: 'hidden' }}>
        <div style={{ width: `${pctBar}%`, height: 10, background: meta.color + 'aa', borderRadius: 5, transition: 'width .5s ease' }} />
      </div>
      <div style={{ fontSize: 12, color: C.text2, width: 50, textAlign: 'right' }}>{fmt(leads)}</div>
      <div style={{ fontSize: 12, fontWeight: 700, color: C.accent, width: 60, textAlign: 'right' }}>{fmt(vinculados)}</div>
      <div style={{ fontSize: 11, color: colorPct(pctV), width: 40, textAlign: 'right' }}>{pctV}%</div>
    </div>
  )
}

// ── Componente: hero card
function HeroCard({ eyebrow, pctVal, label, detail, note, accentColor, borderColor }) {
  return (
    <div style={{
      background: C.card, border: `1px solid ${C.border}`, borderRadius: 12,
      padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 6,
      position: 'relative', overflow: 'hidden', flex: 1, minWidth: 260
    }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: borderColor }} />
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: C.text3 }}>{eyebrow}</div>
      <div style={{ fontSize: 52, fontWeight: 900, lineHeight: 1, color: accentColor, fontVariantNumeric: 'tabular-nums' }}>{pctVal}</div>
      <div style={{ fontSize: 13, color: C.text2, lineHeight: 1.4 }}>{label}</div>
      <div style={{ fontSize: 11, color: C.text3 }}>{detail}</div>
      <div style={{ fontSize: 10, color: C.text3, fontStyle: 'italic', borderTop: `1px solid ${C.border}`, paddingTop: 8, marginTop: 6 }}>{note}</div>
    </div>
  )
}

export default function Metricas() {
  // ── Estado
  const [cargando, setCargando] = useState(true)
  const [crucando, setCrucando] = useState(false)
  const [cruceStatus, setCruceStatus] = useState({ tipo: 'idle', msg: 'Último cruce: al cargar la página' })
  const [ultima, setUltima] = useState(null)

  // Datos Internet
  const [internet, setInternet] = useState({
    total_leads: 0, vinculados: 0, sin_vinculo_compraron: 0,
    causa_sin_tel: 0, causa_datos_dif: 0,
    suborigenes: []   // [{ nombre, leads, vinculados }]
  })

  // Datos Paso
  const [paso, setPaso] = useState({ total: 0, vinculados: 0, sin_vinculo: 0 })

  async function cargarDatos() {
    setCargando(true)
    try {
      // ── Resumen del último cruce (vista resumen_cruce)
      const { data: res } = await supabase.from('resumen_cruce').select('*').single()

      // ── Sub-origenes de leads digitales con sus preventas vinculadas
      // Leads digitales agrupados por sub_origen_crudo
      const { data: subOrig } = await supabase
        .from('leads')
        .select('sub_origen_crudo')
        .in('fuente', ['celer', 'derivado', 'darwin'])

      // Leads vinculados (tienen preventa_id) agrupados por sub_origen_crudo
      const { data: subOrigVinc } = await supabase
        .from('leads')
        .select('sub_origen_crudo')
        .in('fuente', ['celer', 'derivado', 'darwin'])
        .not('preventa_id', 'is', null)

      // Agrupar en JS
      const conteo = {}
      const conteoVinc = {}
      ;(subOrig || []).forEach(r => {
        const k = mapearOrigen(r.sub_origen_crudo)
        conteo[k] = (conteo[k] || 0) + 1
      })
      ;(subOrigVinc || []).forEach(r => {
        const k = mapearOrigen(r.sub_origen_crudo)
        conteoVinc[k] = (conteoVinc[k] || 0) + 1
      })
      const suborigenes = Object.entries(conteo)
        .map(([nombre, leads]) => ({ nombre, leads, vinculados: conteoVinc[nombre] || 0 }))
        .sort((a, b) => b.leads - a.leads)

      // ── PASO: leads con origen presencial/de paso
      const { data: pasoData } = await supabase
        .from('leads')
        .select('preventa_id')
        .in('fuente', ['presencial', 'paso', 'de_paso'])

      const pasoTotal = pasoData?.length || 0
      const pasoVinc = pasoData?.filter(r => r.preventa_id).length || 0

      setInternet({
        total_leads: (subOrig || []).length,
        vinculados:  res?.digital ?? (subOrigVinc || []).length,
        sin_vinculo_compraron: res?.posibles ?? 0,
        causa_sin_tel:   0,   // enriquecer si la vista lo expone
        causa_datos_dif: 0,
        suborigenes
      })
      setPaso({ total: pasoTotal, vinculados: pasoVinc, sin_vinculo: pasoTotal - pasoVinc })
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
      const vinc  = json.vinculadas_digital ?? json.vinculadas ?? '—'
      const total = json.preventas ?? '—'
      setCruceStatus({
        tipo: 'ok',
        msg: `✓ Cruce completado · ${vinc} vinculadas de ${total} preventas · ${new Date().toLocaleTimeString('es-AR')}`
      })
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

  const pctInt  = pct(internet.vinculados, internet.total_leads)
  const pctPaso = pct(paso.vinculados, paso.total)
  const noCompraron = Math.max(0, internet.total_leads - internet.vinculados - internet.sin_vinculo_compraron)
  const maxLeads = internet.suborigenes[0]?.leads || 1

  const statusColor = { idle: C.text3, ok: C.accent, err: C.bad, loading: C.warn }

  return (
    <div style={{ maxWidth: 1100, display: 'flex', flexDirection: 'column', gap: 22 }}>

      {/* ── BARRA DE ACCIÓN */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
        background: '#111b0f', border: `1px solid ${C.border}`, borderRadius: 10, padding: '12px 16px'
      }}>
        <button
          onClick={ejecutarCruce}
          disabled={crucando || cargando}
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            background: crucando ? C.accentDim : C.accent,
            color: '#0d1a0b', border: 'none', borderRadius: 8,
            padding: '9px 20px', fontSize: 13, fontWeight: 800, cursor: 'pointer',
            opacity: (crucando || cargando) ? 0.6 : 1,
            transition: '.15s'
          }}
        >
          <span style={{ display: 'inline-block', animation: crucando ? 'spin 1s linear infinite' : 'none' }}>⟳</span>
          Volver a cruzar
        </button>
        <span style={{ fontSize: 12, color: statusColor[cruceStatus.tipo] ?? C.text3 }}>
          {cruceStatus.msg}
        </span>
        <div style={{ marginLeft: 'auto', fontSize: 11, color: C.text3 }}>
          {ultima && `Datos al ${ultima.toLocaleTimeString('es-AR')}`}
          {cargando && ' · actualizando…'}
        </div>
      </div>

      {/* ── HERO: DOS INDICADORES SEPARADOS */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <HeroCard
          eyebrow="🌐 Origen Internet"
          pctVal={cargando ? '…' : pctInt + '%'}
          label={`preventas trazadas desde ${fmt(internet.total_leads)} leads digitales`}
          detail={`${fmt(internet.vinculados)} vinculados · ${fmt(internet.sin_vinculo_compraron)} sin cruzar (compraron pero sin match)`}
          note="Facebook Ads · Darwin · WhatsApp · Mercado Libre · Web"
          accentColor={colorPct(pctInt)}
          borderColor={C.accent}
        />
        <HeroCard
          eyebrow="🚶 Origen PASO"
          pctVal={cargando ? '…' : pctPaso + '%'}
          label={`de ${fmt(paso.total)} clientes presenciales vinculados`}
          detail={`${fmt(paso.vinculados)} OK · ${fmt(paso.sin_vinculo)} sin vínculo (problema de carga)`}
          note="De Paso · Presencial · Cercano a venta — medido por separado"
          accentColor={colorPct(pctPaso)}
          borderColor={C.blue}
        />
      </div>

      {/* ── SUB-ORIGENES INTERNET */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.text2, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 10 }}>
          ¿Desde qué canal llegaron los leads de Internet?
          <span style={{
            marginLeft: 10, background: C.border, color: C.text2,
            borderRadius: 99, padding: '2px 8px', fontSize: 11, fontWeight: 700
          }}>{fmt(internet.total_leads)} leads</span>
        </div>
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 20 }}>
          {/* Encabezado columnas */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 10, fontSize: 11, color: C.text3 }}>
            <span style={{ width: 50, textAlign: 'right' }}>Leads</span>
            <span style={{ width: 60, textAlign: 'right', color: C.accent }}>Vinculadas</span>
            <span style={{ width: 40, textAlign: 'right' }}>%</span>
          </div>
          {internet.suborigenes.length === 0 && !cargando
            ? <div style={{ color: C.text3, fontSize: 12 }}>Sin datos de sub-origen disponibles</div>
            : internet.suborigenes.map(s => (
              <SuborigenRow key={s.nombre} {...s} maxLeads={maxLeads} />
            ))
          }
        </div>
      </div>

      {/* ── POR QUÉ NO SE VINCULAN */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.text2, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 10 }}>
          Por qué no se vincula el resto de Internet
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
          {[
            {
              label: 'No compraron',
              val: noCompraron,
              color: C.text2,
              desc: 'Consultaron online pero no cerraron la venta. Es la tasa de conversión normal.',
              accion: '→ No accionable como cruce'
            },
            {
              label: 'Sin teléfono en el lead',
              val: internet.causa_sin_tel,
              color: C.bad,
              desc: 'El lead tiene solo email y el vendedor cargó la preventa con teléfono.',
              accion: '→ MKT-01 recupera el teléfono del campo Consulta'
            },
            {
              label: 'Preventa con datos distintos',
              val: internet.causa_datos_dif,
              color: C.bad,
              desc: 'Compró pero el vendedor cargó otro teléfono o email. El cruce no une los registros.',
              accion: '→ Exigir datos completos al cargar preventas'
            },
          ].map(c => (
            <div key={c.label} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: 14 }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: C.text3, marginBottom: 4 }}>{c.label}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: c.color }}>{cargando ? '…' : fmt(c.val)}</div>
              <div style={{ fontSize: 11, color: C.text2, marginTop: 5, lineHeight: 1.4 }}>{c.desc}</div>
              <div style={{ fontSize: 11, color: C.accent, marginTop: 6 }}>{c.accion}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── PASO DETALLE */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.text2, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 10 }}>
          🚶 Detalle origen PASO
        </div>
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 20 }}>
          {/* Stats */}
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 16 }}>
            {[
              { label: 'Total PASO', val: paso.total,     color: C.blue },
              { label: 'Vinculados ✓', val: paso.vinculados, color: C.accent },
              { label: 'Sin vínculo ⚠', val: paso.sin_vinculo, color: C.bad },
              { label: '% vinculación', val: pctPaso + '%', color: colorPct(pctPaso) },
            ].map(s => (
              <div key={s.label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontSize: 28, fontWeight: 800, color: s.color, fontVariantNumeric: 'tabular-nums' }}>
                  {cargando ? '…' : (typeof s.val === 'number' ? fmt(s.val) : s.val)}
                </div>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: C.text3 }}>{s.label}</div>
              </div>
            ))}
          </div>
          {/* Barra apilada */}
          <div style={{ display: 'flex', height: 16, borderRadius: 8, overflow: 'hidden', gap: 2 }}>
            <div style={{ width: `${pctPaso}%`, background: C.blue, borderRadius: '7px 0 0 7px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: '#fff' }}>
              {pctPaso > 10 ? pctPaso + '%' : ''}
            </div>
            <div style={{ flex: 1, background: C.border, borderRadius: '0 7px 7px 0' }} />
          </div>
          <div style={{ display: 'flex', gap: 16, marginTop: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: C.text2 }}>
              <div style={{ width: 10, height: 10, borderRadius: 2, background: C.blue }} /> Vinculados
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: C.text2 }}>
              <div style={{ width: 10, height: 10, borderRadius: 2, background: C.border }} /> Sin vínculo (lead cargado sin crear preventa, o datos distintos)
            </div>
          </div>
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.border}`, fontSize: 12, color: C.text3 }}>
            ⚠ Los de PASO deberían vincular al 100%. Los que no vinculan indican que el vendedor creó la preventa sin registrar el lead, o con datos distintos.
          </div>
        </div>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
