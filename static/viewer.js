// Three.js viewer: draws the real vertices/triangles from /api/meshes/<id>.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const Lab = window.Lab;
const container = document.getElementById("viewer");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(window.devicePixelRatio);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x50586a, 1.15));
const key = new THREE.DirectionalLight(0xffffff, 1.5);
key.position.set(1, 2, 1.5);
scene.add(key);

const material = new THREE.MeshStandardMaterial({ color: 0x3f6f9f, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide });
const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x0f1d2c, transparent: true, opacity: 0.3 });
const group = new THREE.Group();
scene.add(group);
let radius = 30, extents = new THREE.Vector3(1, 1, 1), currentId = null;
let box = null, seatPlane = null;
const toggles = { box: true, seat: true, spin: false };

function resize() {
  const { clientWidth: w, clientHeight: h } = container;
  if (!w || !h) return;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function axisBox(size) {
  // Bounding box edges coloured by axis: X red, Y(depth) green, Z(height) blue (Z is up in Three.js Y).
  const g = new THREE.Group();
  const hx = size.x / 2, hy = size.y / 2, hz = size.z / 2;
  const colors = { x: 0xd1495b, y: 0x2f6fd0, z: 0x3a9d5d };  // display axes: x width, y height, z depth
  const seg = (a, b, c) => { const geo = new THREE.BufferGeometry().setFromPoints([a, b]); g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: c }))); };
  for (const sy of [-hy, hy]) for (const sz of [-hz, hz]) seg(new THREE.Vector3(-hx, sy, sz), new THREE.Vector3(hx, sy, sz), colors.x);
  for (const sx of [-hx, hx]) for (const sz of [-hz, hz]) seg(new THREE.Vector3(sx, -hy, sz), new THREE.Vector3(sx, hy, sz), colors.y);
  for (const sx of [-hx, hx]) for (const sy of [-hy, hy]) seg(new THREE.Vector3(sx, sy, -hz), new THREE.Vector3(sx, sy, hz), colors.z);
  return g;
}

async function loadMesh(id) {
  if (id === currentId) return;
  currentId = id;
  const data = await Lab.geom(id);
  if (id !== currentId) return;                   // a newer selection arrived meanwhile
  const summary = Lab.meshById(id);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(data.vertices.flat(), 3));
  geometry.setIndex(data.triangles.flat());
  geometry.rotateX(-Math.PI / 2);                 // ModelNet Z-up -> Three.js Y-up (display only)
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox, center = bb.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.computeBoundingSphere();
  extents = bb.getSize(new THREE.Vector3());

  group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  group.clear();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), edgeMaterial));
  group.add(mesh);
  box = axisBox(extents);
  group.add(box);
  const seatY = -extents.y / 2 + summary.seat_height_est;
  seatPlane = new THREE.Mesh(new THREE.PlaneGeometry(extents.x * 1.25, extents.z * 1.25),
    new THREE.MeshBasicMaterial({ color: 0xe08a2c, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  seatPlane.rotation.x = -Math.PI / 2;
  seatPlane.position.y = seatY;
  group.add(seatPlane);
  applyToggles();
  radius = geometry.boundingSphere.radius;
  setView(document.querySelector("[data-view].on")?.dataset.view || "iso");
}

function setView(view) {
  const r = radius;
  const pos = { iso: [r * 1.6, r * 1.0, r * 2.2], front: [0, 0, r * 2.9], side: [r * 2.9, 0, 0], top: [0, r * 2.9, 0.001] }[view];
  camera.position.set(...pos);
  camera.near = r / 100; camera.far = r * 20;
  camera.updateProjectionMatrix();
  controls.target.set(0, 0, 0);
  controls.update();
  document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
}

function applyToggles() {
  if (box) box.visible = toggles.box;
  if (seatPlane) seatPlane.visible = toggles.seat;
  controls.autoRotate = toggles.spin;
  controls.autoRotateSpeed = 2.5;
  for (const [name, id] of [["box", "toggle-box"], ["seat", "toggle-seat"], ["spin", "toggle-spin"]]) {
    const b = document.getElementById(id);
    b.classList.toggle("on", toggles[name]);
    b.setAttribute("aria-pressed", String(toggles[name]));
  }
}

document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
for (const [name, id] of [["box", "toggle-box"], ["seat", "toggle-seat"], ["spin", "toggle-spin"]]) {
  document.getElementById(id).addEventListener("click", () => { toggles[name] = !toggles[name]; applyToggles(); });
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

new ResizeObserver(resize).observe(container);
resize();
animate();
const start = () => loadMesh(Lab.state.mesh).catch((e) => { container.textContent = `Could not load mesh: ${e.message}`; });
Lab.on((changed) => { if (changed.includes("mesh")) start(); });
if (Lab.data.meshes.length) start(); else document.addEventListener("lab:ready", start, { once: true });
