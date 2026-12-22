import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  Box,
  ChevronDown,
  ChevronUp,
  Eye,
  Focus,
  Layers,
  Maximize2,
  PanelLeftOpen,
  PanelRightOpen,
  PenTool,
  Scissors,
} from 'lucide-react';
import { PlanSheet, TakeoffClassification, TakeoffItem } from '../types/takeoff';
import {
  BIM_DISCIPLINE_META,
  BIM_PHASE_META,
  BimColorMode,
  BuildingLevel,
  componentTypeToIfcClass,
} from '../types/bim';
import { computeItemMetrics } from '../utils/geometry';
import {
  applySelectionHighlight,
  buildFederatedBimModel,
  buildStructuralSceneModel,
  BuiltStructuralModel,
  disposeObject3D,
  resolveStructuralType,
  StructuralFilterMode,
} from '../utils/structural3dBuilder';

type CameraPreset = 'iso' | 'top' | 'front' | 'side';
type SectionCutAxis = 'off' | 'y' | 'x' | 'z';

interface Structural3DViewerProps {
  sheet: PlanSheet | null;
  sheets?: PlanSheet[];
  levels?: BuildingLevel[];
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  selectedItemId: string | null;
  onSelectItem: (id: string | null) => void;
  onSwitchTo2D: () => void;
  onLoadSamplePlan: () => void;
  showLeftSidebar: boolean;
  showRightPanel: boolean;
  onToggleLeftSidebar: () => void;
  onToggleRightPanel: () => void;
  initialColorMode?: BimColorMode;
  clashItemIds?: Set<string>;
  maxPhaseOrder?: number | null;
  onOpenBimWorkspace?: () => void;
  onExportIfc?: () => void;
}

function detectSoftwareWebGL(): { supported: boolean; isSoftware: boolean } {
  if (typeof window === 'undefined') return { supported: false, isSoftware: true };
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return { supported: false, isSoftware: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    return { supported: true, isSoftware };
  } catch {
    return { supported: false, isSoftware: true };
  }
}

export const Structural3DViewer: React.FC<Structural3DViewerProps> = ({
  sheet,
  sheets,
  levels,
  classifications,
  items,
  selectedItemId,
  onSelectItem,
  onSwitchTo2D,
  onLoadSamplePlan,
  showLeftSidebar,
  showRightPanel,
  onToggleLeftSidebar,
  onToggleRightPanel,
  initialColorMode = 'material',
  clashItemIds,
  maxPhaseOrder = null,
  onOpenBimWorkspace,
  onExportIfc,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Interactive 3D BIM viewer controls
  const [filterMode, setFilterMode] = useState<StructuralFilterMode>('all');
  const [colorMode, setColorMode] = useState<BimColorMode>(initialColorMode);
  const [federatedAllLevels, setFederatedAllLevels] = useState(true);
  const [showLevelDatums, setShowLevelDatums] = useState(true);
  const [sectionAxis, setSectionAxis] = useState<SectionCutAxis>('off');
  const [sectionRatio, setSectionRatio] = useState(0.62);
  const [showBlueprintFloor, setShowBlueprintFloor] = useState(true);
  const [showEdges, setShowEdges] = useState(true);
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [contextStatus, setContextStatus] = useState<'ok' | 'lost' | 'unsupported'>('ok');

  useEffect(() => {
    setColorMode(initialColorMode);
  }, [initialColorMode]);

  const hasMultiLevels = Boolean(levels && levels.length > 0 && sheets && sheets.length > 0);
  const activeFederated = federatedAllLevels && hasMultiLevels;

  // Mutable refs accessed from Three.js RAF/event handlers without tearing down renderer
  const onSelectItemRef = useRef(onSelectItem);
  onSelectItemRef.current = onSelectItem;
  const selectedItemIdRef = useRef(selectedItemId);
  selectedItemIdRef.current = selectedItemId;
  const hoveredItemIdRef = useRef(hoveredItemId);
  hoveredItemIdRef.current = hoveredItemId;
  const colorModeRef = useRef(colorMode);
  colorModeRef.current = colorMode;
  const clashIdsRef = useRef(clashItemIds);
  clashIdsRef.current = clashItemIds;
  const explodeTargetRef = useRef(explodeFactor);
  explodeTargetRef.current = explodeFactor;
  const explodeCurrentRef = useRef(explodeFactor);

  // Persistent Three.js object refs
  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    keyLight: THREE.DirectionalLight;
    modelGroup: THREE.Group;
    builtModel: BuiltStructuralModel | null;
    isSoftwareGl: boolean;
    maxAnisotropy: number;
    requestRender: () => void;
    camTransition: {
      active: boolean;
      goalPos: THREE.Vector3;
      goalTarget: THREE.Vector3;
    };
    blueprintTexture: THREE.Texture | null;
    blueprintUrl: string | null;
  } | null>(null);

  const visiblePoolItems = useMemo(() => {
    if (activeFederated) return items;
    return sheet ? items.filter((it) => it.sheetId === sheet.id) : [];
  }, [activeFederated, items, sheet]);

  const sheetItems = visiblePoolItems;

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedItemId) || null,
    [items, selectedItemId]
  );

  const selectedItemSummary = useMemo(() => {
    if (!selectedItem) return null;
    const targetSheet =
      (sheets && sheets.find((s) => s.id === selectedItem.sheetId)) || sheet;
    if (!targetSheet) return null;
    const cls = classifications.find((c) => c.id === selectedItem.classificationId);
    const type = resolveStructuralType(selectedItem, cls);
    const ifcClass = selectedItem.bim?.ifcClass || componentTypeToIfcClass(type);
    const lvl = levels?.find(
      (l) => l.id === selectedItem.bim?.levelId || l.sheetId === selectedItem.sheetId
    );
    const ppm = targetSheet.pixelsPerMeter && targetSheet.pixelsPerMeter > 0 ? targetSheet.pixelsPerMeter : 50;
    const metrics = computeItemMetrics(
      selectedItem,
      ppm,
      cls?.wallHeightMeters ?? 2.8,
      cls?.defaultMemberDepthM ?? 0.15
    );
    const parts: string[] = [ifcClass];
    if (lvl) parts.push(lvl.code);
    if (metrics.volumeM3 > 0) parts.push(`${metrics.volumeM3.toFixed(2)} m³`);
    else if (metrics.areaM2 > 0) parts.push(`${metrics.areaM2.toFixed(1)} m²`);
    else if (metrics.wallAreaM2 > 0 && type === 'hcb-wall') parts.push(`Wall ${metrics.wallAreaM2.toFixed(1)} m²`);
    else if (metrics.perimeterM > 0 && selectedItem.geometryType === 'linear') parts.push(`L=${metrics.perimeterM.toFixed(2)} m`);
    if (metrics.timesing > 1) parts.push(`×${metrics.timesing}`);
    return {
      title: selectedItem.memberMark ? `${selectedItem.memberMark} · ${selectedItem.label}` : selectedItem.label,
      subtitle: parts.join(' · '),
      color: cls?.color || '#2563EB',
    };
  }, [selectedItem, sheets, sheet, classifications, levels]);

  // Move camera smoothly to preset around current model bounding box
  const applyCameraPreset = useCallback((preset: CameraPreset | 'focus-selected', immediate = false) => {
    const ctx = threeRef.current;
    if (!ctx) return;

    const bbox = new THREE.Box3();
    if (preset === 'focus-selected' && selectedItemIdRef.current && ctx.builtModel) {
      const entry = ctx.builtModel.members.get(selectedItemIdRef.current);
      if (entry) {
        bbox.setFromObject(entry.group);
      }
    }
    if (bbox.isEmpty()) {
      if (ctx.builtModel && !ctx.builtModel.stats.boundingBox.isEmpty()) {
        bbox.copy(ctx.builtModel.stats.boundingBox);
      } else {
        bbox.setFromCenterAndSize(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(16, 4, 12));
      }
    }

    const center = bbox.getCenter(new THREE.Vector3());
    const size = bbox.getSize(new THREE.Vector3());
    const radius = Math.max(3.5, size.length() * 0.55);
    const fovRad = THREE.MathUtils.degToRad(ctx.camera.fov);
    const dist = Math.max(4.5, (radius / Math.sin(fovRad / 2)) * 0.92);

    const goalPos = new THREE.Vector3();
    if (preset === 'top') {
      goalPos.set(center.x, center.y + dist * 1.08, center.z + 0.01);
    } else if (preset === 'front') {
      goalPos.set(center.x, center.y + dist * 0.18, center.z + dist);
    } else if (preset === 'side') {
      goalPos.set(center.x + dist, center.y + dist * 0.2, center.z);
    } else {
      goalPos.set(center.x + dist * 0.68, center.y + dist * 0.58, center.z + dist * 0.72);
    }

    if (immediate) {
      ctx.camera.position.copy(goalPos);
      ctx.controls.target.copy(center);
      ctx.controls.update();
      ctx.camTransition.active = false;
    } else {
      ctx.camTransition.goalPos.copy(goalPos);
      ctx.camTransition.goalTarget.copy(center);
      ctx.camTransition.active = true;
    }
    ctx.requestRender();
  }, []);

  // Initialize Three.js WebGL context once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const { supported, isSoftware } = detectSoftwareWebGL();
    if (!supported) {
      setContextStatus('unsupported');
      return;
    }
    setContextStatus('ok');

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftware,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftware;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef2f7);
    scene.fog = new THREE.Fog(0xeef2f7, 55, 160);

    // Procedural architectural studio environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.65;
    envScene.dispose();
    pmrem.dispose();

    // 3-point architectural lighting
    const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x94a3b8, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    keyLight.position.set(18, 28, 16);
    keyLight.castShadow = !isSoftware;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 110;
    keyLight.shadow.camera.left = -25;
    keyLight.shadow.camera.right = 25;
    keyLight.shadow.camera.top = 25;
    keyLight.shadow.camera.bottom = -25;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.65);
    rimLight.position.set(-16, 12, -18);
    scene.add(rimLight);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    const camera = new THREE.PerspectiveCamera(
      45,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.15,
      350
    );
    camera.position.set(18, 14, 18);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftware;
    controls.dampingFactor = 0.075;
    controls.maxPolarAngle = Math.PI / 2 - 0.015;
    controls.minDistance = 1.5;
    controls.maxDistance = 160;
    controls.target.set(0, 1.2, 0);
    controls.update();

    let rafId = 0;
    let renderPending = false;
    let disposed = false;
    let lastTime = performance.now();

    const gl = renderer.getContext() as WebGL2RenderingContext;
    const afterDraw = (): Promise<void> => {
      if (!isSoftware) return Promise.resolve();
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) return Promise.resolve();
      gl.flush();
      return new Promise((resolve) => {
        const poll = () => {
          if (disposed) {
            gl.deleteSync(sync);
            resolve();
            return;
          }
          const status = gl.clientWaitSync(sync, 0, 0);
          if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED || status === gl.WAIT_FAILED) {
            gl.deleteSync(sync);
            resolve();
          } else {
            setTimeout(poll, 4);
          }
        };
        poll();
      });
    };

    const camTransition = {
      active: false,
      goalPos: new THREE.Vector3(),
      goalTarget: new THREE.Vector3(),
    };

    const tick = () => {
      renderPending = false;
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      let needsMoreFrames = false;

      // Damped explode animation
      const explodeGoal = explodeTargetRef.current;
      if (Math.abs(explodeCurrentRef.current - explodeGoal) > 0.001) {
        explodeCurrentRef.current = THREE.MathUtils.damp(
          explodeCurrentRef.current,
          explodeGoal,
          10,
          dt
        );
        const built = threeRef.current?.builtModel;
        if (built) {
          built.members.forEach((entry) => {
            entry.group.position.y =
              entry.baseY + explodeCurrentRef.current * entry.explodeLayer * 2.4;
          });
        }
        needsMoreFrames = true;
      } else if (explodeCurrentRef.current !== explodeGoal) {
        explodeCurrentRef.current = explodeGoal;
        const built = threeRef.current?.builtModel;
        if (built) {
          built.members.forEach((entry) => {
            entry.group.position.y =
              entry.baseY + explodeCurrentRef.current * entry.explodeLayer * 2.4;
          });
        }
      }

      // Damped camera preset animation
      if (camTransition.active) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, camTransition.goalPos.x, 8, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, camTransition.goalPos.y, 8, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, camTransition.goalPos.z, 8, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, camTransition.goalTarget.x, 8, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, camTransition.goalTarget.y, 8, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, camTransition.goalTarget.z, 8, dt);

        if (
          camera.position.distanceTo(camTransition.goalPos) < 0.04 &&
          controls.target.distanceTo(camTransition.goalTarget) < 0.04
        ) {
          camera.position.copy(camTransition.goalPos);
          controls.target.copy(camTransition.goalTarget);
          camTransition.active = false;
        } else {
          needsMoreFrames = true;
        }
      }

      const controlsChanged = controls.update();
      if (controlsChanged) needsMoreFrames = true;

      renderer.render(scene, camera);

      if (needsMoreFrames) {
        afterDraw().then(() => {
          if (!disposed) requestRender();
        });
      }
    };

    const requestRender = () => {
      if (disposed || renderPending) return;
      renderPending = true;
      rafId = window.requestAnimationFrame(tick);
    };

    const handleControlsStart = () => {
      camTransition.active = false;
    };
    const handleControlsChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlsStart);
    controls.addEventListener('change', handleControlsChange);

    // Raycasting for member click selection & hover
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos: { x: number; y: number } | null = null;
    let isPointerDown = false;

    const pickItemAtClient = (clientX: number, clientY: number): string | null => {
      const built = threeRef.current?.builtModel;
      if (!built) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(built.root.children, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (typeof obj.userData?.itemId === 'string') {
            return obj.userData.itemId;
          }
          obj = obj.parent;
        }
      }
      return null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      isPointerDown = true;
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.button !== 0 || !pointerDownPos) {
        isPointerDown = false;
        return;
      }
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      isPointerDown = false;
      pointerDownPos = null;
      if (dist < 5) {
        const hitId = pickItemAtClient(e.clientX, e.clientY);
        onSelectItemRef.current(hitId);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (isPointerDown) return;
      const hitId = pickItemAtClient(e.clientX, e.clientY);
      renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      if (hitId !== hoveredItemIdRef.current) {
        setHoveredItemId(hitId);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

    // WebGL context loss handlers
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextStatus('lost');
    };
    const handleContextRestored = () => {
      setContextStatus('ok');
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // ResizeObserver for crisp responsive viewport
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, Math.floor(entry.contentRect.width));
      const h = Math.max(1, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    threeRef.current = {
      renderer,
      scene,
      camera,
      controls,
      keyLight,
      modelGroup,
      builtModel: null,
      isSoftwareGl: isSoftware,
      maxAnisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
      requestRender,
      camTransition,
      blueprintTexture: null,
      blueprintUrl: null,
    };

    requestRender();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlsStart);
      controls.removeEventListener('change', handleControlsChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      if (threeRef.current?.builtModel) {
        disposeObject3D(threeRef.current.builtModel.root);
      }
      if (threeRef.current?.blueprintTexture) {
        threeRef.current.blueprintTexture.dispose();
      }
      envRT.dispose();
      renderer.dispose();
      container.innerHTML = '';
      threeRef.current = null;
    };
  }, []);

  // Load or swap calibrated blueprint texture when active sheet changes
  const [loadedTextureTick, setLoadedTextureTick] = useState(0);
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    const url = sheet?.imageDataUrl || null;
    if (ctx.blueprintUrl === url) return;

    if (ctx.blueprintTexture) {
      ctx.blueprintTexture.dispose();
      ctx.blueprintTexture = null;
    }
    ctx.blueprintUrl = url;

    if (!url) {
      setLoadedTextureTick((t) => t + 1);
      return;
    }

    let cancelled = false;
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        if (cancelled || threeRef.current !== ctx) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = ctx.maxAnisotropy;
        ctx.blueprintTexture = tex;
        setLoadedTextureTick((t) => t + 1);
      },
      undefined,
      () => {
        if (!cancelled) setLoadedTextureTick((t) => t + 1);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [sheet?.imageDataUrl]);

  // Rebuild 3D structural geometry whenever items, sheet, classifications, or view toggles change
  const lastFittedSheetIdRef = useRef<string | null>(null);
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;

    const preserveSet = new Set<THREE.Texture>();
    if (ctx.blueprintTexture) preserveSet.add(ctx.blueprintTexture);

    if (ctx.builtModel) {
      ctx.modelGroup.remove(ctx.builtModel.root);
      disposeObject3D(ctx.builtModel.root, preserveSet);
      ctx.builtModel = null;
    }

    const built =
      activeFederated && levels && sheets
        ? buildFederatedBimModel({
            levels,
            sheets,
            classifications,
            items,
            filterMode,
            showBlueprintFloor,
            showEdges,
            showLevelDatums,
            isSoftwareGl: ctx.isSoftwareGl,
            maxAnisotropy: ctx.maxAnisotropy,
            activeSheetTexture: ctx.blueprintTexture,
            activeSheetId: sheet?.id || null,
            maxPhaseOrder,
          })
        : buildStructuralSceneModel({
            sheet,
            classifications,
            items,
            filterMode,
            showBlueprintFloor,
            showEdges,
            isSoftwareGl: ctx.isSoftwareGl,
            maxAnisotropy: ctx.maxAnisotropy,
            blueprintTexture: ctx.blueprintTexture,
            maxPhaseOrder,
          });

    // Apply current explode factor immediately on rebuild
    built.members.forEach((entry) => {
      entry.group.position.y =
        entry.baseY + explodeCurrentRef.current * entry.explodeLayer * 2.4;
    });

    // Fit directional shadow frustum tightly around structural bounding box
    const bbox = built.stats.boundingBox;
    const center = bbox.getCenter(new THREE.Vector3());
    const size = bbox.getSize(new THREE.Vector3());
    const extent = Math.max(12, Math.max(size.x, size.z) * 0.85);
    ctx.keyLight.position.set(center.x + extent * 0.9, center.y + extent * 1.35, center.z + extent * 0.8);
    ctx.keyLight.target.position.copy(center);
    ctx.keyLight.target.updateMatrixWorld();
    ctx.keyLight.shadow.camera.left = -extent;
    ctx.keyLight.shadow.camera.right = extent;
    ctx.keyLight.shadow.camera.top = extent;
    ctx.keyLight.shadow.camera.bottom = -extent;
    ctx.keyLight.shadow.camera.far = extent * 4.5;
    ctx.keyLight.shadow.camera.updateProjectionMatrix();

    ctx.modelGroup.add(built.root);
    ctx.builtModel = built;

    applySelectionHighlight(
      built.members,
      selectedItemIdRef.current,
      hoveredItemIdRef.current,
      colorModeRef.current,
      clashIdsRef.current
    );

    const activeId = `${sheet?.id || 'none'}-${activeFederated ? 'fed' : 'single'}`;
    if (lastFittedSheetIdRef.current !== activeId) {
      lastFittedSheetIdRef.current = activeId;
      applyCameraPreset('iso', true);
    } else {
      ctx.requestRender();
    }
  }, [
    sheet,
    sheets,
    levels,
    activeFederated,
    showLevelDatums,
    maxPhaseOrder,
    classifications,
    items,
    filterMode,
    showBlueprintFloor,
    showEdges,
    loadedTextureTick,
    applyCameraPreset,
  ]);

  // Update selection, hover & BIM color mode without rebuilding geometry
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx?.builtModel) return;
    applySelectionHighlight(ctx.builtModel.members, selectedItemId, hoveredItemId, colorMode, clashItemIds);
    ctx.requestRender();
  }, [selectedItemId, hoveredItemId, colorMode, clashItemIds]);

  // Update live 3D Section Cut Plane (Horizontal / X / Z)
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    if (sectionAxis === 'off') {
      ctx.renderer.clippingPlanes = [];
    } else {
      const bbox = ctx.builtModel?.stats.boundingBox;
      const minV = bbox ? bbox.min : new THREE.Vector3(-10, -2, -10);
      const maxV = bbox ? bbox.max : new THREE.Vector3(10, 10, 10);
      if (sectionAxis === 'y') {
        const cutY = THREE.MathUtils.lerp(minV.y - 0.1, maxV.y + 0.5, sectionRatio);
        ctx.renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), cutY)];
      } else if (sectionAxis === 'x') {
        const cutX = THREE.MathUtils.lerp(minV.x - 0.5, maxV.x + 0.5, sectionRatio);
        ctx.renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), cutX)];
      } else {
        const cutZ = THREE.MathUtils.lerp(minV.z - 0.5, maxV.z + 0.5, sectionRatio);
        ctx.renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, -1), cutZ)];
      }
    }
    ctx.requestRender();
  }, [sectionAxis, sectionRatio, sheet, activeFederated, items]);

  // Trigger render whenever explode target changes
  useEffect(() => {
    threeRef.current?.requestRender();
  }, [explodeFactor]);

  const onToggleLeftRef = useRef(onToggleLeftSidebar);
  onToggleLeftRef.current = onToggleLeftSidebar;
  const onToggleRightRef = useRef(onToggleRightPanel);
  onToggleRightRef.current = onToggleRightPanel;

  // Keyboard shortcuts (`H` toggles bottom controls dock, `Esc` clears selection, `F` fits view, `[`/`]` sidebars)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setControlsCollapsed((v) => !v);
      } else if (e.key === 'f' || e.key === 'F') {
        applyCameraPreset('iso');
      } else if (e.key === 'Escape') {
        onSelectItemRef.current(null);
      } else if (e.key === '[') {
        onToggleLeftRef.current();
      } else if (e.key === ']') {
        onToggleRightRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyCameraPreset]);

  const ppmDisplay = sheet?.pixelsPerMeter && sheet.pixelsPerMeter > 0
    ? `${sheet.pixelsPerMeter.toFixed(1)} px/m`
    : 'Uncalibrated (50 px/m fallback)';

  return (
    <section className="flex-1 min-w-0 flex flex-col h-full bg-[#eef2f7] relative overflow-hidden select-none">
      {/* Isolated WebGL Viewport Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Top-Left Minimal Viewport Status & Sidebar Restore Controls */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-2 pointer-events-auto">
        {!showLeftSidebar && (
          <button
            type="button"
            onClick={onToggleLeftSidebar}
            title="Show Sheets & Layers sidebar ([)"
            className="px-2.5 py-1.5 bg-white/95 hover:bg-white text-slate-800 border border-slate-300 rounded-md shadow-sm text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <PanelLeftOpen className="w-3.5 h-3.5 text-slate-600" />
            <span>Sheets</span>
          </button>
        )}

        <div className="bg-slate-900/90 text-white px-3 py-1.5 rounded-lg shadow-sm border border-slate-700/80 flex items-center gap-2.5 text-xs">
          <Box className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className="font-semibold">
              {activeFederated
                ? `Federated BIM (${levels?.filter((l) => l.visible).length || 0} Levels)`
                : sheet
                ? `${sheet.sheetCode || 'Sheet'} · ${sheet.title}`
                : '3D BIM View'}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono-tabular text-slate-300">
              {sheetItems.length} {sheetItems.length === 1 ? 'element' : 'elements'}
            </span>
            {sheet && !activeFederated && (
              <>
                <span className="text-slate-400 hidden md:inline">·</span>
                <span
                  className={`font-mono-tabular hidden md:inline ${
                    sheet.pixelsPerMeter ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {ppmDisplay}
                </span>
              </>
            )}
          </div>
        </div>

        {(onOpenBimWorkspace || onExportIfc) && (
          <div className="hidden lg:flex items-center gap-1.5">
            {onOpenBimWorkspace && (
              <button
                type="button"
                onClick={onOpenBimWorkspace}
                className="px-2.5 py-1.5 bg-slate-900/90 hover:bg-slate-800 text-slate-100 border border-slate-700 rounded-md shadow-sm text-xs font-medium whitespace-nowrap"
              >
                BIM Hub
              </button>
            )}
            {onExportIfc && (
              <button
                type="button"
                onClick={onExportIfc}
                className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md shadow-sm text-xs font-semibold whitespace-nowrap"
              >
                Export IFC4
              </button>
            )}
          </div>
        )}
      </div>

      {/* Top-Right Selected Member Indicator & Sidebar Restore */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-2 pointer-events-auto">
        {selectedItemSummary ? (
          <div className="bg-white/95 border border-slate-300 rounded-lg shadow-sm px-3 py-1.5 flex items-center gap-2 text-xs">
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: selectedItemSummary.color }}
            />
            <span className="font-semibold text-slate-900 whitespace-nowrap">
              {selectedItemSummary.title}
            </span>
            <span className="font-mono-tabular text-slate-500 whitespace-nowrap">
              {selectedItemSummary.subtitle}
            </span>
            <button
              type="button"
              onClick={() => applyCameraPreset('focus-selected')}
              title="Focus camera on selected member"
              className="ml-1 p-1 rounded hover:bg-slate-100 text-blue-600"
            >
              <Focus className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          sheetItems.length > 0 && (
            <div className="hidden sm:block bg-white/90 border border-slate-200 rounded-md px-2.5 py-1.5 text-[11px] text-slate-600 shadow-sm whitespace-nowrap">
              Orbit: Drag · Pan: Right-drag · Select: Click member
            </div>
          )
        )}

        {!showRightPanel && (
          <button
            type="button"
            onClick={onToggleRightPanel}
            title="Show Takeoff & BOQ panel (])"
            className="px-2.5 py-1.5 bg-white/95 hover:bg-white text-slate-800 border border-slate-300 rounded-md shadow-sm text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <PanelRightOpen className="w-3.5 h-3.5 text-slate-600" />
            <span>Takeoff</span>
          </button>
        )}
      </div>

      {/* Empty Sheet / No Traced Geometry State */}
      {(!sheet || sheetItems.length === 0) && contextStatus === 'ok' && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 p-6">
          <div className="bg-white/95 border border-slate-200 rounded-xl shadow-md p-5 max-w-sm text-center pointer-events-auto">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-3">
              <Box className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              {!sheet ? 'No Floor Plan Loaded' : 'No Traced Structural Members Yet'}
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              {!sheet
                ? 'Upload a PDF or CAD sheet, or load the sample plan to trace components in 2D and inspect them in 3D.'
                : 'Trace columns, pad footings, beams, slabs, walls, or rooms on the 2D plan to generate 3D structural geometry automatically.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              {!sheet ? (
                <button
                  type="button"
                  onClick={onLoadSamplePlan}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Load Sample Floor Plan
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSwitchTo2D}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>Trace in 2D CAD</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* WebGL Context Lost / Unsupported Fallback */}
      {contextStatus !== 'ok' && (
        <div className="absolute inset-0 bg-slate-100 flex items-center justify-center z-30 p-6">
          <div className="bg-white border border-slate-200 rounded-xl shadow-md p-6 max-w-sm text-center">
            <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
            <h3 className="text-sm font-semibold text-slate-900">
              {contextStatus === 'unsupported'
                ? 'WebGL2 Unavailable'
                : '3D Graphics Context Paused'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Switch back to 2D CAD drafting or refresh to reinitialize the 3D viewport.
            </p>
            <button
              type="button"
              onClick={onSwitchTo2D}
              className="mt-4 px-3.5 py-1.5 bg-slate-900 text-white rounded-md text-xs font-semibold"
            >
              Return to 2D CAD
            </button>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (No backdrop-blur over WebGL) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-auto max-w-[96%]">
        <button
          type="button"
          onClick={() => setControlsCollapsed((v) => !v)}
          title="Toggle 3D viewport controls (H)"
          className="px-2.5 py-0.5 bg-slate-900/90 hover:bg-slate-900 text-slate-200 rounded-md text-[10px] font-medium flex items-center gap-1 border border-slate-700 shadow-sm whitespace-nowrap"
        >
          {controlsCollapsed ? (
            <>
              <ChevronUp className="w-3 h-3" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!controlsCollapsed && (
          <div className="bg-white/95 border border-slate-300 rounded-xl shadow-lg px-3 py-2 flex flex-col gap-2 text-xs">
            {/* Row 1: Camera, Scope, Disciplines, Display */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {/* Camera Presets */}
              <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
                {(['iso', 'top', 'front', 'side'] as CameraPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyCameraPreset(preset)}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-700 hover:bg-white hover:text-slate-900 uppercase transition-colors whitespace-nowrap"
                  >
                    {preset}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => applyCameraPreset('iso')}
                  title="Fit model to viewport (F)"
                  className="p-1 rounded-md text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Multi-Storey Scope */}
              {hasMultiLevels && (
                <>
                  <div className="w-px h-5 bg-slate-200 shrink-0" />
                  <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setFederatedAllLevels(true)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                        federatedAllLevels ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      All Levels
                    </button>
                    <button
                      type="button"
                      onClick={() => setFederatedAllLevels(false)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                        !federatedAllLevels ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Active Only
                    </button>
                  </div>
                </>
              )}

              <div className="w-px h-5 bg-slate-200 shrink-0" />

              {/* BIM Discipline Filter */}
              <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
                <Layers className="w-3.5 h-3.5 text-slate-500 ml-1 mr-0.5 shrink-0" />
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'STR', label: 'STR' },
                    { id: 'ARC', label: 'ARC' },
                    { id: 'MEP', label: 'MEP' },
                    { id: 'FIN', label: 'FIN' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setFilterMode(m.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                      filterMode === m.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="w-px h-5 bg-slate-200 shrink-0" />

              {/* Display Toggles */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowBlueprintFloor((v) => !v)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors flex items-center gap-1 whitespace-nowrap ${
                    showBlueprintFloor
                      ? 'bg-blue-50 border-blue-200 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  <span>Plan</span>
                </button>
                {activeFederated && (
                  <button
                    type="button"
                    onClick={() => setShowLevelDatums((v) => !v)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                      showLevelDatums
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Datums
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowEdges((v) => !v)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    showEdges
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Edges
                </button>
              </div>
            </div>

            {/* Row 2: Color-by-BIM, Section Cut Plane & Explode */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1.5 border-t border-slate-200">
              {/* Color Mode */}
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">Color:</span>
                <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
                  {(
                    [
                      { id: 'material', label: 'Material' },
                      { id: 'discipline', label: 'Discipline' },
                      { id: 'phase', label: 'Phase' },
                      { id: 'clash', label: `Clash${clashItemIds && clashItemIds.size > 0 ? ` (${clashItemIds.size})` : ''}` },
                    ] as const
                  ).map((cm) => (
                    <button
                      key={cm.id}
                      type="button"
                      onClick={() => setColorMode(cm.id)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                        colorMode === cm.id
                          ? cm.id === 'clash'
                            ? 'bg-red-600 text-white'
                            : 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {cm.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="w-px h-4 bg-slate-200 shrink-0" />

              {/* Live 3D Section Cut Plane */}
              <div className="flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
                  {(['off', 'y', 'x', 'z'] as SectionCutAxis[]).map((ax) => (
                    <button
                      key={ax}
                      type="button"
                      onClick={() => setSectionAxis(ax)}
                      className={`px-1.5 py-0.5 rounded text-[11px] font-medium uppercase whitespace-nowrap ${
                        sectionAxis === ax
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {ax === 'off' ? 'No Cut' : ax === 'y' ? 'Plan Cut' : `${ax}-Sec`}
                    </button>
                  ))}
                </div>
                {sectionAxis !== 'off' && (
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.01}
                    value={sectionRatio}
                    onChange={(e) => setSectionRatio(parseFloat(e.target.value))}
                    aria-label="Section cut position"
                    className="w-20 accent-amber-500 cursor-pointer"
                  />
                )}
              </div>

              <div className="w-px h-4 bg-slate-200 shrink-0" />

              {/* Storey Explode Slider */}
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 whitespace-nowrap">
                <span>Explode</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explodeFactor}
                  onChange={(e) => setExplodeFactor(parseFloat(e.target.value))}
                  className="w-16 accent-blue-600 cursor-pointer"
                />
                <span className="font-mono-tabular text-slate-500 w-8 text-right">
                  {Math.round(explodeFactor * 100)}%
                </span>
              </label>
            </div>

            {/* Compact Color Legend when Discipline or Phase coloring is active */}
            {colorMode === 'discipline' && (
              <div className="flex items-center justify-center gap-3 pt-1 border-t border-slate-100 text-[10px] text-slate-600">
                {Object.entries(BIM_DISCIPLINE_META).map(([code, meta]) => (
                  <span key={code} className="flex items-center gap-1 whitespace-nowrap">
                    <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: meta.color }} />
                    <span>{code} · {meta.label}</span>
                  </span>
                ))}
              </div>
            )}
            {colorMode === 'phase' && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1 border-t border-slate-100 text-[10px] text-slate-600">
                {Object.entries(BIM_PHASE_META)
                  .filter(([p]) => p !== 'Existing' && p !== 'Demolish')
                  .map(([p, meta]) => (
                    <span key={p} className="flex items-center gap-1 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: meta.color }} />
                      <span>{meta.label}</span>
                    </span>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
