import { MAX_DESIGNS, type Design, type ProductKind } from "../game/save.ts";
import { printCanvas, PRODUCT_COLOURS } from "../objects/products.ts";
import { h } from "../ui/dom.ts";

export const PRODUCT_NAMES: Record<ProductKind, [string, string]> = {
  tshirt: ["T-shirt", "Tシャツ"],
  poster: ["Poster", "ポスター"],
  banner: ["Banner", "バナー"],
  balloon: ["Balloon", "ふうせん"],
  tote: ["Tote bag", "トートバッグ"]
};

export interface DesignTarget {
  index: number;
  confirmedOrder?: boolean;
}

export function isOrderDesign(designs: Design[], index: number) {
  return index === 0 && !!designs[0] && !designs[0].free;
}

/** Prepare a new list so the old save can be restored if storage refuses it. */
export function putFreeDesign(designs: Design[], design: Design, target?: DesignTarget): Design[] | null {
  const free = design.free ? design : { ...design, free: true };
  if (!target) return designs.length < MAX_DESIGNS ? [...designs, free] : null;
  const { index, confirmedOrder } = target;
  if (!Number.isInteger(index) || index < 0 || index >= designs.length) return null;
  if (isOrderDesign(designs, index) && !confirmedOrder) return null;
  return designs.map((d, i) => i === index ? free : d);
}

const thumbnails = new WeakMap<Design, Map<ProductKind, string>>();

/** One small image per design and product, shared by pickers and the wardrobe. */
export function designThumbnail(kind: ProductKind, design: Design): HTMLImageElement {
  let sizes = thumbnails.get(design);
  if (!sizes) {
    sizes = new Map();
    thumbnails.set(design, sizes);
  }
  let src = sizes.get(kind);
  if (!src) {
    src = printCanvas(kind, design, 96).toDataURL();
    sizes.set(kind, src);
  }
  return h("img", {
    class: "gfx-thumbnail", alt: "", src, draggable: "false",
    style: { backgroundColor: design.color ?? PRODUCT_COLOURS[kind] }
  });
}
