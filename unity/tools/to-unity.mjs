// Makes the copy of a fighter or gear model that the Unity page loads.
//
//   node to-unity.mjs <in.glb> <out.glb> [--keep-moves] [--size 2048] [--jpeg 88]
//
// Unity's glTF loader (glTFast) reads Draco geometry but not meshopt, and JPEG or PNG pictures but not WebP. So this
// unpacks the model, drops the recorded moves (the Unity page carries its own, shared by every fighter), repacks the
// geometry with Draco and re-saves the pictures: JPEG, or PNG where a material uses the see-through channel.
// Run it with the @gltf-transform packages on the path (the same toolkit docs/3D_FIGHTERS.md uses through npx).
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from "@gltf-transform/extensions";
import { dequantize, draco, prune } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import draco3d from "draco3dgltf";
import sharp from "sharp";

const args = process.argv.slice(2);
const [input, output] = args;
if (!input || !output) {
  console.error("usage: node to-unity.mjs <in.glb> <out.glb> [--keep-moves] [--size 2048] [--jpeg 88]");
  process.exit(2);
}
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : Number(args[at + 1]);
};
const size = option("size", 2048);
const quality = option("jpeg", 88);
const keepMoves = args.includes("--keep-moves");

await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "meshopt.decoder": MeshoptDecoder,
    "draco3d.decoder": await draco3d.createDecoderModule(),
    "draco3d.encoder": await draco3d.createEncoderModule()
  });

const document = await io.read(input);
const root = document.getRoot();
if (!keepMoves) for (const animation of root.listAnimations()) animation.dispose();

const seeThrough = new Set();
for (const material of root.listMaterials()) {
  if (material.getAlphaMode() !== "OPAQUE" && material.getBaseColorTexture()) seeThrough.add(material.getBaseColorTexture());
}
for (const texture of root.listTextures()) {
  const png = seeThrough.has(texture);
  const image = sharp(texture.getImage()).resize(size, size, { fit: "inside", withoutEnlargement: true });
  texture.setImage(new Uint8Array(await (png ? image.png() : image.jpeg({ quality, mozjpeg: true })).toBuffer()));
  texture.setMimeType(png ? "image/png" : "image/jpeg");
}
for (const extension of root.listExtensionsUsed()) {
  if (extension instanceof EXTMeshoptCompression || extension instanceof EXTTextureWebP) extension.dispose();
}

await document.transform(
  dequantize(),
  prune({ keepAttributes: true, keepLeaves: true }),
  draco({ method: "edgebreaker", quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeGeneric: 12 })
);

await io.write(output, document);
const pictures = root.listTextures().map(texture => `${texture.getMimeType()} ${texture.getSize()?.join("x")}`);
console.log(`${output}: ${root.listSkins().length} skin, ${root.listAnimations().length} moves, pictures: ${pictures.join(", ")}`);
