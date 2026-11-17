// Type declarations for the spatial trees forceLayout/manyBody builds (d3-binarytree, d3-quadtree, d3-octree ship no
// types). Only what manyBody calls: build from nodes with coordinate accessors, visitAfter, visit (the callback gets the
// cell, then its box: x0, [y0, [z0,]] x1, [y1, [z1]]; returning true skips the cell's children).
declare module "d3-binarytree" {
  export function binarytree<T>(data: T[], x: (d: T) => number): unknown;
}
declare module "d3-quadtree" {
  export function quadtree<T>(data: T[], x: (d: T) => number, y: (d: T) => number): unknown;
}
declare module "d3-octree" {
  export function octree<T>(data: T[], x: (d: T) => number, y: (d: T) => number, z: (d: T) => number): unknown;
}
