import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'

const version = '26.3'
const manifestUrl = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
const manifest = await (await fetch(manifestUrl)).json()
const metadata = await (await fetch(manifest.versions.find(entry => entry.id === version).url)).json()
const client = metadata.downloads.client
const jar = process.argv[2] ? await readFile(process.argv[2]) : new Uint8Array(await (await fetch(client.url)).arrayBuffer())
if (createHash('sha1').update(jar).digest('hex') !== client.sha1) throw Error('The JAR is not the official ' + version + ' client')
const definitions = /^assets\/minecraft\/particles\/(.+)\.json$/
const entries = unzipSync(jar, { filter: entry => definitions.test(entry.name) })
const particles = Object.fromEntries(Object.keys(entries).sort().map(path => {
  const id = path.match(definitions)[1]
  const { textures } = JSON.parse(strFromU8(entries[path]))
  return [id, textures.length]
}))
const snapshot = { version, url: client.url, sha1: client.sha1, bytes: client.size, particles }
await writeFile(new URL('../src/assets/minecraft-particles.json', import.meta.url), JSON.stringify(snapshot, null, 2) + '\n')
