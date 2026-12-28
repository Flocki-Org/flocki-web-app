// The English source is the fallback catalogue. Verify each literal lookup in
// components and helpers, including messages with quotes and named parameters.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

const read = file => readFileSync(join('src', file), 'utf8')
const catalogues = ['es', 'de'].map(lang => JSON.parse(read('i18n/' + lang + '.json')))
const errors = new Set()
for (const key of new Set(catalogues.flatMap(c => Object.keys(c)))) {
  const fields = text => (text.match(/\{\w+\}/g) || []).sort().join()
  if (catalogues.some(c => !c[key]?.trim() || fields(c[key]) !== fields(key))) errors.add(key)
}
for (const name of readdirSync('src', { recursive: true })) {
  if (!/\.(vue|ts)$/.test(name) || /\.(spec|test)\.ts$/.test(name)) continue
  for (const match of read(name).matchAll(/\btr\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g)) {
    const token = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, match[1])
    token.scan()
    const key = token.getTokenValue()
    if (catalogues.some(c => !Object.hasOwn(c, key))) errors.add(name + ' — ' + key)
  }
}
if (errors.size) {
  console.error([...errors].join('\n'))
  process.exitCode = 1
}
