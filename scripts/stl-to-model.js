// Convierte un STL (export de AutoCAD de un sólido 3D, ya teselado en
// triángulos por el propio CAD) a un modelo compacto para el visor 3D:
// <slug>.bin (triángulos en Float32) + <slug>.json (manifest).
// Soporta STL binario y ASCII. Como el OBJ, no clasifica por capa
// estructural (el STL no trae esa info) — todo va a la categoría OTRO.
//
// Uso: node scripts/stl-to-model.js <archivo.stl> <slug> [--scale=1]

const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const [stlPath, slug] = args.filter(a => !a.startsWith("--"));
const scale = parseFloat((args.find(a => a.startsWith("--scale=")) || "").slice(8)) || 1;

if (!stlPath || !slug) {
  console.error("Uso: node scripts/stl-to-model.js <archivo.stl> <slug> [--scale=1]");
  process.exit(1);
}

const buf = fs.readFileSync(stlPath);

function isBinary(buf) {
  if (buf.length < 84) return false;
  const triCount = buf.readUInt32LE(80);
  return 84 + triCount * 50 === buf.length;
}

const triangles = [];
let minX = Infinity, minY = Infinity, minZ = Infinity;
let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

// AutoCAD es Z-up; three.js es Y-up: (x,y,z) -> (x,z,y), igual que en dxf-to-model.js.
function pushVertex(x, y, z) {
  const px = x * scale, py = z * scale, pz = y * scale;
  triangles.push(px, py, pz);
  minX = Math.min(minX, px); maxX = Math.max(maxX, px);
  minY = Math.min(minY, py); maxY = Math.max(maxY, py);
  minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz);
}

if (isBinary(buf)) {
  const triCount = buf.readUInt32LE(80);
  let offset = 84;
  for (let i = 0; i < triCount; i++) {
    offset += 12; // normal, no la usamos
    for (let v = 0; v < 3; v++) {
      pushVertex(buf.readFloatLE(offset), buf.readFloatLE(offset + 4), buf.readFloatLE(offset + 8));
      offset += 12;
    }
    offset += 2; // attribute byte count
  }
} else {
  const text = buf.toString("utf8");
  const vertexRe = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g;
  let m;
  while ((m = vertexRe.exec(text))) {
    pushVertex(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
  }
}

const f32 = Float32Array.from(triangles);
const outDir = path.join(__dirname, "..", "public", "models");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, `${slug}.bin`), Buffer.from(f32.buffer));
fs.writeFileSync(
  path.join(outDir, `${slug}.json`),
  JSON.stringify({
    bounds: { minX, minY, minZ, maxX, maxY, maxZ },
    triCount: triangles.length / 9,
    categories: { OTRO: { offset: 0, count: triangles.length / 9 } },
  })
);

console.log(`OK: ${slug} -> ${triangles.length / 9} triangulos`);
console.log(`  bounds: X ${minX.toFixed(2)}..${maxX.toFixed(2)}  Y ${minY.toFixed(2)}..${maxY.toFixed(2)}  Z ${minZ.toFixed(2)}..${maxZ.toFixed(2)}`);
