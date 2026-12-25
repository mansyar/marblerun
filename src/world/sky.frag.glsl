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
    // Warm haze and a crisp sun disc.
    float sd = max(dot(d, normalize(sunDir)), 0.0);
    col += sunColor * (pow(sd, 6.0) * 0.18 + pow(sd, 42.0) * 0.32 + pow(sd, 420.0) * 0.9);
    col += sunColor * smoothstep(0.99965, 0.99985, sd) * 2.4;
    // Soft glow band just above the horizon (kept off the seam with the cloud sea).
    float band = exp(-abs(h) * 10.0) * smoothstep(0.0, 0.14, h);
    col += vec3(1.0, 0.95, 0.88) * band * 0.1;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
