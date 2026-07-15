const CENACE_URL = 'https://www.cenace.gob.ec/info-operativa/InformacionOperativa.htm'

const number = (value) => Number(String(value).replace(/<[^>]*>/g, '').replace(/&nbsp;|\u00a0/g, '').replace(/\s/g, '').replace(/[^0-9.,-]/g, '').replace(/,/g, '.'))
const read = (html, label) => {
  const match = html.match(new RegExp(`<div[^>]*>\\s*${label}\\s*<\\/div>\\s*<div[^>]*>([\\s\\S]*?)<\\/div>`, 'i'))
  return match ? number(match[1]) : null
}

export default async function handler(_request, response) {
  try {
    const upstream = await fetch(CENACE_URL, { headers: { 'user-agent': 'HidroVista/1.0' } })
    if (!upstream.ok) throw new Error(`CENACE ${upstream.status}`)
    const html = await upstream.text()
    const payload = {
      total: read(html, 'DEMANDA TOTAL'),
      previous: read(html, 'ANTERIOR'),
      cnel: read(html, 'DEMANDA CNEL'),
      companies: read(html, 'EMPRESAS ELÉCTRICAS'),
      date: html.match(/<h2>DEMANDAS EMPRESAS ELÉCTRICAS DE DISTRIBUCIÓN<\/h2>[\s\S]*?<div[^>]*>\s*([^<]+)\s*<\/div>/i)?.[1]?.trim() || 'CENACE',
    }
    if (![payload.total, payload.previous, payload.cnel, payload.companies].every(Number.isFinite)) throw new Error('No se pudo interpretar la demanda')
    response.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=900')
    response.status(200).json(payload)
  } catch (error) {
    response.status(502).json({ error: error.message })
  }
}
