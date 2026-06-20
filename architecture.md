# GestureFly Architecture

This document describes the high-level design, data flow, concurrency patterns, and gesture recognition heuristics of **GestureFly**.

---

## 1. System Overview

GestureFly is split into two independent run-time layers: a **Python CV Backend** and a **WebGL Frontend**.

```
    +----------------------------------+
    |           Webcam Feed            |
    +----------------------------------+
                     |
                     v
    +----------------------------------+
    |      OpenCV Frame Capture        |
    +----------------------------------+
                     |  BGR Frame
                     v
    +----------------------------------+
    |   MediaPipe Landmark Detection   |
    +----------------------------------+
                     |  21 Hand Landmarks
                     v
    +----------------------------------+
    |        GestureClassifier         |
    +----------------------------------+
                     |  Consolidated Gesture String
                     v
    +----------------------------------+
    |     FastAPI WebSocket Server     |
    +----------------------------------+
                     |  JSON Event (via localhost:8000/ws)
                     v
    +----------------------------------+
    |      Three.js Web Client         |
    +----------------------------------+
                     |  Apply translation, tilt, and yaw
                     v
    +----------------------------------+
    |     3D Drone Simulation & HUD    |
    +----------------------------------+
```

---

## 2. Concurrency Model (Backend)

Processing high-resolution video frames and running MediaPipe neural inference is CPU/GPU-intensive. Running these tasks in a single thread alongside the FastAPI web server would cause severe network latency and drop frames.

To solve this, GestureFly uses a **dual-threaded backend design**:
- **Main Thread (Async Event Loop)**: Runs the FastAPI web server (powered by Uvicorn). It listens for connections on `/ws` and maintains the WebSocket client list.
- **Background Thread (OpenCV Process Loop)**: Runs the camera frame acquisition, MediaPipe Landmark detection, gesture classification, and OpenCV visualization GUI.
- **Thread-Safe Interprocess Communication**: When a state transition occurs, the background thread schedules a broadcast coroutine on the main event loop using:
  ```python
  asyncio.run_coroutine_threadsafe(manager.broadcast(payload), loop)
  ```
This ensures zero interference between rendering pipelines and WebSocket networking.

---

## 3. Gesture Heuristics (Mathematical Classification)

Instead of running a heavy machine learning model on the client, GestureFly utilizes rotation and scale-invariant geometric relationships between the 21 normalized landmarks ($L_0$ to $L_{20}$) returned by MediaPipe.

### Scale Invariance
All distances are normalized by the **Hand Scale Reference** ($S_{\text{hand}}$):
$$S_{\text{hand}} = \| L_9 - L_0 \|$$
where $L_0$ is the wrist joint and $L_9$ is the MCP (knuckle) of the middle finger.

### Finger Extension Checks
- **Four Fingers (Index, Middle, Ring, Pinky)**:
  Let $T_i$ be the TIP landmark ($8, 12, 16, 20$) and $P_i$ be the PIP landmark ($6, 10, 14, 18$) of finger $i$.
  $$\text{Extended}_i = \text{Distance}(L_0, T_i) > \text{Distance}(L_0, P_i)$$
  In a folded state, the tip curls inside the palm and becomes closer to the wrist than the PIP joint.
- **Thumb**:
  $$\text{Extended}_{\text{thumb}} = \text{Distance}(L_4, L_5) > 0.4 \times S_{\text{hand}} \quad \text{and} \quad \text{Distance}(L_4, L_0) > \text{Distance}(L_2, L_0)$$
  This checks that the thumb tip ($L_4$) is far from the index knuckle ($L_5$) and is pointing away from the wrist.

---

### Command Mapping Table

| Command | Active Hand Condition | Left/Right Hand | Hand Knuckle Geometry & Thresholds |
| :--- | :--- | :--- | :--- |
| **TAKE_OFF** | Single Hand | Any | All 5 fingers extended; wrist is in neutral zone. |
| **HOVER / STOP**| Single Hand | Any | All 5 fingers folded (closed fist). |
| **MOVE_UP** | Single Hand | Any | All 5 fingers extended; wrist Y coordinate $< 0.35$ (top 35% of frame). |
| **MOVE_DOWN** | Single Hand | Any | All 5 fingers extended; wrist Y coordinate $> 0.65$ (bottom 35% of frame). |
| **TURN_LEFT** | Single Hand | Any | All 5 fingers extended; hand tilted left: vector angle $\theta < -105^\circ$. |
| **TURN_RIGHT**| Single Hand | Any | All 5 fingers extended; hand tilted right: vector angle $\theta > -75^\circ$. |
| **SPEED_UP** | Single Hand | Any | Thumbs Up: Thumb extended, other 4 fingers folded. Thumb TIP Y $<$ Thumb IP Y. |
| **MOVE_FORWARD**| Two Hands | Both | Two hands detected; both hands have all 5 fingers extended (Open Palms). |
| **LAND** | Two Hands | Both | Two hands detected; both hands have all 5 fingers folded (Closed Fists). |

*Note: Hand Tilt vector angle ($\theta$) is calculated relative to the positive x-axis using the vector from wrist ($L_0$) to middle MCP knuckle ($L_9$):*
$$\theta = \text{atan2}(V_y, V_x)$$

---

## 4. Frontend Dynamics & Smoothing

To ensure the virtual drone feels realistic, three key techniques are used:

1. **Exponential Smoothing**: The backend debounces raw gestures using a voting history queue of size 3 (`GESTURE_DEBOUNCE_FRAMES = 3`) to eliminate flicker.
2. **Inertial Physics**: The drone does not teleport. The frontend uses linear interpolation (lerp) to adjust the drone's actual velocity ($V$) toward the target command velocity ($V_t$):
   $$V_{t+1} = V_t + (V_{\text{target}} - V_t) \times \text{acceleration} \times dt$$
3. **Roll & Pitch Tilting**: When translating horizontally, the drone's 3D mesh tilts in the direction of acceleration, simulating aerodynamic forces:
   - Pitch tilt is proportional to local forward velocity.
   - Roll tilt is proportional to local side velocity.
4. **Camera Lag tracking**: The camera tracks the drone using a smoothed offset vector behind the craft. By using `.lerp()`, it mimics a chase drone carrying a camera rig with dampeners.
5. **Rotor Spin and Bobbing**: Propeller speeds accelerate during take off, run at high RPM during flight, and decelerate during landing. An idle vertical bobbing sine wave adds a subtle wind turbulence animation when the drone is hovering.
