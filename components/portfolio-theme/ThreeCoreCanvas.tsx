'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

function CoreFallback() {
  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          width: '280px',
          height: '280px',
          borderRadius: '9999px',
          background: 'rgba(37, 99, 235, 0.12)',
          filter: 'blur(48px)',
          animation: 'pulse-subtle 4s ease-in-out infinite',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'relative',
          width: '256px',
          height: '256px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '9999px',
            border: '1px dashed rgba(59, 130, 246, 0.25)',
            animation: 'spin-slow 30s linear infinite',
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: '28px',
            borderRadius: '9999px',
            border: '1px solid rgba(139, 92, 246, 0.35)',
            animation: 'spin-reverse 20s linear infinite',
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: '60px',
            borderRadius: '16px',
            border: '1px solid rgba(34, 211, 238, 0.45)',
            transform: 'rotate(45deg)',
            background: 'linear-gradient(135deg, rgba(59,130,246,0.12), rgba(139,92,246,0.2))',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span
            className="font-mono-editorial"
            style={{
              fontSize: '12px',
              color: '#60a5fa',
              fontWeight: 700,
              transform: 'rotate(-45deg)',
            }}
          >
            VH.SYS
          </span>
        </div>
      </div>
    </div>
  );
}

export function ThreeCoreCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setFallback(true);
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let rafId = 0;

    try {
      const width = container.clientWidth || 400;
      const height = container.clientHeight || 400;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
      camera.position.set(0, 0, 5.2);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setSize(width, height);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // Lighting matching keshav-portfolio
      scene.add(new THREE.AmbientLight('#0B132B', 0.45));
      const dirLight = new THREE.DirectionalLight('#E0F2FE', 1.7);
      dirLight.position.set(6, 8, 5);
      scene.add(dirLight);

      const violetLight = new THREE.PointLight('#8B5CF6', 1.4);
      violetLight.position.set(-8, -6, -4);
      scene.add(violetLight);

      const cyanLight = new THREE.PointLight('#00F0FF', 1.6);
      cyanLight.position.set(0, 3, 2.5);
      scene.add(cyanLight);

      // 5-layer Computational Core Assembly
      const coreGroup = new THREE.Group();
      scene.add(coreGroup);

      const outerIco = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.75, 1),
        new THREE.MeshStandardMaterial({
          color: '#2563EB',
          wireframe: true,
          transparent: true,
          opacity: 0.32,
          roughness: 0.25,
          metalness: 0.85,
        })
      );
      coreGroup.add(outerIco);

      const torusKnot = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.9, 0.26, 90, 16),
        new THREE.MeshStandardMaterial({
          color: '#0F172A',
          metalness: 0.94,
          roughness: 0.14,
          emissive: '#1E3A8A',
          emissiveIntensity: 0.35,
        })
      );
      coreGroup.add(torusKnot);

      const cyanRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.15, 0.018, 16, 90),
        new THREE.MeshStandardMaterial({
          color: '#06B6D4',
          emissive: '#00F0FF',
          emissiveIntensity: 0.85,
          metalness: 0.9,
          roughness: 0.1,
        })
      );
      coreGroup.add(cyanRing);

      const violetRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.3, 0.012, 16, 80),
        new THREE.MeshStandardMaterial({
          color: '#8B5CF6',
          emissive: '#A78BFA',
          emissiveIntensity: 0.7,
          metalness: 0.9,
          roughness: 0.1,
          transparent: true,
          opacity: 0.8,
        })
      );
      violetRing.rotation.set(1.1, 0.4, 0);
      coreGroup.add(violetRing);

      const innerMat = new THREE.MeshStandardMaterial({
        color: '#60A5FA',
        emissive: '#3B82F6',
        emissiveIntensity: 1.2,
        roughness: 0.1,
      });
      const innerSphere = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 32), innerMat);
      coreGroup.add(innerSphere);

      // Particle Starfield
      const count = 80;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(Math.random() * 2 - 1);
        const radius = 2.2 + Math.random() * 3.2;
        positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
        positions[i * 3 + 2] = radius * Math.cos(phi);
      }
      const particleGeo = new THREE.BufferGeometry();
      particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const particles = new THREE.Points(
        particleGeo,
        new THREE.PointsMaterial({
          size: 0.035,
          color: '#38BDF8',
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      scene.add(particles);

      const clock = new THREE.Clock();
      const baseRot = { x: 0, y: 0 };

      const animate = () => {
        const delta = clock.getDelta();
        const elapsed = clock.getElapsedTime();

        baseRot.y += delta * 0.22;
        baseRot.x += delta * 0.1;

        const targetX = pointerRef.current.x * 0.35;
        const targetY = pointerRef.current.y * 0.35;
        coreGroup.position.x = THREE.MathUtils.lerp(coreGroup.position.x, targetX, 0.06);
        coreGroup.position.y = THREE.MathUtils.lerp(coreGroup.position.y, targetY, 0.06);
        coreGroup.rotation.x = THREE.MathUtils.lerp(
          coreGroup.rotation.x,
          baseRot.x - pointerRef.current.y * 0.35,
          0.08
        );
        coreGroup.rotation.y = THREE.MathUtils.lerp(
          coreGroup.rotation.y,
          baseRot.y + pointerRef.current.x * 0.45,
          0.08
        );

        torusKnot.rotation.y -= delta * 0.3;
        torusKnot.rotation.z += delta * 0.18;
        cyanRing.rotation.z += delta * 0.35;
        cyanRing.rotation.x -= delta * 0.12;
        violetRing.rotation.y += delta * 0.28;
        violetRing.rotation.z -= delta * 0.2;
        innerMat.emissiveIntensity = (1 + Math.sin(elapsed * 2.2) * 0.25) * 1.2;

        particles.rotation.y += delta * 0.035;
        particles.rotation.x += delta * 0.015;

        renderer?.render(scene, camera);
        rafId = requestAnimationFrame(animate);
      };
      rafId = requestAnimationFrame(animate);

      const handleResize = () => {
        if (!container || !renderer) return;
        const w = container.clientWidth || 400;
        const h = container.clientHeight || 400;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', handleResize);

      return () => {
        window.removeEventListener('resize', handleResize);
        cancelAnimationFrame(rafId);
        renderer?.dispose();
      };
    } catch {
      setFallback(true);
    }
  }, []);

  if (fallback) {
    return <CoreFallback />;
  }

  return (
    <div
      ref={containerRef}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerRef.current.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      }}
      onPointerLeave={() => {
        pointerRef.current.x = 0;
        pointerRef.current.y = 0;
      }}
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        cursor: 'grab',
        userSelect: 'none',
      }}
    />
  );
}
