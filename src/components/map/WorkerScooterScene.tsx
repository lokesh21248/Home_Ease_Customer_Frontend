/**
 * WorkerScooterScene.tsx
 *
 * Single transparent GPU-rendered Three.js scene hosted inside expo-gl GLView.
 * Renders the combined procedural ScooterModel3D + FemaleRiderModel3D rig with:
 *   - Physically based 3-point lighting (key, hemisphere sky/ground, rim)
 *   - Adaptive resolution / quality tiers
 *   - Full GPU resource disposal on unmount
 *   - Render suspension when hidden or app is backgrounded
 *   - Safe GL context-loss detection and fallback callback
 *   - Optional lightweight FPS / draw-call telemetry callback
 */

import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus, PixelRatio, StyleSheet, View } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import * as THREE from 'three';
import { buildScooterModel, type ScooterModelRig } from './ScooterModel3D';
import { buildFemaleRiderModel, type FemaleRiderRig } from './FemaleRiderModel3D';

export type RenderQualityTier = 'low' | 'medium' | 'high';

export interface ScooterPerfSample {
  fps: number;
  drawCalls: number;
  triangles: number;
}

export interface WorkerScooterSceneProps {
  size: number;
  visible?: boolean;
  quality?: RenderQualityTier;
  /** Called once per animation frame; returns latest yaw (rad), lean (rad), and wheel advance (rad). */
  onFrameTick: (nowMs: number, dtSeconds: number) => {
    yawRad: number;
    leanRad: number;
    wheelDeltaRad: number;
    isMoving: boolean;
  };
  onContextLost?: () => void;
  onPerfSample?: (sample: ScooterPerfSample) => void;
}

function createCanvasShim(width: number, height: number): HTMLCanvasElement {
  return {
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    style: {},
    addEventListener: () => {},
    removeEventListener: () => {},
    getContext: () => null,
  } as unknown as HTMLCanvasElement;
}

function qualityFrameIntervalMs(tier: RenderQualityTier): number {
  if (tier === 'low') return 1000 / 30;
  return 0; // Unthrottled native vsync (up to 60 FPS)
}

function qualityMaxPixelRatio(tier: RenderQualityTier): number {
  const device = PixelRatio.get() || 1;
  if (tier === 'low') return 1;
  if (tier === 'medium') return Math.min(1.5, device);
  return Math.min(2, device);
}

export const WorkerScooterScene = memo(function WorkerScooterScene({
  size,
  visible = true,
  quality = 'medium',
  onFrameTick,
  onContextLost,
  onPerfSample,
}: WorkerScooterSceneProps) {
  const [contextKey, setContextKey] = useState(0);
  const appActiveRef = useRef(AppState.currentState === 'active');
  const visibleRef = useRef(visible);
  const onFrameTickRef = useRef(onFrameTick);
  const onContextLostRef = useRef(onContextLost);
  const onPerfSampleRef = useRef(onPerfSample);
  const cleanupRef = useRef<(() => void) | null>(null);
  const retryCountRef = useRef(0);

  visibleRef.current = visible;
  onFrameTickRef.current = onFrameTick;
  onContextLostRef.current = onContextLost;
  onPerfSampleRef.current = onPerfSample;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      appActiveRef.current = nextState === 'active';
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const handleContextCreate = useCallback(
    async (gl: ExpoWebGLRenderingContext) => {
      cleanupRef.current?.();
      cleanupRef.current = null;

      let disposed = false;
      let rafId: number | null = null;
      let renderer: THREE.WebGLRenderer | null = null;
      let scooter: ScooterModelRig | null = null;
      let rider: FemaleRiderRig | null = null;

      try {
        const bufferWidth = gl.drawingBufferWidth || Math.round(size * qualityMaxPixelRatio(quality));
        const bufferHeight = gl.drawingBufferHeight || Math.round(size * qualityMaxPixelRatio(quality));

        renderer = new THREE.WebGLRenderer({
          canvas: createCanvasShim(bufferWidth, bufferHeight),
          context: gl as unknown as WebGLRenderingContext,
          alpha: true,
          antialias: quality !== 'low',
          powerPreference: 'low-power',
        });
        renderer.setSize(bufferWidth, bufferHeight, false);
        renderer.setPixelRatio(1); // drawingBufferWidth already reflects DPR / quality target
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.12;

        const scene = new THREE.Scene();

        // Elevated 3/4 navigation camera inspired by Rapido / Uber live tracking
        const camera = new THREE.PerspectiveCamera(34, bufferWidth / Math.max(1, bufferHeight), 0.1, 40);
        camera.position.set(0, 3.35, 4.45);
        camera.lookAt(0, 0.72, -0.04);

        // Clean 3-point lighting for realistic glossy blue bodywork & helmet highlights
        const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x334155, 1.35);
        scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
        keyLight.position.set(3.5, 6.2, 4.5);
        scene.add(keyLight);

        const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.9);
        rimLight.position.set(-4.0, 3.0, -3.5);
        scene.add(rimLight);

        // Vehicle root (yaw = compass heading - map bearing)
        const headingPivot = new THREE.Group();
        scene.add(headingPivot);

        // Lean pivot (subtle roll around forward Z axis while turning)
        const leanPivot = new THREE.Group();
        headingPivot.add(leanPivot);

        scooter = buildScooterModel();
        rider = buildFemaleRiderModel();
        leanPivot.add(scooter.group);
        leanPivot.add(rider.group);

        // Reset retry counter once a context initializes cleanly
        retryCountRef.current = 0;

        const minFrameGap = qualityFrameIntervalMs(quality);
        let lastFrameAt = Date.now();
        let perfWindowStart = lastFrameAt;
        let perfFrameCount = 0;

        // Render one immediate initial frame so the marker never flashes empty
        const initialPose = onFrameTickRef.current(lastFrameAt, 0.016);
        headingPivot.rotation.y = initialPose.yawRad;
        leanPivot.rotation.z = initialPose.leanRad;
        renderer.render(scene, camera);
        gl.endFrameEXP();

        const loop = () => {
          if (disposed) return;
          rafId = requestAnimationFrame(loop);

          if (!appActiveRef.current || !visibleRef.current) {
            lastFrameAt = Date.now();
            return;
          }

          if (gl.isContextLost && gl.isContextLost()) {
            disposed = true;
            if (rafId !== null) cancelAnimationFrame(rafId);
            if (retryCountRef.current < 1) {
              retryCountRef.current += 1;
              setContextKey((k) => k + 1);
            } else {
              onContextLostRef.current?.();
            }
            return;
          }

          const now = Date.now();
          const elapsedMs = now - lastFrameAt;
          if (minFrameGap > 0 && elapsedMs < minFrameGap) return;

          const dtSec = Math.max(0.001, Math.min(0.1, elapsedMs / 1000));
          lastFrameAt = now;

          const pose = onFrameTickRef.current(now, dtSec);
          headingPivot.rotation.y = pose.yawRad;
          leanPivot.rotation.z = pose.leanRad;

          if (scooter && pose.wheelDeltaRad !== 0) {
            scooter.frontWheel.rotation.x += pose.wheelDeltaRad;
            scooter.rearWheel.rotation.x += pose.wheelDeltaRad;
          }

          // Subtle handlebar steer mirroring lean direction
          if (scooter) {
            scooter.handlebarPivot.rotation.y = -pose.leanRad * 0.65;
          }

          renderer!.render(scene, camera);
          gl.endFrameEXP();

          // Lightweight FPS telemetry reported every ~2 seconds
          if (onPerfSampleRef.current) {
            perfFrameCount += 1;
            const windowElapsed = now - perfWindowStart;
            if (windowElapsed >= 2000) {
              const fps = Math.round((perfFrameCount * 1000) / windowElapsed);
              onPerfSampleRef.current({
                fps,
                drawCalls: renderer!.info.render.calls,
                triangles: renderer!.info.render.triangles,
              });
              perfFrameCount = 0;
              perfWindowStart = now;
            }
          }
        };

        rafId = requestAnimationFrame(loop);

        cleanupRef.current = () => {
          disposed = true;
          if (rafId !== null) cancelAnimationFrame(rafId);
          scooter?.dispose();
          rider?.dispose();
          renderer?.dispose();
          scooter = null;
          rider = null;
          renderer = null;
        };
      } catch {
        disposed = true;
        if (rafId !== null) cancelAnimationFrame(rafId);
        scooter?.dispose();
        rider?.dispose();
        renderer?.dispose();
        onContextLostRef.current?.();
      }
    },
    [quality, size],
  );

  return (
    <View
      testID="worker-scooter-3d-scene"
      pointerEvents="none"
      style={[styles.glWrap, { width: size, height: size }]}
    >
      <GLView
        key={`scooter-gl-${contextKey}`}
        style={styles.glView}
        msaaSamples={quality === 'low' ? 0 : 2}
        enableExperimentalWorkletSupport={false}
        onContextCreate={handleContextCreate}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  glWrap: {
    backgroundColor: 'transparent',
    overflow: 'visible',
  },
  glView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});

export default WorkerScooterScene;
