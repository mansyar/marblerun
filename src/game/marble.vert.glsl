uniform float uRadius;

varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vWorldPos;

void main() {
    // Sphere vertices from clay/modeling sit on their base (y = 0..2R), so shift to centre.
    vec3 centered = position - vec3(0.0, uRadius, 0.0);
    vLocal = normalize(centered);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
}
