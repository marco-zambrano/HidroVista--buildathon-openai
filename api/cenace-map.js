const CENACE_URL = 'https://www.cenace.gob.ec/info-operativa/InformacionOperativa.htm'

export default async function handler(_request, response) {
  try {
    const upstream = await fetch(CENACE_URL, { headers: { 'user-agent': 'HidroVista/1.0' } })
    if (!upstream.ok) throw new Error(`CENACE ${upstream.status}`)
    const html = await upstream.text()
    const match = html.match(/<svg class="SVG_UNE"[\s\S]*?<\/svg>/i)
    if (!match) throw new Error('Mapa SVG de CENACE no encontrado')
    const svg = match[0].replace('class="SVG_UNE"', 'class="SVG_UNE cenace-source-map"').replace(/<script[\s\S]*?<\/script>/gi, '')
    response.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800')
    response.status(200).json({ svg })
  } catch (error) {
    response.status(502).json({ error: error.message })
  }
}
