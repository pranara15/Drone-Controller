/*
GestureFly - Drone Module
Constructs the quadcopter 3D mesh model using Three.js primitives.
Implements the flight physics engine, tilting dynamics, propeller animations, and keyboard fallbacks.
*/

class Drone {
    constructor(scene) {
        this.scene = scene;
        this.mesh = new THREE.Group();
        this.propellers = []; // References to rotate propellers
        
        // Physics and Movement Properties
        this.position = new THREE.Vector3(0, 3.5, 0);
        this.velocity = new THREE.Vector3(0, 0, 0);
        this.targetVelocity = new THREE.Vector3(0, 0, 0);
        
        this.yaw = 0;              // Rotation around Y axis
        this.targetYaw = 0;
        this.yawSpeed = 0.05;      // How fast drone rotates Y
        
        this.tilt = { pitch: 0, roll: 0 };       // Mesh tilts during translation
        this.targetTilt = { pitch: 0, roll: 0 };
        
        // Configuration Parameters
        this.maxSpeed = 8.0;       // Units per second
        this.acceleration = 0.08;   // Lerp speed for velocity
        this.drag = 0.95;          // Air resistance factor
        
        // Flight State
        this.state = "FLYING"; // GROUNDED, TAKING_OFF, FLYING, LANDING
        this.currentGesture = "HOVER";
        this.speedMultiplier = 1.0;
        this.defaultFlightAltitude = 3.5;
        this.propellerSpeed = 0.0;
        
        // Keyboard Input Fallback State
        this.keys = {
            w: false, s: false, // Forward/backward
            a: false, d: false, // Left/Right translation
            q: false, e: false, // Yaw Left/Right
            Space: false,       // Altitude Up
            ShiftLeft: false    // Altitude Down
        };

        this.buildModel();
        this.setupKeyboardListeners();
    }

    buildModel() {
        // Materials
        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0x1a2238,
            metalness: 0.8,
            roughness: 0.2
        });
        const carbonMat = new THREE.MeshStandardMaterial({
            color: 0x0a0c10,
            metalness: 0.9,
            roughness: 0.4
        });
        const rotorMat = new THREE.MeshStandardMaterial({
            color: 0x3a4f7c,
            metalness: 0.7,
            roughness: 0.1
        });
        const propMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.5,
            transparent: true,
            opacity: 0.8
        });
        const glowRed = new THREE.MeshBasicMaterial({ color: 0xff073a });
        const glowGreen = new THREE.MeshBasicMaterial({ color: 0x39ff14 });
        
        // 1. Central Body Frame (Sphere + Plate)
        const bodyGeo = new THREE.SphereGeometry(0.6, 16, 16);
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.scale.set(1.2, 0.6, 1.2);
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        this.mesh.add(bodyMesh);

        // Core Hub Ring
        const coreRingGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.1, 16);
        const coreRing = new THREE.Mesh(coreRingGeo, carbonMat);
        this.mesh.add(coreRing);

        // 2. Diagonal Arm Config (X shape)
        const armLength = 1.8;
        const armGeo = new THREE.BoxGeometry(0.12, 0.08, armLength);
        
        const armAngle = Math.PI / 4; // 45 degrees for X-configuration
        
        const arm1 = new THREE.Mesh(armGeo, carbonMat);
        arm1.rotation.y = armAngle;
        arm1.castShadow = true;
        this.mesh.add(arm1);
        
        const arm2 = new THREE.Mesh(armGeo, carbonMat);
        arm2.rotation.y = -armAngle;
        arm2.castShadow = true;
        this.mesh.add(arm2);

        // 3. Rotors and Propellers
        const armOffset = armLength / 2;
        const positions = [
            { x: armOffset * Math.sin(armAngle), z: armOffset * Math.cos(armAngle), isFront: true, isLeft: true },   // Front Left
            { x: -armOffset * Math.sin(armAngle), z: armOffset * Math.cos(armAngle), isFront: true, isLeft: false },  // Front Right
            { x: armOffset * Math.sin(armAngle), z: -armOffset * Math.cos(armAngle), isFront: false, isLeft: true },  // Back Left
            { x: -armOffset * Math.sin(armAngle), z: -armOffset * Math.cos(armAngle), isFront: false, isLeft: false }  // Back Right
        ];

        positions.forEach(pos => {
            // Rotor Base Cylinder
            const rotorGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.25, 8);
            const rotor = new THREE.Mesh(rotorGeo, rotorMat);
            rotor.position.set(pos.x, 0.12, pos.z);
            rotor.castShadow = true;
            this.mesh.add(rotor);

            // Propeller Shaft Pin
            const shaftGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8);
            const shaft = new THREE.Mesh(shaftGeo, rotorMat);
            shaft.position.set(pos.x, 0.22, pos.z);
            this.mesh.add(shaft);

            // Propeller Blades (2 blades per propeller)
            const propGroup = new THREE.Group();
            propGroup.position.set(pos.x, 0.25, pos.z);
            
            const bladeGeo = new THREE.BoxGeometry(0.8, 0.015, 0.08);
            const blade = new THREE.Mesh(bladeGeo, propMat);
            blade.castShadow = true;
            propGroup.add(blade);
            
            this.mesh.add(propGroup);
            this.propellers.push(propGroup);

            // Glowing Indicator LEDs at the tips of the arms (Front = Red/Green, Back = Cyan)
            const ledGeo = new THREE.SphereGeometry(0.08, 8, 8);
            let ledMat = bodyMat;
            if (pos.isFront) {
                ledMat = pos.isLeft ? glowRed : glowGreen;
            } else {
                ledMat = new THREE.MeshBasicMaterial({ color: 0x00f2fe });
            }
            const led = new THREE.Mesh(ledGeo, ledMat);
            led.position.set(pos.x * 1.15, 0.02, pos.z * 1.15);
            this.mesh.add(led);
        });

        // Directional nose marker (Front indicator sphere)
        const noseGeo = new THREE.ConeGeometry(0.15, 0.4, 8);
        const nose = new THREE.Mesh(noseGeo, glowRed);
        nose.position.set(0, 0, 0.7);
        nose.rotation.x = Math.PI / 2;
        this.mesh.add(nose);

        // Add whole mesh group to scene
        this.scene.add(this.mesh);
    }

    setupKeyboardListeners() {
        window.addEventListener('keydown', (e) => {
            let key = e.key;
            if (key === " ") key = "Space";
            if (key === "Shift") key = "ShiftLeft";
            
            // Map WASDQE to keys
            const keyLower = key.toLowerCase();
            if (keyLower in this.keys) {
                this.keys[keyLower] = true;
            } else if (key in this.keys) {
                this.keys[key] = true;
            }
        });

        window.addEventListener('keyup', (e) => {
            let key = e.key;
            if (key === " ") key = "Space";
            if (key === "Shift") key = "ShiftLeft";
            
            const keyLower = key.toLowerCase();
            if (keyLower in this.keys) {
                this.keys[keyLower] = false;
            } else if (key in this.keys) {
                this.keys[key] = false;
            }
        });
    }

    applyGestureCommand(gesture) {
        // Simply save the active gesture command.
        // It will be processed continuously in the physics update loop.
        this.currentGesture = gesture;
    }

    updatePhysics(deltaTime) {
        // 1. Keyboard Fallback Checks
        // Only allow keyboard overrides if keyboard buttons are pressed
        const isKeyboardActive = Object.values(this.keys).some(k => k === true);
        
        if (isKeyboardActive) {
            this.state = "FLYING";
            
            // Local directional vectors
            let localForward = 0;
            let localRight = 0;
            
            if (this.keys.w) localForward += 1.0;
            if (this.keys.s) localForward -= 1.0;
            if (this.keys.d) localRight -= 1.0;
            if (this.keys.a) localRight += 1.0;
            
            // Apply forward/back and side drift according to current facing (yaw)
            this.targetVelocity.x = (Math.sin(this.yaw) * localForward + Math.cos(this.yaw) * localRight) * 4.5;
            this.targetVelocity.z = (Math.cos(this.yaw) * localForward - Math.sin(this.yaw) * localRight) * 4.5;
            
            // Up/Down
            if (this.keys.Space) {
                this.targetVelocity.y = 2.5;
            } else if (this.keys.ShiftLeft) {
                this.targetVelocity.y = -2.5;
            } else {
                this.targetVelocity.y = 0;
            }
            
            // Yaw Rotation
            if (this.keys.q) {
                this.targetYaw = this.yaw + this.yawSpeed;
            } else if (this.keys.e) {
                this.targetYaw = this.yaw - this.yawSpeed;
            }
        } else {
            // 1b. Apply active gesture commands continuously
            // Reset horizontal target velocity, maintain vertical target velocity by default
            this.targetVelocity.set(0, this.targetVelocity.y, 0);

            if (this.state === "GROUNDED") {
                if (this.currentGesture === "MOVE_UP") {
                    this.state = "TAKING_OFF";
                    this.targetVelocity.y = 1.8;
                }
            } else {
                switch (this.currentGesture) {
                    case "LAND":
                        this.state = "LANDING";
                        break;

                    case "MOVE_UP":
                        this.state = "FLYING";
                        this.targetVelocity.y = 2.0;
                        break;

                    case "MOVE_DOWN":
                        this.state = "FLYING";
                        this.targetVelocity.y = -2.0;
                        break;

                    case "TURN_LEFT":
                        this.state = "FLYING";
                        this.targetVelocity.y = 0;
                        this.targetYaw += this.yawSpeed * 2.0 * deltaTime;
                        break;

                    case "TURN_RIGHT":
                        this.state = "FLYING";
                        this.targetVelocity.y = 0;
                        this.targetYaw -= this.yawSpeed * 2.0 * deltaTime;
                        break;

                    case "MOVE_FORWARD":
                        this.state = "FLYING";
                        this.targetVelocity.y = 0;
                        // Move forward relative to the current heading (yaw)
                        this.targetVelocity.x = Math.sin(this.yaw) * 4.0;
                        this.targetVelocity.z = Math.cos(this.yaw) * 4.0;
                        break;

                    case "HOVER":
                    default:
                        if (this.state !== "LANDING" && this.state !== "TAKING_OFF") {
                            this.state = "FLYING";
                        }
                        if (this.state === "FLYING") {
                            this.targetVelocity.set(0, 0, 0);
                        }
                        break;
                }
            }
        }

        // 2. Automations for Take Off and Land states
        if (this.state === "TAKING_OFF") {
            this.targetVelocity.y = 1.8;
            if (this.position.y >= this.defaultFlightAltitude) {
                this.position.y = this.defaultFlightAltitude;
                this.targetVelocity.y = 0;
                this.state = "FLYING";
            }
        } else if (this.state === "LANDING") {
            this.targetVelocity.y = -1.2;
            this.targetVelocity.x = 0;
            this.targetVelocity.z = 0;
            
            if (this.position.y <= 0.1) {
                this.position.y = 0.0;
                this.velocity.set(0, 0, 0);
                this.targetVelocity.set(0, 0, 0);
                this.state = "GROUNDED";
            }
        }

        // 3. Propeller Speeds
        let targetPropSpeed = 0.0;
        if (this.state === "GROUNDED") {
            targetPropSpeed = 0.0;
        } else if (this.state === "LANDING") {
            targetPropSpeed = 10.0;
        } else if (this.state === "TAKING_OFF") {
            targetPropSpeed = 35.0;
        } else { // FLYING
            targetPropSpeed = 25.0;
        }
        // Smoothly interpolate propeller spin speed
        this.propellerSpeed += (targetPropSpeed - this.propellerSpeed) * 0.1;

        // 4. Update Velocities with Acceleration (Inertia effect)
        const scaleVel = this.speedMultiplier;
        
        // Interpolate velocity
        this.velocity.x += (this.targetVelocity.x * scaleVel - this.velocity.x) * this.acceleration;
        this.velocity.z += (this.targetVelocity.z * scaleVel - this.velocity.z) * this.acceleration;
        
        // Vertical velocity doesn't need scaling multiplier
        this.velocity.y += (this.targetVelocity.y - this.velocity.y) * this.acceleration;
        
        // 5. Update position using current velocity
        this.position.addScaledVector(this.velocity, deltaTime);
        
        // Clamp Y to ground level
        if (this.position.y < 0.0) {
            this.position.y = 0.0;
            this.velocity.y = 0.0;
        }

        // 6. Smooth Yaw Rotation Interpolation
        this.yaw += (this.targetYaw - this.yaw) * 0.1;

        // 7. Dynamic Tilt (Pitch and Roll) based on acceleration/movement
        // E.g., moving forward tilts nose down (pitch), moving left tilts body left (roll)
        // Convert global velocities into local coords to calculate tilt
        const cosY = Math.cos(this.yaw);
        const sinY = Math.sin(this.yaw);
        const localVelX = this.velocity.x * cosY - this.velocity.z * sinY;
        const localVelZ = this.velocity.x * sinY + this.velocity.z * cosY;

        // Pitch based on forward velocity, Roll based on side velocity
        this.targetTilt.pitch = localVelZ * -0.06;
        this.targetTilt.roll = localVelX * 0.06;

        this.tilt.pitch += (this.targetTilt.pitch - this.tilt.pitch) * 0.1;
        this.tilt.roll += (this.targetTilt.roll - this.tilt.roll) * 0.1;

        // 8. Add a subtle hovering bobbing effect if flying
        let hoverBob = 0;
        if (this.state === "FLYING" && this.targetVelocity.length() < 0.1) {
            hoverBob = Math.sin(Date.now() * 0.003) * 0.08;
        }

        // 9. Sync Three.js Mesh
        this.mesh.position.copy(this.position);
        this.mesh.position.y += hoverBob; // Add bobbing to visual mesh only
        
        this.mesh.rotation.set(0, 0, 0); // Reset rotation to order
        this.mesh.rotateY(this.yaw);
        this.mesh.rotateX(this.tilt.pitch);
        this.mesh.rotateZ(this.tilt.roll);

        // Spin the propellers
        this.propellers.forEach((prop, idx) => {
            // Spin alternate rotors clockwise/counter-clockwise to match quadcopter physics
            const direction = (idx % 2 === 0) ? 1 : -1;
            prop.rotation.y += direction * this.propellerSpeed * deltaTime;
        });
    }
}
