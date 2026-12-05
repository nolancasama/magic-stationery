import type { Art, ArtStroke } from "../../draw/art.ts";
import type { BikeDesign, P, WheelDesign } from "../postgame.ts";
import {
  BIKE_CANVAS_HEIGHT, BIKE_CANVAS_WIDTH, bikeCrank, bikeSteering, DEFAULT_BARS, DEFAULT_SEAT, FRONT_HUB, REAR_HUB
} from "./layout.ts";

export const BIKE_SAMPLE_WHEELS = ["circle", "oval", "offset", "irregular", "mixed"] as const;
export type BikeSampleWheel = typeof BIKE_SAMPLE_WHEELS[number];
export const BIKE_SAMPLE_FITTINGS = ["low-bars", "high-bars", "low-fittings", "step-through"] as const;
export type BikeSampleFitting = typeof BIKE_SAMPLE_FITTINGS[number];

function artwork(lw: number, strokes: ArtStroke[]): Art {
  return { w: BIKE_CANVAS_WIDTH, h: BIKE_CANVAS_HEIGHT, lw, strokes };
}

function designWheel(kind: BikeSampleWheel, side: "rear" | "front"): WheelDesign {
  const rear = side === "rear";
  const center = rear ? REAR_HUB : FRONT_HUB;
  const hub = kind === "offset" && rear ? { x: center.x + 33, y: center.y - 23 } : { ...center };
  const a = kind === "mixed" ? rear ? 121 : 88 : kind === "oval" ? 124 : 113;
  const b = kind === "oval" ? 77 : a;
  const tilt = kind === "oval" && !rear ? Math.PI / 4 : 0;
  const count = kind === "irregular" ? 24 : 96;
  const points: number[] = [];
  for (let i = 0; i < count; i++) {
    const angle = i * 2 * Math.PI / count;
    const r = kind === "irregular" ? 0.86 + ((i * i * 17 + i * (rear ? 5 : 9)) % 31) / 105 : 1;
    const x = a * Math.cos(angle) * r;
    const y = b * Math.sin(angle) * r;
    points.push(center.x + x * Math.cos(tilt) - y * Math.sin(tilt), center.y + x * Math.sin(tilt) + y * Math.cos(tilt));
  }
  points.push(points[0], points[1]);
  return { art: artwork(10, [{ c: rear ? "#6253aa" : "#267f96", p: points }]), hub };
}

/** Synthetic ink fixtures are used by the standalone debug scene and unit tests. */
export function sampleBikeDesign(kind: BikeSampleWheel = "circle"): BikeDesign {
  const rear = designWheel(kind, "rear");
  const front = designWheel(kind, "front");
  const crank = bikeCrank(rear.hub, front.hub);
  const steering = bikeSteering(rear.hub, front.hub);
  const saddleJoint = { x: DEFAULT_SEAT.x + 16, y: DEFAULT_SEAT.y + 38 };
  const line = (c: string, ...points: P[]): ArtStroke => ({ c, p: points.flatMap(({ x, y }) => [x, y]) });
  const frame = artwork(12, [
    line("#e26462", rear.hub, saddleJoint, steering, crank, rear.hub),
    line("#e26462", saddleJoint, crank),
    line("#e26462", steering, front.hub),
    line("#e26462", saddleJoint, DEFAULT_SEAT),
    line("#e26462", steering, DEFAULT_BARS)
  ]);
  return { rear, front, frame, seat: { ...DEFAULT_SEAT }, bars: { ...DEFAULT_BARS } };
}

/** Ergonomics fixtures keep the fittings on the ink, including designs that fail the fit check. */
export function sampleBikeFitting(fitting: BikeSampleFitting): BikeDesign {
  const design = sampleBikeDesign();
  const [frame, seatTube, fork, seatPost, stem] = design.frame.strokes;
  if (fitting === "step-through") {
    const rear = design.rear.hub;
    const front = design.front.hub;
    const crank = bikeCrank(rear, front);
    const steering = bikeSteering(rear, front);
    frame.p = [rear.x, rear.y, 348, 143, 373, 207, 400, 240, 445, 243, 514, 215, steering.x, steering.y,
      crank.x, crank.y, rear.x, rear.y];
    return design;
  }
  if (fitting === "low-fittings") {
    design.seat = { x: 350, y: 178 };
    seatPost.p = [seatTube.p[0], seatTube.p[1], design.seat.x, design.seat.y];
    design.bars = { x: 565, y: 205 };
  } else {
    design.bars = fitting === "low-bars" ? { x: 530, y: 133 } : { x: 520, y: 38 };
  }
  stem.p = [fork.p[0], fork.p[1], design.bars.x, design.bars.y];
  return design;
}
