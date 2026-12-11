import { readSettings } from '../../lib/settings.ts'
import { rootSitemaps } from '../../lib/sitemap.ts'

export const getStaticPaths = () =>
  Object.entries(rootSitemaps(readSettings(process.env))).map(([sitemap, xml]) => ({
    params: { sitemap },
    props: { xml },
  }))

export const GET = ({ props }: { props: { xml: string } }) =>
  new Response(props.xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
