import * as THREE from "three";
import type { View } from "../../../world/areas/room.ts";
import { NavMap, type Rect } from "../../../world/nav.ts";
import { matrixOf, Parts } from "../../../world/parts.ts";
import { countryScene, SceneAssets } from "../../scenery.ts";
import { LODGE_FOODS, type LodgeSeat, type SubPlace } from "../api.ts";
import { LODGE_MENU, softSpriteMap } from "./food.ts";

const tables = [-1.25, 2.55].flatMap(z => [-3.45, 3.45].map(x => ({ x, z })));
const oak = "#ae673e", trim = "#633927", honey = "#e9ad65";
const view = (x: number, y: number, z: number, lx: number, ly: number, lz: number): View =>
  ({ pos: new THREE.Vector3(x,y,z), look: new THREE.Vector3(lx,ly,lz) });

function panorama(c: CanvasRenderingContext2D) {
  const sky = c.createLinearGradient(0,0,0,320);
  sky.addColorStop(0,"#78c9ee");
  sky.addColorStop(1,"#ffefd6");
  c.fillStyle = sky;
  c.fillRect(0,0,1024,320);
  function polygon(colour: string, points: number[][]) {
    c.fillStyle = colour;
    c.beginPath();
    for (const [x,y] of points) c.lineTo(x,y);
    c.fill();
  }
  for (const [x,y] of [[40,85],[260,30],[490,115],[725,20],[980,80]]) {
    polygon("#83a6c3", [[x-270,300],[x,y],[x+240,300]]);
    polygon("#eaf6ff", [[x-270,300],[x,y],[x-48,y+92],[x-96,y+118]]);
    polygon("#ffffff", [[x-100,y+80],[x,y],[x+100,y+85],[x+35,y+61],[x+12,y+85],[x-35,y+51]]);
  }
  for (let i = 0; i < 46; i++) {
    const x = i*23, y = 180 + 37*Math.sin(i*2.3);
    for (let j = 0; j < 3; j++) {
      const top = y+j*34, w = 18+j*6;
      polygon("#35687a", [[x,top],[x-w,top+66],[x+w,top+66]]);
      polygon("#f4feff", [[x,top],[x-w,top+66],[x,top+42],[x+w,top+66]]);
    }
  }
}

function menu(c: CanvasRenderingContext2D) {
  c.fillStyle = "#294547";
  c.fillRect(0,0,768,512);
  c.textAlign = "center";
  c.fillStyle = "#ffcf83";
  c.font = "bold 46px sans-serif";
  c.fillText("Menu",384,48);
  c.font = "28px sans-serif";
  c.fillText("メニュー",384,82);
  LODGE_FOODS.forEach((id,i) => {
    const { en, ja } = LODGE_MENU[id];
    c.fillStyle = "#fff9e6";
    c.font = "bold 36px sans-serif";
    c.fillText(en,384,130+i*80);
    c.font = "28px sans-serif";
    c.fillText(ja,384,163+i*80);
  });
}

export class LodgeInterior implements SubPlace {
  readonly scene = countryScene();
  readonly entrance = { x: 0, z: 3.85, heading: Math.PI };
  readonly keeper = { x: 1, z: -4.35, heading: 0 };
  readonly counterFront = { x: 1, z: -2.66, look: this.keeper };
  readonly seats: (LodgeSeat & { approach: { x: number; z: number } })[] = [];
  readonly views = {
    wide: view(5,11,14,0,.85,0),
    counter: view(3,2.6,1.1,1,1.25,-3.7),
    table: (index: number) => {
      const { x,z } = tables[index];
      return view(x+2.3,3.1,z+3.6,x,.85,z);
    }
  };
  readonly nav: NavMap;
  private readonly assets = new SceneAssets();
  private readonly obstacles: Rect[] = [];
  private readonly lamps = this.assets.own(new THREE.MeshLambertMaterial({ color: "#ffe9aa", emissive: "#ffac45" }));
  private readonly embers = this.assets.own(new THREE.MeshLambertMaterial({ color: "#ff7550", emissive: "#ff5016" }));
  private readonly flames = new THREE.Group();
  private readonly windows: THREE.MeshBasicMaterial;
  private evening = 0;
  private time = 0;

  constructor() {
    this.scene.background = new THREE.Color("#f9e5c9");
    const p = new Parts();
    this.shell(p);
    this.windows = this.paint(1024,320,panorama,10.9,2.7,1.35,2.48,-4.97);
    this.paint(768,512,menu,2.55,1.7,1,2.36,-4.78);
    this.hearth(p);
    this.furnish(p);
    const timber = this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    this.scene.add(new THREE.Mesh(this.assets.own(p.build()),timber), this.flames);
    this.nav = new NavMap({ minX: -6.85, maxX: 6.85, minZ: -4.85, maxZ: 5.35 },this.obstacles);
    this.setEvening(0);
  }

  private block(x: number, z: number, w: number, d: number) {
    this.obstacles.push({ minX: x-w/2, maxX: x+w/2, minZ: z-d/2, maxZ: z+d/2 });
  }

  private paint(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void,
    w: number, h: number, x: number, y: number, z: number) {
    const material = this.assets.own(new THREE.MeshBasicMaterial({ color: "#b4dce6" }));
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        draw(ctx);
        material.map = this.assets.own(new THREE.CanvasTexture(canvas));
        material.map.colorSpace = THREE.SRGBColorSpace;
        material.color.set("white");
      }
    }
    const mesh = new THREE.Mesh(this.assets.own(new THREE.PlaneGeometry(w,h)),material);
    mesh.position.set(x,y,z);
    this.scene.add(mesh);
    return material;
  }

  private shell(p: Parts) {
    for (let i = 0; i < 28; i++) {
      p.box(.498,.14,10,i%2 ? "#cf8d55" : "#d9985e",{ p: [i*.5-6.75,-.07,0] });
    }
    for (let i = 0; i < 14; i++) {
      const y = .15+i*.3;
      p.box(14,.297,.22,oak,{ p: [0,y,-5.1] });
      p.box(.22,.297,10,i%2 ? oak : "#ba774a",{ p: [-7,y,0] });
    }
    for (let i = 0; i <= 5; i++) {
      const x = -4.1+i*2.18;
      p.box(.17,3.1,.24,trim,{ p: [x,2.45,-4.9] });
      p.box(.24,.32,1.3,trim,{ p: [x,4.15,-4.35] });
    }
    for (const y of [1.07,3.86]) p.box(11.1,.17,.32,honey,{ p: [1.35,y,-4.88] });
    // Low cutaway leaves the south-east camera clear of the door and near walls.
    for (const side of [-1,1]) {
      p.box(6,.25,.2,oak,{ p: [side*4,.125,5] });
      this.block(side*4,5,6,.2);
      p.box(.17,2.5,.24,trim,{ p: [side*.95,1.25,5] });
    }
    p.box(2.1,.18,.24,trim,{ p: [0,2.5,5] });
    p.box(1.7,.035,1.2,"#a94634",{ p: [0,.017,4.4] });
    p.box(.22,.25,10,oak,{ p: [7,.125,0] });
    for (const z of [-2.1,-1.77]) {
      p.rbox(.1,1.95,.23,.045,"#d95a36",{ p: [-6.78,1.9,z], r: [.16,0,0] });
      p.box(.13,.14,.25,trim,{ p: [-6.72,1.8,z] });
    }
    for (const z of [1.8,2.45]) {
      p.torus(.32,.035,honey,{ p: [-6.79,1.9,z], r: [0,Math.PI/2,0], s: [1,1.85,1] });
      for (const y of [1.68,1.9,2.12]) p.box(.04,.035,.54,trim,{ p: [-6.78,y,z] });
      p.box(.05,1,.05,trim,{ p: [-6.78,1.9,z] });
    }
  }

  private hearth(p: Parts) {
    this.block(-5.5,-4.4,2.55,1.2);
    p.box(2.55,.19,1.2,"#77675c",{ p: [-5.5,.095,-4.4] });
    p.box(1.7,1.5,.35,"#37282a",{ p: [-5.5,.93,-4.76] });
    for (let row = 0; row < 10; row++) {
      for (let col = 0; col < 5; col++) {
        if (row < 4 && col > 0 && col < 4) continue;
        p.rbox(.44,.34,.78,.065,["#a99280","#897a74","#c0a793"][(row+col)%3],
          { p: [-6.42+col*.46,.36+row*.35,-4.55] },1);
      }
    }
    p.box(2.52,.18,1.05,trim,{ p: [-5.5,1.84,-4.45] });
    for (const z of [-4.35,-4.13]) p.cyl(.1,.1,1.23,trim,{ p: [-5.5,.29,z], r: [0,0,1.57] });
    const coal = new THREE.Mesh(this.assets.own(new THREE.BoxGeometry(1.1,.11,.36)),this.embers);
    coal.position.set(-5.5,.37,-4.25);
    this.flames.add(coal);
    const map = softSpriteMap(this.assets);
    for (let i = 0; i < 7; i++) {
      const flame = new THREE.Sprite(this.assets.own(new THREE.SpriteMaterial({
        map, color: i%2 ? "#ffb22f" : "#ff6125", depthWrite: false, blending: THREE.AdditiveBlending
      })));
      flame.position.set(-6.04+i*.18,.62,-4.29);
      this.flames.add(flame);
    }
  }

  private furnish(p: Parts) {
    this.block(1,-3.57,3.65,.85);
    p.box(3.55,.87,.75,oak,{ p: [1,.435,-3.57] });
    p.box(3.65,.09,.85,honey,{ p: [1,.91,-3.57] });
    for (const x of [-.65,.45,1.55,2.65]) p.box(.09,.87,.06,trim,{ p: [x,.435,-3.18] });
    p.box(2.75,1.87,.12,trim,{ p: [1,2.36,-4.87] });
    const chair = new Parts();
    chair.box(.51,.08,.49,honey,{ p: [0,.38,0] });
    chair.box(.51,.48,.07,oak,{ p: [0,.64,-.22] });
    for (const x of [-.2,.2]) for (const z of [-.18,.18]) {
      chair.box(.07,.34,.07,trim,{ p: [x,.17,z] });
    }
    const chairs = this.assets.own(new THREE.InstancedMesh(this.assets.own(chair.build()),
      this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })),12));
    this.scene.add(chairs);
    const bulbs = this.assets.own(new THREE.InstancedMesh(this.assets.own(new THREE.SphereGeometry(.19,10,6)),this.lamps,4));
    this.scene.add(bulbs);
    tables.forEach(({ x,z },index) => {
      const side = z < 0 ? 1 : -1;
      this.block(x,z,1.35,1.25);
      p.box(3.3,.022,2.8,index%2 ? "#a33e39" : "#356d70",{ p: [x,.011,z] });
      p.box(3.12,.024,2.62,"#e4b06a",{ p: [x,.012,z] });
      p.box(3,.026,2.5,index%2 ? "#bc5542" : "#448184",{ p: [x,.013,z] });
      p.rbox(1.35,.1,1.25,.045,oak,{ p: [x,.69,z] });
      p.cyl(.13,.28,.64,trim,{ p: [x,.32,z] });
      p.cyl(.27,.27,.07,trim,{ p: [x,.035,z] });
      p.cyl(.025,.025,1.48,trim,{ p: [x,3.45,z] });
      p.cyl(.13,.39,.33,"#e5a051",{ p: [x,2.59,z] });
      bulbs.setMatrixAt(index,matrixOf({ p: [x,2.4,z] }));
      for (const dx of [-1,1,0]) {
        const dz = dx ? 0 : side;
        const heading = Math.atan2(-dx,-dz);
        const seat = { x: x+dx, z: z+dz, heading, y: .42, table: { x,z },
          approach: { x: x+(dx ? dx*1.72 : .86), z: z+dz*1.07 } };
        this.block(seat.x,seat.z,.52,.52);
        chairs.setMatrixAt(this.seats.length,matrixOf({ p: [seat.x,0,seat.z], r: [0,heading,0] }));
        this.seats.push(seat);
      }
    });
  }

  setEvening(t: number) {
    this.evening = THREE.MathUtils.clamp(t,0,1);
    this.windows.color.set("white").lerp(new THREE.Color("#5068aa"),this.evening);
    this.lamps.emissiveIntensity = .25 + this.evening*1.6;
  }

  setFireplace(on: boolean) {
    this.flames.visible = on;
  }

  heightAt(_x: number, _z: number) { return 0; }
  isExit(x: number, z: number) { return Math.abs(x) < .66 && z >= 4.95; }

  follow(player: THREE.Vector3, out: View) {
    const x = player.x*.22, z = player.z*.18;
    out.pos.set(x+4.8,10.8,z+13.8);
    out.look.set(x,.82,z-.35);
    return out;
  }

  update(dt: number, _player: THREE.Vector3) {
    this.time += dt;
    if (!this.flames.visible) return;
    this.embers.emissiveIntensity = 1+.24*Math.sin(this.time*7);
    this.flames.children.forEach((flame,i) => {
      if (!(flame instanceof THREE.Sprite)) return;
      const height = .76+.18*Math.sin(this.time*8+i*2.3)+.12*Math.sin(this.time*5+i);
      flame.scale.set(.42,height,1);
      flame.position.y = .32+height*.36;
    });
  }

  state() {
    return { evening: this.evening, fireplace: this.flames.visible };
  }

  dispose() {
    this.scene.clear();
    this.assets.dispose();
  }
}
