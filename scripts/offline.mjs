import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { extname } from 'node:path'

const { output } = await build({
  mode: 'offline',
  base: '/',
  build: {
    write: false,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const file = name => readFile('public/' + name)
const dataURL = async (name, type) => 'data:' + type + ';base64,' + (await file(name)).toString('base64')
const mime = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.webp': 'image/webp' }
function pack(path, bytes) {
  const compressed = extname(path) !== '.webp'
  const encoded = Buffer.from(compressed ? gzipSync(bytes, { level: 9 }) : bytes).toString('base64')
  return '<script type="application/octet-stream" id="/' + path + '" data-mime="' + mime[extname(path)] + '"' +
    (compressed ? ' data-compressed="true"' : '') + '>' + encoded + '</script>'
}
const embedded = []
for (const asset of output.filter(item => item.type === 'asset' && item.fileName.includes('vision_wasm'))) {
  embedded.push(pack(asset.fileName, asset.source))
}
for (const name of ['art/bough.webp', 'art/bow.webp', 'art/gifts.webp', 'art/ruby.webp', 'art/gold.webp', 'hand/hand_landmarker.task']) {
  embedded.push(pack(name, await file(name)))
}
const source = suffix => output.find(item => item.fileName.endsWith(suffix)).source.toString()
const code = output.find(item => item.type === 'chunk' && item.isEntry).code
const css = source('.css').replace('/art/scene.webp', await dataURL('art/scene.webp', 'image/webp'))
const html = source('index.html')
  .replace(/connect-src [^"]+/, 'connect-src blob:')
  .replace(/<link rel="preload".*?>/g, '')
  .replace(/<script type="module".*?<\/script>/, '')
  .replace(/<link rel="stylesheet".*?>/, () => '<style>' + css + '</style>')
  .replace('./star.svg', await dataURL('star.svg', 'image/svg+xml'))
  .replace('./art/lettering.webp', await dataURL('art/lettering.webp', 'image/webp'))
  .replace('</body>', () => embedded.join('\n') + '\n<script type="module">' +
    code.replace(/<\/script/gi, '<\\/script') + '</script>\n</body>')
await writeFile('手势圣诞树.html', html)
console.log('手势圣诞树.html · ' + (Buffer.byteLength(html) / 1048576).toFixed(1) + ' MiB')
