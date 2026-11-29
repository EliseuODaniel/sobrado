import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Sanitizador HDR IEEE-754: impede que qualquer pixel NaN/Inf de triângulos degenerados se espalhe no UnrealBloomPass.
const SanitizeHDRShader = {
  uniforms: {
    tDiffuse: { value: null },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    varying vec2 vUv;

    float safeChannel(float x) {
      return (x >= 0.0 && x < 32.0) ? x : 0.0;
    }

    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(safeChannel(c.r), safeChannel(c.g), safeChannel(c.b), 1.0);
    }
  `,
};

// Pós-acabamento ArchViz estilo Unreal Engine 5: micro-contraste, vinheta ótica muito sutil e alpha opaco garantido.
const ArchVizGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.08 },
    uVignette: { value: 0.16 },
    uWarmth: { value: 0.02 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uWarmth;
    varying vec2 vUv;

    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      // Sutil aquecimento / balanço branco cinematográfico
      col.r *= (1.0 + uWarmth);
      col.b *= (1.0 - uWarmth * 0.65);
      // Micro-contraste em torno do ponto médio perceptivo
      col = (col - 0.5) * uContrast + 0.5;
      // Saturação natural (preserva madeiras, vegetação e pôr do sol)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      // Vinheta ótica suave de lente arquitetônica 24mm
      vec2 d = vUv - 0.5;
      float vig = 1.0 - dot(d, d) * uVignette * 2.2;
      col *= clamp(vig, 0.78, 1.0);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

// Gera céu arquitetônico equiretangular (1024x512) com gradiente atmosférico, nuvens sutis, disco solar e rebote de solo.
function createArchitecturalSkyTexture(mode, sunAngleDeg = 315) {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Gradiente vertical zênite -> horizonte -> solo
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (mode === 'night') {
    grad.addColorStop(0.00, '#070c16');
    grad.addColorStop(0.32, '#0f1a2d');
    grad.addColorStop(0.49, '#1b2c44');
    grad.addColorStop(0.51, '#121a24');
    grad.addColorStop(1.00, '#090d12');
  } else if (mode === 'dusk') {
    grad.addColorStop(0.00, '#1c2b4a');
    grad.addColorStop(0.22, '#3d4c6e');
    grad.addColorStop(0.39, '#8b6878');
    grad.addColorStop(0.47, '#df8c5b');
    grad.addColorStop(0.50, '#f4b378');
    grad.addColorStop(0.53, '#4c3f3b');
    grad.addColorStop(1.00, '#1e1b1c');
  } else {
    // Dia arquitetônico límpido (azul suave realista, sem estourar branco)
    grad.addColorStop(0.00, '#3a6ea8');
    grad.addColorStop(0.24, '#6a98c8');
    grad.addColorStop(0.44, '#b8d1e6');
    grad.addColorStop(0.50, '#dce6ec');
    grad.addColorStop(0.53, '#888072');
    grad.addColorStop(1.00, '#4d483f');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Nuvens arquitetônicas suaves (Dia e Crepúsculo)
  if (mode !== 'night') {
    let seed = mode === 'dusk' ? 8191 : 2026;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 42; i++) {
      const cx = rand() * w;
      const cy = h * (0.14 + rand() * 0.28);
      const rx = 55 + rand() * 140;
      const ry = 10 + rand() * 24;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      if (mode === 'dusk') {
        cg.addColorStop(0, 'rgba(255, 200, 152, 0.28)');
        cg.addColorStop(0.5, 'rgba(218, 138, 120, 0.14)');
        cg.addColorStop(1, 'rgba(218, 138, 120, 0)');
      } else {
        cg.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
        cg.addColorStop(0.55, 'rgba(242, 248, 255, 0.14)');
        cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Halo solar suave no azimute configurado
  if (mode !== 'night') {
    const u = (((sunAngleDeg % 360) + 360) % 360) / 360;
    const sx = u * w;
    const sy = mode === 'dusk' ? h * 0.46 : h * 0.25;
    const sr = mode === 'dusk' ? 190 : 140;
    const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, sr);
    if (mode === 'dusk') {
      sg.addColorStop(0, 'rgba(255, 240, 205, 0.95)');
      sg.addColorStop(0.22, 'rgba(255, 175, 105, 0.55)');
      sg.addColorStop(1, 'rgba(255, 140, 80, 0)');
    } else {
      sg.addColorStop(0, 'rgba(255, 252, 238, 0.92)');
      sg.addColorStop(0.28, 'rgba(255, 244, 218, 0.32)');
      sg.addColorStop(1, 'rgba(255, 244, 218, 0)');
    }
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, w, h * 0.54);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Micro-mapas de relevo (bump) procedurais para realismo tátil nas paredes, madeiras, pedras e estofados.
function createMicroBumpTexture(kind) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  let seed = kind === 'plaster' ? 1337 : kind === 'wood' ? 4242 : kind === 'fabric' ? 7777 : 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 128;
      if (kind === 'plaster') {
        const n = (rand() - 0.5) * 32;
        const soft = Math.sin(x * 0.12) * Math.cos(y * 0.12) * 8;
        v = 128 + n + soft;
      } else if (kind === 'wood') {
        const grain = Math.sin(y * 0.35 + Math.sin(x * 0.04) * 3.5) * 26;
        const pore = (rand() - 0.5) * 18;
        const plank = (y % 64 < 2) ? -38 : 0;
        v = 128 + grain + pore + plank;
      } else if (kind === 'fabric') {
        const warp = Math.sin(x * 1.15) * 22;
        const weft = Math.sin(y * 1.15) * 22;
        v = 128 + warp * 0.5 + weft * 0.5 + (rand() - 0.5) * 14;
      } else if (kind === 'stone') {
        const vein = Math.sin((x + y * 0.6) * 0.08 + Math.sin(y * 0.05) * 2) * 14;
        v = 128 + vein + (rand() - 0.5) * 22;
      }
      const clamped = Math.max(0, Math.min(255, Math.round(v)));
      const idx = (y * size + x) * 4;
      data[idx] = clamped;
      data[idx + 1] = clamped;
      data[idx + 2] = clamped;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === 'fabric' ? 8 : kind === 'plaster' ? 6 : 3, kind === 'fabric' ? 8 : kind === 'plaster' ? 6 : 3);
  tex.anisotropy = 4;
  return tex;
}

function upgradeToPhysical(mat, props) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;
  if (mat.isMeshPhysicalMaterial) {
    Object.assign(mat, props);
    mat.needsUpdate = true;
    return mat;
  }
  const phys = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(phys, mat);
  Object.assign(phys, props);
  phys.name = mat.name;
  phys.userData = { ...mat.userData };
  phys.needsUpdate = true;
  return phys;
}

export function createRealismEngine({ renderer, scene, getCamera, sun, skyLight, fillLight }) {
  // 1. Sombras ArchViz suaves de alta definição (2048x2048 PCFSoft)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 2.6;
  sun.shadow.normalBias = 0.018;
  sun.shadow.bias = -0.00018;
  Object.assign(sun.shadow.camera, { left: -10.5, right: 10.5, top: 11.5, bottom: -11.5, near: 0.5, far: 44 });
  sun.shadow.camera.updateProjectionMatrix();

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  let currentSkyTex = null;
  let currentEnvRT = null;

  // 2. Rig de iluminação interna realista estilo Lumen (baseado nas luminárias das fotos reais)
  const interiorRig = new THREE.Group();
  const interiorLights = [];
  const fixtures = [
    // [x, y, z, color, dayIntensity, duskIntensity, nightIntensity, distance]
    [1.65, 2.38, -1.75, 0xffdfb3, 0.85, 2.5, 4.6, 7.5],   // Sala estar / TV LED
    [1.65, 2.38, -4.55, 0xffd59e, 1.05, 3.1, 5.4, 8.2],   // Lustre anéis sala de jantar
    [4.90, 2.35, -5.65, 0xfff0da, 0.95, 2.5, 4.4, 7.2],   // Cozinha / bancada
    [1.65, 2.42, -8.35, 0xffcc8c, 0.80, 2.7, 4.8, 7.5],   // Bar e churrasqueira
    [4.85, 2.35, -8.90, 0xf2f6ff, 0.60, 1.5, 2.8, 6.0],   // Lavanderia
    [1.70, 5.00, -1.25, 0xffdcb0, 0.80, 2.5, 4.4, 7.5],   // Suíte casal
    [4.85, 5.00, -0.55, 0xffe6c6, 0.65, 1.9, 3.4, 6.5],   // Quarto frente
    [4.85, 5.00, -5.45, 0xffe6c6, 0.65, 1.9, 3.4, 6.5],   // Quarto fundos
    [1.75, 4.95, -4.85, 0xf6f8ff, 0.55, 1.6, 2.9, 5.5],   // Banheiros superior
  ];
  for (const [lx, ly, lz, col, dayI, duskI, nightI, dist] of fixtures) {
    const pt = new THREE.PointLight(col, dayI, dist, 1.75);
    pt.position.set(lx, ly, lz);
    pt.userData = { dayI, duskI, nightI };
    interiorRig.add(pt);
    interiorLights.push(pt);
  }
  const windowBounce = new THREE.DirectionalLight(0xcfe2ff, 0.45);
  windowBounce.position.set(3, 3.5, 12);
  interiorRig.add(windowBounce);
  scene.add(interiorRig);

  // 3. Micro-bump textures cacheadas
  const bumps = {
    plaster: createMicroBumpTexture('plaster'),
    wood: createMicroBumpTexture('wood'),
    fabric: createMicroBumpTexture('fabric'),
    stone: createMicroBumpTexture('stone'),
  };

  // 4. EffectComposer UE5: RenderPass HDR -> UnrealBloomPass -> OutputPass -> ArchVizGradeShader
  let ultraQuality = true;
  let postReady = false;
  let composer = null;
  let renderPass = null;
  let bloomPass = null;
  let outputPass = null;
  let gradePass = null;
  let activeLightingMode = 'day';
  let clearHex = 0x6a98c8;

  function initComposer(width, height) {
    try {
      const w = Math.max(2, Math.round(width));
      const h = Math.max(2, Math.round(height));
      const cam = getCamera();
      const canHalfFloat = renderer.capabilities.isWebGL2 && (
        renderer.extensions.has('EXT_color_buffer_float') ||
        renderer.extensions.has('EXT_color_buffer_half_float')
      );
      const rt = new THREE.WebGLRenderTarget(w, h, {
        type: canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      });
      composer = new EffectComposer(renderer, rt);
      composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      composer.setSize(w, h);

      renderPass = new RenderPass(scene, cam);
      composer.addPass(renderPass);

      composer.addPass(new ShaderPass(SanitizeHDRShader));

      bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.16, 0.44, 0.96);
      composer.addPass(bloomPass);

      outputPass = new OutputPass();
      composer.addPass(outputPass);

      gradePass = new ShaderPass(ArchVizGradeShader);
      composer.addPass(gradePass);

      postReady = true;
    } catch (err) {
      console.warn('Fallback para renderizador padrão:', err);
      postReady = false;
      composer = null;
    }
  }

  function setSize(width, height) {
    if (!width || !height) return;
    if (!composer) initComposer(width, height);
    else {
      composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      composer.setSize(width, height);
    }
  }

  function updateEnvironment({ lightingMode, sunAngleDeg, lightFactor = 1.0, isPrancha = false }) {
    activeLightingMode = lightingMode;
    const isNight = lightingMode === 'night';
    const isDusk = lightingMode === 'dusk';
    const lf = THREE.MathUtils.clamp(lightFactor, 0.45, 1.5);
    const azimRad = THREE.MathUtils.degToRad(sunAngleDeg);

    // Atualiza textura equiretangular do céu + IBL HDRI
    if (currentSkyTex) currentSkyTex.dispose();
    if (currentEnvRT) currentEnvRT.dispose();
    currentSkyTex = createArchitecturalSkyTexture(lightingMode, sunAngleDeg);
    currentEnvRT = pmrem.fromEquirectangular(currentSkyTex);
    scene.environment = currentEnvRT.texture;
    scene.background = isPrancha ? null : currentSkyTex;
    scene.backgroundBlurriness = isPrancha ? 0 : 0.03;

    clearHex = isNight ? 0x0f1a2d : isDusk ? 0x3d4c6e : 0x6a98c8;

    if (isPrancha) {
      scene.fog = null;
    } else if (isNight) {
      scene.fog = new THREE.FogExp2(0x0f1a2d, 0.007);
    } else if (isDusk) {
      scene.fog = new THREE.FogExp2(0x524554, 0.0055);
    } else {
      scene.fog = new THREE.FogExp2(0xcbd9e6, 0.0036);
    }

    const elevDeg = isNight ? 32 : isDusk ? 10 : 42;
    const phi = THREE.MathUtils.degToRad(90 - elevDeg);
    const sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, azimRad);

    if (isNight) {
      skyLight.color.setHex(0x2a4060);
      skyLight.groundColor.setHex(0x11161d);
      skyLight.intensity = 0.36 * lf;
      sun.color.setHex(0x7aa4dc);
      sun.intensity = 0.32 * lf;
      sun.position.set(8, 15, -9);
      fillLight.color.setHex(0x4c6890);
      fillLight.intensity = 0.18 * lf;
      windowBounce.intensity = 0.14 * lf;
      scene.environmentIntensity = 0.22 * lf;
      renderer.toneMappingExposure = 1.02 * Math.sqrt(lf);
    } else if (isDusk) {
      skyLight.color.setHex(0x889fc8);
      skyLight.groundColor.setHex(0x4a3931);
      skyLight.intensity = 0.72 * lf;
      sun.color.setHex(0xff984c);
      sun.intensity = 2.75 * lf;
      sun.position.set(3.2 + sunDir.x * 20, Math.max(4.6, sunDir.y * 22), -4 + sunDir.z * 20);
      fillLight.color.setHex(0x7f9fd0);
      fillLight.intensity = 0.38 * lf;
      windowBounce.color.setHex(0xffc38c);
      windowBounce.intensity = 0.38 * lf;
      scene.environmentIntensity = 0.52 * lf;
      renderer.toneMappingExposure = 1.02 * Math.sqrt(lf);
    } else {
      // Contraste calibrado estilo UE5 ArchViz (luz solar definida + sombras ricas sem estourar branco)
      skyLight.color.setHex(0xeef5ff);
      skyLight.groundColor.setHex(0x7c7365);
      skyLight.intensity = 0.78 * lf;
      sun.color.setHex(0xffe9cc);
      sun.intensity = 2.75 * lf;
      sun.position.set(3.2 + sunDir.x * 19, Math.max(10, sunDir.y * 22), -4 + sunDir.z * 19);
      fillLight.color.setHex(0xcde0ff);
      fillLight.intensity = 0.42 * lf;
      windowBounce.color.setHex(0xd6e6ff);
      windowBounce.intensity = 0.36 * lf;
      scene.environmentIntensity = 0.68 * lf;
      renderer.toneMappingExposure = 0.98 * Math.sqrt(lf);
    }

    for (const pt of interiorLights) {
      const base = isNight ? pt.userData.nightI : isDusk ? pt.userData.duskI : pt.userData.dayI;
      pt.intensity = base * lf;
    }

    if (bloomPass) {
      bloomPass.strength = isNight ? 0.36 : isDusk ? 0.26 : 0.14;
      bloomPass.threshold = isNight ? 0.82 : 0.98;
      bloomPass.radius = isNight ? 0.55 : 0.40;
    }
    if (gradePass) {
      gradePass.uniforms.uWarmth.value = isDusk ? 0.045 : isNight ? -0.01 : 0.015;
      gradePass.uniforms.uContrast.value = isNight ? 1.05 : 1.07;
      gradePass.uniforms.uSaturation.value = isDusk ? 1.12 : 1.08;
    }
  }

  function enhanceMaterials(root, variant) {
    if (!root || variant === 'estrutural') return;
    const upgraded = new Map();

    root.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      const nextMats = mats.map((mat) => {
        if (!mat || !mat.isMeshStandardMaterial) return mat;
        if (upgraded.has(mat)) return upgraded.get(mat);

        const n = (mat.name ?? '').toLowerCase();
        let res = mat;

        if (/(porcelanato|ceramica)/.test(n)) {
          res = upgradeToPhysical(mat, {
            roughness: Math.min(mat.roughness ?? 0.32, 0.22),
            clearcoat: 0.66,
            clearcoatRoughness: 0.12,
            reflectivity: 0.85,
            envMapIntensity: 1.38,
            bumpMap: mat.bumpMap ?? bumps.stone,
            bumpScale: 0.0012,
          });
        } else if (/(granito|travertino|pedra|mosaico)/.test(n)) {
          const isPolished = /granito/.test(n);
          res = upgradeToPhysical(mat, {
            roughness: isPolished ? 0.16 : 0.54,
            clearcoat: isPolished ? 0.78 : 0.14,
            clearcoatRoughness: isPolished ? 0.10 : 0.42,
            envMapIntensity: isPolished ? 1.48 : 0.95,
            bumpMap: mat.bumpMap ?? bumps.stone,
            bumpScale: isPolished ? 0.0015 : 0.005,
          });
        } else if (/(madeira|laminado|carvalho|ripado)/.test(n)) {
          res = upgradeToPhysical(mat, {
            roughness: Math.min(mat.roughness ?? 0.58, 0.48),
            clearcoat: 0.24,
            clearcoatRoughness: 0.36,
            envMapIntensity: 1.15,
            bumpMap: mat.bumpMap ?? bumps.wood,
            bumpScale: 0.0045,
          });
        } else if (/(laqueado|cozinha|grafite)/.test(n)) {
          res = upgradeToPhysical(mat, {
            roughness: 0.32,
            clearcoat: 0.46,
            clearcoatRoughness: 0.22,
            envMapIntensity: 1.25,
          });
        } else if (/(sofa|cadeiras tecido|colcha|cortina|cabeceira|linho|tecido|tapete)/.test(n)) {
          res = upgradeToPhysical(mat, {
            roughness: 0.90,
            sheen: 0.65,
            sheenRoughness: 0.72,
            sheenColor: new THREE.Color(0xf4efe6),
            envMapIntensity: 0.72,
            bumpMap: mat.bumpMap ?? bumps.fabric,
            bumpScale: 0.004,
          });
        } else if (/(couro)/.test(n)) {
          res = upgradeToPhysical(mat, {
            roughness: 0.42,
            clearcoat: 0.28,
            clearcoatRoughness: 0.36,
            envMapIntensity: 1.15,
            bumpMap: mat.bumpMap ?? bumps.plaster,
            bumpScale: 0.0025,
          });
        } else if (/(parede|fachada|reboco|taupe|azul parede|cimento|branco fosco)/.test(n)) {
          mat.roughness = Math.max(mat.roughness ?? 0.85, 0.86);
          mat.envMapIntensity = 0.74;
          if (!mat.bumpMap) {
            mat.bumpMap = bumps.plaster;
            mat.bumpScale = 0.0032;
          }
          mat.needsUpdate = true;
        } else if (/(led|luz ambar)/.test(n)) {
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 1.2, 2.2);
          mat.toneMapped = false;
          mat.needsUpdate = true;
        } else if (/(ouro|inox|cromado|metal|aco|aço)/.test(n)) {
          res = upgradeToPhysical(mat, {
            metalness: Math.max(mat.metalness ?? 0.78, 0.88),
            roughness: /preto|fosco/.test(n) ? 0.34 : 0.18,
            envMapIntensity: 1.65,
          });
        } else if (/(espelho|vidro)/.test(n)) {
          res = upgradeToPhysical(mat, {
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            envMapIntensity: 1.80,
          });
        }

        upgraded.set(mat, res);
        return res;
      });
      node.material = Array.isArray(node.material) ? nextMats : nextMats[0];
    });
  }

  function render({ isPrancha = false, isCut = false, isEstrutural = false } = {}) {
    const cam = getCamera();
    if (isPrancha) {
      renderer.setClearAlpha(0);
      renderer.render(scene, cam);
      return;
    }
    renderer.setClearColor(clearHex, 1.0);
    if (!ultraQuality || !postReady || !composer || isCut || isEstrutural || cam.isOrthographicCamera) {
      renderer.render(scene, cam);
      return;
    }
    renderPass.camera = cam;
    if (bloomPass) bloomPass.enabled = true;
    composer.render();
  }

  return {
    setSize,
    updateEnvironment,
    enhanceMaterials,
    render,
    setUltraQuality(val) { ultraQuality = Boolean(val); },
    isUltraQuality: () => ultraQuality && postReady,
    getActiveLightingMode: () => activeLightingMode,
  };
}
