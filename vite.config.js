import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const wasm = name => fileURLToPath(import.meta.resolve('@mediapipe/tasks-vision/' + name))
const sources = {
  model: 'public/hand/hand_landmarker.task',
  simd: wasm('vision_wasm_internal.wasm'),
  basic: wasm('vision_wasm_nosimd_internal.wasm'),
}

// Small, independently cacheable files let a slow connection retry one
// interrupted transfer without starting the entire detector download over.
export default ({ command, mode }) => ({
  plugins: [{
    name: 'gesture-assets',
    resolveId(id) {
      if (id === 'virtual:gesture-assets') return '\0' + id
    },
    load(id) {
      if (id !== '\0virtual:gesture-assets') return
      const declarations = []
      const chunkSize = 1536 * 1024
      for (const [name, path] of Object.entries(sources)) {
        const bytes = readFileSync(path)
        const urls = []
        if (command === 'serve') {
          urls.push(JSON.stringify('/' + relative('.', path).replace(/^public\//, '')))
        } else if (mode === 'offline') {
          const fileName = name === 'model' ? 'hand/hand_landmarker.task' : 'assets/' + path.split('/').pop()
          if (name !== 'model') this.emitFile({ type: 'asset', fileName, source: bytes })
          urls.push(JSON.stringify('/' + fileName))
        } else {
          for (let offset = 0; offset < bytes.length; offset += chunkSize) {
            const ref = this.emitFile({ type: 'asset', name: 'gesture-' + name + '.bin', source: bytes.subarray(offset, offset + chunkSize) })
            urls.push('import.meta.ROLLUP_FILE_URL_' + ref)
          }
        }
        declarations.push('export const ' + name + ' = { size: ' + bytes.length + ', chunkSize: ' + chunkSize + ', urls: [' + urls.join(',') + '] }')
      }
      return declarations.join('\n')
    },
  }],
})
