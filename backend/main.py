"""
GestureFly - Main Application Entry Point
Integrates FastAPI WebSocket Server with a concurrent OpenCV/MediaPipe webcam processing loop.
"""

import asyncio
import threading
import time
import cv2
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import uvicorn

import sys
import os
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from config import (
    CAMERA_INDEX,
    FRAME_WIDTH,
    FRAME_HEIGHT,
    FLIP_WEBCAM,
    WS_HOST,
    WS_PORT,
    WS_ENDPOINT,
    GESTURE_DEBOUNCE_FRAMES
)
from utils import setup_logger
from hand_tracker import HandTracker
from gesture_classifier import GestureClassifier
from websocket_server import manager

logger = setup_logger("main")

# Global reference to the asyncio loop and running state
main_loop = None
camera_running = False
camera_thread = None

# Track gesture state
current_gesture = "HOVER"
gesture_history = []

def process_camera_feed(loop: asyncio.AbstractEventLoop):
    """
    OpenCV frame capture and MediaPipe processing loop.
    Runs in a separate thread to prevent blocking the async FastAPI web server.
    """
    global camera_running, current_gesture, gesture_history
    logger.info("Starting OpenCV camera processing thread...")
    
    # Initialize components
    cap = cv2.VideoCapture(CAMERA_INDEX)
    if not cap.isOpened():
        logger.error(f"Cannot open webcam with index {CAMERA_INDEX}. Please verify connection.")
        camera_running = False
        return
        
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, FRAME_WIDTH)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, FRAME_HEIGHT)
    
    tracker = HandTracker()
    classifier = GestureClassifier()
    
    logger.info("Camera initialized. Press 'q' in the window to stop.")
    
    try:
        while camera_running:
            ret, frame = cap.read()
            if not ret:
                logger.warning("Failed to grab frame from webcam. Retrying...")
                time.sleep(0.1)
                continue
                
            # Flip frame if specified for mirroring effect
            if FLIP_WEBCAM:
                frame = cv2.flip(frame, 1)
                
            # Process frame for hands
            annotated_frame, detected_hands = tracker.process_frame(frame)
            
            # Classify gesture from hand landmarks
            raw_gesture = classifier.classify(detected_hands)
            
            # Debounce gesture to prevent rapid flapping
            gesture_history.append(raw_gesture)
            if len(gesture_history) > GESTURE_DEBOUNCE_FRAMES:
                gesture_history.pop(0)
                
            # Find the most frequent gesture in history (simple voting debouncer)
            debounced_gesture = max(set(gesture_history), key=gesture_history.count)
            
            # If the gesture changed, broadcast to clients
            if debounced_gesture != current_gesture:
                logger.info(f"Gesture transitioned: {current_gesture} -> {debounced_gesture}")
                current_gesture = debounced_gesture
                
                # Payload to send
                payload = {
                    "gesture": current_gesture,
                    "timestamp": time.time()
                }
                
                # Safely run async broadcast on FastAPI's main event loop
                asyncio.run_coroutine_threadsafe(
                    manager.broadcast(payload), 
                    loop
                )
            
            # Overlay active gesture text on webcam window
            h, w, _ = annotated_frame.shape
            cv2.putText(
                annotated_frame,
                f"GESTURE: {current_gesture}",
                (20, h - 30),
                cv2.FONT_HERSHEY_SIMPLEX,
                1.0,
                (0, 255, 0) if current_gesture != "HOVER" else (0, 0, 255),
                3
            )
            
            # Show number of tracked hands
            cv2.putText(
                annotated_frame,
                f"Hands Tracked: {len(detected_hands)}",
                (20, 40),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (255, 255, 0),
                2
            )
            
            # Render OpenCV visualization GUI window
            cv2.imshow("GestureFly - Camera Feed", annotated_frame)
            
            # Break loop on 'q' keypress
            if cv2.waitKey(1) & 0xFF == ord('q'):
                logger.info("Q key pressed in webcam window. Shutting down...")
                break
                
    except Exception as e:
        logger.error(f"Error in camera thread: {e}", exc_info=True)
    finally:
        # Cleanup
        cap.release()
        tracker.close()
        cv2.destroyAllWindows()
        camera_running = False
        logger.info("OpenCV camera thread shut down and resources released.")

# ==============================================================================
# FastAPI Lifespan Handler
# ==============================================================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Coordinates application startup and shutdown events.
    Spawns the camera processing thread on startup.
    """
    global main_loop, camera_running, camera_thread
    main_loop = asyncio.get_running_loop()
    camera_running = True
    
    camera_thread = threading.Thread(
        target=process_camera_feed, 
        args=(main_loop,), 
        daemon=True
    )
    camera_thread.start()
    
    yield
    
    # Shutdown camera thread
    logger.info("Application shutdown initiated. Stopping camera...")
    camera_running = False
    if camera_thread:
        camera_thread.join(timeout=3.0)
    logger.info("Shutdown completed.")

# ==============================================================================
# FastAPI App Construction
# ==============================================================================
app = FastAPI(
    title="GestureFly API",
    description="Real-Time Hand Gesture WebSocket Server for drone control",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS for local cross-origin connections
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def read_root():
    return {"message": "GestureFly WebSocket Server is running."}

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """
    WebSocket endpoint handling client handshakes.
    Keeps connections open and listens for client heartbeats or messages,
    while connection manager broadcasts gesture states.
    """
    await manager.connect(websocket)
    try:
        # Send initial status
        await websocket.send_json({
            "status": "connected",
            "initial_gesture": current_gesture
        })
        
        # Keep connection open by listening for any client incoming messages
        while True:
            # We don't expect client commands back, but this keeps the connection alive
            # and detects disconnection immediately.
            data = await websocket.receive_text()
            logger.debug(f"Received heartbeat/message from client: {data}")
            
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket communication error: {e}")
        manager.disconnect(websocket)

if __name__ == "__main__":
    # Start the server locally
    logger.info(f"Starting uvicorn server on ws://{WS_HOST}:{WS_PORT}")
    uvicorn.run(app, host=WS_HOST, port=WS_PORT)
