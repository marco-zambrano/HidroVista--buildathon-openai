const CENACE_URL = 'https://www.cenace.gob.ec/info-operativa/InformacionOperativa.htm'

const decodeFloat64 = (encoded) => {
  const bytes = Buffer.from(encoded.replace(/\\u002f/g, '/').replace(/\\u002b/g, '+'), 'base64')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const values = []
  for (let index = 0; index + 7 < bytes.byteLength; index += 8) {
    const value = view.getFloat64(index, true)
    values.push(Number.isFinite(value) ? value : null)
  }
  return values
}

const trace = (html, name) => {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = html.match(new RegExp(`"name":"${escapedName}"[\\s\\S]{0,1800}?"x":(\\[[^\\]]+\\])[\\s\\S]{0,1800}?"bdata":"([^"]+)"`))
  if (!match) return null
  return { times: JSON.parse(match[1]), values: decodeFloat64(match[2]) }
}

const ecuadorDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

export default async function handler(_request, response) {
  try {
    const upstream = await fetch(CENACE_URL, { headers: { 'user-agent': 'HidroVista/1.0' } })
    if (!upstream.ok) throw new Error(`CENACE ${upstream.status}`)
    const html = await upstream.text()
    const hydro = trace(html, 'Hidr\\u00e1ulica') || trace(html, 'Hidráulica')
    const coca = html.match(/"name":"Coca Codo"[\s\S]{0,260}?"y":\[([0-9.]+)\]/)
    if (!hydro?.times?.length || !coca) throw new Error('CENACE no publicó curva hidráulica o acumulado de Coca Codo')
    response.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=900')
    response.status(200).json({ date: ecuadorDate(), coca24hMwh: Number(coca[1]), hydro: hydro.times.map((time, index) => ({ time, mw: hydro.values[index] })).filter((point) => Number.isFinite(point.mw)) })
  } catch (error) {
    response.status(502).json({ error: error.message })
  }
}
