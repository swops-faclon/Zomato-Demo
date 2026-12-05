"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { noRaycast } from "./tags";

/**
 * Draws its plain still parts as a few merged shapes in place of one drawing for each part, so a
 * scene of many small boxes stays light on any device. The look is the same: each part keeps its
 * place, size and colour. Parts inside a group marked `userData={{ keep: true }}` are left alone
 * (things that move on their own, or carry a picture).
 */
export function Merged({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.updateWorldMatrix(true, true);
    const toRoot = root.matrixWorld.clone().invert();
    const buckets = new Map<string, { like: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial; parts: THREE.BufferGeometry[] }>();
    const hidden: THREE.Mesh[] = [];
    const visit = (o: THREE.Object3D) => {
      if (o.userData.keep) return;
      const mesh = o as THREE.Mesh;
      const material = mesh.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | undefined;
      if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && material && !Array.isArray(material) && !material.map) {
        const standard = (material as THREE.MeshStandardMaterial).isMeshStandardMaterial;
        if (standard || (material as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
          const key = `${standard ? "s" : "b"}|${material.transparent ? material.opacity : 1}|${material.side}`;
          const part = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          part.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld));
          for (const name of Object.keys(part.attributes)) if (name !== "position" && name !== "normal") part.deleteAttribute(name);
          const count = part.attributes.position.count;
          const colours = new Float32Array(count * 3);
          for (let i = 0; i < count; i++) colours.set([material.color.r, material.color.g, material.color.b], i * 3);
          part.setAttribute("color", new THREE.BufferAttribute(colours, 3));
          if (!buckets.has(key)) buckets.set(key, { like: material, parts: [] });
          buckets.get(key)!.parts.push(part);
          hidden.push(mesh);
        }
      }
      o.children.forEach(visit);
    };
    visit(root);

    const made: THREE.Mesh[] = [];
    buckets.forEach(({ like, parts }) => {
      const geometry = mergeGeometries(parts);
      parts.forEach((p) => p.dispose());
      if (!geometry) return;
      const shared = { vertexColors: true, transparent: like.transparent, opacity: like.opacity, depthWrite: like.depthWrite, side: like.side, toneMapped: like.toneMapped };
      const material = (like as THREE.MeshStandardMaterial).isMeshStandardMaterial ? new THREE.MeshStandardMaterial({ ...shared, roughness: 0.8, metalness: 0.1 }) : new THREE.MeshBasicMaterial(shared);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.raycast = noRaycast;
      mesh.userData.keep = true;
      mesh.frustumCulled = false;
      root.add(mesh);
      made.push(mesh);
    });
    hidden.forEach((m) => (m.visible = false));
    return () => {
      made.forEach((m) => {
        root.remove(m);
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      hidden.forEach((m) => (m.visible = true));
    };
  }, []);
  return <group ref={ref}>{children}</group>;
}
