import fs from 'node:fs/promises'
import path from 'node:path'

const samples = [
  { id: 846250, slug: 'shanghai-metro', title: '上海地铁普通话播报', author: 'erosax', license: 'CC0', source: 'https://freesound.org/people/erosax/sounds/846250/' },
  { id: 161410, slug: 'hangzhou-restaurant', title: '杭州餐厅现场广播', author: 'VicDiesel', license: 'CC0', source: 'https://freesound.org/people/VicDiesel/sounds/161410/' },
  { id: 259960, slug: 'mandarin-shortwave', title: '普通话短波男声', author: 'AlienXXX', license: 'CC BY 4.0', source: 'https://freesound.org/people/AlienXXX/sounds/259960/' },
  { id: 162026, slug: 'beijing-concert-presenter', title: '北京音乐会普通话主持', author: 'xserra', license: 'CC BY 4.0', source: 'https://freesound.org/people/xserra/sounds/162026/' },
  { id: 371934, slug: 'hong-kong-mtr-pa', title: '港铁三语广播中的普通话', author: 'hkmtrhah', license: 'CC BY 4.0', source: 'https://freesound.org/people/hkmtrhah/sounds/371934/' },
]

const outputDirectory = path.resolve('dist/audio/commentary/real-announcer')
await fs.mkdir(outputDirectory, { recursive: true })

for (const [index, sample] of samples.entries()) {
  const html = await (await fetch(sample.source)).text()
  const matches = [...html.matchAll(/https:\/\/cdn\.freesound\.org\/previews\/[^"' ]+-hq\.mp3/gi)]
  const previewUrl = matches.map((match) => match[0]).find(Boolean)
  if (!previewUrl) throw new Error(`No HQ preview found for ${sample.id}`)
  const response = await fetch(previewUrl)
  if (!response.ok) throw new Error(`Preview request failed for ${sample.id}: ${response.status}`)
  sample.filename = `${String(index + 1).padStart(2, '0')}-${sample.slug}.mp3`
  sample.previewUrl = previewUrl
  await fs.writeFile(path.join(outputDirectory, sample.filename), Buffer.from(await response.arrayBuffer()))
}

await fs.writeFile(path.join(outputDirectory, 'manifest.json'), `${JSON.stringify(samples, null, 2)}\n`)
console.log(JSON.stringify(samples, null, 2))
