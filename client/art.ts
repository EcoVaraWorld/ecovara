import * as T from "three";
export const PI = Math.PI;
const leaf = new T.BufferGeometry();
leaf.setAttribute(
  "position",
  new T.Float32BufferAttribute(
    [
      0, 0, 0, -0.49, 0.38, 0, 0, 0.43, 0.17, 0.49, 0.38, 0, -0.35, 0.73, -0.08,
      0, 0.72, 0.04, 0.35, 0.73, -0.08, 0, 1, -0.35,
    ],
    3,
  ),
);
leaf.setIndex([
  0, 2, 1, 0, 3, 2, 1, 2, 4, 4, 2, 5, 2, 3, 6, 2, 6, 5, 4, 5, 7, 5, 6, 7,
]);
leaf.computeVertexNormals();
export const shapes = {
  ball: new T.IcosahedronGeometry(1, 0),
  round: new T.DodecahedronGeometry(1, 0),
  soft: new T.IcosahedronGeometry(1, 1),
  cone: new T.ConeGeometry(1, 1, 6),
  ear: new T.ConeGeometry(1, 1, 4),
  stem: new T.CylinderGeometry(0.73, 1, 1, 7),
  rod: new T.CylinderGeometry(1, 1, 1, 6),
  box: new T.BoxGeometry(),
  leaf,
  wing: new T.OctahedronGeometry(1),
};
type Shape = keyof typeof shapes;
type Tint = T.ColorRepresentation;
const up = new T.Vector3(0, 1, 0),
  v = new T.Vector3(),
  q = new T.Quaternion(),
  s = new T.Vector3(),
  rot = new T.Euler(),
  m = new T.Matrix4(),
  base = new T.Matrix4(),
  c = new T.Color();
export function transform(
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  scale = 1,
  parent?: T.Matrix4,
) {
  const mat = new T.Matrix4().compose(
    v.set(x, y, z),
    q.setFromEuler(rot.set(rx, ry, rz, "YXZ")),
    s.setScalar(scale),
  );
  return parent ? mat.premultiply(parent) : mat;
}
export class Batch {
  groups = new Map<Shape, { mesh: T.InstancedMesh; n: number }>();
  root = new T.Group();
  parent = base;
  constructor(
    public material: T.Material,
    public dynamic = false,
  ) {}
  reset() {
    for (const g of this.groups.values()) g.n = 0;
    this.parent = base;
  }
  add(
    k: Shape,
    color: Tint,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    m.compose(
      v.set(x, y, z),
      q.setFromEuler(rot.set(rx, ry, rz, "YXZ")),
      s.set(sx, sy, sz),
    );
    this.put(k, color);
  }
  put(k: Shape, color: Tint) {
    let group = this.groups.get(k);
    if (!group || group.n === group.mesh.instanceMatrix.count) {
      const last = group?.mesh;
      const mesh = new T.InstancedMesh(
        shapes[k],
        this.material,
        last ? last.instanceMatrix.count * 2 : 64,
      );
      mesh.frustumCulled = !this.dynamic;
      mesh.receiveShadow = true;
      mesh.castShadow =
        this.dynamic || k === "round" || k === "stem" || k === "soft";
      if (this.dynamic) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.setColorAt(0, c);
      if (last) {
        mesh.instanceMatrix.array.set(last.instanceMatrix.array);
        mesh.instanceColor!.array.set(last.instanceColor!.array);
        this.root.remove(last);
        last.dispose();
      }
      this.root.add(mesh);
      group = { mesh, n: group?.n ?? 0 };
      this.groups.set(k, group);
    }
    group.mesh.setMatrixAt(group.n, m.premultiply(this.parent));
    group.mesh.setColorAt(group.n++, c.set(color));
  }
  line(
    col: Tint,
    x: number,
    y: number,
    z: number,
    bx: number,
    by: number,
    bz: number,
    r: number,
    k: Shape = "stem",
  ) {
    v.set(bx - x, by - y, bz - z);
    const len = v.length();
    q.setFromUnitVectors(up, v.normalize());
    m.compose(
      v.set((x + bx) / 2, (y + by) / 2, (z + bz) / 2),
      q,
      s.set(r, len, r),
    );
    this.put(k, col);
  }
  flush() {
    for (const { mesh, n } of this.groups.values()) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      if (this.dynamic) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, n * 16);
        mesh.instanceColor!.clearUpdateRanges();
        mesh.instanceColor!.addUpdateRange(0, n * 3);
      }
    }
  }
}
