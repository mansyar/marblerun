uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 nadir;
uniform vec3 sunDir;
uniform vec3 sunColor;

varying vec3 vDir;

void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col;
    if (h >= 0.0) {
        float t = pow(clamp(h, 0.0, 1.0), 0.55);
        col = mix(horizon, zenith, t);
    } else {
        float t = pow(clamp(-h, 0.0, 1.0), 0.45);
        col = mix(horizon, nadir, t);
    }

    // Subtle high-altitude wispy cirrus streaks (pure analytic, upper hemisphere only).
    if (h > 0.03) {
        vec2 uv = d.xz / (h + 0.28);
        float w1 = sin(uv.x * 2.1 + 1.2 * sin(uv.y * 1.4)) * cos(uv.y * 1.65 - 0.8 * sin(uv.x * 1.1));
        float w2 = sin(uv.x * 4.4 - uv.y * 1.9 + 0.6 * cos(uv.y * 3.1));
        float wisp = smoothstep(0.28, 0.82, w1 * 0.65 + w2 * 0.35);
        float fade = smoothstep(0.03, 0.24, h) * smoothstep(0.95, 0.35, h);
        col = mix(col, mix(horizon, sunColor, 0.38) * 1.06, wisp * fade * 0.14);
    }

    // Warm haze and a crisp sun disc.
    float sd = max(dot(d, normalize(sunDir)), 0.0);
    col += sunColor * (pow(sd, 6.0) * 0.18 + pow(sd, 42.0) * 0.32 + pow(sd, 420.0) * 0.9);
    col += sunColor * smoothstep(0.99965, 0.99985, sd) * 2.4;

    // Course-tinted atmospheric band just above the horizon.
    float band = exp(-abs(h) * 10.0) * smoothstep(0.0, 0.14, h);
    col += mix(horizon, sunColor, 0.55) * band * 0.12;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
