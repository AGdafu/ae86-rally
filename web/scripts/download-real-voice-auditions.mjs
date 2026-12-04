import fs from 'node:fs/promises'
import path from 'node:path'

const endpoint = 'https://datasets-server.huggingface.co/first-rows?dataset=AISHELL%2FAISHELL-3&config=default&split=test'
const response = await fetch(endpoint)
if (!response.ok) throw new Error(`Dataset request failed: ${response.status}`)
const dataset = await response.json()
const outputDirectory = path.resolve('dist/audio/commentary/real-audition')
await fs.mkdir(outputDirectory, { recursive: true })

const selected = []
const seen = new Set()
for (const entry of dataset.rows) {
  const label = Number(entry.row.label)
  if (seen.has(label)) continue
  seen.add(label)
  selected.push({
    row: entry.row_idx,
    label,
    speaker: dataset.features[1].type.names[label],
    source: entry.row.audio[0].src,
  })
  if (selected.length === 9) break
}

for (const [index, item] of selected.entries()) {
  const audio = await fetch(item.source)
  if (!audio.ok) throw new Error(`Audio request failed for ${item.speaker}: ${audio.status}`)
  const filename = `${String(index + 1).padStart(2, '0')}-${item.speaker}.wav`
  await fs.writeFile(path.join(outputDirectory, filename), Buffer.from(await audio.arrayBuffer()))
  item.filename = filename
  delete item.source
}

await fs.writeFile(path.join(outputDirectory, 'manifest.json'), `${JSON.stringify(selected, null, 2)}\n`)
console.log(JSON.stringify(selected, null, 2))
