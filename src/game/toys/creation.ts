import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { canvasTexture } from "../../draw/artTexture.ts";
import { flySketch } from "../../objects/transform.ts";
import { kendamaSprite, toyPicture } from "../../toys/toyArt.ts";
import { VIEWS, WORKBENCH_TOP } from "../../world/areas/toyStore.ts";
import { animate, arc, ease } from "../../world/tween.ts";
import type { DrawOutcome, Game, NpcId } from "../game.ts";
import type { Design, ToyKind } from "../save.ts";
import { shopState } from "./harness.ts";

function cutout(picture: HTMLCanvasElement, height: number) {
  const map = canvasTexture(picture);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(height * picture.width / picture.height, height), material);
  return {
    mesh,
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
      map.dispose();
    }
  };
}

export async function createToy(g: Game, kind: ToyKind, drawing: DrawOutcome, design: Design, customer?: NpcId) {
  g.dialogue.hide();
  g.engine.setLensShift(0);
  g.focus(VIEWS.workbench, true);
  const to = WORKBENCH_TOP.clone().add(new THREE.Vector3(0, 0.37, 0));
  const { rect } = drawing;
  shopState("creation-flight", kind);
  await flySketch(g.engine, g.toys.scene, g.effects, drawing.drawing,
    { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, size: Math.max(rect.width, rect.height) }, to, 0.62);
  const preview = cutout(toyPicture(kind, design), kind === "car" ? 0.42 : 0.76);
  preview.mesh.name = `toy-creation-${kind}`;
  preview.mesh.position.copy(to);
  g.toys.scene.add(preview.mesh);
  const kendama = kind === "kendama" ? kendamaSprite(design) : null;
  const ken = kendama && cutout(kendama.ken, 0.7);
  const ball = kendama && cutout(kendama.ball, 0.24);
  if (ken && ball) {
    ken.mesh.position.copy(to);
    ball.mesh.position.copy(to).add(new THREE.Vector3(0.3, -0.2, 0.04));
    ken.mesh.visible = ball.mesh.visible = false;
    g.toys.scene.add(ken.mesh, ball.mesh);
  }
  g.effects.burst(to, 24, { speed: 1.55, size: 0.13 });
  audio.magic();
  if (customer) g.cast[customer].emote("surprised", 1.6);
  shopState("creation-demo", kind);
  try {
    await animate(1.55, (progress) => {
      const demo = Math.max(0, (progress - 0.28) / 0.72);
      preview.mesh.scale.setScalar(0.25 + 0.75 * ease.out(Math.min(progress / 0.28, 1)));
      if (kind === "kite") {
        preview.mesh.rotation.z = Math.sin(demo * Math.PI * 4) * 0.19;
        preview.mesh.position.y = to.y + arc(demo) * 0.28;
      } else if (kind === "car") {
        preview.mesh.position.x = to.x + arc(demo) * 0.45;
      } else if (kind === "top") {
        preview.mesh.rotation.y = demo * 4 * Math.PI;
      } else if (ken && ball) {
        preview.mesh.visible = demo === 0;
        ken.mesh.visible = ball.mesh.visible = demo > 0;
        ball.mesh.position.y = to.y - 0.2 + arc(demo) * 0.54;
      } else {
        preview.mesh.position.y = to.y + arc(demo) * 0.36;
      }
    });
  } finally {
    preview.dispose();
    ken?.dispose();
    ball?.dispose();
  }
}

/** Show the finished toy passing from the player to the customer after the answer. */
export async function handOverToy(g: Game, kind: ToyKind, design: Design, customer: NpcId) {
  const toy = cutout(toyPicture(kind, design), kind === "car" ? 0.42 : 0.55);
  toy.mesh.name = `toy-handover-${kind}`;
  const start = g.player.position.clone().add(new THREE.Vector3(0, 1.1, 0));
  const end = g.cast[customer].position.clone().add(new THREE.Vector3(0, 1.1, 0));
  toy.mesh.position.copy(start);
  g.toys.scene.add(toy.mesh);
  try {
    await animate(0.65, (progress) => {
      toy.mesh.position.lerpVectors(start, end, ease.out(progress));
      toy.mesh.position.y += arc(progress) * 0.16;
    });
  } finally {
    toy.dispose();
  }
}
