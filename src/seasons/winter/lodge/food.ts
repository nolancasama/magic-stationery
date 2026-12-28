import * as THREE from "three";
import type { Art } from "../../../draw/art.ts";
import { artVolume, foodVolumeCategory } from "../../../objects/drawnVolume.ts";
import type { PhraseId } from "../../../speech/phrases.ts";
import { Parts } from "../../../world/parts.ts";
import { SceneAssets } from "../../scenery.ts";
import type { LodgeFood } from "../api.ts";

export const LODGE_MENU: Record<LodgeFood, { en: string; ja: string; phrase: PhraseId }> = {
  hotChocolate: { en: "Hot chocolate", ja: "ホットチョコレート", phrase: "iWantHotChocolate" },
  soup: { en: "Soup", ja: "スープ", phrase: "iWantSoup" },
  curryRice: { en: "Curry rice", ja: "カレーライス", phrase: "iWantCurryRice" },
  stew: { en: "Stew", ja: "シチュー", phrase: "iWantStew" },
  sweetPotato: { en: "Roasted sweet potato", ja: "やきいも", phrase: "iWantASweetPotato" }
};

let shared: THREE.DataTexture | undefined;
let users = 0;

export function softSpriteMap(assets: SceneAssets) {
  if (!shared) {
    const pixels = new Uint8Array(32 * 32 * 4);
    for (let i = 0; i < 1024; i++) {
      const x = (i % 32 - 15.5) / 16, y = (Math.floor(i / 32) - 15.5) / 16;
      pixels.set([255, 255, 255, 255 * Math.max(0, 1 - x*x - y*y) ** 2], 4*i);
    }
    shared = new THREE.DataTexture(pixels, 32, 32);
    shared.magFilter = shared.minFilter = THREE.LinearFilter;
    shared.needsUpdate = true;
  }
  users++;
  assets.own({ dispose() {
    if (--users === 0) {
      shared?.dispose();
      shared = undefined;
    }
  } });
  return shared;
}

function dish(id: LodgeFood) {
  const p = new Parts();
  const cream = "#fff4db";
  if (id === "hotChocolate") {
    p.cyl(.079, .066, .135, "#c73d3d", { p: [0,.068,0] });
    p.torus(.043,.011,"#c73d3d",{ p: [.077,.071,0] });
    p.cyl(.073,.073,.005,"#693521",{ p: [0,.136,0] });
    p.torus(.077,.005,cream,{ p: [0,.138,0], r: [Math.PI/2,0,0] });
    for (const x of [-.026,.026]) p.rbox(.038,.027,.034,.007,cream,{ p: [x,.151,x/2] });
  } else if (id === "sweetPotato") {
    for (const side of [-1,1]) {
      const x = side * .069;
      p.sphere(.055,"#913d54",{ p: [x,.055,0], s: [1.18,1,.93] });
      p.sphere(.048,"#ffce52",{ p: [x,.085,0], s: [1.24,.61,.88] });
      p.sphere(.022,"#ffeb91",{ p: [x,.11,0], s: [1.7,.32,1] });
    }
  } else if (id === "curryRice") {
    p.cyl(.139,.105,.032,cream,{ p: [0,.016,0] });
    p.sphere(.093,"#a55023",{ p: [.03,.034,0], s: [1,.31,1] });
    p.sphere(.079,"#fffdf6",{ p: [-.049,.039,0], s: [.87,.66,1.17] });
    for (const z of [-.045,0,.045]) p.box(.028,.024,.027,"#ff932e",{ p: [.063,.061,z] });
  } else {
    const stew = id === "stew";
    const x = stew ? -.034 : 0;
    p.cyl(.1,.061,.09,stew ? "#477f9c" : "#319180",{ p: [x,.045,0] });
    p.torus(.098,.006,cream,{ p: [x,.09,0], r: [Math.PI/2,0,0] });
    p.cyl(.094,.094,.005,stew ? "#ffedae" : "#e96b32",{ p: [x,.09,0] });
    for (const z of [-.046,0,.046]) {
      p.box(.024,.019,.023,stew ? "#f68332" : cream,{ p: [x+z/2,.098,z] });
      p.sphere(.011,"#5e9c3a",{ p: [x+.044,.096,z] });
    }
    if (stew) {
      p.sphere(.049,"#d89949",{ p: [.105,.039,.045], s: [1,.8,1.15] });
      p.box(.056,.006,.009,cream,{ p: [.105,.077,.045], r: [0,.4,0] });
    }
  }
  return p;
}

export function lodgeFoodModel(id: LodgeFood, sweetPotatoArt?: Art | null) {
  const assets = new SceneAssets();
  const group = new THREE.Group();
  const volume = id === "sweetPotato" && sweetPotatoArt
    ? artVolume(sweetPotatoArt, foodVolumeCategory("sweet potato"), { w: .25, h: .15 }) : null;
  if (volume) {
    assets.own(volume);
    volume.mesh.material.color.set("#e39258");
    group.add(volume.mesh);
  } else {
    const mesh = dish(id).mesh(assets.own(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    assets.own(mesh.geometry);
    group.add(mesh);
  }
  const material = assets.own(new THREE.SpriteMaterial({
    map: softSpriteMap(assets), opacity: .58, depthWrite: false
  }));
  for (const x of [-.028,.028]) {
    const puff = new THREE.Sprite(material);
    puff.position.set(x,.195,0);
    puff.scale.set(.083,.12,1);
    group.add(puff);
  }
  return Object.assign(group, {
    steam(t: number) {
      material.opacity = .58 * (1-t);
      for (const puff of group.children) {
        if (puff instanceof THREE.Sprite) puff.position.y = .195 + t * .12;
      }
    },
    dispose() {
      group.removeFromParent();
      group.clear();
      assets.dispose();
    }
  });
}
