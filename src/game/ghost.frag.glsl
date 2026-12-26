uniform float uOpacity;
uniform vec3 uSunDir;

varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vWorldPos;

// Translucent swirled glass ghost marble evaluated in 3D object space so rolling is clearly visible.
void main() {
    vec3 p = normalize(vLocal);
    float twist = 1.65 * sin(p.y * 2.4 + p.z * 1.3);
    float ct = cos(twist);
    float st = sin(twist);
    vec3 q = vec3(p.x * ct - p.z * st, p.y, p.x * st + p.z * ct);

    float swirlBand = smoothstep(0.26, 0.12, abs(q.x + 0.25 * sin(q.y * 4.2)));
    float stripeWave = q.y * 0.85 + q.z * 0.52 + 0.2 * sin(q.x * 3.8);
    float stripeBand = smoothstep(0.18, 0.08, abs(stripeWave));

    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vWorldPos);
    vec3 h = normalize(normalize(uSunDir) + v);
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.2);
    float glint = pow(max(dot(n, h), 0.0), 72.0);

    vec3 baseCol = vec3(0.02, 0.44, 0.86);
    vec3 swirlCol = vec3(0.28, 0.9, 1.0);
    vec3 stripeCol = vec3(0.95, 1.0, 1.0);

    vec3 col = mix(baseCol, swirlCol, swirlBand * 0.88);
    col = mix(col, stripeCol, stripeBand * 0.88);
    col = mix(col, vec3(0.84, 0.98, 1.0), fresnel * 0.48);
    col += vec3(0.9, 0.98, 1.0) * glint * 0.85;

    float alpha = clamp(uOpacity * (0.78 + fresnel * 0.55 + stripeBand * 0.22 + glint * 0.2), 0.0, 0.9);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
