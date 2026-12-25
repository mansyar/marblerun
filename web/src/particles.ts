import { AdditiveBlending, Color, Sprite, SpriteMaterial, TextureLoader, Vector3 } from "three";
import { scene } from "./environment";

const softTex = new TextureLoader().load("/assets/textures/particles/soft.png");

type Particle = {
  sprite: Sprite;
  mat: SpriteMaterial;
  vel: Vector3;
  age: number;
  life: number;
  size0: number;
  size1: number;
  gravityY: number;
  drag: number;
  from: Color;
  to: Color;
  active: boolean;
};

const MAX_PARTICLES = 240;
const pool: Particle[] = [];

for (let i = 0; i < MAX_PARTICLES; i += 1) {
  const mat = new SpriteMaterial({
    map: softTex,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    color: 0xffffff,
    opacity: 0,
  });
  const sprite = new Sprite(mat);
  sprite.visible = false;
  scene.add(sprite);
  pool.push({
    sprite,
    mat,
    vel: new Vector3(),
    age: 0,
    life: 1,
    size0: 0.2,
    size1: 0,
    gravityY: 0,
    drag: 2,
    from: new Color(),
    to: new Color(),
    active: false,
  });
}

let cursor = 0;

function spawn(
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  life: number,
  size0: number,
  size1: number,
  gravityY: number,
  drag: number,
  fromHex: number,
  toHex: number,
): void {
  const p = pool[cursor];
  cursor = (cursor + 1) % MAX_PARTICLES;
  p.active = true;
  p.age = 0;
  p.life = life;
  p.size0 = size0;
  p.size1 = size1;
  p.gravityY = gravityY;
  p.drag = drag;
  p.from.setHex(fromHex);
  p.to.setHex(toHex);
  p.vel.set(vx, vy, vz);
  p.sprite.position.set(x, y, z);
  p.sprite.scale.setScalar(size0);
  p.mat.color.copy(p.from);
  p.mat.opacity = 1;
  p.sprite.visible = true;
}

export function burst(
  x: number,
  y: number,
  z: number,
  count: number,
  fromHex: number,
  toHex: number,
  speedMin: number,
  speedMax: number,
  lifeMin: number,
  lifeMax: number,
  size0: number,
  size1: number,
  gravityY: number,
  drag: number,
  biasY: number = 0,
): void {
  for (let i = 0; i < count; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const spd = speedMin + Math.random() * (speedMax - speedMin);
    const life = lifeMin + Math.random() * (lifeMax - lifeMin);
    spawn(
      x,
      y,
      z,
      Math.sin(phi) * Math.cos(theta) * spd,
      Math.cos(phi) * spd + biasY,
      Math.sin(phi) * Math.sin(theta) * spd,
      life,
      size0,
      size1,
      gravityY,
      drag,
      fromHex,
      toHex,
    );
  }
}

let trailAcc = 0;
export function updateParticles(dt: number, marblePos: Vector3, speed: number, grounded: boolean): void {
  if (grounded && speed > 4.5) {
    const rate = Math.min(28, (speed - 4.5) * 4.5);
    trailAcc += dt * rate;
    while (trailAcc >= 1) {
      trailAcc -= 1;
      spawn(
        marblePos.x + (Math.random() - 0.5) * 0.14,
        marblePos.y + (Math.random() - 0.5) * 0.1,
        marblePos.z + (Math.random() - 0.5) * 0.14,
        (Math.random() - 0.5) * 0.35,
        0.25 + Math.random() * 0.25,
        (Math.random() - 0.5) * 0.35,
        0.16,
        0.14,
        0,
        0.4,
        1.5,
        0x9fe8ff,
        0xffffff,
      );
    }
  } else {
    trailAcc = 0;
  }

  for (let i = 0; i < pool.length; i += 1) {
    const p = pool[i];
    if (!p.active) continue;
    p.age += dt;
    if (p.age >= p.life) {
      p.active = false;
      p.sprite.visible = false;
      continue;
    }
    const t = p.age / p.life;
    const damp = Math.exp(-p.drag * dt);
    p.vel.x *= damp;
    p.vel.y = p.vel.y * damp + p.gravityY * dt;
    p.vel.z *= damp;
    p.sprite.position.addScaledVector(p.vel, dt);
    p.sprite.scale.setScalar(p.size0 + (p.size1 - p.size0) * t);
    p.mat.color.copy(p.from).lerp(p.to, t);
    p.mat.opacity = 1 - t;
  }
}
