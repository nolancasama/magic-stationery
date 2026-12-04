/**
 * The child's drawings as lightweight town sprites (2026-12-04 postgame): one cached
 * texture per Art object, transparent, original colours, never mirrored (sprites face
 * the camera).
 */
import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";

interface Cached { texture: THREE.CanvasTexture; aspect: number; users: number }
const cache = new WeakMap<Art, Cached>();

export function artTexture(art: Art, maxPx = 256): Cached {
  let c = cache.get(art);
  if (!c) {
    const r = renderArt(art, maxPx);
    const texture = new THREE.CanvasTexture(r.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 2;
    c = { texture, aspect: r.aspect, users: 0 };
    cache.set(art, c);
  }
  return c;
}

/** A camera-facing sprite of the art, `height` metres tall, standing on its bottom edge. */
export function artSprite(art: Art, height: number, maxPx = 256): THREE.Sprite {
  const { texture, aspect } = artTexture(art, maxPx);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, alphaTest: 0.04, depthWrite: true }));
  sprite.center.set(0.5, 0);
  sprite.scale.set(height * aspect, height, 1);
  return sprite;
}

/** Remove the sprites' own materials (textures stay cached with their Art). */
export function disposeSprites(root: THREE.Object3D) {
  root.traverse((o) => {
    if (o instanceof THREE.Sprite) o.material.dispose();
  });
}
