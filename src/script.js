import * as THREE from "three";

// --- CONFIGURACIÓN ---
const config = {
  lerpFactor: 0.035,
  parallaxStrength: 0.1,
  distortionMultiplier: 10,
  glassStrength: 2.0,
  glassSmoothness: 0.0001,
  stripesFrequency: 35,
  edgePadding: 0.1,
};

// --- SHADERS MODERNOS (GLSL 3.0) ---

const vertexShader = `
out vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = `
precision highp float;

uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform vec2 uTextureSize;
uniform vec2 uMouse;
uniform float uParallaxStrength;
uniform float uDistortionMultiplier;
uniform float uGlassStrength;
uniform float ustripesFrequency;
uniform float uglassSmoothness;
uniform float uEdgePadding;

in vec2 vUv;
out vec4 fragColor;

// --- FUNCIÓN CORREGIDA PARA EL ASPECT RATIO ---
// Esta función asegura que la imagen cubra la pantalla sin estirarse (efecto 'cover')
vec2 getCoverUV(vec2 uv, vec2 resolution, vec2 texSize){
  // 1. Calcular los ratios de aspecto de la pantalla y la textura
  float screenAspect = resolution.x / resolution.y;
  // Usamos un valor seguro si la textura no ha cargado (tamaño 1x1)
  float textureAspect = (texSize.x > 1.0 && texSize.y > 1.0) ? (texSize.x / texSize.y) : screenAspect;

  // 2. Calcular el factor de escala necesario para corregir la distorsión
  vec2 scale = vec2(1.0);
  // Si la pantalla es más panorámica que la imagen, ajustamos la escala vertical
  if (screenAspect > textureAspect) {
      scale.y = textureAspect / screenAspect;
  } 
  // Si la pantalla es más alta que la imagen, ajustamos la escala horizontal
  else {
      scale.x = screenAspect / textureAspect;
  }

  // 3. Aplicar la escala desde el centro (0.5, 0.5) para que el recorte sea centrado
  return (uv - 0.5) * scale + 0.5;
}

float getDisplacement(float x, float num_stripes, float strength){
  float safeStripes = max(num_stripes, 1.0); 
  float modulus = 1.0 / safeStripes;
  return mod(x, modulus) * strength;
}

float fractalGlass(float x){
  float d = 0.0;
  for(int i = 0; i < 10; i++){
    float offset = float(i) - 5.0; 
    d += getDisplacement(x + offset * uglassSmoothness, ustripesFrequency, uGlassStrength);
  }
  d = d / 11.0;
  return x + d;
}

void main(){
  vec2 uv = vUv;
  float originalX = uv.x;

  // Bordes suaves
  float leftEdge = smoothstep(0.0, uEdgePadding, originalX);
  float rightEdge = 1.0 - smoothstep(1.0 - uEdgePadding, 1.0, originalX);
  float edgeFactor = leftEdge * rightEdge;

  // Efecto cristal
  float distortedX = fractalGlass(originalX);
  uv.x = mix(originalX, distortedX, edgeFactor);

  // Parallax
  float distortionFactor = uv.x - originalX;
  float parallaxDirection = -sign(0.5 - uMouse.x);
  
  vec2 parallaxOffset = vec2(
    parallaxDirection * abs(uMouse.x - 0.5) * uParallaxStrength * (1.0 + abs(distortionFactor) * uDistortionMultiplier),
    0.0
  );

  parallaxOffset *= edgeFactor;
  uv += parallaxOffset;

  // --- APLICAR CORRECCIÓN DE ASPECTO ---
  // Pasamos la resolución y el tamaño de la textura a la nueva función
  vec2 coverUV = getCoverUV(uv, uResolution, uTextureSize);
  
  // Clamp manual por seguridad
  if(coverUV.x < 0.0) coverUV.x = 0.0;
  if(coverUV.x > 1.0) coverUV.x = 1.0;
  if(coverUV.y < 0.0) coverUV.y = 0.0;
  if(coverUV.y > 1.0) coverUV.y = 1.0;

  fragColor = texture(uTexture, coverUV);
}
`;

// --- INICIALIZACIÓN ---

const container = document.querySelector(".hero");
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.appendChild(renderer.domElement);

const mouse = { x: 0.5, y: 0.5 };
const targetMouse = { x: 0.5, y: 0.5 };
const lerp = (start, end, factor) => start + (end - start) * factor;

// --- MATERIAL GLSL 3.0 ---

const material = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, 
  uniforms: {
    uTexture: { value: null },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uTextureSize: { value: new THREE.Vector2(1, 1) },
    uMouse: { value: new THREE.Vector2(mouse.x, mouse.y) },
    uParallaxStrength: { value: config.parallaxStrength },
    uDistortionMultiplier: { value: config.distortionMultiplier },
    uGlassStrength: { value: config.glassStrength },
    ustripesFrequency: { value: config.stripesFrequency },
    uglassSmoothness: { value: config.glassSmoothness },
    uEdgePadding: { value: config.edgePadding },
  },
  vertexShader: vertexShader,
  fragmentShader: fragmentShader,
});

const geometry = new THREE.PlaneGeometry(2, 2);
const mesh = new THREE.Mesh(geometry, material);
scene.add(mesh);

// --- CARGA DE TEXTURA ---
const loader = new THREE.TextureLoader();
loader.load('/Fractal4.png', (texture) => {
    console.log("Textura cargada. Tamaño:", texture.image.width, "x", texture.image.height);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.format = THREE.RGBAFormat;
    texture.flipY = true;

    // Es fundamental actualizar el tamaño aquí para que la corrección funcione
    if(texture.image) {
      material.uniforms.uTextureSize.value.set(texture.image.width, texture.image.height);
    }
    material.uniforms.uTexture.value = texture;
    material.needsUpdate = true;
});

// --- EVENTOS Y ANIMACIÓN ---

window.addEventListener("mousemove", (e) => {
  targetMouse.x = e.clientX / window.innerWidth;
  targetMouse.y = 1.0 - e.clientY / window.innerHeight;
});

window.addEventListener("resize", () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  material.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
});

function animate() {
  requestAnimationFrame(animate);
  mouse.x = lerp(mouse.x, targetMouse.x, config.lerpFactor);
  mouse.y = lerp(mouse.y, targetMouse.y, config.lerpFactor);
  material.uniforms.uMouse.value.set(mouse.x, mouse.y);
  renderer.render(scene, camera);
}

animate();