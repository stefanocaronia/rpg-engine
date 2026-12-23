// A living drawing (D-662): read by a strict reader of our own, held to the allow-list, its marks found, and sent to the page as a tree and its CSS.
export { type DrawingMark } from "./marks.ts";
export { drawingAttributes, drawingTags, sentAttributes } from "./names.ts";
export { type Drawing, type DrawingChild, type DrawingNode, type DrawingReading, drawingSent, readDrawing } from "./read.ts";
export { isElement, readXml, type XmlElement } from "./xml.ts";
