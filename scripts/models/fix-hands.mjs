// Run from a folder with: npm i --no-save @gltf-transform/core @gltf-transform/extensions meshoptimizer gl-matrix
// Usage: ONLY=R node fix-hands.mjs in.glb out.glb   (ONLY=R, L or RL: which hands to move; add "dry" as a 3rd argument to only measure)
// It prints, for each hand, how far the hand skin is from the end of the forearm: over about 0.15 m means that hand is misplaced.
// Fix an auto-rig whose hand bones sit away from the hands: move each hand bone to the real wrist, give the fist's skin to it,
// and hand any other skin it had (e.g. on the hip) to the nearest body bone.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { mat4, vec3 } from "gl-matrix";
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const [, , input, output, dry] = process.argv;
const doc = await io.read(input);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const name = j => j.getName();
const J = n => joints.find(j => name(j) === n);
const ibmAcc = skin.getInverseBindMatrices();
const ibm = i => mat4.clone(ibmAcc.getElement(i, []));
const world = node => mat4.clone(node.getWorldMatrix());
// bind == rest?
let worst = 0;
joints.forEach((j, i) => { const m = mat4.multiply(mat4.create(), world(j), ibm(i)); const id = mat4.create(); for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(m[k] - id[k])); });
console.log("bind vs rest max error", worst.toFixed(5));
const prim = root.listMeshes()[0].listPrimitives()[0];
const P = prim.getAttribute("POSITION"), JI = prim.getAttribute("JOINTS_0"), WE = prim.getAttribute("WEIGHTS_0");
const meshNode = root.listNodes().find(n => n.getMesh());
const mw = world(meshNode);
const n = P.getCount();
const pos = i => vec3.transformMat4(vec3.create(), P.getElement(i, []), mw);
const m = 1 / 1.8;
const subtree = node => { const s = new Set(); const walk = x => { s.add(x); x.listChildren().forEach(walk); }; walk(node); return s; };
const body = ["Pelvis", "Hip", "L_Thigh", "R_Thigh", "Waist", "Spine01", "L_ThighTwist01", "R_ThighTwist01"].map(J).filter(Boolean);
const bodyIdx = body.map(b => joints.indexOf(b));
const jointsArr = new Array(n), weightsArr = new Array(n);
for (let i = 0; i < n; i++) { jointsArr[i] = JI.getElement(i, []); weightsArr[i] = WE.getElement(i, []); }
const dominant = i => { let b = -1, bj = -1; weightsArr[i].forEach((w, k) => { if (w > b) { b = w; bj = jointsArr[i][k]; } }); return bj; };
for (const S of ["R", "L"]) {
  const hand = J(`${S}_Hand`), forearm = J(`${S}_Forearm`);
  const handSet = new Set([...subtree(hand)].map(x => joints.indexOf(x)));
  const armSet = new Set([...subtree(forearm)].map(x => joints.indexOf(x)));
  const elbow = mat4.getTranslation(vec3.create(), world(forearm));
  const cand = [];
  for (let i = 0; i < n; i++) { const d = dominant(i); if (armSet.has(d) && !handSet.has(d)) cand.push([i, vec3.distance(pos(i), elbow)]); }
  const far = Math.max(...cand.map(c => c[1]));
  const fist = cand.filter(c => c[1] > far - 0.10 * m);
  const band = cand.filter(c => c[1] > far - 0.13 * m && c[1] <= far - 0.10 * m);
  const wrist = vec3.create(); band.forEach(([i]) => vec3.add(wrist, wrist, pos(i))); vec3.scale(wrist, wrist, 1 / band.length);
  const fistC = vec3.create(); fist.forEach(([i]) => vec3.add(fistC, fistC, pos(i))); vec3.scale(fistC, fistC, 1 / fist.length);
  const oldHand = mat4.getTranslation(vec3.create(), world(hand));
  const hs = vec3.create(); let hn = 0;
  for (let i = 0; i < n; i++) if (handSet.has(dominant(i))) { vec3.add(hs, hs, pos(i)); hn++; }
  vec3.scale(hs, hs, 1 / Math.max(1, hn));
  const gap = vec3.distance(hs, fistC) / m;
  console.log(S, "hand skin verts", hn, "hand skin centre", [...hs].map(x => +x.toFixed(3)), "gap to forearm end (m)", gap.toFixed(2), "hand bone to forearm end (m)", (vec3.distance(oldHand, fistC) / m).toFixed(2));
  if (process.env.ONLY && !process.env.ONLY.includes(S)) continue;
  // skin on the hand that is nowhere near the fist
  let moved = 0;
  const hi = joints.indexOf(hand);
  for (let i = 0; i < n; i++) {
    if (!jointsArr[i].some((j, k) => handSet.has(j) && weightsArr[i][k] > 0)) continue;
    const p = pos(i);
    if (vec3.distance(p, fistC) < 0.14 * m) continue;
    let best = 0, bd = 1e9; body.forEach((b, k) => { const d = vec3.distance(p, mat4.getTranslation(vec3.create(), world(b))); if (d < bd) { bd = d; best = bodyIdx[k]; } });
    jointsArr[i].forEach((j, k) => { if (handSet.has(j)) jointsArr[i][k] = best; });
    moved++;
  }
  for (const [i] of fist) { jointsArr[i] = [hi, 0, 0, 0]; weightsArr[i] = [1, 0, 0, 0]; }
  for (const [i] of band) { const d = dominant(i); jointsArr[i] = [hi, d, 0, 0]; weightsArr[i] = [0.5, 0.5, 0, 0]; }
  console.log(S, { far: far.toFixed(3), fist: fist.length, band: band.length, movedOffHand: moved, oldHand: [...oldHand].map(x => +x.toFixed(3)), wrist: [...wrist].map(x => +x.toFixed(3)), fist: [...fistC].map(x => +x.toFixed(3)) });
  // move the hand bone (and so its fingers) to the wrist
  const parentW = world(hand.getParentNode());
  const local = vec3.transformMat4(vec3.create(), wrist, mat4.invert(mat4.create(), parentW));
  hand.setTranslation([...local]);
}
// Arms hanging against the body: the rig gave thigh and hip skin to the arms, so raising an arm drags the leg armour with it.
// Any arm weight on a vertex that is closer to a body or leg bone than to that arm bone goes to that body bone.
{
  const seg = j => { const a = mat4.getTranslation(vec3.create(), world(j)); const c = j.listChildren().find(x => joints.includes(x)); const b = c ? mat4.getTranslation(vec3.create(), world(c)) : vec3.clone(a); return [a, b]; };
  const distSeg = (p, [a, b]) => { const ab = vec3.sub(vec3.create(), b, a); const l = vec3.dot(ab, ab); let t = l > 0 ? vec3.dot(vec3.sub(vec3.create(), p, a), ab) / l : 0; t = Math.max(0, Math.min(1, t)); return vec3.distance(p, vec3.scaleAndAdd(vec3.create(), a, ab, t)); };
  const armIdx = new Set(); const bodyIdx2 = [];
  joints.forEach((j, i) => { const nm = name(j); if (/clavicle|upperarm|forearm|elbow|hand|thumb|index|mid|ring|pinky/i.test(nm)) armIdx.add(i); else if (/hip|pelvis|waist|spine|thigh|calf|knee/i.test(nm)) bodyIdx2.push(i); });
  const segs = joints.map(seg);
  let fixed = 0;
  for (let i = 0; i < n; i++) {
    if (!jointsArr[i].some((j, k) => armIdx.has(j) && weightsArr[i][k] > 0)) continue;
    const p = pos(i);
    let bb = -1, bd = 1e9; for (const bi of bodyIdx2) { const d = distSeg(p, segs[bi]); if (d < bd) { bd = d; bb = bi; } }
    let changed = false;
    jointsArr[i].forEach((j, k) => { if (armIdx.has(j) && weightsArr[i][k] > 0 && distSeg(p, segs[j]) > bd + 0.02 * m) { jointsArr[i][k] = bb; changed = true; } });
    if (changed) fixed++;
  }
  console.log("arm weights moved to the body on", fixed, "vertices");
}
// merge duplicate joint slots, renormalise, write back
for (let i = 0; i < n; i++) {
  const acc = new Map(); jointsArr[i].forEach((j, k) => { const w = weightsArr[i][k]; if (w > 0) acc.set(j, (acc.get(j) || 0) + w); });
  const e = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4); const t = e.reduce((s, x) => s + x[1], 0) || 1;
  const jj = [0, 0, 0, 0], ww = [0, 0, 0, 0]; e.forEach(([j, w], k) => { jj[k] = j; ww[k] = w / t; });
  JI.setElement(i, jj); WE.setElement(i, ww);
}
// new bind matrices for every joint (the hands and fingers moved)
joints.forEach((j, i) => ibmAcc.setElement(i, [...mat4.invert(mat4.create(), world(j))]));
// hand translation channels would undo the move
const handNodes = new Set(["R_Hand", "L_Hand"].map(J));
let dropped = 0;
for (const a of root.listAnimations()) for (const c of a.listChannels()) if (handNodes.has(c.getTargetNode()) && c.getTargetPath() === "translation") { c.dispose(); dropped++; }
console.log("hand translation channels removed", dropped);
// Moves that lift the arms high drag the scanned leg armour with them (the arms were modelled against the body): leave them out.
for (const a of root.listAnimations()) if (["Victory", "Take a hit"].includes(a.getName())) { console.log("dropped move", a.getName()); a.listChannels().forEach(c => c.dispose()); a.listSamplers().forEach(x => x.dispose()); a.dispose(); }
if (!dry) await io.write(output, doc);
