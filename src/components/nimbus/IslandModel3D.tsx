"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * Semi-realistic low-poly island microgrid, rendered with three.js and slowly
 * spinning a full 360°. Everything is built from primitives — no external model
 * or texture load. All WebGL work happens in the effect, so it is browser-only.
 */
export function IslandModel3D() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xdaedee, 15, 30);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 6.4, 13);
    camera.lookAt(0, 1.1, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.pointerEvents = "none";

    // --- lighting ------------------------------------------------------------
    scene.add(new THREE.HemisphereLight(0xbfe4ff, 0x4b6b52, 1.1));

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sun.position.set(6, 10, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 30;
    sun.shadow.camera.left = -8;
    sun.shadow.camera.right = 8;
    sun.shadow.camera.top = 8;
    sun.shadow.camera.bottom = -8;
    sun.shadow.bias = -0.0004;
    scene.add(sun);

    // --- island group (this is what spins) --------------------------------
    const island = new THREE.Group();
    scene.add(island);

    const mat = (color: number, opts: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });

    // ocean
    const waterGeo = new THREE.PlaneGeometry(30, 30, 40, 40);
    const water = new THREE.Mesh(
      waterGeo,
      mat(0x1f93bd, { roughness: 0.18, metalness: 0.2, transparent: true, opacity: 0.94 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.02;
    water.receiveShadow = true;
    island.add(water);
    const waterBase = Float32Array.from(waterGeo.attributes.position.array);

    // beach ring
    const beach = new THREE.Mesh(
      new THREE.CylinderGeometry(3.7, 3.9, 0.5, 56),
      mat(0xe7d6a8),
    );
    beach.position.y = 0.2;
    beach.receiveShadow = true;
    island.add(beach);

    // grass landmass
    const land = new THREE.Mesh(
      new THREE.CylinderGeometry(3.15, 3.55, 0.95, 56),
      mat(0x59b97c, { roughness: 0.95 }),
    );
    land.position.y = 0.42;
    land.castShadow = true;
    land.receiveShadow = true;
    island.add(land);
    const GROUND = 0.9; // top surface of the grass

    // subtle rock underbelly so the island has mass below the water
    const keel = new THREE.Mesh(
      new THREE.ConeGeometry(3.6, 3.4, 40),
      mat(0x3f5a48, { roughness: 1 }),
    );
    keel.position.y = -1.5;
    keel.rotation.x = Math.PI;
    island.add(keel);

    // --- helper: drop a box on the ground --------------------------------
    function block(
      w: number,
      h: number,
      d: number,
      x: number,
      z: number,
      color: number,
      opts?: THREE.MeshStandardMaterialParameters,
    ) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
      m.position.set(x, GROUND + h / 2, z);
      m.castShadow = true;
      m.receiveShadow = true;
      island.add(m);
      return m;
    }

    // hospital + rooftop cross
    block(1.15, 1.25, 1.15, -0.95, 0.35, 0xf3f6f3, { roughness: 0.6 });
    const crossY = GROUND + 1.25 + 0.03;
    const crossMat = mat(0xdd3b4f, { roughness: 0.5 });
    const cx = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.16), crossMat);
    cx.position.set(-0.95, crossY, 0.35);
    island.add(cx);
    const cz = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.62), crossMat);
    cz.position.set(-0.95, crossY, 0.35);
    island.add(cz);

    // desalination plant + two tanks
    block(1.0, 0.72, 1.0, 1.15, 1.0, 0x2c9ec4, { roughness: 0.5 });
    for (const tx of [0.95, 1.4]) {
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.62, 20),
        mat(0xdfe8e6, { roughness: 0.4, metalness: 0.2 }),
      );
      tank.position.set(tx, GROUND + 0.31, 1.75);
      tank.castShadow = true;
      island.add(tank);
    }

    // residential cluster
    block(0.55, 0.55, 0.55, 0.35, -1.15, 0xe6c88c);
    block(0.5, 0.7, 0.5, 0.95, -1.35, 0xdcb877);
    block(0.6, 0.45, 0.6, 0.7, -0.65, 0xecd3a0);

    // resort + pool
    block(1.7, 0.5, 0.95, -1.3, -1.05, 0xcfe07a);
    const pool = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.08, 0.4),
      mat(0x35c6e0, { roughness: 0.1, metalness: 0.3 }),
    );
    pool.position.set(-0.55, GROUND + 0.04, -1.15);
    island.add(pool);

    // battery bank + amber cap
    block(0.9, 0.6, 1.35, 1.55, -0.15, 0x313d36, { roughness: 0.6 });
    const cap = block(0.92, 0.08, 1.37, 1.55, -0.15, 0xeaa63c, { roughness: 0.4 });
    cap.position.y = GROUND + 0.6 + 0.04;

    // solar array
    const solar = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.06, 0.95),
      mat(0x18324c, { roughness: 0.25, metalness: 0.55 }),
    );
    solar.position.set(0.15, GROUND + 0.35, 1.5);
    solar.rotation.x = -Math.PI / 7;
    solar.castShadow = true;
    island.add(solar);
    const solarLeg = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.4, 0.06),
      mat(0x54606a),
    );
    solarLeg.position.set(0.15, GROUND + 0.2, 1.5);
    island.add(solarLeg);

    // trees
    const trunkGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.35, 8);
    const leafGeo = new THREE.ConeGeometry(0.32, 0.75, 9);
    const trunkMat = mat(0x7a5637, { roughness: 1 });
    const leafMat = mat(0x2f9d5b, { roughness: 1 });
    const treeSpots: Array<[number, number]> = [
      [-2.5, 1.1], [-2.7, -0.6], [2.6, -1.6], [0.0, -2.6],
      [2.8, 0.6], [-0.5, 2.6], [2.2, 2.1], [-2.2, 2.1], [-2.9, 0.4],
    ];
    for (const [x, z] of treeSpots) {
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(x, GROUND + 0.17, z);
      trunk.castShadow = true;
      island.add(trunk);
      const leaves = new THREE.Mesh(leafGeo, leafMat);
      leaves.position.set(x, GROUND + 0.62, z);
      leaves.castShadow = true;
      island.add(leaves);
    }

    // --- wind turbine (blades spin independently) -----------------------
    const turbine = new THREE.Group();
    turbine.position.set(-1.75, GROUND, 1.35);
    island.add(turbine);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.08, 1.5, 12),
      mat(0xeef1ef, { roughness: 0.4, metalness: 0.3 }),
    );
    mast.position.y = 0.75;
    mast.castShadow = true;
    turbine.add(mast);
    const hub = new THREE.Group();
    hub.position.set(0, 1.5, 0.12);
    turbine.add(hub);
    const bladeGeo = new THREE.BoxGeometry(0.07, 0.85, 0.15);
    const bladeMat = mat(0xf5f7f5, { roughness: 0.4 });
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(bladeGeo, bladeMat);
      b.position.y = 0.42;
      b.castShadow = true;
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI * 2) / 3;
      arm.add(b);
      hub.add(arm);
    }

    island.rotation.y = -0.5;

    // --- resize ----------------------------------------------------------
    function resize() {
      const w = mount!.clientWidth || 1;
      const h = mount!.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // --- render loop (pauses when offscreen or tab hidden) --------------
    let raf = 0;
    let last = performance.now();
    let visible = true;
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        if (visible && !raf) loop();
      },
      { threshold: 0.01 },
    );
    io.observe(mount);

    function loop() {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
        return;
      }
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const t = now / 1000;

      if (!reduceMotion) {
        island.rotation.y += dt * 0.34;
        hub.rotation.z += dt * 3.2;
      }

      // gentle ocean swell
      const arr = waterGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = waterBase[i];
        const by = waterBase[i + 1];
        arr[i + 2] =
          Math.sin(bx * 0.7 + t * 1.3) * 0.05 +
          Math.cos(by * 0.6 + t * 1.05) * 0.05;
      }
      waterGeo.attributes.position.needsUpdate = true;
      waterGeo.computeVertexNormals();

      renderer.render(scene, camera);
    }
    loop();

    // --- cleanup -------------------------------------------------------
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      renderer.domElement.remove();
      renderer.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const material = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((x) => x.dispose());
        else material?.dispose();
      });
    };
  }, []);

  return <div ref={mountRef} className="nb-hero-3d" aria-hidden />;
}
