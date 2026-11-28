import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './sound';
import { CardboardMaterialLibrary, createCardboardMaterialLibrary } from './textures';
import {
  AssembledWeapon,
  assembleModularWeapon,
  buildGhostSnapPreview,
} from './weaponAssembler';
import {
  computeWeaponSpec,
  DesignerCategory,
  SnapSocketId,
  WeaponBlueprint,
} from './weaponCatalog';
import { WeaponId } from './types';

const SNAP_SOCKETS: SnapSocketId[] = [
  'barrel',
  'muzzle',
  'magazine',
  'sight',
  'grip',
  'railLeft',
  'railRight',
];

const _mouse = new THREE.Vector2();
const _muzzleWorld = new THREE.Vector3();
const _muzzleForward = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();

interface SocketMarker {
  socketId: SnapSocketId;
  group: THREE.Group;
  ring: THREE.Mesh;
  core: THREE.Mesh;
  hitSphere: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
}

export interface WorkbenchCallbacks {
  onSelectCategory: (cat: DesignerCategory) => void;
  onHoverSocket: (socket: SnapSocketId | null) => void;
}

/**
 * Interactive 3D Craft Workbench engine for the modular Weapon Designer:
 * - OrbitControls 360° inspection over sunlit cutting mat workbench
 * - Interactive 3D magnetic snap socket rings (hover + click + drag-to-snap ghost preview)
 * - Smooth spring snap pop-in & exploded view damping
 * - Live test-fire with recoil, muzzle flash, tracer, spinning barrels, and procedural sound
 */
export class WeaponWorkbenchEngine {
  private container: HTMLElement;
  private callbacks: WorkbenchCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremTex: THREE.Texture | null = null;
  private isSoftwareGl: boolean;
  private materials: CardboardMaterialLibrary;
  private sound = new SoundEngine();

  private weaponHolder = new THREE.Group();
  private weaponRecoilGroup = new THREE.Group();
  private assembled: AssembledWeapon | null = null;
  private currentBlueprint: WeaponBlueprint;
  private currentSlotId: WeaponId = 'blaster';

  private markers: Record<SnapSocketId, SocketMarker>;
  private markerHitMeshes: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();

  private ghostGroup: THREE.Group | null = null;
  private dragSocket: SnapSocketId | null = null;
  private hoveredSocket: SnapSocketId | null = null;
  private activeCategory: DesignerCategory = 'receiver';

  private exploded = false;
  private explodeFactor = 0;
  private snapPopTimers: Partial<Record<SnapSocketId | 'receiver', number>> = {};

  // Test-fire kinematics
  private recoilZ = 0;
  private recoilPitch = 0;
  private muzzleFlashTimer = 0;
  private spinVelocity = 0;
  private tracerMesh: THREE.Mesh | null = null;
  private tracerLife = 0;

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private idleTime = 0;

  private onResizeBound: () => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;

  constructor(
    container: HTMLElement,
    initialBlueprint: WeaponBlueprint,
    slotId: WeaponId,
    muted: boolean,
    callbacks: WorkbenchCallbacks
  ) {
    this.container = container;
    this.currentBlueprint = initialBlueprint;
    this.currentSlotId = slotId;
    this.callbacks = callbacks;
    this.sound.setMuted(muted);

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const bgHex = 0x2a2119;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, 0.14);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.pmremTex;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 30);
    this.camera.position.set(1.18, 0.48, 0.72);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 0.65;
    this.controls.maxDistance = 2.4;
    this.controls.maxPolarAngle = Math.PI * 0.6;
    this.controls.target.set(0, 0.02, 0.18);
    this.controls.update();

    // Warm workbench 3-point lighting rig
    const hemi = new THREE.HemisphereLight(0xe2edff, 0x6b4728, 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1d6, 2.0);
    key.position.set(2.4, 3.6, 2.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 12;
    const sd = 1.8;
    key.shadow.camera.left = -sd;
    key.shadow.camera.right = sd;
    key.shadow.camera.top = sd;
    key.shadow.camera.bottom = -sd;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0xfde68a, 0.75);
    rim.position.set(-2.2, 1.8, -2.4);
    this.scene.add(rim);

    this.materials = createCardboardMaterialLibrary(this.renderer);

    // Workbench Tabletop (Green cutting mat inset into wooden table)
    const tableGroup = new THREE.Group();
    tableGroup.position.y = -0.44;
    const woodDesk = new THREE.Mesh(
      new THREE.BoxGeometry(8, 0.16, 6),
      this.materials.workbenchWood
    );
    woodDesk.position.y = -0.09;
    woodDesk.receiveShadow = true;

    const matSurface = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.2),
      this.materials.cuttingMatFloor
    );
    matSurface.rotation.x = -Math.PI / 2;
    matSurface.position.y = 0.004;
    matSurface.receiveShadow = true;

    // Subtle decorative craft ruler & tape roll on desk edge
    const deskRuler = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.015, 1.3),
      this.materials.workbenchWood
    );
    deskRuler.position.set(-1.18, 0.012, -0.2);
    deskRuler.rotation.y = 0.14;

    const deskTape = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.036, 10, 20),
      this.materials.packingTapeYellow
    );
    deskTape.rotation.x = Math.PI / 2;
    deskTape.position.set(1.15, 0.038, -0.55);

    tableGroup.add(woodDesk, matSurface, deskRuler, deskTape);
    this.scene.add(tableGroup);

    // Weapon display pedestal holder rotated 180° so barrel faces forward cleanly
    this.weaponHolder.position.set(0, 0.06, 0);
    this.weaponHolder.rotation.y = Math.PI;
    this.weaponHolder.add(this.weaponRecoilGroup);
    this.scene.add(this.weaponHolder);

    // Create interactive 3D Snap Socket Markers
    this.markers = {} as Record<SnapSocketId, SocketMarker>;
    SNAP_SOCKETS.forEach((socketId) => {
      const marker = this.createSocketMarker(socketId);
      this.markers[socketId] = marker;
      this.markerHitMeshes.push(marker.hitSphere);
      this.weaponRecoilGroup.add(marker.group);
    });

    this.rebuildWeapon(initialBlueprint, null);

    // Events
    this.onResizeBound = this.handleResize.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);

    window.addEventListener('resize', this.onResizeBound);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);

    this.lastTime = performance.now();
    this.tick();
  }

  private createSocketMarker(socketId: SnapSocketId): SocketMarker {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xeab308,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf7f1e3,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.024, 0.036, 20), ringMat);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.011, 14), coreMat);
    ring.renderOrder = 20;
    core.renderOrder = 21;

    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 10, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitSphere.userData.socketId = socketId;

    group.add(ring, core, hitSphere);
    return { socketId, group, ring, core, hitSphere, ringMat, coreMat };
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public setActiveCategory(cat: DesignerCategory): void {
    this.activeCategory = cat;
  }

  public setExploded(exploded: boolean): void {
    this.exploded = exploded;
  }

  public updateBlueprint(
    blueprint: WeaponBlueprint,
    slotId: WeaponId,
    snappedPart: SnapSocketId | 'receiver' | 'finish' | null
  ): void {
    this.currentBlueprint = blueprint;
    this.currentSlotId = slotId;
    this.rebuildWeapon(blueprint, snappedPart === 'finish' ? 'receiver' : snappedPart);
    if (snappedPart) {
      this.sound.playSnap();
    }
  }

  public playPurchaseSound(): void {
    this.sound.unlock();
    this.sound.playPurchase();
  }

  public playLockedSound(): void {
    this.sound.unlock();
    this.sound.playLockedClick();
  }

  public showDragPreview(socket: SnapSocketId | null, partId: string | null): void {
    this.clearGhostPreview();
    this.dragSocket = socket;
    if (!socket || !partId || !this.assembled) return;

    const ghost = buildGhostSnapPreview(socket, partId, this.materials);
    const anchor = this.assembled.sockets[socket];
    ghost.position.copy(anchor.basePosition).addScaledVector(anchor.explodeDir, this.explodeFactor);
    this.weaponRecoilGroup.add(ghost);
    this.ghostGroup = ghost;
  }

  private clearGhostPreview(): void {
    if (!this.ghostGroup) return;
    this.weaponRecoilGroup.remove(this.ghostGroup);
    const mat = this.ghostGroup.userData.ghostMat as THREE.Material | undefined;
    mat?.dispose();
    this.ghostGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        (o as THREE.Mesh).geometry?.dispose();
      }
    });
    this.ghostGroup = null;
    this.dragSocket = null;
  }

  private rebuildWeapon(
    blueprint: WeaponBlueprint,
    snappedPart: SnapSocketId | 'receiver' | null
  ): void {
    if (this.assembled) {
      this.weaponRecoilGroup.remove(this.assembled.root);
      this.assembled.dispose();
      this.assembled = null;
    }

    const assembled = assembleModularWeapon(blueprint, this.materials);
    assembled.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.weaponRecoilGroup.add(assembled.root);
    this.assembled = assembled;

    if (snappedPart) {
      this.snapPopTimers[snappedPart] = 1.0;
    }
  }

  public testFire(): void {
    if (!this.assembled) return;
    const spec = computeWeaponSpec(this.currentBlueprint, this.currentSlotId);
    this.sound.unlock();
    this.sound.playShoot(spec.soundProfile);

    this.recoilZ = Math.min(0.18, spec.recoilKick * 0.72);
    this.recoilPitch = Math.min(0.22, spec.recoilPitch * 2.1);
    this.muzzleFlashTimer = 0.08;
    this.spinVelocity = 22;

    this.assembled.muzzleFlash.visible = true;
    this.assembled.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;

    // Spawn a brief visible tracer forward from the muzzle
    if (this.tracerMesh) {
      this.scene.remove(this.tracerMesh);
      this.tracerMesh.geometry.dispose();
      (this.tracerMesh.material as THREE.Material).dispose();
      this.tracerMesh = null;
    }

    this.assembled.muzzlePoint.getWorldPosition(_muzzleWorld);
    this.weaponRecoilGroup.getWorldQuaternion(_worldQuat);
    _muzzleForward.set(0, 0, -1).applyQuaternion(_worldQuat).normalize();
    const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.5, 6);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: spec.tracerColor,
      transparent: true,
      opacity: 0.9,
    });
    const tracer = new THREE.Mesh(tracerGeo, tracerMat);
    tracer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _muzzleForward);
    tracer.position.copy(_muzzleWorld).addScaledVector(_muzzleForward, 0.78);
    this.scene.add(tracer);
    this.tracerMesh = tracer;
    this.tracerLife = 0.09;
  }

  private handleResize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private updateMouseCoords(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerMove(e: PointerEvent): void {
    this.updateMouseCoords(e);
    this.raycaster.setFromCamera(_mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.markerHitMeshes, false);
    const nextHover =
      hits.length > 0 ? (hits[0].object.userData.socketId as SnapSocketId) : null;

    if (nextHover !== this.hoveredSocket) {
      this.hoveredSocket = nextHover;
      this.renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab';
      this.callbacks.onHoverSocket(nextHover);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.updateMouseCoords(e);
    this.raycaster.setFromCamera(_mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.markerHitMeshes, false);
    if (hits.length > 0) {
      const socketId = hits[0].object.userData.socketId as SnapSocketId;
      this.activeCategory = socketId;
      this.sound.playSnap();
      this.callbacks.onSelectCategory(socketId);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.idleTime += dt;

    this.controls.update();

    // Smooth exploded-view interpolation
    const targetExplode = this.exploded ? 1 : 0;
    this.explodeFactor = THREE.MathUtils.damp(this.explodeFactor, targetExplode, 9, dt);

    // Recoil spring decay + gentle levitation (local to 180°-rotated holder)
    this.recoilZ = THREE.MathUtils.damp(this.recoilZ, 0, 12, dt);
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 10, dt);
    const floatY = Math.sin(this.idleTime * 1.6) * 0.012;
    this.weaponHolder.position.set(0, 0.06 + floatY, 0);
    this.weaponRecoilGroup.position.set(0, 0, this.recoilZ);
    this.weaponRecoilGroup.rotation.x = this.recoilPitch;

    if (this.assembled) {
      // Position parts with explosion offset + snap pop-in spring scale
      SNAP_SOCKETS.forEach((socketId) => {
        const anchor = this.assembled!.sockets[socketId];
        const partGroup = this.assembled!.partGroups[socketId];
        _targetPos
          .copy(anchor.basePosition)
          .addScaledVector(anchor.explodeDir, this.explodeFactor);
        partGroup.position.copy(_targetPos);

        // Snap pop-in bounce
        const pop = this.snapPopTimers[socketId] ?? 0;
        if (pop > 0) {
          const nextPop = Math.max(0, pop - dt * 5.2);
          this.snapPopTimers[socketId] = nextPop;
          const overshoot = 1 + Math.sin(nextPop * Math.PI) * 0.2;
          partGroup.scale.setScalar(overshoot);
        } else {
          partGroup.scale.setScalar(1);
        }

        // Keep 3D snap socket ring anchored & facing camera
        const marker = this.markers[socketId];
        marker.group.position.copy(_targetPos);
        marker.group.lookAt(this.camera.position);

        const isDragTarget = this.dragSocket === socketId;
        const isSelected = this.activeCategory === socketId;
        const isHover = this.hoveredSocket === socketId;

        if (isDragTarget) {
          marker.ringMat.color.setHex(0x4ade80);
          marker.ringMat.opacity = 0.95;
          marker.group.scale.setScalar(1.45);
        } else if (isSelected || isHover) {
          marker.ringMat.color.setHex(0xeab308);
          marker.ringMat.opacity = 0.95;
          marker.group.scale.setScalar(1.22);
        } else {
          marker.ringMat.color.setHex(0xd4a974);
          marker.ringMat.opacity = this.exploded ? 0.72 : 0.42;
          marker.group.scale.setScalar(0.86);
        }
      });

      // Receiver snap pop
      const recPop = this.snapPopTimers.receiver ?? 0;
      if (recPop > 0) {
        const next = Math.max(0, recPop - dt * 5.2);
        this.snapPopTimers.receiver = next;
        this.assembled.partGroups.receiver.scale.setScalar(1 + Math.sin(next * Math.PI) * 0.14);
      } else {
        this.assembled.partGroups.receiver.scale.setScalar(1);
      }

      // Keep ghost preview synced with explosion offset
      if (this.ghostGroup && this.dragSocket) {
        const anchor = this.assembled.sockets[this.dragSocket];
        this.ghostGroup.position
          .copy(anchor.basePosition)
          .addScaledVector(anchor.explodeDir, this.explodeFactor);
      }

      // Spin rotary barrels / drums on test fire
      if (this.spinVelocity > 0.05) {
        this.assembled.spinningParts.forEach((p) => {
          p.rotation.z += this.spinVelocity * dt;
        });
        this.spinVelocity = THREE.MathUtils.damp(this.spinVelocity, 0, 5.5, dt);
      }

      if (this.muzzleFlashTimer > 0) {
        this.muzzleFlashTimer -= dt;
        if (this.muzzleFlashTimer <= 0) {
          this.assembled.muzzleFlash.visible = false;
        }
      }
    }

    if (this.tracerMesh) {
      this.tracerLife -= dt;
      if (this.tracerLife <= 0) {
        this.scene.remove(this.tracerMesh);
        this.tracerMesh.geometry.dispose();
        (this.tracerMesh.material as THREE.Material).dispose();
        this.tracerMesh = null;
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResizeBound);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);

    this.clearGhostPreview();
    this.assembled?.dispose();
    if (this.tracerMesh) {
      this.scene.remove(this.tracerMesh);
      this.tracerMesh.geometry.dispose();
      (this.tracerMesh.material as THREE.Material).dispose();
    }
    Object.values(this.markers).forEach((m) => {
      m.ring.geometry.dispose();
      m.core.geometry.dispose();
      m.hitSphere.geometry.dispose();
      m.ringMat.dispose();
      m.coreMat.dispose();
      (m.hitSphere.material as THREE.Material).dispose();
    });

    this.controls.dispose();
    this.materials.dispose();
    this.pmremTex?.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
