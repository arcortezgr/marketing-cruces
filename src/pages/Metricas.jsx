import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'

const GREEN  = '#B5E000'
const BLUE   = '#338ced'
const RED    = '#ef5350'
const ORANGE = '#f0a030'
const DARK   = '#0f1a0d'
const BORDER = '#1e2d1a'
const TEXT   = '#e8f5e2'
const MUTED  = '#7a9a72'

function KPI({ titulo, valor, detalle, color = TEXT, grande = false }) {
  return (
    <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 12, padding: '20px 24px' }}>
      <div style={{ fontSize: 11, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>{titulo}</div>
      <div style={{ fontSize: grande ? 48 : 36, fontWeight: 800, color, lineHeight: 1 }}>{valor ?? '…'}</div>
      {detalle && <div style={{ fontSize: 12, color: MUTED, marginTop: 8 }}>{detalle}</div>}
    </div>
  )
}

function Barra({ label, valor, total, color }) {
  const pct = total > 0 ? Math.round((valor / total) * 100) : 0
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: MUTED, marginBottom: 4 }}>
        <span>{label}</span>
        <span style={{ color }}>{valor} <span style={{ color: MUTED }}>({pct}%)</span></span>
      </div>
      <div style={{ background: '#1a2a1a', borderRadius: 4, height: 8, overflow: 'hidden' }}>
        <div style={{ background: color, height: '100%', width: `${pct}%`, transition: 'width 0.8s ease', borderRadius: 4 }} />
      </div>
    </div>
  )
}

function MiniLinea({ datos, color, alto = 60 }) {
  const ref = useRef()
  useEffect(() => {
    if (!ref.current || !datos?.length) return
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const W = canvas.width, H = canvas.height
    ctx.clearRect(0, 0, W, H)
    const max = Math.max(...datos, 1)
    const pts = datos.map((v, i) => [i / (datos.length - 1 || 1) * W, H - (v / max) * H * 0.85])
    ctx.beginPath()
    ctx.moveTo(pts[0][0], pts[0][1])
    pts.forEach(([x, y]) => ctx.lineTo(x, y))
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.stroke()
    // área
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath()
    ctx.fillStyle = color + '22'
    ctx.fill()
  }, [datos, color])
  return <canvas ref={ref} width={200} height={alto} style={{ width: '100%', height: alto }} />
}

export default function Metricas() {
  const [data, setData]       = useState(null)
  const [hist, setHist]       = useState([])
  const [cargando, setCargando] = useState(true)
  const [ultima, setUltima]   = useState(null)

  async function cargar() {
    setCargando(true)
    try {
      // Resumen del último cruce
      const { data: res } = await supabase.from('resumen_cruce').select('*').single()
      setData(res)
      setUltima(new Date())

      // Historial de cruces si existe la tabla
      const { data: h } = await supabase
        .from('resumen_cruce_historial')
        .select('fecha, pct_digital, digital, medibles')
        .order('fecha', { ascending: true })
        .limit(30)
      if (h) setHist(h)
    } catch {}
    setCargando(false)
  }

  useEffect(() => { cargar() }, [])

  // Auto-refresh cada 2 minutos
  useEffect(() => {
    const t = setInterval(cargar, 120000)
    return () => clearInterval(t)
  }, [])

  const pct    = data?.pct_digital ?? 0
  const medibles = data?.medibles ?? 0
  const digital  = data?.digital  ?? 0
  const sinVinculo = data?.sin_vinculo ?? 0
  const posibles   = data?.posibles   ?? 0
  const conIngreso = data?.con_ingreso ?? 0
  const viaTurnera = data?.via_turnera ?? 0
  const preventas  = data?.preventas  ?? 0
  const internas   = data?.internas   ?? 0

  const histPct = hist.map(h => h.pct_digital ?? 0)

  return (
    <div style={{ maxWidth: 1100 }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <div style={{ fontSize: 11, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Métricas en vivo</div>
          {ultima && <div style={{ fontSize: 11, color: '#3a5230', marginTop: 2 }}>Actualizado: {ultima.toLocaleTimeString('es-AR')}</div>}
        </div>
        <button onClick={cargar} disabled={cargando}
          style={{ background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, borderRadius: 8, padding: '6px 16px', fontSize: 12, cursor: 'pointer' }}>
          {cargando ? 'Actualizando…' : '↻ Actualizar'}
        </button>
      </div>

      {/* KPI principal */}
      <div style={{ background: DARK, border: `2px solid ${GREEN}`, borderRadius: 16, padding: '28px 32px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 32, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 11, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>% con origen digital</div>
          <div style={{ fontSize: 72, fontWeight: 900, color: GREEN, lineHeight: 1 }}>{pct}%</div>
          <div style={{ fontSize: 13, color: MUTED, marginTop: 8 }}>{digital} de {medibles} preventas medibles</div>
        </div>
        {histPct.length > 1 && (
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 11, color: MUTED, marginBottom: 8 }}>Evolución</div>
            <MiniLinea datos={histPct} color={GREEN} alto={80} />
          </div>
        )}
      </div>

      {/* Grid de KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12, marginBottom: 20 }}>
        <KPI titulo="Preventas en la base"  valor={preventas}  detalle={`${internas} internas o excluidas`} />
        <KPI titulo="Preventas a medir"     valor={medibles}   detalle="excluidas las internas" />
        <KPI titulo="Con origen digital"    valor={digital}    color={GREEN} detalle={`${data?.digital_por_cita ?? 0} por cita · ${viaTurnera} por turnera`} />
        <KPI titulo="Sin vínculo"           valor={sinVinculo} color={RED} />
        <KPI titulo="Para confirmar"        valor={posibles}   color={ORANGE} detalle="ver pestaña Confirmar" />
        <KPI titulo="Con ingreso a salón"   valor={conIngreso} detalle="figuran en la turnera" />
      </div>

      {/* Barras de distribución */}
      <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 12, padding: '20px 24px', marginBottom: 20 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: TEXT, marginBottom: 16 }}>Distribución de preventas</div>
        <Barra label="Digital confirmado" valor={digital}    total={medibles} color={GREEN}  />
        <Barra label="Para confirmar"     valor={posibles}   total={medibles} color={ORANGE} />
        <Barra label="Sin vínculo"        valor={sinVinculo} total={medibles} color={RED}    />
        <Barra label="Con ingreso salón"  valor={conIngreso} total={medibles} color={BLUE}   />
      </div>

      {/* Pie de página */}
      <div style={{ fontSize: 11, color: '#2a3a2a', textAlign: 'center' }}>
        Los datos se actualizan automáticamente cada 2 minutos · Último cruce: {ultima?.toLocaleString('es-AR') ?? '…'}
      </div>
    </div>
  )
}
