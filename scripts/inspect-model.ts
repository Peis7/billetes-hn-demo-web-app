// Prints the REAL input/output names and shapes of the models listed in
// public/models/manifest.json, read straight from the .onnx files, and checks
// them against the manifest (type and class names).
//   npm run inspect-model
// Runs in Node via vite-node (not type-checked by `tsc`: no Node types in the app).
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseManifest, diffClasses } from '../src/models/manifest';
import { readOnnxInfo, parseUltralyticsNames, formatDims } from '../src/inference/onnx-meta';
import { checkOutputShape } from '../src/inference/shape';

const dir = join(process.cwd(), 'public', 'models');
const manifest = parseManifest(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')));
let problems = 0;

for (const [id, m] of Object.entries(manifest.models)) {
  const path = join(dir, m.file);
  console.log(`\n=== ${id}${id === manifest.default ? ' (default)' : ''}: ${m.file}`);
  if (!existsSync(path)) {
    console.log('  MISSING file');
    problems++;
    continue;
  }
  const mb = statSync(path).size / 1e6;
  console.log(`  size: ${mb.toFixed(1)} MB${mb > 15 ? '  (over the 15 MB target)' : ''}${mb > 50 ? '  -> needs Git LFS' : ''}`);
  const info = readOnnxInfo(new Uint8Array(readFileSync(path)));
  console.log(`  producer: ${info.producer}`);
  for (const i of info.inputs) console.log(`  input  ${i.name} ${formatDims(i.dims)} elemType=${i.elemType}`);
  for (const o of info.outputs) console.log(`  output ${o.name} ${formatDims(o.dims)} elemType=${o.elemType}`);
  for (const [k, v] of Object.entries(info.metadata)) console.log(`  meta ${k} = ${v.length > 200 ? v.slice(0, 200) + '…' : v}`);

  const first = info.outputs[0];
  if (first?.dims && first.dims.every((d) => typeof d === 'number')) {
    const check = checkOutputShape(m.type, first.dims as number[], m.classes.length);
    console.log(`  shape vs type "${m.type}": ${check.ok ? 'OK' : 'MISMATCH - ' + check.reason}`);
    if (!check.ok) problems++;
  } else {
    console.log('  shape has dynamic dims; it will be checked at runtime after warm-up');
  }

  const names = parseUltralyticsNames(info.metadata['names']);
  if (!names) {
    console.log('  classes: no "names" metadata');
  } else {
    const diff = diffClasses(m.classes, names);
    console.log(`  classes: ${diff ? 'MISMATCH - ' + diff : 'match manifest'}`);
    if (diff) problems++;
  }
  const inSize = info.inputs[0]?.dims;
  if (inSize && inSize[2] !== m.inputSize && typeof inSize[2] === 'number') {
    console.log(`  NOTE: model input is ${inSize[2]}px, manifest says ${m.inputSize}`);
  }
}
console.log(problems ? `\n${problems} problem(s) found.` : '\nAll checks passed.');
process.exitCode = problems ? 1 : 0;
