/*
GestureFly - Scene Module
Sets up the Three.js 3D environment including scene graph, camera, renderer, lighting, grid, and fog.
*/

class SceneManager {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.dirLight = null;
        
        this.init();
    }

    init() {
        // 1. Create Scene
        this.scene = new THREE.Scene();
        
        // Add a beautiful cyber dark blue fog for depth perception
        this.scene.background = new THREE.Color(0x050811);
        this.scene.fog = new THREE.FogExp2(0x050811, 0.015);

        // 2. Setup Camera
        const aspect = window.innerWidth / window.innerHeight;
        this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000);
        // Position camera behind and slightly above the origin
        this.camera.position.set(0, 5, 10);

        // 3. Setup WebGL Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        
        // Shadow configuration
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        
        this.container.appendChild(this.renderer.domElement);

        // 4. Setup Lighting
        // Soft ambient light to fill dark spots
        const ambientLight = new THREE.AmbientLight(0x1a2b4c, 0.8);
        this.scene.add(ambientLight);

        // Directional light representing a neon celestial source (casts shadows)
        this.dirLight = new THREE.DirectionalLight(0x00f2fe, 1.2);
        this.dirLight.position.set(20, 40, 20);
        this.dirLight.castShadow = true;
        
        // Shadow camera adjustments for quality and sharpness
        this.dirLight.shadow.mapSize.width = 2048;
        this.dirLight.shadow.mapSize.height = 2048;
        this.dirLight.shadow.camera.near = 0.5;
        this.dirLight.shadow.camera.far = 150;
        const d = 25;
        this.dirLight.shadow.camera.left = -d;
        this.dirLight.shadow.camera.right = d;
        this.dirLight.shadow.camera.top = d;
        this.dirLight.shadow.camera.bottom = -d;
        this.dirLight.shadow.bias = -0.0005;
        
        this.scene.add(this.dirLight);

        // Subtly colored secondary directional light for highlights
        const rimLight = new THREE.DirectionalLight(0xff007f, 0.4);
        rimLight.position.set(-20, 20, -20);
        this.scene.add(rimLight);

        // 5. Add Grid floor and environment markings
        this.createFloor();

        // 6. Window Resize Event Listener
        window.addEventListener('resize', () => this.onWindowResize());
    }

    createFloor() {
        // Base ground plane receiving shadows
        const floorGeo = new THREE.PlaneGeometry(300, 300);
        const floorMat = new THREE.MeshStandardMaterial({
            color: 0x070b19,
            roughness: 0.8,
            metalness: 0.2
        });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        this.scene.add(floor);

        // Large Cyber Grid Helper
        const gridHelper = new THREE.GridHelper(200, 100, 0x00f2fe, 0x111e38);
        gridHelper.position.y = 0.01; // Lift slightly above floor to prevent z-fighting
        gridHelper.material.opacity = 0.35;
        gridHelper.material.transparent = true;
        this.scene.add(gridHelper);

        // Target landing pad at origin (0, 0, 0)
        this.createLandingPad();
    }

    createLandingPad() {
        const padGroup = new THREE.Group();
        padGroup.position.set(0, 0.02, 0);

        // Outer ring
        const ringGeo = new THREE.RingGeometry(3.8, 4, 32);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x00f2fe, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        padGroup.add(ring);

        // Inner glowing landing spot
        const innerGeo = new THREE.CircleGeometry(1.5, 32);
        const innerMat = new THREE.MeshBasicMaterial({
            color: 0xff007f,
            transparent: true,
            opacity: 0.15,
            side: THREE.DoubleSide
        });
        const innerCircle = new THREE.Mesh(innerGeo, innerMat);
        innerCircle.rotation.x = -Math.PI / 2;
        padGroup.add(innerCircle);

        // Corner markings
        const boxGeo = new THREE.BoxGeometry(0.2, 0.02, 2);
        const boxMat = new THREE.MeshBasicMaterial({ color: 0x00f2fe });
        
        for (let i = 0; i < 4; i++) {
            const corner = new THREE.Mesh(boxGeo, boxMat);
            corner.position.set(
                Math.sin(i * Math.PI / 2) * 5,
                0,
                Math.cos(i * Math.PI / 2) * 5
            );
            corner.rotation.y = i * Math.PI / 2;
            padGroup.add(corner);
        }

        this.scene.add(padGroup);
    }

    onWindowResize() {
        // Update camera aspect and renderer dimensions on resize
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    render() {
        this.renderer.render(this.scene, this.camera);
    }
}
