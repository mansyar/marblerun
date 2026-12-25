uniform vec3 sunDir;
uniform vec3 horizon;
uniform vec3 cloudLit;
uniform vec3 cloudShade;
uniform vec3 deep;

varying vec3 vWorld;

// Smooth analytic fbm (layered rotated sines): no lattice hashing, so it stays seamless and
// holds up in fragment precision across a kilometres-wide plane.
float field(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    float f = 0.05;
    float ang = 0.6;
    for (int i = 0; i < 5; i++) {
        float c = cos(ang);
        float s = sin(ang);
        vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
        float fi = float(i);
        float a = sin(q.x * f + 1.7 * sin(q.y * f * 0.7 + fi * 1.3));
        float b = sin(q.y * f * 1.13 + 1.3 * sin(q.x * f * 0.61 + fi * 0.7));
        v += amp * (0.5 + 0.5 * a * b);
        f *= 2.07;
        amp *= 0.5;
        ang += 1.05;
    }
    return v;
}

void main() {
    vec2 p = vWorld.xz;
    float h = field(p);
    // Directional derivative toward the sun gives soft fake lighting on the cloud tops.
    vec2 sun = normalize(sunDir.xz) * 14.0;
    float hSun = field(p + sun);
    float lit = clamp((h - hSun) * 4.0 + 0.6, 0.0, 1.0);

    vec3 shadeCol = mix(deep, cloudShade, smoothstep(0.2, 0.5, h));
    float cover = smoothstep(0.34, 0.62, h);
    vec3 col = mix(shadeCol, cloudLit, cover * (0.5 + 0.5 * lit));
    // Bright sun-kissed rims on the tallest puffs.
    col += vec3(1.0, 0.95, 0.88) * smoothstep(0.58, 0.8, h) * lit * 0.3;
    // Blue gaps between cloud banks.
    col = mix(mix(deep, cloudShade, 0.3), col, 0.25 + 0.75 * smoothstep(0.26, 0.42, h));

    // Melt into the horizon haze with distance from the course centre.
    float d = length(p - vec2(14.0, -5.0));
    float haze = smoothstep(60.0, 430.0, d);
    col = mix(col, horizon, haze);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
