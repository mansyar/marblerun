uniform vec3 uSunDir;
uniform vec3 uDeepA;
uniform vec3 uDeepB;
uniform vec3 uSwirl;
uniform vec3 uStripe;
uniform vec3 uAccent;
// x: sharp specular exponent, y: sharp specular gain, z: Fresnel rim gain, w: thin-film iridescence (0..1)
uniform vec4 uFormParams;

varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vWorldPos;

// Classic swirled racing glass marble evaluated in 3D object space (zero UV seams or poles).
void main() {
    vec3 p = normalize(vLocal);

    // Twist coordinates smoothly around two axes for natural hand-blown glass ribbons.
    float twist = 1.65 * sin(p.y * 2.4 + p.z * 1.3);
    float ct = cos(twist);
    float st = sin(twist);
    vec3 q = vec3(p.x * ct - p.z * st, p.y, p.x * st + p.z * ct);

    // Three high-contrast features oriented along different axes so rolling is obvious from any view:
    // 1. Wide bright swirl ribbon
    float swirlBand = smoothstep(0.24, 0.14, abs(q.x + 0.25 * sin(q.y * 4.2)));
    // 2. Crisp stripe running diagonally across the swirl
    float stripeWave = q.y * 0.85 + q.z * 0.52 + 0.2 * sin(q.x * 3.8);
    float stripeBand = smoothstep(0.16, 0.08, abs(stripeWave));
    // 3. Warm pin-stripe bordering one side so spin direction reads clearly
    float accentLine = smoothstep(0.075, 0.03, abs(stripeWave - 0.19));
    // 4. Subtle internal mottling
    float mottle = 0.5 + 0.5 * sin(p.x * 7.0 + sin(p.y * 6.0 + p.z * 5.0));

    vec3 deepCol = mix(uDeepA, uDeepB, mottle * 0.7);
    vec3 albedo = mix(deepCol, uSwirl, swirlBand * 0.92);
    albedo = mix(albedo, uStripe, stripeBand * 0.96);
    albedo = mix(albedo, uAccent, accentLine * 0.95);

    // Glossy glass lighting matching the sky dome & directional sun.
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vWorldPos);
    vec3 l = normalize(uSunDir);
    vec3 h = normalize(l + v);

    float ndl = max(dot(n, l), 0.0);
    float wrap = max((dot(n, l) + 0.35) / 1.35, 0.0);
    vec3 hemi = mix(vec3(0.32, 0.38, 0.48), vec3(0.76, 0.88, 1.0), n.y * 0.5 + 0.5);

    vec3 col = albedo * (hemi * 0.52 + vec3(1.0, 0.95, 0.86) * (0.28 * wrap + 0.58 * ndl));

    // Crisp dual specular lobes + form-aware Fresnel rim (glass clearcoat, brushed lead, iridescent bubble).
    float specSharp = pow(max(dot(n, h), 0.0), uFormParams.x);
    float specSoft = pow(max(dot(n, h), 0.0), mix(22.0, 14.0, step(uFormParams.x, 80.0)));
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), mix(3.4, 2.2, uFormParams.w));
    float iridPhase = dot(n, v) * 6.2 + p.y * 2.2 + p.x * 1.4;
    vec3 iridCol = 0.55 + 0.45 * cos(iridPhase + vec3(0.0, 2.094, 4.188));
    vec3 rimTint = mix(vec3(0.78, 0.91, 1.0), iridCol, uFormParams.w);

    col += vec3(1.0, 0.97, 0.9) * (specSharp * uFormParams.y + specSoft * (0.18 + 0.14 * step(uFormParams.x, 80.0)));
    col = mix(col, rimTint, fresnel * uFormParams.z);

    // Slight inner glow so rich glass tones stay vibrant in shadow.
    col += albedo * 0.08;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
