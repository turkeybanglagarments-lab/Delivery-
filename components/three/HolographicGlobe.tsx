'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface HolographicGlobeProps {
  pendingCount: number;
  inTransitCount: number;
  deliveredCount: number;
  delayedCount: number;
  reducedMotion?: boolean;
  heightClass?: string;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _mid = new THREE.Vector3();

function createGlobeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep sapphire ocean backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#041438');
    grad.addColorStop(0.5, '#092B6E');
    grad.addColorStop(1, '#041438');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle latitude/longitude grid lines
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Glowing dotted landmass silhouettes (Eurasia, South Asia / Bangladesh, Americas, Africa)
    ctx.fillStyle = 'rgba(103, 232, 249, 0.72)';
    const blobs = [
      [95, 70, 52, 28],
      [130, 145, 34, 42],
      [255, 68, 90, 36],
      [265, 130, 42, 48],
      [345, 88, 72, 42], // Asia & Bangladesh corridor
      [395, 165, 34, 24],
    ];
    for (const [cx, cy, rx, ry] of blobs) {
      for (let gx = cx - rx; gx <= cx + rx; gx += 6) {
        for (let gy = cy - ry; gy <= cy + ry; gy += 6) {
          const dx = (gx - cx) / rx;
          const dy = (gy - cy) / ry;
          if (dx * dx + dy * dy + Math.sin(gx * 0.25) * 0.14 < 0.85) {
            ctx.fillRect(gx, gy, 3, 3);
          }
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createParcelLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#D49553';
    ctx.fillRect(0, 0, 256, 256);
    // Cardboard grain
    ctx.fillStyle = 'rgba(120, 65, 20, 0.12)';
    for (let i = 0; i < 256; i += 8) {
      ctx.fillRect(0, i, 256, 2);
    }
    // Packing tape top strip
    ctx.fillStyle = 'rgba(253, 230, 138, 0.65)';
    ctx.fillRect(0, 0, 256, 26);

    // TB Stamp
    ctx.fillStyle = '#0B2358';
    ctx.font = 'italic bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TB', 128, 128);

    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('Turkey Bangla', 128, 162);
    ctx.fillText('Garments Ltd.', 128, 184);

    // Shipping barcode strip
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(54, 204, 148, 30);
    ctx.fillStyle = '#0F172A';
    for (let x = 64; x < 192; x += 6) {
      ctx.fillRect(x, 209, x % 12 === 0 ? 3 : 1.5, 20);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function HolographicGlobe({
  pendingCount,
  inTransitCount,
  deliveredCount,
  delayedCount,
  reducedMotion = false,
  heightClass = 'h-64 sm:h-72',
}: HolographicGlobeProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({
    pendingCount,
    inTransitCount,
    deliveredCount,
    delayedCount,
    reducedMotion,
  });

  useEffect(() => {
    stateRef.current = {
      pendingCount,
      inTransitCount,
      deliveredCount,
      delayedCount,
      reducedMotion,
    };
  }, [pendingCount, inTransitCount, deliveredCount, delayedCount, reducedMotion]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(280, container.clientWidth);
    const height = Math.max(220, container.clientHeight);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030a1c, 0.06);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 1.3, 5.4);
    camera.lookAt(0, 0.1, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio reflection environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3-point warm/cool lighting rig
    const hemi = new THREE.HemisphereLight(0x38bdf8, 0x050e26, 1.1);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x00d4ff, 1.8);
    rimLight.position.set(-5, 2, -4);
    scene.add(rimLight);

    // Holographic Globe Group
    const globeGroup = new THREE.Group();
    globeGroup.position.set(0, 0.25, -0.35);
    scene.add(globeGroup);

    const globeTex = createGlobeTexture();
    globeTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const globeGeo = new THREE.SphereGeometry(1.38, 36, 28);
    const globeMat = new THREE.MeshStandardMaterial({
      map: globeTex,
      roughness: 0.35,
      metalness: 0.45,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.94,
    });
    const globeMesh = new THREE.Mesh(globeGeo, globeMat);
    globeGroup.add(globeMesh);

    // Outer holographic wireframe lattice
    const wireGeo = new THREE.SphereGeometry(1.42, 20, 14);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.16,
    });
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    globeGroup.add(wireMesh);

    // Route arcs & pins
    const routes: Array<{ start: [number, number]; end: [number, number]; isAlert?: boolean }> = [
      { start: [0.2, 0.5], end: [1.4, 0.9] },
      { start: [0.2, 0.5], end: [-1.1, 0.2] },
      { start: [0.2, 0.5], end: [2.2, -0.3], isAlert: true },
      { start: [0.2, 0.5], end: [0.8, -0.7] },
    ];

    const arcMeshes: THREE.Mesh[] = [];
    const pinMeshes: THREE.Mesh[] = [];
    const packets: Array<{ curve: THREE.QuadraticBezierCurve3; mesh: THREE.Mesh; offset: number }> = [];

    const latLonToVec = (lat: number, lon: number, r: number, target: THREE.Vector3) => {
      const phi = Math.PI / 2 - lat;
      const theta = lon + Math.PI;
      target.set(
        -r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      );
      return target;
    };

    const packetGeo = new THREE.SphereGeometry(0.045, 10, 10);
    const pinGeo = new THREE.ConeGeometry(0.055, 0.16, 12);

    routes.forEach((rt, idx) => {
      latLonToVec(rt.start[0], rt.start[1], 1.41, _vecA);
      latLonToVec(rt.end[0], rt.end[1], 1.41, _vecB);
      _mid.addVectors(_vecA, _vecB).multiplyScalar(0.5).normalize().multiplyScalar(1.95);

      const curve = new THREE.QuadraticBezierCurve3(_vecA.clone(), _mid.clone(), _vecB.clone());
      const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.014, 6, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: rt.isAlert ? 0xf59e0b : 0x00d4ff,
        transparent: true,
        opacity: 0.78,
      });
      const arc = new THREE.Mesh(tubeGeo, tubeMat);
      globeGroup.add(arc);
      arcMeshes.push(arc);

      const pinMat = new THREE.MeshStandardMaterial({
        color: rt.isAlert ? 0xef4444 : 0x10b981,
        emissive: rt.isAlert ? 0xef4444 : 0x10b981,
        emissiveIntensity: 0.8,
        roughness: 0.3,
      });
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.copy(_vecB);
      pin.lookAt(0, 0, 0);
      pin.rotateX(-Math.PI / 2);
      globeGroup.add(pin);
      pinMeshes.push(pin);

      const pktMat = new THREE.MeshBasicMaterial({
        color: rt.isAlert ? 0xfbbf24 : 0xffffff,
      });
      const pkt = new THREE.Mesh(packetGeo, pktMat);
      globeGroup.add(pkt);
      packets.push({ curve, mesh: pkt, offset: idx * 0.25 });
    });

    // Holographic Pedestal Rings at bottom
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(0, -1.25, -0.35);
    scene.add(pedestalGroup);

    const ringRadii = [1.55, 1.25, 0.92];
    const rings: THREE.Mesh[] = [];
    ringRadii.forEach((rad, i) => {
      const rGeo = new THREE.RingGeometry(rad - 0.03, rad, 48);
      rGeo.rotateX(-Math.PI / 2);
      const rMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0x00d4ff : 0x3b82f6,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65 - i * 0.14,
      });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.position.y = i * 0.04;
      pedestalGroup.add(rMesh);
      rings.push(rMesh);
    });

    // Composite 3D TB Delivery Parcel Group (5 parts)
    const parcelGroup = new THREE.Group();
    parcelGroup.position.set(0.38, -0.58, 1.15);
    scene.add(parcelGroup);

    const labelTex = createParcelLabelTexture();
    labelTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const boxMat = new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.72,
      metalness: 0.08,
    });
    const boxBody = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.66, 0.72), boxMat);
    parcelGroup.add(boxBody);

    const tapeMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.3,
      metalness: 0.1,
    });
    const topTape = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.02, 0.16), tapeMat);
    topTape.position.y = 0.335;
    parcelGroup.add(topTape);

    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      metalness: 0.85,
      roughness: 0.2,
    });
    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.04, 24), rimMat);
    basePlate.position.y = -0.38;
    parcelGroup.add(basePlate);

    // Orbiting mini parcels proportional to pendingCount
    const miniParcelGroup = new THREE.Group();
    scene.add(miniParcelGroup);
    const miniGeo = new THREE.BoxGeometry(0.16, 0.13, 0.14);
    const miniMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.55,
      metalness: 0.2,
    });
    const miniParcels: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(miniGeo, miniMat);
      miniParcelGroup.add(m);
      miniParcels.push(m);
    }

    // Pointer drag interaction
    let isDragging = false;
    let prevX = 0;
    let targetRotY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      prevX = e.clientX;
      targetRotY += dx * 0.008;
    };
    const onPointerUp = () => {
      isDragging = false;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 8);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      const { pendingCount: pending, delayedCount: delayed, reducedMotion: rm } = stateRef.current;

      if (!rm) {
        if (!isDragging) {
          targetRotY += delta * 0.28;
        }
        globeGroup.rotation.y = THREE.MathUtils.damp(globeGroup.rotation.y, targetRotY, 6, delta);
        parcelGroup.position.y = -0.58 + Math.sin(elapsed * 2.1) * 0.06;
        parcelGroup.rotation.y = -0.35 + Math.sin(elapsed * 0.9) * 0.18;

        rings.forEach((ring, i) => {
          ring.rotation.z = elapsed * (i % 2 === 0 ? 0.35 : -0.45);
        });

        packets.forEach((p, idx) => {
          const tVal = (elapsed * 0.38 + p.offset) % 1;
          p.curve.getPointAt(tVal, p.mesh.position);
          p.mesh.visible = idx < Math.max(2, Math.min(4, stateRef.current.inTransitCount + 1));
        });
      } else {
        globeGroup.rotation.y = THREE.MathUtils.damp(globeGroup.rotation.y, targetRotY, 8, delta);
      }

      // Update alert arc visibility / color based on delayedCount
      if (arcMeshes[2]) {
        const alertMat = arcMeshes[2].material as THREE.MeshBasicMaterial;
        alertMat.color.setHex(delayed > 0 ? 0xef4444 : 0x00d4ff);
      }

      // Orbiting mini parcels reflect pendingCount (up to 8)
      const activeMini = Math.min(8, Math.max(0, pending));
      miniParcels.forEach((mp, idx) => {
        mp.visible = idx < activeMini;
        if (mp.visible) {
          const angle = (idx / Math.max(1, activeMini)) * Math.PI * 2 + (rm ? 0 : elapsed * 0.55);
          mp.position.set(
            Math.cos(angle) * 2.05,
            0.25 + Math.sin(angle * 2) * 0.25,
            -0.35 + Math.sin(angle) * 2.05
          );
          mp.rotation.y = -angle;
        }
      });

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const onResize = () => {
      if (!container || disposed) return;
      const w = Math.max(280, container.clientWidth);
      const h = Math.max(220, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);

      globeTex.dispose();
      labelTex.dispose();
      globeGeo.dispose();
      globeMat.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      packetGeo.dispose();
      pinGeo.dispose();
      miniGeo.dispose();
      miniMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl ${heightClass}`}>
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D Holographic Delivery Globe"
      />
    </div>
  );
}
