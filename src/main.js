import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import Cropper from "cropperjs";
import "cropperjs/dist/cropper.css";
import "./style.css";


/* ── DOM refs ── */
const fileInput = document.getElementById("file-input");
const fileNameEl = document.getElementById("file-name");
const cropSection = document.getElementById("crop-section");
const cropImage = document.getElementById("crop-image");
const cropBtn = document.getElementById("crop-btn");
const skipCropBtn = document.getElementById("skip-crop-btn");
const settingsSection = document.getElementById("settings-section");
const placeholder = document.getElementById("placeholder");
const canvas = document.getElementById("three-canvas");
const statsOverlay = document.getElementById("stats-overlay");

const heightScaleInput = document.getElementById("height-scale");
const resolutionInput = document.getElementById("resolution");
const smoothingInput = document.getElementById("smoothing");
const invertInput = document.getElementById("invert");
const showTextureInput = document.getElementById("show-texture");
const baseThicknessInput = document.getElementById("base-thickness");
const regenerateBtn = document.getElementById("regenerate-btn");
const exportSTLBtn = document.getElementById("export-stl-btn");
const exportOBJBtn = document.getElementById("export-obj-btn");

/* ── Slider value displays ── */
[
  [heightScaleInput, "height-scale-val"],
  [resolutionInput, "resolution-val"],
  [smoothingInput, "smoothing-val"],
  [baseThicknessInput, "base-thickness-val"],
].forEach(([input, id]) => {
  input.addEventListener("input", () => {
    document.getElementById(id).textContent = input.value;
  });
});

/* ── Three.js setup ── */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setClearColor(0x111111);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
camera.position.set(0, 12, 16);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

scene.add(new THREE.AmbientLight(0xffffff, 0.5));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
dirLight.position.set(5, 15, 10);
scene.add(dirLight);
const dirLight2 = new THREE.DirectionalLight(0xffffff, 0.3);
dirLight2.position.set(-8, 5, -10);
scene.add(dirLight2);

const grid = new THREE.GridHelper(12, 12, 0x333333, 0x222222);
scene.add(grid);

let meshGroup = null;
let sourceCanvas = null;

function resize() {
  const vp = document.getElementById("viewport");
  const w = vp.clientWidth;
  const h = vp.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

(function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
})();

/* ── Cropper ── */
let cropper = null;

fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  fileNameEl.textContent = file.name;

  const url = URL.createObjectURL(file);

  if (cropper) {
    cropper.destroy();
    cropper = null;
  }

  cropImage.removeAttribute("src");
  cropImage.src = url;
  cropSection.classList.remove("hidden");
  settingsSection.classList.add("hidden");

  cropImage.addEventListener(
    "load",
    () => {
      cropper = new Cropper(cropImage, {
        viewMode: 1,
        autoCropArea: 1,
        responsive: true,
        background: false,
      });
    },
    { once: true }
  );
});

cropBtn.addEventListener("click", () => {
  if (!cropper) return;
  processCanvas(cropper.getCroppedCanvas());
});

skipCropBtn.addEventListener("click", () => {
  if (!cropper) return;
  const d = cropper.getImageData();
  processCanvas(
    cropper.getCroppedCanvas({
      width: d.naturalWidth,
      height: d.naturalHeight,
    })
  );
});

regenerateBtn.addEventListener("click", () => {
  if (!sourceCanvas) return;
  buildMesh();
});

/* ── Process image ── */
function processCanvas(srcCanvas) {
  sourceCanvas = srcCanvas;
  cropSection.classList.add("hidden");
  settingsSection.classList.remove("hidden");
  placeholder.classList.add("hidden");
  buildMesh();
}

/* ── Build 3D mesh ── */
function buildMesh() {
  if (meshGroup) {
    scene.remove(meshGroup);
    meshGroup.traverse((child) => {
      if (child.isMesh) {
        child.geometry.dispose();
        if (child.material.map) child.material.map.dispose();
        child.material.dispose();
      }
    });
    meshGroup = null;
  }

  const res = parseInt(resolutionInput.value);
  const heightScale = parseFloat(heightScaleInput.value);
  const smoothPasses = parseInt(smoothingInput.value);
  const invert = invertInput.checked;
  const showTexture = showTextureInput.checked;
  const baseThickness = parseFloat(baseThicknessInput.value);

  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const aspect = srcW / srcH;
  let sampleW, sampleH;
  if (aspect >= 1) {
    sampleW = res;
    sampleH = Math.max(2, Math.round(res / aspect));
  } else {
    sampleH = res;
    sampleW = Math.max(2, Math.round(res * aspect));
  }

  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = sampleW;
  sampleCanvas.height = sampleH;
  const ctx = sampleCanvas.getContext("2d");
  ctx.drawImage(sourceCanvas, 0, 0, sampleW, sampleH);
  const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
  const data = imgData.data;

  // Compute average color of the image
  const total = sampleW * sampleH;
  let avgR = 0, avgG = 0, avgB = 0;
  for (let i = 0; i < total; i++) {
    avgR += data[i * 4];
    avgG += data[i * 4 + 1];
    avgB += data[i * 4 + 2];
  }
  avgR /= total;
  avgG /= total;
  avgB /= total;

  // Height = color distance from the average (same color = same height everywhere)
  let heights = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const dr = data[i * 4] - avgR;
    const dg = data[i * 4 + 1] - avgG;
    const db = data[i * 4 + 2] - avgB;
    heights[i] = Math.sqrt(dr * dr + dg * dg + db * db);
  }

  // Normalise to 0–1
  let maxH = 0;
  for (let i = 0; i < total; i++) {
    if (heights[i] > maxH) maxH = heights[i];
  }
  if (maxH > 0) {
    for (let i = 0; i < total; i++) {
      heights[i] /= maxH;
    }
  }

  if (invert) {
    for (let i = 0; i < total; i++) {
      heights[i] = 1 - heights[i];
    }
  }

  for (let p = 0; p < smoothPasses; p++) {
    const tmp = new Float32Array(sampleW * sampleH);
    for (let y = 0; y < sampleH; y++) {
      for (let x = 0; x < sampleW; x++) {
        let sum = 0,
          count = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx,
              ny = y + dy;
            if (nx >= 0 && nx < sampleW && ny >= 0 && ny < sampleH) {
              sum += heights[ny * sampleW + nx];
              count++;
            }
          }
        }
        tmp[y * sampleW + x] = sum / count;
      }
    }
    heights = tmp;
  }

  const planeSize = 10;
  const sizeX = aspect >= 1 ? planeSize : planeSize * aspect;
  const sizeZ = aspect >= 1 ? planeSize / aspect : planeSize;

  const topGeom = new THREE.PlaneGeometry(sizeX, sizeZ, sampleW - 1, sampleH - 1);
  topGeom.rotateX(-Math.PI / 2);

  const verts = topGeom.attributes.position.array;
  for (let i = 0; i < sampleW * sampleH; i++) {
    verts[i * 3 + 1] = heights[i] * heightScale;
  }
  topGeom.attributes.position.needsUpdate = true;
  topGeom.computeVertexNormals();

  const texCanvas = document.createElement("canvas");
  const texSize = Math.min(Math.max(srcW, srcH), 1024);
  texCanvas.width = aspect >= 1 ? texSize : Math.round(texSize * aspect);
  texCanvas.height = aspect >= 1 ? Math.round(texSize / aspect) : texSize;
  texCanvas.getContext("2d").drawImage(sourceCanvas, 0, 0, texCanvas.width, texCanvas.height);

  let material;
  if (showTexture) {
    const texture = new THREE.CanvasTexture(texCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.7,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
  } else {
    material = new THREE.MeshStandardMaterial({
      color: 0xcccccc,
      roughness: 0.7,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
  }

  const baseMaterial = new THREE.MeshStandardMaterial({
    color: 0x888888,
    roughness: 0.8,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  meshGroup = new THREE.Group();
  meshGroup.add(new THREE.Mesh(topGeom, material));

  if (baseThickness > 0) {
    const bottomGeom = new THREE.PlaneGeometry(sizeX, sizeZ, sampleW - 1, sampleH - 1);
    bottomGeom.rotateX(-Math.PI / 2);
    const bVerts = bottomGeom.attributes.position.array;
    for (let i = 0; i < bVerts.length; i += 3) {
      bVerts[i + 1] = -baseThickness;
    }
    bottomGeom.attributes.position.needsUpdate = true;
    bottomGeom.computeVertexNormals();
    meshGroup.add(new THREE.Mesh(bottomGeom, baseMaterial));

    const sides = buildSideWalls(topGeom.attributes.position, sampleW, sampleH, baseThickness);
    for (const sideGeom of sides) {
      sideGeom.computeVertexNormals();
      meshGroup.add(new THREE.Mesh(sideGeom, baseMaterial));
    }
  }

  scene.add(meshGroup);

  camera.position.set(0, heightScale * 1.5, sizeZ * 2);
  controls.target.set(0, heightScale * 0.25, 0);
  controls.update();

  const triCount = countTriangles(meshGroup);
  const vertCount = countVertices(meshGroup);
  statsOverlay.classList.remove("hidden");
  statsOverlay.innerHTML = [
    `<strong>Preview</strong>`,
    `Vertices: ${vertCount.toLocaleString()}`,
    `Triangles: ${triCount.toLocaleString()}`,
    `Grid: ${sampleW} x ${sampleH}`,
    `Height scale: ${heightScale}`,
  ].join("<br/>");
}

/* ── Side walls ── */
function buildSideWalls(topPos, w, h, thickness) {
  const geoms = [];
  const edges = [
    { getIdx: (i) => i, count: w },
    { getIdx: (i) => (h - 1) * w + i, count: w },
    { getIdx: (i) => i * w, count: h },
    { getIdx: (i) => i * w + (w - 1), count: h },
  ];

  edges.forEach(({ getIdx, count }, edgeIdx) => {
    const positions = new Float32Array(count * 2 * 3);
    const indices = [];

    for (let i = 0; i < count; i++) {
      const idx = getIdx(i);
      const x = topPos.array[idx * 3];
      const y = topPos.array[idx * 3 + 1];
      const z = topPos.array[idx * 3 + 2];

      const base = i * 6;
      positions[base] = x;
      positions[base + 1] = y;
      positions[base + 2] = z;
      positions[base + 3] = x;
      positions[base + 4] = -thickness;
      positions[base + 5] = z;
    }

    for (let i = 0; i < count - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = (i + 1) * 2;
      const d = c + 1;

      if (edgeIdx === 0 || edgeIdx === 3) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geom.setIndex(indices);
    geoms.push(geom);
  });

  return geoms;
}

/* ── Helpers ── */
function countTriangles(group) {
  let n = 0;
  group.traverse((child) => {
    if (child.isMesh) {
      const g = child.geometry;
      n += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    }
  });
  return Math.round(n);
}

function countVertices(group) {
  let n = 0;
  group.traverse((child) => {
    if (child.isMesh) n += child.geometry.attributes.position.count;
  });
  return n;
}

/* ── Export helpers ── */
function getMergedGeometry() {
  if (!meshGroup) return null;

  const geometries = [];
  meshGroup.traverse((child) => {
    if (child.isMesh) {
      const clone = child.geometry.clone();
      clone.applyMatrix4(child.matrixWorld);
      if (clone.index) {
        const pos = clone.attributes.position;
        const idx = clone.index;
        const newPos = new Float32Array(idx.count * 3);
        const oldNorm = clone.attributes.normal;
        const newNorm = oldNorm ? new Float32Array(idx.count * 3) : null;

        for (let i = 0; i < idx.count; i++) {
          const vi = idx.array[i];
          newPos[i * 3] = pos.array[vi * 3];
          newPos[i * 3 + 1] = pos.array[vi * 3 + 1];
          newPos[i * 3 + 2] = pos.array[vi * 3 + 2];
          if (newNorm) {
            newNorm[i * 3] = oldNorm.array[vi * 3];
            newNorm[i * 3 + 1] = oldNorm.array[vi * 3 + 1];
            newNorm[i * 3 + 2] = oldNorm.array[vi * 3 + 2];
          }
        }
        clone.deleteAttribute("position");
        clone.setAttribute("position", new THREE.Float32BufferAttribute(newPos, 3));
        if (newNorm) {
          clone.deleteAttribute("normal");
          clone.setAttribute("normal", new THREE.Float32BufferAttribute(newNorm, 3));
        }
        clone.setIndex(null);
      }
      geometries.push(clone);
    }
  });

  let totalVerts = 0;
  for (const g of geometries) totalVerts += g.attributes.position.count;

  const mergedPos = new Float32Array(totalVerts * 3);
  const mergedNorm = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of geometries) {
    const p = g.attributes.position.array;
    const n = g.attributes.normal ? g.attributes.normal.array : null;
    mergedPos.set(p, offset * 3);
    if (n) mergedNorm.set(n, offset * 3);
    offset += g.attributes.position.count;
  }

  return { positions: mergedPos, normals: mergedNorm, vertexCount: totalVerts };
}

/* ── Export STL ── */
exportSTLBtn.addEventListener("click", () => {
  const merged = getMergedGeometry();
  if (!merged) return;

  const { positions, normals, vertexCount } = merged;
  const triangleCount = vertexCount / 3;
  const bufferLength = 80 + 4 + triangleCount * 50;
  const buffer = new ArrayBuffer(bufferLength);
  const view = new DataView(buffer);

  for (let i = 0; i < 80; i++) view.setUint8(i, 0);
  view.setUint32(80, triangleCount, true);

  let off = 84;
  for (let t = 0; t < triangleCount; t++) {
    const i = t * 9;
    const nx = (normals[i] + normals[i + 3] + normals[i + 6]) / 3;
    const ny = (normals[i + 1] + normals[i + 4] + normals[i + 7]) / 3;
    const nz = (normals[i + 2] + normals[i + 5] + normals[i + 8]) / 3;

    view.setFloat32(off, nx, true); off += 4;
    view.setFloat32(off, ny, true); off += 4;
    view.setFloat32(off, nz, true); off += 4;

    for (let v = 0; v < 3; v++) {
      view.setFloat32(off, positions[i + v * 3], true); off += 4;
      view.setFloat32(off, positions[i + v * 3 + 1], true); off += 4;
      view.setFloat32(off, positions[i + v * 3 + 2], true); off += 4;
    }
    view.setUint16(off, 0, true); off += 2;
  }

  downloadBlob(new Blob([buffer], { type: "application/octet-stream" }), "heightmap.stl");
});

/* ── Export OBJ ── */
exportOBJBtn.addEventListener("click", () => {
  const merged = getMergedGeometry();
  if (!merged) return;

  const { positions, vertexCount } = merged;
  const lines = ["# Heightmap 3D Export"];

  for (let i = 0; i < vertexCount; i++) {
    lines.push(
      `v ${positions[i * 3].toFixed(6)} ${positions[i * 3 + 1].toFixed(6)} ${positions[i * 3 + 2].toFixed(6)}`
    );
  }

  const triCount = vertexCount / 3;
  for (let i = 0; i < triCount; i++) {
    const a = i * 3 + 1;
    const b = i * 3 + 2;
    const c = i * 3 + 3;
    lines.push(`f ${a} ${b} ${c}`);
  }

  downloadBlob(new Blob([lines.join("\n")], { type: "text/plain" }), "heightmap.obj");
});

function downloadBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
}
