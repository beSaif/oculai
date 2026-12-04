/**
 * Where each value of a real invoice is printed on its pages. Written by `make web-layout`
 * (scripts/build_doc_layout.py reads the pages, scripts/build_field_boxes.py finds the values).
 *
 * Coordinates are 0..1 of the page as read: the straightened page when the invoice was a photo.
 */
import boxesJson from "@/data/generated/boxes.json";
import type { DocField } from "./dataset";

/** [page index, x1, y1, x2, y2] */
export type FieldBox = [number, number, number, number, number];
export interface PageShape {
  /** height / width */
  a: number;
  /** The photo before straightening: its shape, and the 3×3 mapping from page to photo coordinates. */
  photo?: { a: number; H: number[] };
}
export interface DocBoxes {
  pg: PageShape[];
  f: Partial<Record<DocField, FieldBox>>;
}

const BOXES = boxesJson as unknown as Record<string, DocBoxes>;

export const boxesOf = (id: string): DocBoxes | undefined => BOXES[id];
export const hasPhoto = (b: DocBoxes) => b.pg.some((p) => p.photo);
export const pageSrc = (id: string, page: number, photo = false) => `/api/docs/${id}/page/${page + 1}${photo ? "?v=photo" : ""}`;

/** A page point on the photo it was straightened from. */
function toPhoto(H: number[], x: number, y: number): [number, number] {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/** The four corners of a box, a little larger than the text, on the page or on the photo. */
export function corners(b: FieldBox, shape: PageShape, photo: boolean): Array<[number, number]> {
  const [, x1, y1, x2, y2] = b;
  const px = 0.004;
  const py = 0.003;
  const pts: Array<[number, number]> = [
    [x1 - px, y1 - py],
    [x2 + px, y1 - py],
    [x2 + px, y2 + py],
    [x1 - px, y2 + py],
  ];
  return photo && shape.photo ? pts.map(([x, y]) => toPhoto(shape.photo!.H, x, y)) : pts;
}
