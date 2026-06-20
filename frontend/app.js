/*
GestureFly - Main Application Orchestrator
Initializes the Three.js scene, instantiates the drone, binds the WebSocket client,
runs the high-fidelity animation loop, and updates the telemetry HUD.
*/

document.addEventListener("DOMContentLoaded", () => {
    // 1. Initialize Scene Manager
    const sceneManager = new SceneManager("canvas-container");
    
    // 2. Initialize Drone
    const drone = new Drone(sceneManager.scene);
    
    // 3. Setup Telemetry DOM Elements
    const hudAlt = document.getElementById("telemetry-alt");
    const hudSpeed = document.getElementById("telemetry-speed");
    const hudPitch = document.getElementById("telemetry-pitch");
    const hudRoll = document.getElementById("telemetry-roll");
    const hudYaw = document.getElementById("telemetry-yaw");
    const hudFps = document.getElementById("telemetry-fps");
    
    const hudFlightState = document.getElementById("flight-state");
    const hudGestureDisplay = document.getElementById("gesture-display");
    const hudConfidenceBar = document.getElementById("confidence-bar");
    
    const connIndicator = document.getElementById("connection-indicator");
    const connText = document.getElementById("connection-text");

    // Camera follow parameters
    const cameraOffset = new THREE.Vector3(0, 2.5, -6.5); // Back and above
    const cameraLookAtTarget = new THREE.Vector3(0, 0, 0);
    
    // FPS counters
    let lastTime = performance.now();
    let frameCount = 0;
    let fps = 0;
    let fpsTimer = 0;
    
    // Active control telemetry variables
    let activeGesture = "HOVER";
    let gestureTimestamp = Date.now();
    let confidence = 100;

    // 4. Connect WebSocket Client
    const wsUrl = "ws://localhost:8000/ws";
    
    const wsClient = new DroneWSClient(
        wsUrl,
        // Gesture message callback
        (gesture, timestamp) => {
            activeGesture = gesture;
            gestureTimestamp = timestamp;
            confidence = Math.floor(88 + Math.random() * 12); // Simulate tracker confidence [88% - 100%]
            
            // Pass gesture to drone physics
            drone.applyGestureCommand(gesture);
            
            // Log for debugging
            console.log(`[WS Event] Gesture: ${gesture} | Time: ${timestamp}`);
        },
        // Connection status callback
        (isConnected) => {
            if (isConnected) {
                connIndicator.classList.remove("disconnected");
                connIndicator.classList.add("connected");
                connText.innerText = "CONNECTED";
                confidence = 100;
            } else {
                connIndicator.classList.remove("connected");
                connIndicator.classList.add("disconnected");
                connText.innerText = "DISCONNECTED";
                activeGesture = "HOVER";
                confidence = 0;
                drone.applyGestureCommand("HOVER"); // Stop drone if server disconnects
            }
        }
    );

    // 5. Main Render and Update Loop
    let previousTime = performance.now();

    function animate(currentTime) {
        requestAnimationFrame(animate);

        // Calculate delta time in seconds
        const deltaTime = Math.min((currentTime - previousTime) / 1000, 0.1); // Clamp to prevent massive physics jumps
        previousTime = currentTime;

        // --- Calculate FPS ---
        frameCount++;
        fpsTimer += deltaTime;
        if (fpsTimer >= 1.0) {
            fps = frameCount;
            frameCount = 0;
            fpsTimer = 0;
            hudFps.innerText = fps;
        }

        // --- Update Drone Physics and Geometry ---
        drone.updatePhysics(deltaTime);

        // --- Camera Follow System ---
        // Calculate the ideal camera position based on drone position and heading (yaw)
        const yawCos = Math.cos(drone.yaw);
        const yawSin = Math.sin(drone.yaw);
        
        // Transform the camera offset vector by the drone's yaw
        // In local coordinates: relative to drone position
        const rotatedOffset = new THREE.Vector3(
            cameraOffset.z * yawSin + cameraOffset.x * yawCos,
            cameraOffset.y,
            cameraOffset.z * yawCos - cameraOffset.x * yawSin
        );
        
        const targetCamPos = drone.position.clone().add(rotatedOffset);
        
        // Smoothly interpolate camera position using lerp
        sceneManager.camera.position.lerp(targetCamPos, 0.08);

        // Smoothly interpolate camera target (look at the drone)
        const targetLookAt = drone.position.clone();
        cameraLookAtTarget.lerp(targetLookAt, 0.08);
        sceneManager.camera.lookAt(cameraLookAtTarget);

        // --- Update HUD UI Elements ---
        updateHUD();

        // --- Render Frame ---
        sceneManager.render();
    }

    function updateHUD() {
        // Telemetry text values
        hudAlt.innerText = `${drone.position.y.toFixed(1)}m`;
        hudSpeed.innerText = `${drone.speedMultiplier.toFixed(1)}x`;
        
        // Convert radians to degrees, rounded
        const pitchDeg = Math.round(drone.tilt.pitch * (180 / Math.PI));
        const rollDeg = Math.round(drone.tilt.roll * (180 / Math.PI));
        const yawDeg = Math.round((drone.yaw * (180 / Math.PI)) % 360);
        
        // Make sure yaw is positive [0, 360]
        const positiveYaw = yawDeg < 0 ? yawDeg + 360 : yawDeg;
        
        hudPitch.innerText = `${pitchDeg}°`;
        hudRoll.innerText = `${rollDeg}°`;
        hudYaw.innerText = `${positiveYaw}°`;

        // Active Gesture Display
        // If keyboard overrides, display KEYBOARD as source
        const keyboardActive = Object.values(drone.keys).some(k => k === true);
        if (keyboardActive) {
            hudGestureDisplay.innerText = "KEYBOARD";
            hudGestureDisplay.style.color = "#00f2fe";
            hudGestureDisplay.style.textShadow = "0 0 12px rgba(0, 242, 254, 0.5)";
            confidence = 100;
        } else {
            hudGestureDisplay.innerText = activeGesture;
            if (activeGesture === "HOVER" || activeGesture === "LAND") {
                hudGestureDisplay.style.color = "#ff073a"; // Red warnings for stationary / landing
                hudGestureDisplay.style.textShadow = "0 0 12px rgba(255, 7, 58, 0.5)";
            } else {
                hudGestureDisplay.style.color = "#39ff14"; // Green for active movements
                hudGestureDisplay.style.textShadow = "0 0 12px rgba(57, 255, 20, 0.5)";
            }
        }

        // Confidence Indicator bar width
        hudConfidenceBar.style.width = `${confidence}%`;

        // Flight State badge css class
        hudFlightState.innerText = drone.state;
        hudFlightState.className = "state-badge"; // Reset classes
        if (drone.state === "GROUNDED") {
            hudFlightState.classList.add("state-grounded");
        } else if (drone.state === "LANDING") {
            hudFlightState.classList.add("state-landing");
        } else {
            hudFlightState.classList.add("state-flying");
        }
    }

    // Start request animation frame loop
    requestAnimationFrame(animate);
});
